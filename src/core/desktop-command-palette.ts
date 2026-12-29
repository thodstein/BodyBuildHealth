/**
 * desktop-command-palette.ts — каталог команд и нечёткий поиск для
 * командной палитры Windows-версии (Ctrl+K).
 *
 * Модуль без зависимостей: используется из UI и тестов.
 */

export type DesktopCommandGroup = 'navigation' | 'training' | 'health' | 'personal' | 'actions' | 'system';

export type DesktopCommandAction =
  'toggle-sidebar' | 'toggle-theme' | 'toggle-locale' | 'open-shortcuts' | 'check-update';

export type DesktopCommandIcon =
  | 'home'
  | 'training'
  | 'nutrition'
  | 'labs'
  | 'risks'
  | 'pharma'
  | 'support'
  | 'profile'
  | 'notes'
  | 'calendar'
  | 'journal'
  | 'articles'
  | 'marketplace'
  | 'coach'
  | 'meal'
  | 'weight'
  | 'pressure'
  | 'sleep'
  | 'injection'
  | 'cardio'
  | 'health'
  | 'symptoms'
  | 'supplements'
  | 'course'
  | 'plan'
  | 'reports'
  | 'settings'
  | 'sidebar'
  | 'theme'
  | 'language'
  | 'keyboard'
  | 'refresh';

export interface DesktopCommand {
  id: string;
  title: string;
  subtitle?: string;
  group: DesktopCommandGroup;
  keywords: string[];
  shortcut?: string;
  target?: string;
  action?: DesktopCommandAction;
  icon: DesktopCommandIcon;
}

export interface DesktopCommandHit {
  command: DesktopCommand;
  score: number;
}

export const DESKTOP_COMMAND_GROUP_TITLES: Record<DesktopCommandGroup, string> = {
  navigation: 'Разделы',
  training: 'Тренировки',
  health: 'Здоровье',
  personal: 'Личное',
  actions: 'Быстрые действия',
  system: 'Приложение',
};

export const DESKTOP_RECENT_COMMANDS_KEY = 'he_desktop_recent_commands_v1';
export const DESKTOP_RECENT_COMMANDS_LIMIT = 8;

const GROUP_ORDER: DesktopCommandGroup[] = ['navigation', 'training', 'health', 'personal', 'actions', 'system'];
const DEFAULT_SEARCH_LIMIT = 50;

const SCORE_FULL_QUERY_TITLE = 1000;
const SCORE_TITLE_WORD_START = 200;
const SCORE_TITLE_SUBSTRING = 150;
const SCORE_HAYSTACK_WORD_START = 100;
const SCORE_HAYSTACK_SUBSTRING = 60;
const SCORE_HAYSTACK_SUBSEQUENCE = 20;

const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

export const DESKTOP_COMMANDS: DesktopCommand[] = [
  {
    id: 'nav:home',
    title: 'Главная',
    subtitle: 'Обзорный пульт и сводка дня',
    group: 'navigation',
    keywords: ['home', 'главная', 'dashboard', 'обзор', 'пульт', 'старт', 'сводка'],
    shortcut: 'Ctrl+1',
    target: 'dashboard',
    icon: 'home',
  },
  {
    id: 'nav:training',
    title: 'Тренинг',
    subtitle: 'Программы, тренировки и дневник занятий',
    group: 'navigation',
    keywords: [
      'training',
      'тренинг',
      'тренировки',
      'тренировка',
      'workout',
      'зал',
      'программа',
      'упражнения',
      'program',
      'exercises',
    ],
    shortcut: 'Ctrl+2',
    target: 'training',
    icon: 'training',
  },
  {
    id: 'nav:nutrition',
    title: 'Питание',
    subtitle: 'Рацион, калории и дневник еды',
    group: 'navigation',
    keywords: ['nutrition', 'питание', 'еда', 'рацион', 'калории', 'кбжу', 'food', 'diet', 'меню', 'menu'],
    shortcut: 'Ctrl+3',
    target: 'nutrition',
    icon: 'nutrition',
  },
  {
    id: 'nav:labs',
    title: 'Анализы',
    subtitle: 'Лабораторные показатели и нормы',
    group: 'navigation',
    keywords: [
      'labs',
      'анализы',
      'анализ',
      'лаборатория',
      'биомаркеры',
      'кровь',
      'blood',
      'tests',
      'лабораторные',
      'biomarkers',
    ],
    shortcut: 'Ctrl+4',
    target: 'labs',
    icon: 'labs',
  },
  {
    id: 'nav:risks',
    title: 'Риски',
    subtitle: 'Оценка рисков и предупреждения',
    group: 'navigation',
    keywords: ['risks', 'риски', 'риск', 'безопасность', 'предупреждения', 'safety', 'warnings', 'risk'],
    shortcut: 'Ctrl+5',
    target: 'risks',
    icon: 'risks',
  },
  {
    id: 'nav:pharma',
    title: 'Фарма',
    subtitle: 'Препараты, курсы и фармакология',
    group: 'navigation',
    keywords: [
      'pharma',
      'фарма',
      'фармакология',
      'препараты',
      'вещества',
      'стероиды',
      'курс',
      'drugs',
      'aas',
      'pharmacology',
      'substances',
    ],
    shortcut: 'Ctrl+6',
    target: 'pharma',
    icon: 'pharma',
  },
  {
    id: 'nav:support',
    title: 'БАДы',
    subtitle: 'Добавки, витамины и поддержка',
    group: 'navigation',
    keywords: ['support', 'бады', 'бад', 'добавки', 'витамины', 'supplements', 'supplement', 'витамин', 'vitamins'],
    shortcut: 'Ctrl+7',
    target: 'support',
    icon: 'support',
  },
  {
    id: 'action:workout-log',
    title: 'Дневник тренировок',
    subtitle: 'Записи выполненных тренировок',
    group: 'training',
    keywords: [
      'workout log',
      'дневник тренировок',
      'тренировки',
      'тренировка',
      'training',
      'workout',
      'журнал тренировок',
      'записи тренировок',
    ],
    target: 'workout-log',
    icon: 'training',
  },
  {
    id: 'action:plan',
    title: 'План тренировок',
    subtitle: 'Программа и план на неделю',
    group: 'training',
    keywords: [
      'plan',
      'план',
      'план тренировок',
      'программа',
      'тренировки',
      'training plan',
      'расписание тренировок',
      'program',
    ],
    target: 'plan',
    icon: 'plan',
  },
  {
    id: 'action:training-analytics',
    title: 'Аналитика тренировок',
    subtitle: 'Прогресс, объём и статистика',
    group: 'training',
    keywords: [
      'analytics',
      'аналитика',
      'статистика',
      'прогресс',
      'объём',
      'объем',
      'training analytics',
      'тренировки',
      'отчёты тренировок',
      'отчеты тренировок',
    ],
    target: 'training-analytics',
    icon: 'reports',
  },
  {
    id: 'action:weight',
    title: 'Записать вес',
    subtitle: 'Дневник веса и динамика массы тела',
    group: 'health',
    keywords: ['weight', 'вес', 'масса', 'масса тела', 'weight diary', 'дневник веса', 'записать вес'],
    target: 'profile-diary-weight',
    icon: 'weight',
  },
  {
    id: 'action:bp',
    title: 'Записать давление',
    subtitle: 'Дневник артериального давления и пульса',
    group: 'health',
    keywords: [
      'bp',
      'blood pressure',
      'давление',
      'артериальное давление',
      'пульс',
      'pressure',
      'ад',
      'записать давление',
    ],
    target: 'profile-diary-bp',
    icon: 'pressure',
  },
  {
    id: 'action:sleep',
    title: 'Дневник сна',
    subtitle: 'Качество и продолжительность сна',
    group: 'health',
    keywords: ['sleep', 'сон', 'дневник сна', 'отдых', 'восстановление', 'sleep diary', 'записать сон'],
    target: 'profile-diary-sleep',
    icon: 'sleep',
  },
  {
    id: 'action:injection',
    title: 'Дневник инъекций',
    subtitle: 'Места и даты инъекций',
    group: 'health',
    keywords: ['injection', 'инъекции', 'инъекция', 'уколы', 'укол', 'инжекции', 'injections', 'дневник инъекций'],
    target: 'profile-diary-injection',
    icon: 'injection',
  },
  {
    id: 'action:cardio',
    title: 'Кардио',
    subtitle: 'Дневник кардиотренировок',
    group: 'health',
    keywords: ['cardio', 'кардио', 'бег', 'велосипед', 'кардиотренировка', 'аэробная нагрузка', 'running', 'endurance'],
    target: 'profile-diary-cardio',
    icon: 'cardio',
  },
  {
    id: 'action:health',
    title: 'Дневник самочувствия',
    subtitle: 'Самочувствие, энергия и восстановление',
    group: 'health',
    keywords: [
      'health',
      'самочувствие',
      'здоровье',
      'wellness',
      'энергия',
      'состояние',
      'дневник самочувствия',
      'самочувствие дневник',
    ],
    target: 'profile-diary-health',
    icon: 'health',
  },
  {
    id: 'action:symptoms',
    title: 'Дневник симптомов',
    subtitle: 'Симптомы и побочные эффекты',
    group: 'health',
    keywords: [
      'symptoms',
      'симптомы',
      'симптом',
      'побочные эффекты',
      'побочка',
      'недомогание',
      'side effects',
      'дневник симптомов',
    ],
    target: 'symptoms',
    icon: 'symptoms',
  },
  {
    id: 'action:support-diary',
    title: 'Дневник БАДов',
    subtitle: 'Приём добавок и витаминов',
    group: 'health',
    keywords: [
      'supplements',
      'supplement',
      'бады',
      'бад',
      'добавки',
      'витамины',
      'дневник бадов',
      'прием добавок',
      'приём добавок',
    ],
    target: 'support-diary',
    icon: 'supplements',
  },
  {
    id: 'action:pharma-course',
    title: 'Курс и дозировки',
    subtitle: 'Активный курс препаратов и дозировки',
    group: 'health',
    keywords: [
      'course',
      'курс',
      'дозировки',
      'дозировка',
      'препараты',
      'фарма',
      'pharma course',
      'dosage',
      'схема приема',
      'схема приёма',
    ],
    target: 'pharma-course',
    icon: 'course',
  },
  {
    id: 'action:labs-diary',
    title: 'Дневник анализов',
    subtitle: 'История лабораторных результатов',
    group: 'health',
    keywords: [
      'labs diary',
      'анализы',
      'анализ',
      'дневник анализов',
      'лаборатория',
      'результаты анализов',
      'blood tests',
      'labs',
    ],
    target: 'labs-diary',
    icon: 'labs',
  },
  {
    id: 'action:pharma-reports',
    title: 'Фарма-отчёт',
    subtitle: 'Отчёт по препаратам и курсам',
    group: 'health',
    keywords: [
      'pharma reports',
      'фарма отчет',
      'фарма отчёт',
      'отчет',
      'отчёт',
      'препараты',
      'фарма',
      'reports',
      'отчёт по фарме',
      'отчет по фарме',
    ],
    target: 'pharma-reports',
    icon: 'reports',
  },
  {
    id: 'action:risk-reports',
    title: 'Отчёт по рискам',
    subtitle: 'Сводка рисков и предупреждений',
    group: 'health',
    keywords: [
      'risk reports',
      'риски',
      'риск',
      'отчет по рискам',
      'отчёт по рискам',
      'отчет',
      'отчёт',
      'предупреждения',
      'reports',
      'безопасность',
    ],
    target: 'risk-reports',
    icon: 'reports',
  },
  {
    id: 'action:labs-reports',
    title: 'Отчёты анализов',
    subtitle: 'Сводные отчёты по лаборатории',
    group: 'health',
    keywords: [
      'labs reports',
      'анализы',
      'анализ',
      'отчеты анализов',
      'отчёты анализов',
      'отчет',
      'отчёт',
      'лаборатория',
      'reports',
    ],
    target: 'labs-reports',
    icon: 'reports',
  },
  {
    id: 'nav:profile',
    title: 'Профиль',
    subtitle: 'Личные данные и настройки профиля',
    group: 'personal',
    keywords: ['profile', 'профиль', 'аккаунт', 'account', 'личное', 'настройки профиля'],
    target: 'profile',
    icon: 'profile',
  },
  {
    id: 'nav:notes',
    title: 'Заметки',
    subtitle: 'Личные заметки и напоминания',
    group: 'personal',
    keywords: ['notes', 'заметки', 'заметка', 'напоминания', 'записи', 'memo'],
    target: 'notes',
    icon: 'notes',
  },
  {
    id: 'nav:calendar',
    title: 'Календарь',
    subtitle: 'Планер и расписание',
    group: 'personal',
    keywords: ['calendar', 'календарь', 'планировщик', 'расписание', 'планы', 'planner', 'schedule'],
    target: 'calendar',
    icon: 'calendar',
  },
  {
    id: 'nav:journal',
    title: 'Журнал',
    subtitle: 'Дневник спортсмена и история',
    group: 'personal',
    keywords: ['journal', 'журнал', 'дневник спортсмена', 'история', 'athlete log', 'лог', 'log', 'записи'],
    target: 'athlete-log',
    icon: 'journal',
  },
  {
    id: 'nav:coach',
    title: 'AI-коуч',
    subtitle: 'ИИ-тренер и рекомендации',
    group: 'personal',
    keywords: ['coach', 'коуч', 'ai', 'ии', 'тренер', 'ai coach', 'ассистент', 'советник', 'assistant'],
    target: 'coach',
    icon: 'coach',
  },
  {
    id: 'nav:articles',
    title: 'Статьи',
    subtitle: 'База знаний и материалы',
    group: 'personal',
    keywords: ['articles', 'статьи', 'статья', 'база знаний', 'материалы', 'блог', 'knowledge', 'guides'],
    target: 'articles',
    icon: 'articles',
  },
  {
    id: 'nav:marketplace',
    title: 'Магазин',
    subtitle: 'Маркетплейс и предложения',
    group: 'personal',
    keywords: ['marketplace', 'магазин', 'маркетплейс', 'товары', 'shop', 'store', 'предложения'],
    target: 'marketplace',
    icon: 'marketplace',
  },
  {
    id: 'action:add-meal',
    title: 'Записать приём пищи',
    subtitle: 'Добавить еду в дневник питания',
    group: 'actions',
    keywords: [
      'еда',
      'калории',
      'food',
      'meal',
      'кбжу',
      'прием пищи',
      'приём пищи',
      'добавить еду',
      'дневник питания',
      'add meal',
    ],
    target: 'add-meal',
    icon: 'meal',
  },
  {
    id: 'sys:settings',
    title: 'Настройки',
    subtitle: 'Параметры приложения и профиля',
    group: 'system',
    keywords: ['settings', 'настройки', 'настройка', 'параметры', 'конфигурация', 'preferences', 'options', 'профиль'],
    target: 'profile-settings',
    icon: 'settings',
  },
  {
    id: 'sys:toggle-sidebar',
    title: 'Свернуть/развернуть навигацию',
    subtitle: 'Показать или скрыть боковую панель',
    group: 'system',
    keywords: ['sidebar', 'навигация', 'боковая панель', 'свернуть', 'развернуть', 'toggle sidebar', 'панель', 'меню'],
    shortcut: 'Ctrl+B',
    action: 'toggle-sidebar',
    icon: 'sidebar',
  },
  {
    id: 'sys:toggle-theme',
    title: 'Переключить тему',
    subtitle: 'Светлая, тёмная или AMOLED-тема',
    group: 'system',
    keywords: ['theme', 'тема', 'темная', 'тёмная', 'светлая', 'amoled', 'оформление', 'toggle theme', 'dark', 'light'],
    action: 'toggle-theme',
    icon: 'theme',
  },
  {
    id: 'sys:toggle-locale',
    title: 'Сменить язык (RU/EN)',
    subtitle: 'Переключить интерфейс между русским и английским',
    group: 'system',
    keywords: [
      'language',
      'локаль',
      'язык',
      'locale',
      'ru',
      'en',
      'русский',
      'английский',
      'сменить язык',
      'toggle language',
    ],
    action: 'toggle-locale',
    icon: 'language',
  },
  {
    id: 'sys:shortcuts',
    title: 'Горячие клавиши',
    subtitle: 'Список клавиатурных сокращений',
    group: 'system',
    keywords: ['shortcuts', 'горячие клавиши', 'клавиши', 'сочетания', 'keyboard', 'hotkeys', 'справка', 'help'],
    shortcut: 'F1',
    action: 'open-shortcuts',
    icon: 'keyboard',
  },
  {
    id: 'sys:check-update',
    title: 'Проверить обновления',
    subtitle: 'Поиск новой версии приложения',
    group: 'system',
    keywords: [
      'update',
      'обновления',
      'обновление',
      'проверить обновления',
      'версия',
      'upgrade',
      'version',
      'check update',
    ],
    action: 'check-update',
    icon: 'refresh',
  },
];

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').trim();
}

function tokenizeQuery(query: string): string[] {
  const normalized = normalizeText(query);
  if (!normalized) return [];
  return normalized.split(/\s+/).filter((token) => token.length > 0);
}

function isWordStart(text: string, index: number): boolean {
  if (index <= 0) return true;
  return !WORD_CHAR_RE.test(text[index - 1]);
}

function findWordStart(text: string, token: string): number {
  let from = 0;
  while (from <= text.length - token.length) {
    const index = text.indexOf(token, from);
    if (index === -1) return -1;
    if (isWordStart(text, index)) return index;
    from = index + 1;
  }
  return -1;
}

function isSubsequence(haystack: string, needle: string): boolean {
  if (needle.length === 0) return true;
  let needleIndex = 0;
  for (const char of haystack) {
    if (char === needle[needleIndex]) {
      needleIndex += 1;
      if (needleIndex === needle.length) return true;
    }
  }
  return false;
}

/**
 * Нечёткий матч только внутри одного слова: подпоследовательность через всю
 * строку (заголовок + описание + ключевые слова) давала случайный шум
 * («анализ» находил «Кардио»). Порог — от 3 символов.
 */
function hasWordSubsequence(haystack: string, needle: string): boolean {
  if (needle.length < 3) return false;
  const words = haystack.split(/[^a-zа-я0-9]+/);
  for (const word of words) {
    if (word.length >= needle.length && isSubsequence(word, needle)) return true;
  }
  return false;
}

function scoreToken(token: string, title: string, haystack: string): number | null {
  if (findWordStart(title, token) !== -1) return SCORE_TITLE_WORD_START;
  if (title.includes(token)) return SCORE_TITLE_SUBSTRING;
  if (findWordStart(haystack, token) !== -1) return SCORE_HAYSTACK_WORD_START;
  if (haystack.includes(token)) return SCORE_HAYSTACK_SUBSTRING;
  if (hasWordSubsequence(haystack, token)) return SCORE_HAYSTACK_SUBSEQUENCE;
  return null;
}

function resolveLimit(limit: number | undefined): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return DEFAULT_SEARCH_LIMIT;
  return Math.max(0, Math.floor(limit));
}

export function searchDesktopCommands(
  query: string,
  options?: { commands?: DesktopCommand[]; recentIds?: string[]; limit?: number },
): DesktopCommandHit[] {
  const commands = options?.commands ?? DESKTOP_COMMANDS;
  const limit = resolveLimit(options?.limit);
  const tokens = tokenizeQuery(query);
  const recentIds = options?.recentIds ?? [];

  if (tokens.length === 0) {
    const byId = new Map<string, DesktopCommand>();
    for (const command of commands) {
      if (!byId.has(command.id)) byId.set(command.id, command);
    }
    const hits: DesktopCommandHit[] = [];
    const usedIds = new Set<string>();
    for (const id of recentIds) {
      if (usedIds.has(id)) continue;
      const command = byId.get(id);
      if (!command) continue;
      usedIds.add(command.id);
      hits.push({ command, score: 0 });
    }
    for (const command of commands) {
      if (usedIds.has(command.id)) continue;
      usedIds.add(command.id);
      hits.push({ command, score: 0 });
    }
    return hits.slice(0, limit);
  }

  const fullQuery = tokens.join(' ');
  const ranked: Array<DesktopCommandHit & { catalogIndex: number; titleLength: number }> = [];
  commands.forEach((command, catalogIndex) => {
    const title = normalizeText(command.title);
    const subtitle = normalizeText(command.subtitle ?? '');
    const keywords = command.keywords.map((keyword) => normalizeText(keyword)).join(' ');
    const haystack = [title, subtitle, keywords].filter((part) => part.length > 0).join(' ');
    let score = 0;
    for (const token of tokens) {
      const tokenScore = scoreToken(token, title, haystack);
      if (tokenScore === null) return;
      score += tokenScore;
    }
    if (title.includes(fullQuery)) {
      score += SCORE_FULL_QUERY_TITLE;
    }
    ranked.push({
      command,
      score,
      catalogIndex,
      titleLength: command.title.trim().length,
    });
  });

  ranked.sort((a, b) => b.score - a.score || a.titleLength - b.titleLength || a.catalogIndex - b.catalogIndex);
  return ranked.slice(0, limit).map(({ command, score }) => ({ command, score }));
}

export function groupDesktopCommandHits(
  hits: DesktopCommandHit[],
  options?: { recentIds?: string[]; query?: string },
): { group: DesktopCommandGroup | 'recent'; title: string; hits: DesktopCommandHit[] }[] {
  const tokens = tokenizeQuery(options?.query ?? '');
  const recentIds = options?.recentIds ?? [];
  const result: { group: DesktopCommandGroup | 'recent'; title: string; hits: DesktopCommandHit[] }[] = [];
  let remainingHits = hits;

  if (tokens.length === 0 && recentIds.length > 0) {
    const hitsById = new Map<string, DesktopCommandHit>();
    for (const hit of hits) {
      if (!hitsById.has(hit.command.id)) hitsById.set(hit.command.id, hit);
    }
    const recentHits: DesktopCommandHit[] = [];
    const recentUsedIds = new Set<string>();
    for (const id of recentIds) {
      if (recentUsedIds.has(id)) continue;
      const hit = hitsById.get(id);
      if (!hit) continue;
      recentUsedIds.add(id);
      recentHits.push(hit);
    }
    if (recentHits.length > 0) {
      result.push({ group: 'recent', title: 'Недавние', hits: recentHits });
      remainingHits = hits.filter((hit) => !recentUsedIds.has(hit.command.id));
    }
  }

  const grouped: { group: DesktopCommandGroup; title: string; hits: DesktopCommandHit[]; best: number }[] = [];
  for (const group of GROUP_ORDER) {
    const groupHits = remainingHits.filter((hit) => hit.command.group === group);
    if (groupHits.length > 0) {
      const best = groupHits.reduce((max, hit) => Math.max(max, hit.score), 0);
      grouped.push({ group, title: DESKTOP_COMMAND_GROUP_TITLES[group], hits: groupHits, best });
    }
  }
  // При поиске первой идёт группа с лучшим совпадением: лучшая команда
  // оказывается первым элементом списка (Enter выбирает именно её), а не
  // команда из группы, которая просто раньше в фиксированном порядке.
  if (tokens.length > 0) grouped.sort((a, b) => b.best - a.best);
  for (const entry of grouped) {
    result.push({ group: entry.group, title: entry.title, hits: entry.hits });
  }
  return result;
}

export function loadRecentDesktopCommands(storage?: Pick<Storage, 'getItem'> | null): string[] {
  if (!storage || typeof storage.getItem !== 'function') return [];
  let raw: string | null;
  try {
    raw = storage.getItem(DESKTOP_RECENT_COMMANDS_KEY);
  } catch {
    return [];
  }
  if (typeof raw !== 'string' || raw.length === 0) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of parsed) {
    if (typeof item !== 'string' || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
    if (result.length >= DESKTOP_RECENT_COMMANDS_LIMIT) break;
  }
  return result;
}

export function rememberDesktopCommand(id: string, storage?: Pick<Storage, 'getItem' | 'setItem'> | null): string[] {
  const current = storage ? loadRecentDesktopCommands(storage) : [];
  const next = [id, ...current.filter((item) => item !== id)].slice(0, DESKTOP_RECENT_COMMANDS_LIMIT);
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(DESKTOP_RECENT_COMMANDS_KEY, JSON.stringify(next));
    } catch {
      /* localStorage недоступен/переполнен — возвращаем актуальный список в памяти */
    }
  }
  return next;
}
