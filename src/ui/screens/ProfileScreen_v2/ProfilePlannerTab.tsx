/**
 * ProfilePlannerTab — календарь-планировщик профиля (в духе TickTick).
 *
 * Что есть: месячная сетка с точками занятости, выбор дня, задачи дня с
 * отметкой «сделано», привязка к атлету, блок «просрочено» и быстрые кнопки
 * «сегодня/завтра».
 *
 * Плюс авто-события (coach-agenda.engine): тренировки, кардио, инъекции, приём
 * БАДов, образ жизни, приёмы пищи, закупки продуктов/БАДов/фармы, контрольные
 * анализы, взвешивание и привычки приезжают в календарь сами. Человек сам
 * решает, какие источники показывать. Такие события не превращаются в задачи,
 * не отмечаются здесь и не меняют чужие дневники; единственная местная правка —
 * время события (хранится в планёре поверх времени источника).
 *
 * Чего сознательно НЕТ, чтобы не обещать лишнего:
 *  • фантомных будущих вхождений: серия появляется после закрытия задачи и
 *    только по выбранному правилу (день/через день/дни недели/интервал);
 *  • собственного планировщика уведомлений: после правок планёр вызывает
 *    syncDueNotifications, но реальные пуши ставятся только при включённых
 *    уведомлениях/разрешении в общем слое core/notifications;
 *  • автопереноса просроченных: задача остаётся в своём дне, пока её не закроют,
 *    и показывается отдельным блоком — «сгоревших» задач не бывает.
 *
 * TickTick-паритет (локальный, без облака и совместного доступа): теги,
 * подзадачи, закрепление, умные списки, фильтры, группировка/сортировка,
 * виды «список / неделя / канбан / матрица Эйзенхауэра», быстрый ввод на
 * русском («завтра 18:30 #здоровье !высокий») и честная статистика.
 *
 * Даты — только через канон core/local-date: `toISOString()` в UTC+10 вечером
 * даёт вчера и уводит задачу на сутки.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';
import { colors, withAlpha } from './ui';
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../../core/local-date';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { isNativeApp } from '../../../core/app-platform';
import { toastStore } from '../../../core/toast';
import { readCoachState } from '../../../engines/coach/coach-mode.engine';
import { readCoachReminderSettings } from '../../../engines/coach/coach-reminders.engine';
import {
  clearNotifySnooze,
  coachSnoozeKey,
  isMasterNotificationsEnabled,
  loadFeatureNotifyPrefs,
  queueDueNotificationSync,
  readNotifySnooze,
  readNotifySnoozeRaw,
  setNotifySnooze,
  shiftTimeOutOfQuietHours,
  taskSnoozeKey,
} from '../../../core/notifications';
import { PlannerSelect } from './planner-controls';
import { buildPlannerExportJson, buildPlannerIcs, mergePlannerImport, parsePlannerImport } from './planner-export';
import { formatProfileDate, localeTag, pick, shareOutcomeText, useLocale, type Locale } from './profile-i18n';
import { getLocale } from '../../../data/interactions-labels';
import {
  COACH_MONTH_LABELS,
  COACH_PLANNER_MAX,
  COACH_PRIORITY_LABELS,
  COACH_PRIORITIES,
  COACH_QUADRANTS,
  COACH_REPEAT_INTERVAL_DEFAULT,
  COACH_REPEAT_INTERVAL_MAX,
  COACH_REPEAT_INTERVAL_MIN,
  COACH_REPEAT_LABELS,
  COACH_REPEATS,
  COACH_SMART_LISTS,
  COACH_SUBTASKS_MAX,
  COACH_SUBTASK_TITLE_MAX,
  COACH_TASK_DURATION_MAX,
  COACH_TASK_DURATION_MIN,
  COACH_TASK_DURATION_STEP,
  COACH_TASK_LIST_LABELS,
  COACH_TASK_LISTS,
  COACH_TASK_NOTE_MAX,
  COACH_TASK_TITLE_MAX,
  COACH_TEMPLATES_MAX,
  COACH_TEMPLATE_NAME_MAX,
  COACH_USER_LISTS_MAX,
  COACH_LIST_NAME_MAX,
  COACH_WEEKDAY_LABELS,
  addCoachTemplate,
  addCoachSubtask,
  addCoachFilter,
  addCoachTask,
  addCoachUserList,
  applyCoachTemplate,
  buildCoachAgenda,
  buildCoachMonthGrid,
  buildCoachYearHeatmap,
  bulkCompleteCoachTasks,
  bulkRemoveCoachTasks,
  clearCoachTaskList,
  coachPlannerStats,
  coachQuadrant,
  coachQuickAddHints,
  coachRepeatLabel,
  coachSubtaskProgress,
  coachTaskList,
  coachTaskListLabel,
  readCoachTemplates,
  readCoachUserLists,
  removeCoachTemplate,
  removeCoachUserList,
  renameCoachTemplate,
  renameCoachUserList,
  rescueOverdueCoachTasks,
  writeCoachTemplatesChecked,
  writeCoachUserListsChecked,
  type CoachTaskTemplate,
  type CoachTaskTemplateStore,
  type CoachUserList,
  type CoachUserListStore,
  coachTaskPriority,
  coachTaskReminders,
  coachTaskRepeat,
  coachTaskRepeatDays,
  COACH_TASK_REMINDERS_MAX,
  coachTaskSeriesIds,
  coachTaskSubtasks,
  coachTaskTags,
  coachWeekdayIndex,
  collectCoachTags,
  completeCoachTask,
  countTasksByDate,
  daysBetweenIso,
  duplicateCoachTask,
  filterCoachTasks,
  fmtCoachDateLabel,
  formatCoachTag,
  groupCoachTasks,
  moveCoachTask,
  normalizeCoachTaskDuration,
  normalizeCoachTime,
  normalizeTags,
  overdueCoachTasks,
  parseCoachQuickAdd,
  readCoachFilters,
  readCoachPlanner,
  removeCoachFilter,
  removeCoachSubtask,
  removeCoachTask,
  removeCoachTaskWithScope,
  reorderCoachTasks,
  restoreCoachTask,
  setCoachTaskPinned,
  shiftCoachMonth,
  skipCoachRepeat,
  sortCoachTasksBy,
  tasksForDate,
  toggleCoachSubtask,
  updateCoachTask,
  updateCoachTaskWithScope,
  writeCoachFiltersChecked,
  writeCoachPlannerChecked,
  type CoachFilterStore,
  type CoachGroupBy,
  type CoachPlannerStore,
  type CoachPlannerView,
  type CoachRepeat,
  type CoachSavedFilter,
  type CoachSmartListId,
  type CoachSortBy,
  type CoachTask,
  type CoachTaskEditScope,
  type CoachTaskList,
  type CoachTaskPriority,
} from '../../../engines/coach/coach-planner.engine';
import { coachTaskReminderKey } from '../../../engines/coach/coach-week.engine';
import { speechSupport, speechSupportSync, startDictation, type DictationSession } from '../../../engines/note-speech';
import {
  AGENDA_SOURCES,
  agendaSourceMeta,
  collectAgenda,
  countAgendaByDate,
  countAgendaBySource,
  readAgendaSources,
  readAgendaTimeOverrides,
  writeAgendaSourcesChecked,
  writeAgendaTimeOverrideChecked,
  type AgendaSourceId,
} from '../../../engines/coach/coach-agenda.engine';

/** Иконки источников повестки (kit v2) по id — данные движка остаются строковыми. */
const AGENDA_SOURCE_ICONS: Record<string, NativeIconName> = {
  training: 'dumbbell',
  cardio: 'activity',
  injections: 'syringe',
  supplements: 'pill',
  lifestyle: 'leaf',
  meals: 'utensils',
  food_shop: 'cart',
  supp_shop: 'bag',
  pharma_shop: 'pill',
  labs: 'flask',
  weigh: 'scale',
  habits: 'checkCircle',
};

const BLUE = '#60a5fa';
const PLANNER_STORAGE_FAIL = 'Не хватило места в хранилище — изменение не сохранено. Освободите место и повторите.';
const TASKS_NOTIFY_OFF = 'Напоминания задач выключены — отложить нельзя';
const COACH_REMINDERS_OWN = 'Напоминания задач управляются в режиме тренера — отложить здесь нельзя';
const STALE_SNOOZE_CLEANUP_FAIL =
  'Не удалось снять устаревшие отложенные напоминания — освободите место в хранилище и повторите.';
const AGENDA_TIME_FORMAT_FAIL = 'Время в формате ЧЧ:ММ — поправка не сохранена.';
/** Тот же формат, что принимает движок повестки (`validTime`). */
const AGENDA_HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Файл импорта задач больше этого размера не читаем: не тянем мегабайты в память. */
const PLANNER_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
const TASK_DEEPLINK_NOT_FOUND = 'Задача не найдена — возможно, удалена';
/** Сколько результатов глобального поиска рисуем за раз: остальные — через уточнение запроса. */
const SEARCH_RENDER_CAP = 200;
/** Сколько ждём старт распознавания (разрешение микрофона/движок), прежде чем честно сказать «не вышло». */
const QUICK_VOICE_START_TIMEOUT_MS = 30_000;
/** Пресеты длительности тайм-блока в карточке задачи (минуты); null — без длительности. */
const DURATION_PRESETS: readonly (number | null)[] = [null, 15, 30, 45, 60, 90, 120];

/** id атлета из пропа: принимаем и `athlete:<id>` (диплинк), и просто id. */
const normalizeAthleteIdProp = (raw?: string): string | undefined => {
  const value = String(raw ?? '').trim();
  if (!value) return undefined;
  const id = value.startsWith('athlete:') ? value.slice('athlete:'.length).trim() : value;
  return id || undefined;
};

const PRIORITY_COLOR: Record<CoachTaskPriority, string> = {
  none: '#64748b',
  low: '#38bdf8',
  medium: '#f59e0b',
  high: '#ef4444',
};

const WEEKDAY_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTH_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const PRIORITY_EN: Record<CoachTaskPriority, string> = {
  none: 'Normal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

const REPEAT_EN: Record<CoachRepeat, string> = {
  none: 'Once',
  daily: 'Every day',
  eod: 'Every other day',
  weekdays: 'Days of week',
  weekly: 'Every week',
  biweekly: 'Every 2 weeks',
  monthly: 'Every month',
  yearly: 'Every year',
  custom: 'Custom interval',
};

const TASK_LIST_EN: Record<'inbox' | 'training' | 'health' | 'work' | 'personal', string> = {
  inbox: 'Inbox',
  training: 'Training',
  health: 'Health',
  work: 'Work',
  personal: 'Personal',
};

const SMART_EN: Record<CoachSmartListId, { label: string; hint: string }> = {
  all: { label: 'All', hint: 'All planner tasks' },
  today: { label: 'Today', hint: 'Tasks for today' },
  tomorrow: { label: 'Tomorrow', hint: 'Tasks for tomorrow' },
  next7: { label: '7 days', hint: 'Today and the next 6 days' },
  overdue: { label: 'Overdue', hint: 'Open tasks before today' },
  inbox: { label: 'Inbox', hint: 'Tasks without their own list' },
  done: { label: 'Done', hint: 'Completed tasks' },
};

const QUADRANT_EN = {
  do: { label: 'Do now', hint: 'Important and urgent' },
  plan: { label: 'Plan', hint: 'Important, not urgent' },
  delegate: { label: 'Delegate', hint: 'Urgent, not important' },
  drop: { label: 'Drop', hint: 'Not important, not urgent' },
} as const;

const SOURCE_EN: Record<AgendaSourceId, { label: string; short: string; hint: string }> = {
  training: {
    label: 'Training',
    short: 'Train.',
    hint: 'Days from the training schedule and exercises from the active plan (“Training”).',
  },
  cardio: {
    label: 'Cardio',
    short: 'Cardio',
    hint: 'Planned cardio sessions of the active cycle (“Training” → Cardio).',
  },
  injections: { label: 'Injections', short: 'Inject.', hint: 'Weekly injection schedule from the injection diary.' },
  supplements: {
    label: 'Supplements',
    short: 'Supps',
    hint: 'Intake slots (morning/day/evening) from the supplement plan, timed by meals.',
  },
  lifestyle: {
    label: 'Lifestyle',
    short: 'Lifestyle',
    hint: 'Water, steps, smoking/alcohol cessation from the support plan — separate from supplements.',
  },
  meals: { label: 'Meals', short: 'Meals', hint: 'Active diet menu by each meal time.' },
  food_shop: {
    label: 'Food shopping',
    short: 'Food',
    hint: 'Shopping for the active diet cycle (start of each cycle).',
  },
  supp_shop: {
    label: 'Supplement shopping',
    short: 'Buy supps',
    hint: 'Items from the supplement basket — reminder for the next Monday.',
  },
  pharma_shop: {
    label: 'Pharma / shopping',
    short: 'Pharma',
    hint: 'Items from the pharma basket, cycle start date and preparation.',
  },
  labs: {
    label: 'Labs',
    short: 'Labs',
    hint: 'Lab checkpoints from the cycle start date (phase from profile).',
  },
  weigh: {
    label: 'Weigh-in',
    short: 'Weight',
    hint: 'Enabled weigh-in reminder; actual value comes from the weight diary.',
  },
  habits: {
    label: 'Habits',
    short: 'Habits',
    hint: 'Daily habits from the habit tracker (water, steps, sleep, etc.).',
  },
};

/**
 * EN-словарь локальных строк планёра (RU-ключ → EN). RU остаётся дефолтом:
 * отсутствие ключа возвращает исходную RU-строку.
 */
const LOCAL_EN: Record<string, string> = {
  'В файле нет версии формата — это не экспорт задач планёра.':
    'The file has no format version — this is not a planner tasks export.',
  // группировка/сортировка/виды
  'Без групп': 'No groups',
  'По списку': 'By list',
  'По приоритету': 'By priority',
  'По тегу': 'By tag',
  'По дате': 'By date',
  Умная: 'Smart',
  'По созданию': 'By created',
  'По изменению': 'By updated',
  'По названию': 'By title',
  'Ручной порядок': 'Manual order',
  Список: 'List',
  Неделя: 'Week',
  Повестка: 'Agenda',
  Канбан: 'Kanban',
  Матрица: 'Matrix',
  Год: 'Year',
  Месяц: 'Month',
  'Без тегов': 'No tags',
  Все: 'All',

  // действия
  Сохранить: 'Save',
  Отмена: 'Cancel',
  Удалить: 'Delete',
  Вернуть: 'Restore',
  Обновить: 'Refresh',
  'Включить всё': 'Enable all',
  'Сбросить фильтры': 'Reset filters',
  'Сбросить поиск': 'Clear search',
  'Сбросить теги': 'Clear tags',
  Сегодня: 'Today',
  Завтра: 'Tomorrow',
  'Точно?': 'Sure?',
  'Экспорт JSON': 'Export JSON',
  'Экспорт ICS': 'Export ICS',
  'Импорт из файла (JSON/ICS)': 'Import from file (JSON/ICS)',
  'Добавить в планёр': 'Add to planner',
  'Скрыть сделанные': 'Hide completed',
  'Показать сделанные': 'Show completed',
  Закрыть: 'Close',
  Дублировать: 'Duplicate',
  Закрепить: 'Pin',
  Открепить: 'Unpin',
  'Скрыть списки': 'Hide lists',
  'Добавить список': 'Add list',
  'Сохранить фильтр': 'Save filter',
  'Снять напоминание': 'Clear reminder',
  'Сбросить отложенное': 'Clear snooze',
  'До утра (09:00)': 'Until morning (09:00)',
  '+1 час': '+1 hour',
  '+3 часа': '+3 hours',
  '+1 день': '+1 day',
  '+3 дня': '+3 days',

  // шапка/календарь
  'свои задачи': 'your tasks',
  '3+ задач': '3+ tasks',
  'из приложения': 'from the app',
  'Предыдущий месяц': 'Previous month',
  'Следующий месяц': 'Next month',
  'Скачать все задачи планёра файлом JSON (для переноса или резервной копии)':
    'Download all planner tasks as a JSON file (for transfer or backup)',
  'Скачать задачи календарём .ics (iPhone/Android/Google Calendar)':
    'Download tasks as an .ics calendar (iPhone/Android/Google Calendar)',
  'Импортировать задачи из файла JSON или ICS (экспорт планёра или календарь)':
    'Import tasks from a JSON or ICS file (planner export or calendar)',
  'Подтверждение импорта задач': 'Confirm task import',

  // умные списки/фильтры
  'Умные списки': 'Smart lists',
  День: 'Day',
  '«День» — задачи выбранной даты. Умный список показывает задачи по всем дням; клик по дате в календаре возвращает день.':
    '“Day” shows tasks of the selected date. A smart list shows tasks across all days; clicking a date in the calendar returns to the day.',
  'Мои списки и проекты': 'My lists and projects',
  'Пользовательские списки': 'Custom lists',
  'Свои списки/проекты для задач. Встроенные списки остаются всегда; при удалении своего задачи переносятся во «Входящие».':
    'Custom lists/projects for tasks. Built-in lists always remain; deleting a custom list moves its tasks to “Inbox”.',
  'Новый список: проект, курс, поездка…': 'New list: project, cycle, trip…',
  'Название нового списка': 'New list name',
  'Своих списков ещё нет. Создайте первый — он появится в фильтре, карточке задачи, канбане и быстром вводе.':
    'No custom lists yet. Create the first one — it will appear in the filter, task card, kanban and quick add.',
  'Атлет:': 'Athlete:',
  'Фильтр задач по атлету': 'Filter tasks by athlete',
  'Все атлеты': 'All athletes',
  'Без атлета': 'No athlete',
  'В этом дне задач с таким тегом нет': 'No tasks with this tag in this day',
  'Фильтр по приоритету': 'Filter by priority',
  'Любой приоритет': 'Any priority',
  'Название фильтра': 'Filter name',
  'Поиск по задачам, заметкам, тегам': 'Search tasks, notes, tags',
  'Поиск по задачам': 'Search tasks',
  'Поиск идёт по всем дням — выбранный день не ограничивает выдачу.':
    'Search runs across all days — the selected day does not limit results.',
  'Фильтры включены': 'Filters are active',
  'Вид задач': 'Task view',
  'Группировка задач': 'Group tasks',
  'Сортировка задач': 'Sort tasks',
  'В «Сделано» скрывать нечего — это и есть сделанные задачи.':
    'In “Done” there is nothing to hide — these are the completed tasks.',
  'Этот фильтр сейчас применён': 'This filter is applied',
  'Применить фильтр': 'Apply filter',
  'Скрыто фильтрами': 'Hidden by filters',

  // источники
  'Подтягивать в планёр': 'Pull into planner',
  'События из разделов появляются в календаре сами и перечитываются при возврате на вкладку. Отмечаются они в своём разделе — планёр их не меняет.':
    'Events from sections appear in the calendar automatically and refresh when you return to the tab. They are marked in their own section — the planner does not change them.',

  // задачи/виды
  'Поиск по всем дням': 'Search across all days',
  'Скрыть сообщение о ненайденной задаче': 'Dismiss task-not-found message',
  'Скрыть сообщение': 'Dismiss message',
  'Скрыть сообщение об удалении': 'Dismiss delete message',
  'Все задачи здесь уже сделаны — включите «Показать сделанные», чтобы их увидеть.':
    'All tasks here are completed — turn on “Show completed” to see them.',
  'В этом списке задач нет.': 'No tasks in this list.',
  'Своих задач нет — ниже события из приложения.': 'No tasks of your own — app events are below.',
  'На этот день задач нет.': 'No tasks for this day.',
  'Нет задач в этом квадранте': 'No tasks in this quadrant',
  'Под фильтры здесь задач нет': 'No tasks match the filters here',
  'Время задачи': 'Task time',
  'Время события': 'Event time',

  // карточка задачи
  'Задача · подробно': 'Task · details',
  'Закрыть карточку задачи': 'Close task card',
  Название: 'Title',
  'Название задачи в карточке': 'Task title in card',
  Заметка: 'Note',
  'Заметка задачи': 'Task note',
  'Дата задачи в карточке': 'Task date in card',
  'Время задачи в карточке': 'Task time in card',
  'Время напоминания задачи': 'Task reminder time',
  'Время напоминания: уведомление ставится при включённых уведомлениях и разрешении':
    'Reminder time: notification is scheduled when notifications are on and permitted',
  '+ Напоминание': '+ Reminder',
  'Приоритет задачи в карточке': 'Task priority in card',
  'Список задачи в карточке': 'Task list in card',
  'Атлет задачи в карточке': 'Task athlete in card',
  'Повтор задачи в карточке': 'Task repeat in card',
  'Длительность задачи': 'Task duration',
  Длительность: 'Duration',
  'Сначала укажите время': 'Set the time first',
  Нет: 'None',
  'Своя, мин': 'Custom, min',
  'Своя длительность, мин': 'Custom duration, min',
  'Дни недели повтора в карточке': 'Repeat weekdays in card',
  каждые: 'every',
  'дн.': 'days',
  'Интервал повтора в карточке': 'Repeat interval in card',
  'Что изменить': 'What to change',
  'Область правки повторяющейся задачи': 'Edit scope for recurring task',
  'Только это вхождение': 'This occurrence only',
  'Вся серия': 'Entire series',
  '→ Следующее вхождение': '→ Next occurrence',
  'Теги: здоровье, зал': 'Tags: health, gym',
  'Теги задачи': 'Task tags',
  Подзадачи: 'Subtasks',
  'Пока нет подзадач.': 'No subtasks yet.',
  'Новая подзадача': 'New subtask',
  'Добавить подзадачу': 'Add subtask',
  'Порядок в дне:': 'Order in day:',
  '↑ Выше': '↑ Up',
  '↓ Ниже': '↓ Down',
  'Отметить выполненной': 'Mark as done',
  'Отметить невыполненной': 'Mark as not done',
  Закреплено: 'Pinned',
  'Открыть задачу': 'Open task',
  'Открыть: заметка, теги, подзадачи': 'Open: note, tags, subtasks',
  'Открепить задачу': 'Unpin task',
  'Закрепить задачу': 'Pin task',
  'Закрепить сверху дня': 'Pin to top of day',
  'Перенести на следующий день': 'Move to next day',
  'Перенести на завтра': 'Move to tomorrow',
  'Отменить удаление задачи': 'Cancel task deletion',
  'Удалить задачу': 'Delete task',
  'Отложить напоминание': 'Snooze reminder',
  'Отложенное напоминание': 'Snoozed reminder',
  'Снять отложенное напоминание': 'Clear snoozed reminder',
  'Сбросить отложенное напоминание': 'Reset snoozed reminder',
  'Удалить только это вхождение': 'Delete this occurrence only',
  'Удалить всю серию': 'Delete entire series',
  'Это вхождение': 'This occurrence',
  'Отметить подзадачу': 'Check subtask',
  'Снять отметку подзадачи': 'Uncheck subtask',
  'Удалить подзадачу': 'Delete subtask',

  // пустое/ошибки/статусы
  'Не хватило места в хранилище — изменение не сохранено. Освободите место и повторите.':
    'Not enough storage — the change was not saved. Free up space and try again.',
  'Напоминания задач выключены — отложить нельзя': 'Task reminders are off — cannot snooze',
  'Напоминания задач управляются в режиме тренера — отложить здесь нельзя':
    'Task reminders are managed in Coach mode — cannot snooze here',
  'Не удалось снять устаревшие отложенные напоминания — освободите место в хранилище и повторите.':
    'Could not clear stale snoozes — free up storage space and try again.',
  'Время в формате ЧЧ:ММ — поправка не сохранена.': 'Time must be in HH:MM format — the change was not saved.',
  'Задача не найдена — возможно, удалена': 'Task not found — it may have been deleted',
  'Отложенное напоминание снято': 'Snooze cleared',
  'Не удалось сохранить файл задач — попробуйте ещё раз.': 'Could not save the tasks file — try again.',
  'Файл задач больше 2 МБ — импорт отменён. Выберите файл до 2 МБ.':
    'Tasks file is larger than 2 MB — import cancelled. Choose a file up to 2 MB.',
  'Не удалось прочитать файл задач.': 'Could not read the tasks file.',
  'Такие задачи уже есть в планёре — добавлять нечего.': 'These tasks already exist in the planner — nothing to add.',
  'Название фильтра пустое — напишите, как его узнать.': 'Filter name is empty — write a name to recognize it.',
  'Слишком много фильтров — удалите один из старых.': 'Too many filters — delete one of the old ones.',

  // голосовой ввод/быстрый ввод
  'Голосовой ввод задачи': 'Voice task input',
  'Остановить голосовой ввод задачи': 'Stop voice task input',
  'Запуск голосового ввода задачи': 'Starting voice task input',
  'Скажите задачу: «завтра в 18:30 тренировка» — текст попадёт в поле и разберётся':
    'Say the task: “tomorrow at 18:30 workout” — the text will fill the field and be parsed',
  'Голосовой ввод недоступен на этом устройстве': 'Voice input is unavailable on this device',
  'Запрашиваю доступ к микрофону…': 'Requesting microphone access…',
  'Слушаю… Скажите задачу — текст добавится в поле.': 'Listening… Say the task — the text will be added to the field.',
  'Голосовой ввод здесь недоступен: распознавание речи не подключено. Напишите задачу текстом — NLP-разбор дат, времени, повторов и тегов работает и так.':
    'Voice input is unavailable here: speech recognition is not connected. Type the task as text — date, time, repeat and tag parsing still works.',
  'Голосовой ввод здесь недоступен: распознавание речи не подключено — нет системного движка и поддержки в браузере. Напишите задачу текстом.':
    'Voice input is unavailable here: speech recognition is not connected — no system engine or browser support. Type the task as text.',
  'Распознавание не запустилось за 30 секунд: микрофон не подтвердил запуск. Проверьте разрешение и нажмите ещё раз.':
    'Recognition did not start within 30 seconds: the microphone did not confirm. Check permission and press again.',
  'Название задачи': 'Task title',
  'Приоритет задачи': 'Task priority',
  'Список задачи': 'Task list',
  'Повтор задачи': 'Task repeat',
  'Дни недели повтора': 'Repeat weekdays',
  'Интервал повтора в днях': 'Repeat interval in days',
  'Атлет задачи': 'Task athlete',
  '+ Задача': '+ Task',
  'Следующее вхождение появится после закрытия этой задачи — планёр не создаёт будущие серии заранее.':
    'The next occurrence appears after this task is completed — the planner does not create future series in advance.',

  // статистика/просроченное
  Статистика: 'Statistics',
  'На сегодня': 'Today',
  'Закрыто сегодня': 'Closed today',
  Открыто: 'Open',
  Просрочено: 'Overdue',
  'Закрыто за 7 дней': 'Closed in 7 days',
  Вовремя: 'On time',
  'Перенести на сегодня (вручную)': 'Move to today (manually)',
  'Задачи выбранного дня': 'Tasks of the selected day',
  'Задачи выбранного дня (сейчас поиск идёт по всем дням)':
    'Tasks of the selected day (search currently runs across all days)',
  'Все задачи из файла уже есть в планёре — добавлять нечего.':
    'All tasks from the file already exist in the planner — nothing to add.',
  'Название задачи пустое — напишите, что нужно сделать.': 'Task title is empty — write what needs to be done.',
  'Проверьте дату — такая не существует.': 'Check the date — it does not exist.',
  'Это не файл календаря (.ics) — не найден BEGIN:VCALENDAR.':
    'This is not a calendar file (.ics) — BEGIN:VCALENDAR not found.',
  'В файле календаря нет событий (VEVENT/VTODO) для импорта.':
    'The calendar file has no events (VEVENT/VTODO) to import.',
  'В файле нет корректных задач: проверьте поля SUMMARY и DTSTART.':
    'The file has no valid tasks: check the SUMMARY and DTSTART fields.',
  'Это не JSON-файл задач — проверьте, что выбран экспорт планёра.':
    'This is not a JSON tasks file — make sure you picked a planner export.',
  'Файл не похож на экспорт задач планёра.': 'The file does not look like a planner tasks export.',
  'В файле нет списка задач.': 'The file has no task list.',
  'В файле нет задач для импорта.': 'The file has no tasks to import.',
  'В файле нет корректных задач: проверьте поля id, title и date.':
    'The file has no valid tasks: check the id, title and date fields.',
};

const Lx = (locale: Locale, ru: string, en?: string): string => pick(locale, ru, en ?? LOCAL_EN[ru] ?? ru);

/** Подписи группировки и сортировки (TickTick: Group & Sort). */
const GROUP_LABELS: Record<CoachGroupBy, string> = {
  none: 'Без групп',
  list: 'По списку',
  priority: 'По приоритету',
  tag: 'По тегу',
  date: 'По дате',
};

const SORT_LABELS: Record<CoachSortBy, string> = {
  smart: 'Умная',
  date: 'По дате',
  priority: 'По приоритету',
  created: 'По созданию',
  updated: 'По изменению',
  title: 'По названию',
  manual: 'Ручной порядок',
};

const GROUP_OPTIONS = Object.keys(GROUP_LABELS) as CoachGroupBy[];
const SORT_OPTIONS = Object.keys(SORT_LABELS) as CoachSortBy[];

type PlannerView = 'list' | 'week' | 'agenda' | 'kanban' | 'matrix';

const VIEW_LABELS: Record<PlannerView, string> = {
  list: 'Список',
  week: 'Неделя',
  agenda: 'Повестка',
  kanban: 'Канбан',
  matrix: 'Матрица',
};

/**
 * Атлет выбранного фильтра хранится рядом с фильтрами отдельным ключом:
 * старые фильтры без поля читаются как «Все атлеты», а схема
 * CoachSavedFilter в движке не меняется.
 */
const FILTER_ATHLETES_KEY = 'he_coach_planner_filter_athletes';

const readFilterAthletes = (storage: Storage | null): Record<string, string> => {
  if (!storage) return {};
  try {
    const raw = storage.getItem(FILTER_ATHLETES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const obj = parsed as { version?: unknown; items?: unknown };
    if (obj.version !== 1 || !obj.items || typeof obj.items !== 'object' || Array.isArray(obj.items)) return {};
    const out: Record<string, string> = {};
    for (const [id, value] of Object.entries(obj.items as Record<string, unknown>)) {
      if (id && typeof value === 'string' && value.trim()) out[id] = value.trim();
    }
    return out;
  } catch {
    return {};
  }
};

const writeFilterAthletes = (storage: Storage | null, items: Record<string, string>): boolean => {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const payload = JSON.stringify({ version: 1, items });
  try {
    storage.setItem(FILTER_ATHLETES_KEY, payload);
    // Если хранилище умеет читать обратно — подтверждаем, что запись легла.
    if (typeof storage.getItem === 'function' && storage.getItem(FILTER_ATHLETES_KEY) !== payload) return false;
    return true;
  } catch {
    return false;
  }
};

interface DeletedSnapshot {
  /** Удалённые задачи (первая — целевая): для «Вернуть» через restoreCoachTask. */
  removed: CoachTask[];
  /** Дети, чей `spawnedFrom` переподвесили при удалении одного вхождения. */
  reparented: Array<{
    id: string;
    /** Ожидаемая связь после удаления (undefined — ребёнок стал корнем). */
    expectedSpawnedFrom?: string;
    /** Куда вернуть ребёнка при отмене (id удалённой задачи). */
    originalSpawnedFrom: string;
    /** Правило повтора ребёнка на момент удаления — сменившееся не перепривязываем. */
    repeat: CoachRepeat;
    /** Отпечаток содержимого/updatedAt на момент удаления (без spawnedFrom). */
    fingerprint: string;
  }>;
  date: string;
  scope: 'single' | 'occurrence' | 'series';
}

interface CoachTaskDraft {
  title: string;
  note: string;
  date: string;
  time: string;
  durationMin: number | null;
  /** Текст поля «Своя длительность»: хранит и невалидный ввод для честной подсказки. */
  durationText: string;
  reminders: string[];
  priority: CoachTaskPriority;
  list: CoachTaskList;
  athleteId: string;
  repeat: CoachRepeat;
  repeatDays: number[];
  repeatInterval: number;
  tagsText: string;
}

const draftFromTask = (t: CoachTask): CoachTaskDraft => ({
  title: t.title,
  note: t.note,
  date: t.date,
  time: t.time ?? '',
  durationMin: t.durationMin ?? null,
  durationText: t.durationMin != null ? String(t.durationMin) : '',
  reminders: coachTaskReminders(t),
  priority: coachTaskPriority(t),
  list: coachTaskList(t),
  athleteId: t.athleteId ?? '',
  repeat: coachTaskRepeat(t),
  repeatDays: [...(t.repeatDays ?? [])],
  repeatInterval: t.repeatInterval ?? COACH_REPEAT_INTERVAL_DEFAULT,
  tagsText: coachTaskTags(t).join(', '),
});

const ls = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

const inputStyle: React.CSSProperties = {
  minHeight: 48,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  padding: '10px 12px',
  // 16px — порог iOS: меньший шрифт в поле включает авто-зум страницы.
  fontSize: 16,
  color: 'var(--text, #f8fafc)',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxSizing: 'border-box',
};

const cardStyle: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
  boxShadow: 'var(--ath-shadow-card)',
  padding: 14,
};

// Карточка задачи на весь экран APK: верхний/нижний отступ и maxHeight
// учитывают safe-area (как ProfileSearchOverlay), vh — каскадный фолбэк под dvh.
const PLANNER_SAFE_TOP = 'max(var(--app-safe-top, 0px), env(safe-area-inset-top, 0px), var(--tg-safe-top, 0px))';
const PLANNER_SAFE_BOTTOM =
  'max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px), var(--planner-safe-bottom-min, 8px))';
const PLANNER_DETAIL_CSS = `
  [data-planner="detail"] {
    max-height: calc(100vh - 24px - ${PLANNER_SAFE_TOP} - ${PLANNER_SAFE_BOTTOM});
    max-height: calc(100dvh - 24px - ${PLANNER_SAFE_TOP} - ${PLANNER_SAFE_BOTTOM});
  }
`;

const btn = (tone: 'primary' | 'ghost' | 'danger'): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 14px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  fontSize: 12.5,
  fontWeight: 800,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  border:
    tone === 'primary'
      ? '1px solid transparent'
      : `1px solid ${tone === 'danger' ? 'rgba(239,68,68,0.45)' : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
  color:
    tone === 'primary'
      ? 'var(--accent-contrast, #0a1f33)'
      : tone === 'danger'
        ? '#fca5a5'
        : 'var(--text-secondary, rgba(248,250,252,0.82))',
  background:
    tone === 'primary'
      ? 'var(--accent-gradient, linear-gradient(135deg, #60a5fa, #3b82f6))'
      : tone === 'danger'
        ? 'rgba(239,68,68,0.14)'
        : 'var(--surface-2, #181d26)',
});

const fmtHuman = (iso: string, locale: Locale = 'ru'): string => {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(localeTag(locale), { weekday: 'short', day: 'numeric', month: 'long' });
};

/** Локализованная подпись даты: RU — как fmtCoachDateLabel, EN — через formatProfileDate. */
const fmtDateLabel = (iso: string, todayIso: string, locale: Locale): string => {
  if (locale === 'ru') return fmtCoachDateLabel(iso, todayIso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const sameYear = iso.slice(0, 4) === todayIso.slice(0, 4);
  return formatProfileDate(
    iso,
    locale,
    sameYear
      ? { weekday: 'short', day: 'numeric', month: 'short' }
      : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
  );
};

const TASK_HM_RE = /^(\d{1,2}):(\d{2})$/;

interface TaskReminderHm {
  hour: number;
  minute: number;
  /** Нормализованное `HH:MM` — из него собирается ключ snooze. */
  hm: string;
}

/** Время напоминания задачи: явное `reminder`, иначе `time`; невалидное → null. */
export const taskReminderHm = (task: Pick<CoachTask, 'reminder' | 'time'>): TaskReminderHm | null => {
  for (const candidate of [task.reminder, task.time]) {
    const value = String(candidate ?? '').trim();
    const m = TASK_HM_RE.exec(value);
    if (!m) continue;
    const hour = Number(m[1]);
    const minute = Number(m[2]);
    if (hour > 23 || minute > 59) continue;
    return { hour, minute, hm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` };
  }
  return null;
};

export interface TaskTimeRange {
  /** «HH:MM–HH:MM»; если конец попадает на следующие сутки — с суффиксом « +1д». */
  text: string;
  crossesMidnight: boolean;
}

/**
 * Тайм-блок задачи: начало из валидного времени + длительность 5..720 мин.
 * Без валидного времени или длительности → null. Через полночь — «+1д».
 */
export const taskTimeRange = (
  time: string | null | undefined,
  durationMin: number | null | undefined,
  locale: Locale = 'ru',
): TaskTimeRange | null => {
  const start = normalizeCoachTime(time);
  const duration = normalizeCoachTaskDuration(durationMin);
  if (!start || !duration) return null;
  const [hh, mm] = start.split(':').map(Number);
  const total = hh * 60 + mm + duration;
  const crossesMidnight = total >= 24 * 60;
  const end = total % (24 * 60);
  const endHm = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  const nextDay = locale === 'en' ? ' +1d' : ' +1д';
  return { text: `${start}–${endHm}${crossesMidnight ? nextDay : ''}`, crossesMidnight };
};

const localTaskReminderMs = (date: string, hm: TaskReminderHm): number | null => {
  const d = parseLocalIsoDate(date);
  if (!d) return null;
  const ms = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hm.hour, hm.minute, 0, 0).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/**
 * Ближайшее локальное 09:00 (сегодня, если ещё не наступило, иначе завтра) — для «До утра».
 */
const nextMorningMs = (nowMs: number): number => {
  const now = new Date(nowMs);
  const morning = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  if (morning.getTime() <= now.getTime()) morning.setDate(morning.getDate() + 1);
  return morning.getTime();
};

/**
 * Прибавить N локальных календарных дней, сохраняя локальное HH:MM.
 * `+N * 24ч` на переходе на летнее/зимнее время сдвигает час — здесь `setDate`.
 */
export const addLocalDaysMs = (baseMs: number, days: number): number => {
  const d = new Date(baseMs);
  if (!Number.isFinite(d.getTime())) return baseMs;
  d.setDate(d.getDate() + days);
  return d.getTime();
};

/** Пресеты меню «Отложить напоминание» (порядок важен для тестов и клавиатуры). */
const SNOOZE_PRESETS: readonly { tag: string; label: string; next: (baseMs: number) => number }[] = [
  { tag: 'snooze-1h', label: '+1 час', next: (baseMs) => baseMs + 60 * 60 * 1000 },
  { tag: 'snooze-3h', label: '+3 часа', next: (baseMs) => baseMs + 3 * 60 * 60 * 1000 },
  { tag: 'snooze-1d', label: '+1 день', next: (baseMs) => addLocalDaysMs(baseMs, 1) },
  { tag: 'snooze-3d', label: '+3 дня', next: (baseMs) => addLocalDaysMs(baseMs, 3) },
];

/**
 * База для snooze задачи: ближайшее фактическое срабатывание — дата+время
 * (`reminder` или `time`), сдвинутое из тихих часов, если сырой момент ещё
 * впереди и попадает в них; но не раньше «сейчас». Так «+1 час» и «До утра»
 * всегда позже исходного напоминания, а прошедшее время считается от «сейчас».
 */
const taskReminderBaseMs = (
  task: Pick<CoachTask, 'date' | 'reminder' | 'time'>,
  hm: TaskReminderHm,
  nowMs: number,
): number => {
  const raw = localTaskReminderMs(task.date, hm);
  if (raw == null) return nowMs;
  const prefs = loadFeatureNotifyPrefs();
  // Прошедший raw не сдвигаем: shiftTimeOutOfQuietHours не должен «воскрешать»
  // вчерашний/прошедший срок переносом на будущие сутки.
  const effectiveRaw = raw > nowMs ? shiftTimeOutOfQuietHours(raw, prefs, nowMs) : raw;
  return Math.max(nowMs, effectiveRaw);
};

/** Задача активна, срок сегодня или раньше, и есть время для напоминания. */
const isTaskSnoozable = (task: Pick<CoachTask, 'date' | 'done' | 'reminder' | 'time'>, todayIso: string): boolean =>
  !task.done && isIsoDate(task.date) && task.date <= todayIso && taskReminderHm(task) !== null;

/** Все snooze-ключи задачи: канал задач планёра (`task:...`) и канал тренера (`coach:...`). */
const taskSnoozeKeysOf = (task: CoachTask): string[] => {
  const keys: string[] = [];
  const date = typeof task.date === 'string' ? task.date.slice(0, 10) : '';
  const hm = taskReminderHm(task);
  if (task.id && isIsoDate(date) && hm) keys.push(taskSnoozeKey(task.id, date, hm.hm));
  const coachKey = coachTaskReminderKey(task);
  if (coachKey) keys.push(coachSnoozeKey(coachKey));
  return keys;
};

/**
 * Снимает snooze-записи задач, которые больше не соответствуют ни одной
 * активной задаче: удаление, перенос/смена времени или напоминания,
 * переименование (ключ канала тренера), отметка «сделано».
 * Ключи, совпадающие с новой задачей (например, task-ключ после
 * переименования), остаются; чужие записи не трогаем.
 */
interface StaleSnoozeCleanupResult {
  /** false — хотя бы один устаревший ключ не удалось снять (квота/хранилище). */
  ok: boolean;
  cleared: boolean;
}

const clearStaleTaskSnoozes = (prev: CoachPlannerStore, next: CoachPlannerStore): StaleSnoozeCleanupResult => {
  if (prev === next) return { ok: true, cleared: false };
  const active = new Set<string>();
  for (const task of next.items) {
    if (task.done) continue;
    for (const key of taskSnoozeKeysOf(task)) active.add(key);
  }
  const stale = new Set<string>();
  for (const task of prev.items) {
    for (const key of taskSnoozeKeysOf(task)) {
      if (!active.has(key)) stale.add(key);
    }
  }
  if (stale.size === 0) return { ok: true, cleared: false };
  const storage = ls();
  if (!storage) return { ok: false, cleared: false };
  const stored = readNotifySnoozeRaw(storage);
  let cleared = false;
  let ok = true;
  for (const key of stale) {
    if (!(key in stored)) continue;
    if (clearNotifySnooze(key, storage)) cleared = true;
    else {
      ok = false;
      break;
    }
  }
  return { ok, cleared };
};

/**
 * Переносит правку пользователя (base → next) на свежее хранилище (current).
 * Нужно, когда виджет успел записать задачу в he_coach_planner без события
 * storage: добавления виджета сохраняются, чужие правки нетронутых задач не
 * затираются, а действие пользователя (включая удаление) остаётся в силе.
 */
const rebasePlannerChange = (
  base: CoachPlannerStore,
  next: CoachPlannerStore,
  current: CoachPlannerStore,
): CoachPlannerStore => {
  const baseById = new Map(base.items.map((t) => [t.id, t]));
  const currentById = new Map(current.items.map((t) => [t.id, t]));
  const out: CoachTask[] = [];
  const seen = new Set<string>();
  for (const task of next.items) {
    if (seen.has(task.id)) continue;
    const prev = baseById.get(task.id);
    const fresh = currentById.get(task.id);
    if (!prev) {
      out.push(task);
    } else if (JSON.stringify(prev) === JSON.stringify(task)) {
      // Пользователь эту задачу не менял — оставляем свежую версию из хранилища.
      if (fresh) out.push(fresh);
    } else {
      // Пользователь изменил задачу — его правка приоритетнее.
      out.push(task);
    }
    seen.add(task.id);
  }
  // Внешние добавления сохраняем; удалённые пользователем не воскрешаем.
  for (const task of current.items) {
    if (seen.has(task.id) || baseById.has(task.id)) continue;
    out.push(task);
    seen.add(task.id);
  }
  return { version: 1, items: out };
};

/**
 * Отпечаток содержимого ребёнка без `spawnedFrom` (его меняет само удаление).
 * Ключи сортируем: после перечитывания из JSON порядок полей может отличаться,
 * но правка (перенос/пин/заметка/подзадачи/название/updatedAt) меняет отпечаток.
 */
const deletedChildFingerprint = (task: CoachTask): string => {
  const copy: Record<string, unknown> = { ...(task as unknown as Record<string, unknown>) };
  delete copy.spawnedFrom;
  return JSON.stringify(
    Object.entries(copy)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
};

/**
 * Восстановить удалённый снимок (одно вхождение или серию):
 *  • при конфликте id (задача с тем же id уже появилась) / несовпадении
 *    восстановленной задачи — честный отказ без частичного применения;
 *  • переподвешенных детей возвращаем только если они всё ещё в серии
 *    (repeat не none и не менялся) и их `spawnedFrom` всё ещё равен
 *    ожидаемому после удаления — иначе отцепленное/чужое не трогаем;
 *  • restoreCoachTask уважает лимит/id; лимит и отказ записи (квота) оставляют
 *    снимок для повтора, конфликт — снимает его.
 */
const restoreDeletedSnapshot = (
  current: CoachPlannerStore,
  snapshot: DeletedSnapshot,
  locale: Locale = 'ru',
): { ok: true; store: CoachPlannerStore } | { ok: false; keepSnapshot: boolean; message: string } => {
  const currentById = new Map(current.items.map((t) => [t.id, t]));
  const conflicts = snapshot.removed.filter((task) => currentById.has(task.id));
  if (conflicts.length > 0) {
    return {
      ok: false,
      keepSnapshot: false,
      message: pick(
        locale,
        `Не удалось вернуть: задача «${conflicts[0].title}» с тем же id уже появилась в планёре.`,
        `Could not restore: a task “${conflicts[0].title}” with the same id already exists in the planner.`,
      ),
    };
  }
  if (current.items.length + snapshot.removed.length > COACH_PLANNER_MAX) {
    return {
      ok: false,
      keepSnapshot: true,
      message: pick(
        locale,
        `Не удалось вернуть: лимит ${COACH_PLANNER_MAX} задач — удалите старые и повторите.`,
        `Could not restore: limit of ${COACH_PLANNER_MAX} tasks — delete old ones and try again.`,
      ),
    };
  }
  const reattach = new Map<string, string>();
  for (const entry of snapshot.reparented) {
    const child = currentById.get(entry.id);
    if (!child) continue;
    if (coachTaskRepeat(child) === 'none' || coachTaskRepeat(child) !== entry.repeat) continue;
    const currentParent = child.spawnedFrom ?? undefined;
    if (currentParent !== entry.expectedSpawnedFrom) continue;
    // Любая правка ребёнка (перенос/пин/заметка/подзадачи/название) меняет
    // содержимое/updatedAt — такой ребёнок уже живёт своей жизнью, не трогаем.
    if (deletedChildFingerprint(child) !== entry.fingerprint) continue;
    reattach.set(entry.id, entry.originalSpawnedFrom);
  }
  let next: CoachPlannerStore = {
    version: 1,
    items: current.items.map((t) => {
      const originalParent = reattach.get(t.id);
      return originalParent ? { ...t, spawnedFrom: originalParent } : t;
    }),
  };
  for (const task of snapshot.removed) next = restoreCoachTask(next, task);
  for (const task of snapshot.removed) {
    const restored = next.items.find((t) => t.id === task.id);
    if (!restored || JSON.stringify(restored) !== JSON.stringify(task)) {
      return {
        ok: false,
        keepSnapshot: false,
        message: pick(
          locale,
          `Не удалось вернуть задачу «${task.title}»: конфликт id или данных.`,
          `Could not restore task “${task.title}”: id or data conflict.`,
        ),
      };
    }
  }
  return { ok: true, store: next };
};

export const ProfilePlannerTab: React.FC<{
  initialAthleteId?: string;
  initialTask?: { date: string; id: string } | null;
}> = ({ initialAthleteId, initialTask }) => {
  const locale = useLocale();
  const L = (ru: string, en?: string): string => Lx(locale, ru, en);
  // «Сегодня» обновляется таймером на ближайшую локальную полночь: приложение
  // может оставаться открытым через сутки, и дата входа не должна застывать.
  const [today, setToday] = useState<string>(() => localIsoDate());
  const todayRef = useRef(today);
  todayRef.current = today;
  const [athletes, setAthletes] = useState(() => readCoachState(ls()).athletes);
  const [store, setStore] = useState<CoachPlannerStore>(() => readCoachPlanner(ls()));
  /** Актуальный стор для refresh/apply: state внутри обработчика события может быть устаревшим. */
  const storeRef = useRef<CoachPlannerStore>(store);
  const [cursor, setCursor] = useState<{ year: number; month: number }>(() => {
    const d = new Date(`${today}T00:00:00`);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selected, setSelected] = useState<string>(today);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  // Начало 7-дневного окна вида «Неделя»: выбранная дата при входе в вид,
  // клик по дню внутри окна двигает выбранную дату, не сдвигая полосу.
  const [weekAnchor, setWeekAnchor] = useState<string>(today);
  const weekAnchorRef = useRef(weekAnchor);
  weekAnchorRef.current = weekAnchor;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  // Голосовой быстрый ввод задачи: распознанный текст дописывается в `title`,
  // а NLP-разбор (`quick`) сам превращает «завтра 18:30» в дату/время.
  const [voiceState, setVoiceState] = useState<'idle' | 'starting' | 'listening' | 'error'>('idle');
  const [voiceInterim, setVoiceInterim] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceSupported, setVoiceSupported] = useState(() => speechSupportSync().dictation !== 'none');
  const voiceSessionRef = useRef<DictationSession | null>(null);
  const voiceStartingRef = useRef(false);
  const [priority, setPriority] = useState<CoachTaskPriority>('none');
  const [repeat, setRepeat] = useState<CoachRepeat>('none');
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [repeatInterval, setRepeatInterval] = useState<number>(COACH_REPEAT_INTERVAL_DEFAULT);
  const [list, setList] = useState<CoachTaskList>('inbox');
  const [filterList, setFilterList] = useState<CoachTaskList | 'all'>('all');
  // Пользовательские списки/проекты (встроенные остаются всегда).
  const [userLists, setUserLists] = useState<CoachUserListStore>(() => readCoachUserLists(ls()));
  const [listsOpen, setListsOpen] = useState(false);
  const [listDraftName, setListDraftName] = useState('');
  const [listRenameId, setListRenameId] = useState<string | null>(null);
  const [listRenameName, setListRenameName] = useState('');
  const [listDeleteId, setListDeleteId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [listNotice, setListNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // TickTick-паритет: умные списки, теги, вид (список/канбан/матрица),
  // группировка и сортировка.
  const [smart, setSmart] = useState<CoachSmartListId>('all');
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [filterPriority, setFilterPriority] = useState<CoachTaskPriority | 'all'>('all');
  const [view, setView] = useState<PlannerView>('list');
  // «Повестка»: окно ближайших 7 или 30 дней; «Год» — heatmap календаря.
  const [agendaDays, setAgendaDays] = useState<7 | 30>(7);
  const [yearOpen, setYearOpen] = useState(false);
  // Шаблоны задач/рутины (хранятся отдельным ключом от задач).
  const [templates, setTemplates] = useState<CoachTaskTemplateStore>(() => readCoachTemplates(ls()));
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateRenameId, setTemplateRenameId] = useState<string | null>(null);
  const [templateRenameName, setTemplateRenameName] = useState('');
  const [templateDeleteId, setTemplateDeleteId] = useState<string | null>(null);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  // Массовые действия над задачами (режим выбора, без native checkbox).
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<string[]>([]);
  const [bulkConfirmDelete, setBulkConfirmDelete] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [lastBulkDeleted, setLastBulkDeleted] = useState<CoachTask[] | null>(null);
  const [groupBy, setGroupBy] = useState<CoachGroupBy>('none');
  const [sortBy, setSortBy] = useState<CoachSortBy>('smart');
  const [showDone, setShowDone] = useState(true);
  // Сохранённые фильтры (TickTick «Filters»).
  const [filters, setFilters] = useState<CoachFilterStore>(() => readCoachFilters(ls()));
  const [filterAthletes, setFilterAthletes] = useState<Record<string, string>>(() => readFilterAthletes(ls()));
  const [filterName, setFilterName] = useState('');
  // Карточка задачи: черновик правки и строка новой подзадачи.
  const [detailId, setDetailId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CoachTaskDraft | null>(null);
  // Область правки повторяющейся задачи: одно вхождение или вся серия.
  const [detailScope, setDetailScope] = useState<CoachTaskEditScope>('series');
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const detailDialogRef = useRef<HTMLDivElement | null>(null);
  const detailCloseRef = useRef<HTMLButtonElement | null>(null);
  const detailTriggerRef = useRef<HTMLElement | null>(null);
  /** После переноса/пропуска выбор дня сменился — фокус на выбранную ячейку, а не на строку. */
  const detailFocusSelectedRef = useRef(false);
  // Атлет, к которому пришли из карточки тренера; удалённая карточка — не подставляем.
  const [athleteId, setAthleteId] = useState<string>(() => {
    const initial = normalizeAthleteIdProp(initialAthleteId);
    if (!initial) return '';
    return athletes.some((a) => a.id === initial) ? initial : '';
  });
  // Фильтр списка задач по атлету: пришли из карточки — показываем его задачи.
  const [athleteFilter, setAthleteFilter] = useState<string>(() => {
    const initial = normalizeAthleteIdProp(initialAthleteId);
    if (!initial) return 'all';
    return athletes.some((a) => a.id === initial) ? initial : 'all';
  });
  const initialAthleteAppliedRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // Drag-and-drop задач: id перетаскиваемой и подсветка колонки-цели.
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverList, setDragOverList] = useState<string | null>(null);
  // Удаление сохранённого фильтра тоже подтверждается вторым кликом (без native confirm).
  const [confirmFilterDeleteId, setConfirmFilterDeleteId] = useState<string | null>(null);
  // Импорт задач: сначала читаем и проверяем файл, затем подтверждение.
  const [importPending, setImportPending] = useState<{
    items: CoachTask[];
    skipped: number;
    fileName: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [deleteNeedsScope, setDeleteNeedsScope] = useState(false);
  // Последняя удалённая задача/серия — для «Вернуть» (удаление подтверждается, но не безвозвратно).
  const [lastDeleted, setLastDeleted] = useState<DeletedSnapshot | null>(null);
  // Ошибку карточки показываем рядом с «Сохранить», а не только в быстром вводе внизу.
  const [detailError, setDetailError] = useState<string | null>(null);
  // Просроченных бывает много: карточка показывает 6, остальные — по явному нажатию.
  const [showAllOverdue, setShowAllOverdue] = useState(false);
  // Что подтягивать из приложения: выбор живёт отдельно от задач и не меняет
  // чужие дневники. Данные читаются заново при возврате вкладки/фокусе.
  const [sources, setSources] = useState<AgendaSourceId[]>(() => readAgendaSources(ls()));
  // Время авто-событий: поправка хранится отдельно и применяется при сборке.
  const [timeOverrides, setTimeOverrides] = useState<Record<string, string>>(() => readAgendaTimeOverrides(ls()));
  const [refreshTick, setRefreshTick] = useState(0);
  // Snooze напоминаний задач: открытое меню, честный статус действия и ссылки
  // на триггеры/меню (возврат фокуса и клавиатура).
  const [snoozeMenuFor, setSnoozeMenuFor] = useState<string | null>(null);
  const [snoozeNotice, setSnoozeNotice] = useState<string | null>(null);
  // Deep-link на задачу: честное сообщение, если задача не найдена, и ключ уже
  // обработанной цели — повторный рендер/закрытие карточки не открывают её заново.
  const [deeplinkNotice, setDeeplinkNotice] = useState<string | null>(null);
  const deeplinkAppliedKeyRef = useRef<string | null>(null);
  const deeplinkScrollTaskIdRef = useRef<string | null>(null);
  const snoozeTriggerRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const snoozeMenuRef = useRef<HTMLDivElement | null>(null);
  /** Клавиатурное открытие меню — после рендера перевести фокус на первый пункт. */
  const snoozeFocusFirstRef = useRef(false);
  /**
   * Активные отложенные напоминания: нужны меню, чтобы честно показать «Сбросить»,
   * и списку — чтобы у выполненной задачи с сохранённым snooze оставалась
   * возможность его снять. Перечитываем при открытии/закрытии меню, правке
   * планера и возврате фокуса.
   */
  const snoozeMap = useMemo<Record<string, number>>(() => readNotifySnooze(ls()), [snoozeMenuFor, refreshTick, store]);

  useEffect(() => {
    let alive = true;
    void speechSupport().then((next) => {
      if (alive) setVoiceSupported(next.dictation !== 'none');
    });
    return () => {
      alive = false;
      // Уход с вкладки/размонтирование не оставляет микрофон включённым.
      voiceSessionRef.current?.stop();
      voiceSessionRef.current = null;
    };
  }, []);

  useEffect(() => {
    // Фокус — другой модуль мог изменить план/дневник: перечитываем поправки
    // времени и данные разделов. Событие storage (другая вкладка) — ещё и
    // сами задачи с фильтрами, иначе вкладки расходятся.
    const bump = (reloadPlanner: boolean) => {
      if (reloadPlanner) {
        // Виджет пишет he_coach_planner в этом же окне и не шлёт storage —
        // перечитываем хранилище при возврате фокуса/видимости.
        setAthletes(readCoachState(ls()).athletes);
        const nextStore = readCoachPlanner(ls());
        if (JSON.stringify(nextStore) !== JSON.stringify(storeRef.current)) {
          const cleanup = clearStaleTaskSnoozes(storeRef.current, nextStore);
          if (!cleanup.ok) {
            setSnoozeNotice(STALE_SNOOZE_CLEANUP_FAIL);
            setError(STALE_SNOOZE_CLEANUP_FAIL);
            toastStore.error(
              pick(
                getLocale(),
                STALE_SNOOZE_CLEANUP_FAIL,
                LOCAL_EN[STALE_SNOOZE_CLEANUP_FAIL] ?? STALE_SNOOZE_CLEANUP_FAIL,
              ),
            );
          } else {
            setSnoozeNotice((prev) => (prev === STALE_SNOOZE_CLEANUP_FAIL ? null : prev));
          }
          storeRef.current = nextStore;
          setStore(nextStore);
          queueDueNotificationSync();
        }
        setFilters(readCoachFilters(ls()));
        setFilterAthletes(readFilterAthletes(ls()));
        setSources(readAgendaSources(ls()));
        setUserLists(readCoachUserLists(ls()));
        setTemplates(readCoachTemplates(ls()));
      }
      setTimeOverrides(readAgendaTimeOverrides(ls()));
      setRefreshTick((t) => t + 1);
    };
    const onFocus = () => bump(true);
    const onStorage = () => bump(true);
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') bump(true);
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Карточка/черновик могли прийти с другим initialAthleteId — синхронизируем
  // выбор, но фантомного (удалённого) атлета не подставляем. Повторное чтение
  // списка при фокусе не должно сбрасывать выбранного пользователем атлета.
  useEffect(() => {
    const target = normalizeAthleteIdProp(initialAthleteId);
    if (!target) return;
    if (initialAthleteAppliedRef.current === target) return;
    initialAthleteAppliedRef.current = target;
    const valid = athletes.some((a) => a.id === target);
    setAthleteId(valid ? target : '');
    if (valid) setAthleteFilter(target);
  }, [initialAthleteId, athletes]);

  // Полночь: пока экран открыт, «сегодня» и выбор, следовавший за ним,
  // переезжают на новый локальный день; таймер снимается при размонтировании.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
      const delay = Math.max(100, nextMidnight.getTime() - now.getTime() + 50);
      timer = setTimeout(() => {
        const prevToday = todayRef.current;
        const nextToday = localIsoDate();
        if (nextToday !== prevToday) {
          todayRef.current = nextToday;
          setToday(nextToday);
          if (selectedRef.current === prevToday) {
            selectedRef.current = nextToday;
            setSelected(nextToday);
            const d = parseLocalIsoDate(nextToday);
            if (d) setCursor({ year: d.getFullYear(), month: d.getMonth() });
          }
          if (weekAnchorRef.current === prevToday) {
            weekAnchorRef.current = nextToday;
            setWeekAnchor(nextToday);
          }
        }
        schedule();
      }, delay);
    };
    schedule();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  // «Точно?»/выбор области удаления не должны жить вечно: спустя время
  // подтверждение сбрасывается, иначе случайное нажатие ✕ гораздо позже
  // удалит задачу (или серию) без второго клика.
  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = setTimeout(() => {
      setConfirmDeleteId(null);
      setDeleteNeedsScope(false);
    }, 4000);
    return () => clearTimeout(timer);
  }, [confirmDeleteId]);

  // То же самое для подтверждения удаления сохранённого фильтра.
  useEffect(() => {
    if (!confirmFilterDeleteId) return;
    const timer = setTimeout(() => {
      setConfirmFilterDeleteId((current) => (current === confirmFilterDeleteId ? null : current));
    }, 4000);
    return () => clearTimeout(timer);
  }, [confirmFilterDeleteId]);

  // Esc и аппаратная «назад» (APK) закрывают верхний слой, а не экран.
  // Карточка задачи — модальный диалог, поэтому она закрывается первой.
  const closeTopLayer = () => {
    if (detailId) {
      closeDetails();
      return;
    }
    if (confirmDeleteId) {
      setConfirmDeleteId(null);
      setDeleteNeedsScope(false);
      return;
    }
    if (confirmFilterDeleteId) {
      setConfirmFilterDeleteId(null);
      return;
    }
    if (importPending) {
      setImportPending(null);
      return;
    }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Открытое меню snooze закрывает свой обработчик (с возвратом фокуса).
      if (snoozeMenuFor) return;
      closeTopLayer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDeleteId, confirmFilterDeleteId, detailId, importPending, snoozeMenuFor]);
  useAndroidBackHandler(!!confirmDeleteId || !!confirmFilterDeleteId || !!importPending || !!detailId, closeTopLayer);

  /* ── Snooze: компактное меню «Отложить напоминание» ───────────────── */
  useEffect(() => {
    if (!snoozeMenuFor) return;
    const id = snoozeMenuFor;
    if (snoozeFocusFirstRef.current) {
      snoozeFocusFirstRef.current = false;
      try {
        snoozeMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      } catch {
        /* focus is best-effort */
      }
    }
    const closeMenu = (returnFocus: boolean) => {
      setSnoozeMenuFor((cur) => (cur === id ? null : cur));
      if (returnFocus) snoozeTriggerRefs.current.get(id)?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (event.key === 'Tab') {
        // Tab закрывает меню и возвращает фокус на триггер, а не оставляет
        // открытый слой без фокуса.
        event.preventDefault();
        closeMenu(true);
        return;
      }
      const menu = snoozeMenuRef.current;
      if (!menu) return;
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
      if (items.length === 0) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const active = document.activeElement as HTMLElement | null;
        const idx = active ? items.indexOf(active as HTMLButtonElement) : -1;
        const next =
          event.key === 'ArrowDown'
            ? idx < 0
              ? 0
              : (idx + 1) % items.length
            : idx < 0
              ? items.length - 1
              : (idx - 1 + items.length) % items.length;
        items[next]?.focus();
        return;
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        (event.key === 'Home' ? items[0] : items[items.length - 1])?.focus();
        return;
      }
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        const active = document.activeElement as HTMLElement | null;
        if (active && menu.contains(active) && active.getAttribute('role') === 'menuitem') {
          event.preventDefault();
          active.click();
        }
      }
    };
    const onOutside = (event: Event) => {
      const target = event.target as Element | null;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('[data-planner="snooze"], [data-planner="snooze-menu"]')
      ) {
        return;
      }
      closeMenu(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('click', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('click', onOutside);
    };
  }, [snoozeMenuFor]);

  // Аппаратная «назад» (APK) закрывает меню snooze и возвращает фокус на кнопку.
  useAndroidBackHandler(!!snoozeMenuFor, () => {
    if (!snoozeMenuFor) return;
    const id = snoozeMenuFor;
    setSnoozeMenuFor((cur) => (cur === id ? null : cur));
    snoozeTriggerRefs.current.get(id)?.focus();
  });

  // Меню принадлежит списку: при смене фильтров/вида/сортировки или правке
  // задач оно закрывается, иначе висело бы над чужой строкой.
  useEffect(() => {
    setSnoozeMenuFor(null);
  }, [
    store,
    smart,
    filterList,
    filterPriority,
    filterTags,
    query,
    showDone,
    view,
    groupBy,
    sortBy,
    athleteFilter,
    selected,
    weekAnchor,
  ]);

  const weekdayLabels: readonly string[] = locale === 'en' ? WEEKDAY_EN : COACH_WEEKDAY_LABELS;
  const localizedPriority = (p: CoachTaskPriority): string => pick(locale, COACH_PRIORITY_LABELS[p], PRIORITY_EN[p]);
  const localizedRepeat = (r: CoachRepeat): string => pick(locale, COACH_REPEAT_LABELS[r], REPEAT_EN[r]);
  const localizedSmartLabel = (id: CoachSmartListId): string =>
    pick(locale, COACH_SMART_LISTS.find((s) => s.id === id)?.label ?? 'Все', SMART_EN[id].label);
  const localizedSmartHint = (id: CoachSmartListId): string =>
    pick(locale, COACH_SMART_LISTS.find((s) => s.id === id)?.hint ?? '', SMART_EN[id].hint);
  const localizedListLabel = (id: CoachTaskList): string => {
    const builtIn = (COACH_TASK_LISTS as readonly string[]).includes(id);
    if (builtIn) {
      return pick(
        locale,
        COACH_TASK_LIST_LABELS[id as keyof typeof COACH_TASK_LIST_LABELS],
        TASK_LIST_EN[id as keyof typeof TASK_LIST_EN],
      );
    }
    return coachTaskListLabel(id, userLists.items);
  };
  const localizedRepeatLabel = (t: CoachTask): string => {
    if (locale === 'ru') return coachRepeatLabel(t);
    const repeat = coachTaskRepeat(t);
    if (repeat === 'weekdays') {
      const days = coachTaskRepeatDays(t);
      if (days.length === 0) return REPEAT_EN.weekdays;
      return `Days: ${days.map((d) => WEEKDAY_EN[d] ?? COACH_WEEKDAY_LABELS[d]).join(', ')}`;
    }
    if (repeat === 'custom') {
      return `Every ${t.repeatInterval ?? COACH_REPEAT_INTERVAL_DEFAULT} days`;
    }
    return REPEAT_EN[repeat];
  };
  const localizedQuickHint = (hint: string): string => {
    if (locale === 'ru') return hint;
    if (hint === 'сегодня') return 'today';
    if (hint === 'завтра') return 'tomorrow';
    if (hint === 'заметка') return 'note';
    if (hint.startsWith('приоритет: ')) {
      const ruLabel = hint.slice('приоритет: '.length);
      const p = COACH_PRIORITIES.find((x) => COACH_PRIORITY_LABELS[x] === ruLabel);
      return `priority: ${p ? PRIORITY_EN[p] : ruLabel}`;
    }
    if (hint.startsWith('Дни: ')) {
      const rest = hint.slice('Дни: '.length);
      const mapped = rest.split(', ').map((d) => {
        const idx = (COACH_WEEKDAY_LABELS as readonly string[]).indexOf(d);
        return idx >= 0 ? WEEKDAY_EN[idx] : d;
      });
      return `Days: ${mapped.join(', ')}`;
    }
    const listId = (Object.keys(TASK_LIST_EN) as Array<keyof typeof TASK_LIST_EN>).find(
      (id) => COACH_TASK_LIST_LABELS[id] === hint,
    );
    if (listId) return TASK_LIST_EN[listId];
    const repeatId = (Object.keys(REPEAT_EN) as CoachRepeat[]).find((id) => COACH_REPEAT_LABELS[id] === hint);
    if (repeatId) return REPEAT_EN[repeatId];
    return hint;
  };
  const localizedGroupLabel = (group: { key: string; label: string }): string => {
    if (locale === 'ru') return group.label;
    if (groupBy === 'list') return localizedListLabel(group.key as CoachTaskList);
    if (groupBy === 'priority') return localizedPriority(group.key as CoachTaskPriority);
    if (groupBy === 'date') return fmtDateLabel(group.key, today, locale);
    if (groupBy === 'tag') return group.key === '__none__' ? L('Без тегов') : group.label;
    return group.label === 'Все' ? L('Все') : group.label;
  };
  const nameOf = (id: string | null): string =>
    id ? (athletes.find((a) => a.id === id)?.name ?? L('атлет удалён', 'athlete deleted')) : '';

  const apply = (next: CoachPlannerStore): boolean => {
    const storage = ls();
    const current = readCoachPlanner(storage);
    const base = storeRef.current;
    // Если хранилище изменилось в обход React (виджет/другая вкладка) — не
    // перезаписываем чужие добавления, а переносим на них правку пользователя.
    const merged = JSON.stringify(current) === JSON.stringify(base) ? next : rebasePlannerChange(base, next, current);
    if (!writeCoachPlannerChecked(storage, merged)) {
      setError(PLANNER_STORAGE_FAIL);
      return false;
    }
    // Старые snooze-ключи изменённых/удалённых/закрытых задач больше не
    // соответствуют расписанию — снимаем их до пересборки уведомлений.
    // Ошибку очистки не глотаем: иначе «сделано»/перенос выглядел бы успешным,
    // а старое напоминание осталось бы в хранилище.
    const cleanup = clearStaleTaskSnoozes(base, merged);
    storeRef.current = merged;
    setStore(merged);
    if (!cleanup.ok) {
      setError(STALE_SNOOZE_CLEANUP_FAIL);
      setSnoozeNotice(STALE_SNOOZE_CLEANUP_FAIL);
      toastStore.error(L(STALE_SNOOZE_CLEANUP_FAIL));
    } else {
      setError((prev) => (prev === PLANNER_STORAGE_FAIL || prev === STALE_SNOOZE_CLEANUP_FAIL ? null : prev));
      setSnoozeNotice((prev) => (prev === STALE_SNOOZE_CLEANUP_FAIL ? null : prev));
    }
    // Напоминания задач пересобираются после правки планера (отложенно:
    // серия быстрых изменений схлопывается в один пересчёт расписания).
    queueDueNotificationSync();
    return true;
  };

  /** Действие из карточки задачи: ошибка хранилища остаётся в карточке, а не прячется под ней. */
  const applyDetail = (next: CoachPlannerStore): boolean => {
    if (apply(next)) {
      setDetailError(null);
      return true;
    }
    setDetailError(PLANNER_STORAGE_FAIL);
    return false;
  };

  /** Экспорт задач: JSON для переноса/бэкапа, ICS для календаря. */
  const exportTasks = async (format: 'json' | 'ics') => {
    setError(null);
    try {
      const mod = await import('../../../core/apk-share');
      const filename = `planner-tasks-${localIsoDate()}.${format}`;
      const text = format === 'json' ? buildPlannerExportJson(store) : buildPlannerIcs(store);
      const mime = format === 'json' ? 'application/json;charset=utf-8' : 'text/calendar;charset=utf-8';
      const res = await mod.saveTextFileApk(filename, text, mime);
      if (res === 'failed') {
        toastStore.error(L('Не удалось сохранить файл задач — попробуйте ещё раз.'));
        return;
      }
      const shareLabel = shareOutcomeText(res, locale);
      toastStore.success(
        pick(
          locale,
          `Задачи экспортированы (${format.toUpperCase()}, ${store.items.length} шт.): ${shareLabel}`,
          `Tasks exported (${format.toUpperCase()}, ${store.items.length}): ${shareLabel}`,
        ),
      );
    } catch {
      toastStore.error(L('Не удалось сохранить файл задач — попробуйте ещё раз.'));
    }
  };

  /** Шаг 1 импорта: прочитать файл и показать подтверждение (ничего не пишем). */
  const readImportFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > PLANNER_IMPORT_MAX_BYTES) {
      setImportPending(null);
      toastStore.error(L('Файл задач больше 2 МБ — импорт отменён. Выберите файл до 2 МБ.'));
      return;
    }
    try {
      const text =
        typeof file.text === 'function'
          ? await file.text()
          : await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result ?? ''));
              reader.onerror = () => reject(reader.error);
              reader.readAsText(file);
            });
      const parsed = parsePlannerImport(text);
      if (!parsed.ok) {
        setImportPending(null);
        const versionPrefix = 'Неподдерживаемая версия файла задач: ';
        toastStore.error(
          locale === 'en'
            ? parsed.error.startsWith(versionPrefix)
              ? `Unsupported planner tasks file version: ${parsed.error.slice(versionPrefix.length)}`
              : (LOCAL_EN[parsed.error] ?? parsed.error)
            : parsed.error,
        );
        return;
      }
      setImportPending({
        items: parsed.items,
        skipped: parsed.skipped,
        fileName: file.name || pick(locale, 'файл', 'file'),
      });
      toastStore.info(
        pick(
          locale,
          `Файл задач прочитан: ${parsed.items.length}. Проверьте и подтвердите импорт — существующие задачи не заменяются.`,
          `Tasks file read: ${parsed.items.length}. Review and confirm the import — existing tasks are not replaced.`,
        ),
      );
    } catch {
      setImportPending(null);
      toastStore.error(L('Не удалось прочитать файл задач.'));
    }
  };

  /** Шаг 2 импорта: слияние с текущими задачами через честный писатель планёра. */
  const confirmImport = () => {
    if (!importPending) return;
    const merged = mergePlannerImport(store, importPending.items);
    // Предпросмотр не должен залипать с мёртвой кнопкой: если добавлять нечего
    // (всё уже есть или не влезло по лимиту) — закрываем его и говорим почему.
    if (merged.added === 0) {
      setImportPending(null);
      toastStore.warning(
        merged.dropped > 0
          ? pick(
              locale,
              `Лимит ${COACH_PLANNER_MAX} задач — новым задачам из файла нет места.`,
              `Limit of ${COACH_PLANNER_MAX} tasks — no room for new tasks from the file.`,
            )
          : L('Такие задачи уже есть в планёре — добавлять нечего.'),
      );
      return;
    }
    if (!apply(merged.store)) {
      // Ошибка хранилища (квота): предпросмотр остаётся с рабочей кнопкой —
      // можно освободить место и повторить; причина уже показана ошибкой и тостом.
      toastStore.error(L(PLANNER_STORAGE_FAIL));
      return;
    }
    const parts = [pick(locale, `Добавлено задач: ${merged.added}`, `Tasks added: ${merged.added}`)];
    if (merged.renamed > 0)
      parts.push(pick(locale, `с новыми id: ${merged.renamed}`, `with new ids: ${merged.renamed}`));
    if (merged.duplicates > 0)
      parts.push(pick(locale, `уже были: ${merged.duplicates}`, `already existed: ${merged.duplicates}`));
    if (merged.dropped > 0)
      parts.push(pick(locale, `не влезло по лимиту: ${merged.dropped}`, `dropped by limit: ${merged.dropped}`));
    if (importPending.skipped > 0)
      parts.push(
        pick(locale, `некорректных строк: ${importPending.skipped}`, `invalid rows: ${importPending.skipped}`),
      );
    setImportPending(null);
    setError(null);
    toastStore.success(pick(locale, `Импорт задач: ${parts.join(' · ')}.`, `Task import: ${parts.join(' · ')}.`));
  };

  const matchesAthleteFilter = (t: CoachTask): boolean => {
    if (athleteFilter === 'all') return true;
    if (athleteFilter === 'none') return !t.athleteId;
    return t.athleteId === athleteFilter;
  };

  const grid = useMemo(() => buildCoachMonthGrid(cursor.year, cursor.month, today), [cursor, today]);
  const counts = useMemo(() => {
    const flat = grid.flat().map((c) => c.iso);
    const from = flat[0] ?? selected;
    const to = flat[flat.length - 1] ?? selected;
    // Точки календаря подчиняются «скрыть сделанные» — иначе цифра врёт.
    return countTasksByDate(store, from, to, { includeDone: showDone });
  }, [grid, store, selected, showDone]);

  /**
   * Рабочая область: выбранный день, 7-дневная полоса вида «Неделя» или
   * умный список (TickTick smart list). Умный список заменяет день, пока его
   * не сбросят кликом по дате. Поиск в режиме «День» идёт по всем дням, а не
   * только по выбранной дате.
   */
  const globalSearch = smart === 'all' && query.trim().length > 0;
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftIsoDate(weekAnchor, i)), [weekAnchor]);
  const weekFrom = weekDays[0];
  const weekTo = weekDays[weekDays.length - 1];
  // Вид «Неделя» показывает 7 дней от выбранной даты (или сегодня), если не
  // выбран умный список/поиск — они сохраняют свою область.
  const weekScoped = view === 'week' && smart === 'all' && !globalSearch;
  // «Повестка» — просроченные и ближайшие 7/30 дней, тоже пока умный список не выбран.
  const agendaScoped = view === 'agenda' && smart === 'all' && !globalSearch;
  const agendaEnd = shiftIsoDate(today, agendaDays - 1);
  const scopeFrom =
    smart === 'all' && !globalSearch ? (weekScoped ? weekFrom : agendaScoped ? undefined : selected) : undefined;
  const scopeTo =
    smart === 'all' && !globalSearch ? (weekScoped ? weekTo : agendaScoped ? agendaEnd : selected) : undefined;
  // Один проход по области (умный список + день/неделя + атлет) со всеми
  // статусами: дальше фильтры применяются к уже готовому срезу, а не гоняют
  // хранилище отдельно на каждый счётчик при каждом нажатии клавиши.
  const scopeUnfilteredAll = useMemo(
    () =>
      filterCoachTasks(store, {
        smart: smart === 'all' ? undefined : smart,
        from: scopeFrom,
        to: scopeTo,
        includeDone: true,
        today,
      }).filter(matchesAthleteFilter),
    [store, smart, scopeFrom, scopeTo, today, athleteFilter],
  );

  /** Общий предикат активных фильтров (приоритет/теги/поиск; список — отдельно). */
  const activeFilterMatcher = useMemo(() => {
    const priorityFilter = filterPriority;
    const tagFilters = normalizeTags(filterTags).map((tag) => tag.toLowerCase());
    const needle = query.trim().slice(0, 200).toLowerCase();
    return (t: CoachTask): boolean => {
      if (priorityFilter !== 'all' && coachTaskPriority(t) !== priorityFilter) return false;
      if (tagFilters.length > 0) {
        const tags = coachTaskTags(t).map((tag) => tag.toLowerCase());
        if (!tagFilters.some((tag) => tags.includes(tag))) return false;
      }
      if (needle) {
        const hay = [
          t.title,
          t.note,
          coachTaskTags(t).join(' '),
          coachTaskSubtasks(t)
            .map((s) => s.title)
            .join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    };
  }, [filterPriority, filterTags, query]);

  /** Тот же предикат без поисковой строки — для дневного счётчика при глобальном поиске. */
  const activeFilterMatcherNoQuery = useMemo(() => {
    const priorityFilter = filterPriority;
    const tagFilters = normalizeTags(filterTags).map((tag) => tag.toLowerCase());
    return (t: CoachTask): boolean => {
      if (priorityFilter !== 'all' && coachTaskPriority(t) !== priorityFilter) return false;
      if (tagFilters.length > 0) {
        const tags = coachTaskTags(t).map((tag) => tag.toLowerCase());
        if (!tagFilters.some((tag) => tags.includes(tag))) return false;
      }
      return true;
    };
  }, [filterPriority, filterTags]);

  const scopeFilteredByAttrs = useMemo(() => {
    // «Сделано» и список done показывают сделанные независимо от «скрыть сделанные».
    const includeDone = smart === 'done' ? true : showDone;
    return includeDone
      ? scopeUnfilteredAll.filter(activeFilterMatcher)
      : scopeUnfilteredAll.filter((t) => !t.done && activeFilterMatcher(t));
  }, [scopeUnfilteredAll, activeFilterMatcher, smart, showDone]);

  const scopeTasks = useMemo(() => {
    const base =
      filterList === 'all' ? scopeFilteredByAttrs : scopeFilteredByAttrs.filter((t) => coachTaskList(t) === filterList);
    return sortBy === 'smart' ? base : sortCoachTasksBy(base, sortBy);
  }, [scopeFilteredByAttrs, filterList, sortBy]);

  // Глобальный поиск рисует первые SEARCH_RENDER_CAP результатов; остальные
  // доступны через уточнение запроса — честное число «показано N из M».
  const searchCapped = globalSearch && scopeTasks.length > SEARCH_RENDER_CAP;
  const renderedTasks = useMemo(
    () => (searchCapped ? scopeTasks.slice(0, SEARCH_RENDER_CAP) : scopeTasks),
    [searchCapped, scopeTasks],
  );

  const listChipCounts = useMemo(() => {
    // Счётчик списка — по текущей области (день/неделя/умный список, а при
    // поиске по всем дням — по всей выдаче), иначе цифра на чипе не совпадает
    // с тем, что видно после нажатия. Текущий фильтр списка не учитываем —
    // иначе остальные чипы показывали бы 0 и переключить список было бы нельзя.
    const out: Record<string, number> = { all: scopeFilteredByAttrs.length };
    for (const t of scopeFilteredByAttrs) {
      const id = coachTaskList(t);
      out[id] = (out[id] ?? 0) + 1;
    }
    return out;
  }, [scopeFilteredByAttrs]);

  // Прогресс не должен зависеть от «скрыть сделанные»: иначе две закрытые
  // задачи дают «0/5 сделано». Считаем по тем же фильтрам, но со всеми.
  const scopeProgress = useMemo(() => {
    const all = scopeUnfilteredAll
      .filter(activeFilterMatcher)
      .filter((t) => filterList === 'all' || coachTaskList(t) === filterList);
    return { done: all.filter((t) => t.done).length, total: all.length };
  }, [scopeUnfilteredAll, activeFilterMatcher, filterList]);

  // Сколько задач в этой области прячет именно фильтр (а не «сделано»):
  // пустой экран не должен притворяться «на этот день задач нет».
  const unfilteredTotal = scopeUnfilteredAll.length;

  const filtersActive =
    filterList !== 'all' ||
    filterPriority !== 'all' ||
    filterTags.length > 0 ||
    query.trim().length > 0 ||
    athleteFilter !== 'all';
  const hiddenByFilters = filtersActive ? Math.max(0, unfilteredTotal - scopeProgress.total) : 0;
  // Тег-чип должен быть кликабельным не в пустоту: считаем теги только по
  // текущей области (остальные фильтры не учитываем, иначе чипы исчезали бы
  // во время поиска и было бы нечем расширить выборку).
  const allTags = useMemo(() => {
    const includeDone = smart === 'done' ? true : showDone;
    const base = includeDone ? scopeUnfilteredAll : scopeUnfilteredAll.filter((t) => !t.done);
    return collectCoachTags({ version: 1, items: base }, { includeDone: true });
  }, [scopeUnfilteredAll, smart, showDone]);
  // Активный тег может исчезнуть из видимого дня — тогда его чип с нулём
  // всё равно показываем, иначе фильтр «залипает» без кнопки сброса.
  const tagChips = useMemo(() => {
    const rows = [...allTags];
    for (const tag of filterTags) {
      if (!rows.some((r) => r.tag.toLowerCase() === tag.toLowerCase())) rows.push({ tag, count: 0 });
    }
    return rows;
  }, [allTags, filterTags]);
  // Базовые наборы умных списков считаются один раз на смену данных/дня, а не
  // заново на каждое нажатие клавиши в поиске: фильтры применяются к готовым rows.
  const smartBaseRows = useMemo(
    () =>
      Object.fromEntries(
        COACH_SMART_LISTS.map((s) => {
          const dayChip = s.id === 'all';
          const rows = filterCoachTasks(store, {
            smart: dayChip ? undefined : s.id,
            from: dayChip ? selected : undefined,
            to: dayChip ? selected : undefined,
            includeDone: s.id === 'done' || showDone,
            today,
          }).filter(matchesAthleteFilter);
          return [s.id, rows];
        }),
      ) as Record<CoachSmartListId, CoachTask[]>,
    [store, today, selected, showDone, athleteFilter],
  );
  const smartCounts = useMemo(
    () =>
      Object.fromEntries(
        COACH_SMART_LISTS.map((s) => {
          const dayChip = s.id === 'all';
          // «Все» в этом планёре — выбранный день; при глобальном поиске он
          // остаётся дневным счётчиком и не выдаёт себя за выдачу по всем дням.
          const matcher = dayChip && globalSearch ? activeFilterMatcherNoQuery : activeFilterMatcher;
          // Активные фильтры списка/приоритета/тегов/атлета сохраняются при
          // переключении умного списка — значит и цифра на чипе обязана их учитывать.
          const rows = smartBaseRows[s.id].filter(
            (t) => (filterList === 'all' || coachTaskList(t) === filterList) && matcher(t),
          );
          return [s.id, rows.length];
        }),
      ) as Record<CoachSmartListId, number>,
    [smartBaseRows, globalSearch, filterList, activeFilterMatcher, activeFilterMatcherNoQuery],
  );
  /**
   * Задачи под активными фильтрами (без умного списка/дня) — для статистики и
   * блока «Просрочено»: иначе они врут о числах, пока список отфильтрован.
   */
  const filteredAllStore = useMemo<CoachPlannerStore>(() => {
    if (
      filterList === 'all' &&
      filterPriority === 'all' &&
      filterTags.length === 0 &&
      !query.trim() &&
      athleteFilter === 'all'
    ) {
      return store;
    }
    return {
      version: 1,
      items: store.items.filter(
        (t) =>
          matchesAthleteFilter(t) &&
          activeFilterMatcher(t) &&
          (filterList === 'all' || coachTaskList(t) === filterList),
      ),
    };
  }, [store, filterList, filterPriority, filterTags, query, athleteFilter, activeFilterMatcher]);
  const stats = useMemo(() => coachPlannerStats(filteredAllStore, today), [filteredAllStore, today]);
  const overdue = useMemo(() => overdueCoachTasks(filteredAllStore, today), [filteredAllStore, today]);
  const importPreview = useMemo(
    () => (importPending ? mergePlannerImport(store, importPending.items) : null),
    [importPending, store],
  );
  // Быстрый ввод: разбор не меняет форму, пока пользователь не нажмёт «+ Задача».
  // Если служебные слова съели весь заголовок («Через день»), считаем строку
  // обычным названием: задача не должна пропадать из-за разбора.
  const quick = useMemo(() => {
    const parsed = parseCoachQuickAdd(title, today);
    if (parsed.title || !title.trim()) return parsed;
    return {
      ...parsed,
      title: title.trim(),
      date: null,
      time: null,
      tags: [],
      priority: null,
      list: null,
      repeat: null,
      repeatDays: null,
      note: '',
      matched: [],
    };
  }, [title, today]);
  const quickHints = useMemo(() => (title.trim() ? coachQuickAddHints(quick, today) : []), [quick, title, today]);
  const scopeLabel = globalSearch
    ? L('Поиск по всем дням')
    : smart === 'all'
      ? view === 'week'
        ? pick(
            locale,
            `Неделя · ${fmtCoachDateLabel(weekFrom, today)} — ${fmtCoachDateLabel(weekTo, today)}`,
            `Week · ${fmtDateLabel(weekFrom, today, locale)} — ${fmtDateLabel(weekTo, today, locale)}`,
          )
        : view === 'agenda'
          ? pick(
              locale,
              `Повестка · ${agendaDays} дн. (просроченные и ближайшие)`,
              `Agenda · ${agendaDays} days (overdue and upcoming)`,
            )
          : fmtHuman(selected, locale)
      : localizedSmartLabel(smart);
  const detailTask = detailId ? (store.items.find((t) => t.id === detailId) ?? null) : null;
  // Границы ручного порядка: на первом/последнем месте кнопка честно выключается,
  // а не делает вид, что что-то сдвинула.
  const detailDayList = detailTask ? tasksForDate(store, detailTask.date) : [];
  const detailIndex = detailTask ? detailDayList.findIndex((t) => t.id === detailTask.id) : -1;
  const canMoveUp = detailIndex > 0;
  const canMoveDown = detailIndex >= 0 && detailIndex < detailDayList.length - 1;

  const detailOccurrenceRepeatSwitch = Boolean(
    detailTask &&
    draft &&
    detailScope === 'occurrence' &&
    coachTaskRepeat(detailTask) !== 'none' &&
    draft.repeat !== 'none' &&
    draft.repeat !== coachTaskRepeat(detailTask),
  );
  // Карточка задачи — доступный модальный диалог: фокус переезжает внутрь,
  // Tab не выходит за пределы карточки, фон не скроллится, а при закрытии
  // фокус возвращается на кнопку «Открыть задачу».
  const detailOpen = Boolean(detailTask && draft);
  useEffect(() => {
    if (!detailOpen) return;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    const focusTarget = detailCloseRef.current ?? detailDialogRef.current;
    try {
      focusTarget?.focus?.();
    } catch {
      /* focus is best-effort */
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const root = detailDialogRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]'),
      ).filter((el) => {
        if (el.hasAttribute('disabled') || el.tabIndex < 0) return false;
        if (el.getAttribute('aria-hidden') === 'true') return false;
        return !(el instanceof HTMLInputElement && el.type === 'hidden');
      });
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      // Фокус на самом контейнере диалога (tabIndex=-1, напр. после клика по
      // подложке) считаем «вне списка»: Tab уйдёт на первый, Shift+Tab — на последний.
      if (!active || active === root || !root.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (typeof document !== 'undefined') document.body.style.overflow = prevOverflow;
      const preferSelected = detailFocusSelectedRef.current;
      detailFocusSelectedRef.current = false;
      const trigger = detailTriggerRef.current;
      // Строка задачи могла исчезнуть из списка (перенос на другой день/пропуск
      // вхождения) — тогда фокус уходит на выбранный день, а не в body.
      const selectedCell =
        rootRef.current?.querySelector<HTMLElement>('[data-planner="cell"][data-selected="true"]') ?? null;
      const titleInput = rootRef.current?.querySelector<HTMLElement>('[data-planner="title"]') ?? null;
      const target =
        preferSelected || !trigger || !trigger.isConnected
          ? (selectedCell ?? titleInput ?? (trigger && trigger.isConnected ? trigger : null))
          : trigger;
      try {
        target?.focus?.();
      } catch {
        /* focus is best-effort */
      }
    };
  }, [detailOpen]);

  // Авто-события из других разделов. Только чтение: планёр их не отмечает и
  // не копирует в задачи. Диапазон — вся видимая сетка, чтобы точки в
  // календаре были честными и для соседних месяцев; в виде «Неделя» — ещё и
  // 7-дневная полоса от weekAnchor.
  const agenda = useMemo(() => {
    const flat = grid.flat();
    const first = flat[0]?.iso ?? selected;
    const last = flat[flat.length - 1]?.iso ?? selected;
    // Диапазон сетки + выбранный день: при листании месяца выбранный день
    // может оказаться вне сетки, и его события не должны пропадать.
    let from = first < selected ? first : selected;
    let to = last > selected ? last : selected;
    if (view === 'week') {
      const weekLast = shiftIsoDate(weekAnchor, 6);
      if (weekAnchor < from) from = weekAnchor;
      if (weekLast > to) to = weekLast;
    }
    // Сетка/выбранный день + ближайшие 7 дней (полоса «Ближайшие 7 дней»),
    // чтобы счётчики полосы не врали при листании другого месяца.
    const next7Last = shiftIsoDate(today, 6);
    if (today < from) from = today;
    if (next7Last > to) to = next7Last;
    if (view === 'agenda') {
      // Повестка тянет авто-события из ближайшего окна 7/30 дней.
      const agendaLast = shiftIsoDate(today, agendaDays - 1);
      if (today < from) from = today;
      if (agendaLast > to) to = agendaLast;
    }
    return collectAgenda(ls(), { from, to, today, sources, locale });
    // refreshTick — осознанная зависимость: другие модули пишут в свои ключи,
    // поэтому перечитываем при возврате на вкладку, а не по таймеру.
  }, [grid, today, sources, refreshTick, selected, view, weekAnchor, agendaDays, locale]);
  const agendaCounts = useMemo(() => countAgendaByDate(agenda), [agenda]);
  const agendaInGrid = useMemo(() => {
    const flat = grid.flat();
    const first = flat[0]?.iso ?? selected;
    const last = flat[flat.length - 1]?.iso ?? selected;
    return agenda.filter((ev) => ev.date >= first && ev.date <= last);
  }, [agenda, grid, selected]);
  const dayAgenda = useMemo(() => agenda.filter((ev) => ev.date === selected), [agenda, selected]);
  // Вид «Неделя»: 7 дней от weekAnchor с задачами (по текущим фильтрам,
  // поиску, сортировке и атлету) и авто-событиями. В умном списке/поиске
  // задачи могут быть вне окна — добавляем их даты, чтобы ничего не пропало.
  const weekGroups = useMemo(() => {
    const dates = [...weekDays];
    if (!weekScoped) {
      for (const t of renderedTasks) if (!dates.includes(t.date)) dates.push(t.date);
      dates.sort();
    }
    return dates.map((date) => ({
      date,
      tasks: renderedTasks.filter((t) => t.date === date),
      auto: agenda.filter((ev) => ev.date === date),
    }));
  }, [weekDays, weekScoped, renderedTasks, agenda]);
  // Счётчики источников — по видимой сетке; в виде «Неделя» — по событиям,
  // реально показанным в 7-дневной полосе (включая дни за пределами сетки).
  const sourceCounts = useMemo(() => {
    if (view === 'week') {
      const dates = new Set(weekGroups.map((group) => group.date));
      return countAgendaBySource(agenda.filter((ev) => dates.has(ev.date)));
    }
    if (view === 'agenda') {
      const end = shiftIsoDate(today, agendaDays - 1);
      return countAgendaBySource(agenda.filter((ev) => ev.date >= today && ev.date <= end));
    }
    return countAgendaBySource(agendaInGrid);
  }, [view, agenda, agendaInGrid, weekGroups, agendaDays, today]);

  // «Год»: heatmap по задачам с учётом фильтров и «Показать сделанные».
  const yearHeatmap = useMemo(
    () => (yearOpen ? buildCoachYearHeatmap(filteredAllStore, cursor.year, { includeDone: showDone }) : null),
    [yearOpen, filteredAllStore, cursor.year, showDone],
  );
  // Полоса ближайших 7 дней в месячном виде: задачи + авто-события.
  const next7Days = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftIsoDate(today, i)), [today]);
  const next7Counts = useMemo(
    () => countTasksByDate(store, next7Days[0], next7Days[6], { includeDone: showDone }),
    [store, next7Days, showDone],
  );
  // Группы «Повестки»: задачи по датам (с просроченными) + авто-события.
  const agendaGroups = useMemo(() => {
    if (agendaScoped) {
      const groups = buildCoachAgenda(
        { version: 1, items: scopeTasks },
        { today, days: agendaDays, includeDone: true, includeOverdue: true },
      );
      const map = new Map<string, { date: string; overdue: boolean; tasks: CoachTask[]; auto: typeof agenda }>();
      for (const g of groups) map.set(g.date, { date: g.date, overdue: g.overdue, tasks: g.items, auto: [] });
      for (const ev of agenda) {
        if (ev.date < today || ev.date > agendaEnd) continue;
        const row: { date: string; overdue: boolean; tasks: CoachTask[]; auto: typeof agenda } = map.get(ev.date) ?? {
          date: ev.date,
          overdue: false,
          tasks: [],
          auto: [],
        };
        row.auto.push(ev);
        map.set(ev.date, row);
      }
      return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
    }
    // Умный список/поиск: группируем именно видимую выдачу по датам.
    const map = new Map<string, CoachTask[]>();
    for (const t of scopeTasks) {
      const row = map.get(t.date);
      if (row) row.push(t);
      else map.set(t.date, [t]);
    }
    return [...map.keys()]
      .sort((a, b) => a.localeCompare(b))
      .map((date) => ({
        date,
        overdue: date < today,
        tasks: map.get(date) ?? [],
        auto: agenda.filter((ev) => ev.date === date),
      }));
  }, [agendaScoped, scopeTasks, today, agendaDays, agenda, agendaEnd]);

  const showStorageFail = () => {
    setError(PLANNER_STORAGE_FAIL);
    toastStore.error(L(PLANNER_STORAGE_FAIL));
  };

  // Валидные выбранные id (задача могла исчезнуть из стора после синка/удаления).
  const bulkValidIds = useMemo(
    () => bulkSelected.filter((id) => store.items.some((t) => t.id === id)),
    [bulkSelected, store],
  );

  const toggleBulkMode = () => {
    setBulkMode((prev) => !prev);
    setBulkSelected([]);
    setBulkConfirmDelete(false);
    setBulkNotice(null);
  };

  const toggleBulkSelect = (id: string) => {
    setBulkConfirmDelete(false);
    setBulkSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllVisible = () => {
    setBulkConfirmDelete(false);
    const visibleIds = renderedTasks.map((t) => t.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => bulkValidIds.includes(id));
    setBulkSelected(allSelected ? [] : visibleIds);
  };

  const bulkMarkDone = () => {
    const ids = bulkValidIds.filter((id) => {
      const task = store.items.find((t) => t.id === id);
      return Boolean(task && !task.done);
    });
    if (ids.length === 0) return;
    const res = bulkCompleteCoachTasks(store, ids, { today });
    if (res.changed === 0) return;
    if (!apply(res.store)) return;
    setBulkSelected([]);
    setBulkConfirmDelete(false);
    setBulkMode(false);
    setError(null);
    setBulkNotice(pick(locale, `Отмечено выполненными: ${res.changed}`, `Marked done: ${res.changed}`));
  };

  const bulkDeleteSelected = () => {
    if (!bulkConfirmDelete) {
      setBulkConfirmDelete(true);
      return;
    }
    const targets = store.items.filter((t) => bulkValidIds.includes(t.id));
    if (targets.length === 0) return;
    const next = bulkRemoveCoachTasks(
      store,
      targets.map((t) => t.id),
      'occurrence',
    );
    if (next === store) return;
    if (!apply(next)) return;
    const removedIds = new Set(targets.map((t) => t.id));
    if (detailId && removedIds.has(detailId)) {
      setDetailId(null);
      setDraft(null);
    }
    setBulkSelected([]);
    setBulkConfirmDelete(false);
    setBulkMode(false);
    setLastDeleted(null);
    setLastBulkDeleted(targets);
    setError(null);
    setBulkNotice(pick(locale, `Удалено задач: ${targets.length}`, `Tasks deleted: ${targets.length}`));
  };

  const undoBulkDelete = () => {
    if (!lastBulkDeleted || lastBulkDeleted.length === 0) return;
    let next = store;
    let restored = 0;
    for (const task of lastBulkDeleted) {
      const attempt = restoreCoachTask(next, task);
      if (attempt !== next) {
        next = attempt;
        restored += 1;
      }
    }
    if (restored === 0) {
      setLastBulkDeleted(null);
      return;
    }
    if (!apply(next)) return;
    setLastBulkDeleted(null);
    setError(null);
    setBulkNotice(pick(locale, `Возвращено задач: ${restored}`, `Tasks restored: ${restored}`));
  };

  /** Ручной перенос всех просроченных (из видимого списка) на сегодня/завтра. */
  const rescueOverdue = (to?: string) => {
    const ids = overdue.map((t) => t.id);
    if (ids.length === 0) return;
    const target = to ?? today;
    const res = rescueOverdueCoachTasks(store, { today, to: target, ids });
    if (res.changed === 0) return;
    if (!apply(res.store)) return;
    setError(null);
    setShowAllOverdue(false);
    if (isIsoDate(target)) selectIso(target);
    setBulkNotice(
      pick(
        locale,
        `Просроченные перенесены: ${res.changed} → ${fmtHuman(target, locale)}`,
        `Overdue moved: ${res.changed} → ${fmtHuman(target, locale)}`,
      ),
    );
  };

  /* ── Шаблоны задач/рутины ── */

  const persistTemplates = (next: CoachTaskTemplateStore): boolean => {
    if (!writeCoachTemplatesChecked(ls(), next)) {
      showStorageFail();
      return false;
    }
    setTemplates(next);
    return true;
  };

  const templateErrorText = (error: 'name' | 'title' | 'duplicate' | 'limit' | 'not_found'): string => {
    switch (error) {
      case 'name':
        return L(
          'Название шаблона пустое — напишите, как его узнать.',
          'Template name is empty — write a name to recognize it.',
        );
      case 'title':
        return L(
          'В шаблоне нет названия задачи — заполните заголовок.',
          'The template has no task title — fill in the title.',
        );
      case 'duplicate':
        return L(
          'Шаблон с таким названием уже есть — выберите другое.',
          'A template with this name already exists — pick another.',
        );
      case 'limit':
        return pick(
          locale,
          `Достигнут лимит шаблонов (${COACH_TEMPLATES_MAX}) — удалите старый.`,
          `Template limit reached (${COACH_TEMPLATES_MAX}) — remove an old one.`,
        );
      default:
        return L('Шаблон не найден — возможно, уже удалён.', 'Template not found — it may have been deleted.');
    }
  };

  const startTemplateRename = (tpl: CoachTaskTemplate) => {
    setTemplateRenameId(tpl.id);
    setTemplateRenameName(tpl.name);
    setTemplateDeleteId(null);
    setTemplateNotice(null);
  };

  const saveTemplateRename = () => {
    if (!templateRenameId) return;
    const res = renameCoachTemplate(templates, templateRenameId, templateRenameName);
    if (!res.ok) {
      setTemplateNotice(templateErrorText(res.error ?? 'name'));
      return;
    }
    if (!persistTemplates(res.store)) return;
    setTemplateRenameId(null);
    setTemplateRenameName('');
    setTemplateNotice(
      pick(
        locale,
        `Шаблон переименован: «${res.template?.name ?? ''}».`,
        `Template renamed: “${res.template?.name ?? ''}”.`,
      ),
    );
  };

  const askRemoveTemplate = (id: string) => {
    if (templateDeleteId === id) {
      const res = removeCoachTemplate(templates, id);
      if (!res.ok) {
        setTemplateDeleteId(null);
        setTemplateNotice(templateErrorText(res.error ?? 'not_found'));
        return;
      }
      if (!persistTemplates(res.store)) return;
      setTemplateDeleteId(null);
      if (templateRenameId === id) setTemplateRenameId(null);
      setTemplateNotice(
        pick(
          locale,
          `Шаблон удалён: «${res.template?.name ?? ''}».`,
          `Template deleted: “${res.template?.name ?? ''}”.`,
        ),
      );
      return;
    }
    setTemplateDeleteId(id);
    setTemplateRenameId(null);
    setTemplateNotice(null);
  };

  const saveQuickAsTemplate = () => {
    const taskTitle = (quick.title || title.trim()).slice(0, COACH_TASK_TITLE_MAX);
    const name = templateName.trim().slice(0, COACH_TEMPLATE_NAME_MAX) || taskTitle.slice(0, COACH_TEMPLATE_NAME_MAX);
    if (!taskTitle) {
      setTemplateNotice(templateErrorText('title'));
      return;
    }
    const useRepeat = quick.repeat ?? repeat;
    const res = addCoachTemplate(templates, {
      name,
      title: taskTitle,
      time: quick.time ?? (time || null),
      priority: quick.priority ?? priority,
      repeat: useRepeat,
      repeatDays:
        useRepeat === 'weekdays'
          ? quick.repeat === 'weekdays' && quick.repeatDays && quick.repeatDays.length > 0
            ? quick.repeatDays
            : repeatDays
          : [],
      repeatInterval: useRepeat === 'custom' ? (quick.repeatInterval ?? repeatInterval) : undefined,
      list: quick.list ?? list,
      tags: quick.tags,
      note: quick.note,
    });
    if (!res.ok) {
      setTemplateNotice(templateErrorText(res.error ?? 'title'));
      return;
    }
    if (!persistTemplates(res.store)) return;
    setTemplateName('');
    setTemplatesOpen(true);
    setTemplateNotice(
      pick(
        locale,
        `Шаблон сохранён: «${res.template?.name ?? name}».`,
        `Template saved: “${res.template?.name ?? name}”.`,
      ),
    );
  };

  const saveDraftAsTemplate = () => {
    if (!detailTask || !draft) return;
    const draftTitle = draft.title.trim().slice(0, COACH_TASK_TITLE_MAX);
    if (!draftTitle) {
      setDetailError(
        L(
          'Название задачи пустое — напишите, что нужно сделать.',
          'Task title is empty — write what needs to be done.',
        ),
      );
      return;
    }
    const draftTime = normalizeCoachTime(draft.time);
    const reminderVals = draft.reminders.map((hm) => normalizeCoachTime(hm)).filter((hm): hm is string => Boolean(hm));
    const res = addCoachTemplate(templates, {
      name: draftTitle.slice(0, COACH_TEMPLATE_NAME_MAX),
      title: draftTitle,
      time: draftTime,
      durationMin: draftTime ? draft.durationMin : null,
      priority: draft.priority,
      repeat: draft.repeat,
      repeatDays: draft.repeat === 'weekdays' ? draft.repeatDays : [],
      repeatInterval: draft.repeat === 'custom' ? draft.repeatInterval : undefined,
      list: draft.list,
      tags: normalizeTags(draft.tagsText.split(/[,;\n]+/)),
      subtasks: coachTaskSubtasks(detailTask).map((s) => ({ ...s, done: false })),
      pinned: detailTask.pinned === true,
      note: draft.note,
      reminders: reminderVals,
      location: detailTask.location ?? null,
      timeZone: detailTask.timeZone ?? null,
    });
    if (!res.ok) {
      const message = templateErrorText(res.error ?? 'title');
      setDetailError(message);
      setTemplateNotice(message);
      return;
    }
    if (!writeCoachTemplatesChecked(ls(), res.store)) {
      showStorageFail();
      setDetailError(PLANNER_STORAGE_FAIL);
      return;
    }
    setTemplates(res.store);
    setDetailError(null);
    setTemplateNotice(
      pick(
        locale,
        `Задача сохранена в шаблоны: «${res.template?.name ?? draftTitle}».`,
        `Task saved to templates: “${res.template?.name ?? draftTitle}”.`,
      ),
    );
    toastStore.success(
      pick(
        locale,
        `Шаблон сохранён: «${res.template?.name ?? draftTitle}»`,
        `Template saved: “${res.template?.name ?? draftTitle}”`,
      ),
    );
  };

  const applyTemplate = (tpl: CoachTaskTemplate, dateIso: string) => {
    const res = applyCoachTemplate(store, templates, tpl.id, { date: dateIso, today });
    if (res.error === 'not_found') {
      setTemplateNotice(templateErrorText('not_found'));
      return;
    }
    if (res.error === 'date') {
      setTemplateNotice(
        L('Некорректная дата — выберите день в календаре.', 'Invalid date — pick a day in the calendar.'),
      );
      return;
    }
    if (res.error === 'limit') {
      setError(
        pick(
          locale,
          `Лимит ${COACH_PLANNER_MAX} задач. Удалите старые — планёр не стирает их сам.`,
          `Limit of ${COACH_PLANNER_MAX} tasks. Delete old ones — the planner does not remove them automatically.`,
        ),
      );
      return;
    }
    if (!res.task || !apply(res.store)) return;
    setError(null);
    if (dateIso !== selected) selectIso(dateIso);
    setTemplateNotice(
      pick(
        locale,
        `Шаблон «${tpl.name}» применён на ${fmtHuman(dateIso, locale)}.`,
        `Template “${tpl.name}” applied to ${fmtHuman(dateIso, locale)}.`,
      ),
    );
    toastStore.success(
      pick(locale, `Задача из шаблона: «${res.task.title}»`, `Task from template: “${res.task.title}”`),
    );
  };

  const toggleSource = (id: AgendaSourceId) => {
    const next = sources.includes(id) ? sources.filter((s) => s !== id) : [...sources, id];
    const res = writeAgendaSourcesChecked(ls(), next);
    if (!res.ok) {
      // Квота/приватный режим: чипы не должны врать, что выбор сохранён.
      showStorageFail();
      return;
    }
    setSources(res.enabled);
    setError((prev) => (prev === PLANNER_STORAGE_FAIL ? null : prev));
  };

  const enableAllSources = () => {
    const res = writeAgendaSourcesChecked(
      ls(),
      AGENDA_SOURCES.map((s) => s.id),
    );
    if (!res.ok) {
      showStorageFail();
      return;
    }
    setSources(res.enabled);
    setError((prev) => (prev === PLANNER_STORAGE_FAIL ? null : prev));
  };

  /** Выбор повтора: для «дни недели» сразу подставляем день задачи. */
  const changeRepeat = (value: CoachRepeat) => {
    setRepeat(value);
    if (value === 'weekdays' && repeatDays.length === 0) setRepeatDays([coachWeekdayIndex(selected)]);
  };

  const toggleRepeatDay = (day: number) => {
    setRepeatDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  /** Поправить время авто-события (пусто — вернуть время источника). */
  const setAutoTime = (eventId: string, value: string) => {
    const clean = String(value ?? '').trim();
    // Формат проверяем до писателя: «25:99» — ошибка ввода, а не квота хранилища.
    if (clean && !AGENDA_HM_RE.test(clean)) {
      setError(AGENDA_TIME_FORMAT_FAIL);
      toastStore.error(L(AGENDA_TIME_FORMAT_FAIL));
      return;
    }
    const res = writeAgendaTimeOverrideChecked(ls(), eventId, clean || null);
    if (!res.ok) {
      showStorageFail();
      return;
    }
    setTimeOverrides(res.times);
    setError((prev) => (prev === PLANNER_STORAGE_FAIL || prev === AGENDA_TIME_FORMAT_FAIL ? null : prev));
    setRefreshTick((t) => t + 1);
  };

  // Куда уйдёт задача из быстрого ввода — поле и сама задача говорят одно и то же.
  const quickTargetDate =
    smart === 'today' || smart === 'next7' ? today : smart === 'tomorrow' ? shiftIsoDate(today, 1) : selected;

  const toggleQuickVoice = () => {
    setVoiceError(null);
    if (voiceSessionRef.current) {
      voiceSessionRef.current.stop();
      voiceSessionRef.current = null;
      setVoiceState('idle');
      setVoiceInterim('');
      return;
    }
    if (voiceStartingRef.current) return;
    if (!voiceSupported) {
      setVoiceState('error');
      setVoiceError(
        L(
          'Голосовой ввод здесь недоступен: распознавание речи не подключено — нет системного движка и поддержки в браузере. Напишите задачу текстом.',
        ),
      );
      return;
    }
    voiceStartingRef.current = true;
    setVoiceState('starting');
    let settled = false;
    const watchdog = setTimeout(() => {
      if (settled) return;
      settled = true;
      voiceStartingRef.current = false;
      setVoiceState('error');
      setVoiceError(
        L(
          'Распознавание не запустилось за 30 секунд: микрофон не подтвердил запуск. Проверьте разрешение и нажмите ещё раз.',
        ),
      );
    }, QUICK_VOICE_START_TIMEOUT_MS);

    void (async () => {
      let reported = false;
      const session = await startDictation({
        lang: localeTag(locale),
        locale,
        onText: (text, final) => {
          if (!final) {
            setVoiceInterim(text);
            return;
          }
          setVoiceInterim('');
          setTitle((prev) => {
            const base = prev.trimEnd();
            return (base ? `${base} ${text}` : text).slice(0, COACH_TASK_TITLE_MAX);
          });
        },
        onError: (message) => {
          reported = true;
          setVoiceState('error');
          setVoiceError(message);
        },
        onEnd: () => {
          voiceSessionRef.current = null;
          setVoiceInterim('');
          setVoiceState('idle');
        },
      });
      clearTimeout(watchdog);
      voiceStartingRef.current = false;
      if (settled) {
        session?.stop();
        return;
      }
      settled = true;
      if (!session) {
        if (!reported) {
          setVoiceState('error');
          setVoiceError(
            L(
              'Голосовой ввод здесь недоступен: распознавание речи не подключено — нет системного движка и поддержки в браузере. Напишите задачу текстом.',
            ),
          );
        }
        return;
      }
      voiceSessionRef.current = session;
      setVoiceState('listening');
    })();
  };

  const allListIds: CoachTaskList[] = [...COACH_TASK_LISTS, ...userLists.items.map((l) => l.id)];
  const listLabel = (id: CoachTaskList): string => localizedListLabel(id);
  const listOptions = allListIds.map((id) => ({ value: id, label: listLabel(id) }));

  const LIST_ERROR_TEXT: Record<string, string> = {
    name: pick(
      locale,
      `Название списка пустое или длиннее ${COACH_LIST_NAME_MAX} символов.`,
      `List name is empty or longer than ${COACH_LIST_NAME_MAX} characters.`,
    ),
    duplicate: pick(
      locale,
      'Список с таким названием уже есть (или совпадает со встроенным).',
      'A list with this name already exists (or matches a built-in one).',
    ),
    limit: pick(
      locale,
      `Достигнут лимит ${COACH_USER_LISTS_MAX} своих списков — удалите лишний.`,
      `Limit of ${COACH_USER_LISTS_MAX} custom lists reached — delete one.`,
    ),
    not_found: pick(locale, 'Список не найден — обновите страницу.', 'List not found — refresh the page.'),
    quota: pick(
      locale,
      'Не удалось сохранить список — проверьте свободное место.',
      'Could not save the list — check available space.',
    ),
  };

  const persistUserLists = (nextStore: CoachUserListStore): boolean => {
    const st = ls();
    if (!st || !writeCoachUserListsChecked(st, nextStore)) {
      setListError(LIST_ERROR_TEXT.quota);
      return false;
    }
    setUserLists(readCoachUserLists(st));
    return true;
  };

  const createUserList = () => {
    setListNotice(null);
    setListError(null);
    const res = addCoachUserList(userLists, { name: listDraftName });
    if (!res.ok || !res.list) {
      setListError(LIST_ERROR_TEXT[res.error ?? 'name'] ?? LIST_ERROR_TEXT.name);
      return;
    }
    if (!persistUserLists(res.store)) return;
    setListDraftName('');
    setListNotice(
      pick(
        locale,
        `Список «${res.list.name}» создан — выбирайте его в фильтре, карточке и быстром вводе.`,
        `List “${res.list.name}” created — pick it in the filter, task card and quick add.`,
      ),
    );
  };

  const startRenameUserList = (l: CoachUserList) => {
    setListRenameId(l.id);
    setListRenameName(l.name);
    setListError(null);
    setListNotice(null);
    setListDeleteId(null);
  };

  const commitRenameUserList = () => {
    if (!listRenameId) return;
    setListError(null);
    const res = renameCoachUserList(userLists, listRenameId, listRenameName);
    if (!res.ok || !res.list) {
      setListError(LIST_ERROR_TEXT[res.error ?? 'name'] ?? LIST_ERROR_TEXT.name);
      return;
    }
    if (!persistUserLists(res.store)) return;
    setListNotice(pick(locale, `Список переименован в «${res.list.name}».`, `List renamed to “${res.list.name}”.`));
    setListRenameId(null);
    setListRenameName('');
  };

  const deleteUserList = (id: string) => {
    setListError(null);
    setListNotice(null);
    const listName = userLists.items.find((l) => l.id === id)?.name ?? pick(locale, 'Список', 'List');
    // Сначала возвращаем задачи списка во «Входящие» (checked-запись планёра),
    // затем удаляем сам список. При сбое реестра откатываем планёр.
    const plannerNext = clearCoachTaskList(store, id);
    if (plannerNext !== store) {
      if (!apply(plannerNext)) {
        setListError(LIST_ERROR_TEXT.quota);
        return;
      }
    }
    const res = removeCoachUserList(userLists, id);
    if (!res.ok) {
      if (plannerNext !== store) apply(store);
      setListError(LIST_ERROR_TEXT[res.error ?? 'not_found'] ?? LIST_ERROR_TEXT.not_found);
      return;
    }
    if (!persistUserLists(res.store)) {
      if (plannerNext !== store) apply(store);
      return;
    }
    if (filterList === id) setFilterList('all');
    if (list === id) setList('inbox');
    setDraft((d) => (d && d.list === id ? { ...d, list: 'inbox' } : d));
    setListDeleteId(null);
    setListNotice(
      pick(
        locale,
        `Список «${listName}» удалён, его задачи перенесены во «Входящие».`,
        `List “${listName}” deleted, its tasks moved to “Inbox”.`,
      ),
    );
  };

  const add = () => {
    if (voiceSessionRef.current) {
      voiceSessionRef.current.stop();
      voiceSessionRef.current = null;
      setVoiceState('idle');
      setVoiceInterim('');
    }
    // Быстрый ввод: «завтра 18:30 #здоровье !высокий @работа» разбирается здесь.
    // Распознанное в строке важнее полей формы; форма — запасной вариант.
    const parsed = quick;
    const useRepeat = parsed.repeat ?? repeat;
    // В умном списке новая задача попадает в его диапазон, а не в случайно
    // выбранный ранее день календаря.
    const targetDate = parsed.date ?? quickTargetDate;
    const nextList = parsed.list ?? list;
    const nextPriority = parsed.priority ?? priority;
    const nextTags = parsed.tags;
    const nextAthleteId = athleteId || null;
    const res = addCoachTask(store, {
      title: parsed.title,
      date: targetDate,
      time: parsed.time || time || null,
      athleteId: nextAthleteId,
      priority: nextPriority,
      repeat: useRepeat,
      repeatDays:
        useRepeat === 'weekdays'
          ? parsed.repeat === 'weekdays' && parsed.repeatDays && parsed.repeatDays.length > 0
            ? parsed.repeatDays
            : repeatDays
          : undefined,
      repeatInterval: useRepeat === 'custom' ? (parsed.repeatInterval ?? repeatInterval) : undefined,
      list: nextList,
      tags: nextTags,
      note: parsed.note,
    });
    if (res.error === 'title') {
      setError(
        L(
          'Название задачи пустое — напишите, что нужно сделать.',
          'Task title is empty — write what needs to be done.',
        ),
      );
      return;
    }
    if (res.error === 'date') {
      setError(L('Некорректная дата — выберите день в календаре.', 'Invalid date — pick a day in the calendar.'));
      return;
    }
    if (res.error === 'limit') {
      setError(
        pick(
          locale,
          `Лимит ${COACH_PLANNER_MAX} задач. Удалите старые — планёр не стирает их сам.`,
          `Limit of ${COACH_PLANNER_MAX} tasks. Delete old ones — the planner does not remove them automatically.`,
        ),
      );
      return;
    }
    if (!apply(res.store)) return;
    setTitle('');
    setTime('');
    setError(null);
    // Задача не должна «исчезнуть» из-за текущего вида: умный список, который
    // её не покажет (другая дата/список), уступает место её дню.
    const smartHides =
      (smart === 'today' && targetDate !== today) ||
      (smart === 'tomorrow' && targetDate !== shiftIsoDate(today, 1)) ||
      (smart === 'next7' && (targetDate < today || targetDate > shiftIsoDate(today, 6))) ||
      (smart === 'inbox' && nextList !== 'inbox') ||
      smart === 'overdue' ||
      smart === 'done';
    if (smartHides) selectIso(targetDate);
    // Распознанную дату показываем сразу — задача не должна «исчезнуть».
    else if (smart === 'all' && targetDate !== selected) selectIso(targetDate);
    // И активные фильтры другого списка/приоритета/поиска тоже не должны её прятать.
    if (filterList !== 'all' && filterList !== nextList) setFilterList('all');
    if (filterPriority !== 'all' && filterPriority !== nextPriority) setFilterPriority('all');
    if (athleteFilter !== 'all') {
      const visible = athleteFilter === 'none' ? !nextAthleteId : nextAthleteId === athleteFilter;
      if (!visible) setAthleteFilter('all');
    }
    if (query.trim()) {
      const needle = query.trim().toLowerCase();
      const hay = [parsed.title, parsed.note, nextTags.join(' ')].join(' ').toLowerCase();
      if (!hay.includes(needle)) setQuery('');
    }
    if (filterTags.length > 0) {
      const added = nextTags.map((x) => x.toLowerCase());
      const visible = filterTags.some((tag) => added.includes(tag.toLowerCase()));
      if (!visible) setFilterTags([]);
    }
    // Следующая задача не должна молча унаследовать повтор/приоритет/список
    // предыдущей; атлет возвращается к контексту карточки, если он задан.
    setPriority('none');
    setList('inbox');
    setRepeat('none');
    setRepeatDays([]);
    setRepeatInterval(COACH_REPEAT_INTERVAL_DEFAULT);
    const initial = normalizeAthleteIdProp(initialAthleteId);
    setAthleteId(initial && athletes.some((a) => a.id === initial) ? initial : '');
  };

  const deleteTaskWithScope = (id: string, scope: DeletedSnapshot['scope']) => {
    const target = store.items.find((t) => t.id === id) ?? null;
    if (!target) {
      setConfirmDeleteId(null);
      setDeleteNeedsScope(false);
      return;
    }
    const next =
      scope === 'series'
        ? removeCoachTaskWithScope(store, id, 'series')
        : scope === 'occurrence'
          ? removeCoachTaskWithScope(store, id, 'occurrence')
          : removeCoachTask(store, id);
    if (next === store) {
      setConfirmDeleteId(null);
      setDeleteNeedsScope(false);
      return;
    }
    const removedIds =
      scope === 'series' ? new Set<string>([id, ...coachTaskSeriesIds(store, id)]) : new Set<string>([id]);
    const removed = [target, ...store.items.filter((t) => t.id !== id && removedIds.has(t.id))];
    // Удаление одного вхождения переподвешивает его прямых детей — запоминаем,
    // куда именно (ожидаемая связь после удаления) и куда вернуть при отмене;
    // сменившийся/отцепленный ребёнок при отмене останется как есть.
    const expectedParent = target.spawnedFrom;
    const reparented =
      scope === 'occurrence'
        ? store.items
            .filter((t) => t.spawnedFrom === id)
            .map((t) => ({
              id: t.id,
              expectedSpawnedFrom: expectedParent,
              originalSpawnedFrom: id,
              repeat: coachTaskRepeat(t),
              fingerprint: deletedChildFingerprint(t),
            }))
        : [];
    if (!apply(next)) return;
    setLastDeleted({ removed, reparented, date: target.date, scope });
    setConfirmDeleteId(null);
    setDeleteNeedsScope(false);
  };

  const askDelete = (id: string) => {
    if (confirmDeleteId === id) {
      // Для серии повторный клик по ✕ отменяет выбор, а не удаляет наугад.
      if (deleteNeedsScope) {
        setConfirmDeleteId(null);
        setDeleteNeedsScope(false);
        return;
      }
      deleteTaskWithScope(id, 'single');
      return;
    }
    setDeleteNeedsScope(coachTaskSeriesIds(store, id).length > 1);
    setConfirmDeleteId(id);
  };

  /** Отмена последнего удаления: задача/вхождения серии возвращаются как были. */
  const undoDelete = () => {
    if (!lastDeleted) return;
    const snapshot = lastDeleted;
    const outcome = restoreDeletedSnapshot(store, snapshot, locale);
    if (!outcome.ok) {
      // Конфликт id снимает снимок (повторять бессмысленно), лимит — оставляет
      // для повтора после освобождения места.
      if (!outcome.keepSnapshot) setLastDeleted(null);
      setError(outcome.message);
      toastStore.error(outcome.message);
      return;
    }
    if (!apply(outcome.store)) {
      // Квота/отказ записи: снимок остаётся, можно повторить после освобождения места.
      return;
    }
    setLastDeleted(null);
    setError(null);
    // Задачу вернули в её день: показываем его, иначе «Вернуть» выглядит как no-op.
    selectIso(snapshot.date);
  };

  const goMonth = (delta: number) => {
    const next = shiftCoachMonth(cursor.year, cursor.month, delta);
    setCursor(next);
    // Выбор переезжает в видимый месяц тем же числом, прижатым к длине
    // целевого месяца: в сетке всегда есть выбранная ячейка, а список идёт за ней.
    const original = parseLocalIsoDate(selected);
    const day = original ? original.getDate() : 1;
    const daysInMonth = new Date(next.year, next.month + 1, 0).getDate();
    const iso = localIsoDate(new Date(next.year, next.month, Math.min(day, daysInMonth)));
    setSelected(iso);
    selectedRef.current = iso;
    setConfirmDeleteId(null);
    setConfirmFilterDeleteId(null);
    if (view === 'week') {
      setWeekAnchor(iso);
      weekAnchorRef.current = iso;
    }
  };

  const jumpToday = () => {
    const d = new Date(`${today}T00:00:00`);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
    setSelected(today);
    setWeekAnchor(today);
    setSmart('all');
    setConfirmDeleteId(null);
    setConfirmFilterDeleteId(null);
  };

  const selectIso = (iso: string) => {
    setSelected(iso);
    setSmart('all');
    setConfirmDeleteId(null);
    setConfirmFilterDeleteId(null);
    const d = new Date(`${iso}T00:00:00`);
    if (!Number.isNaN(d.getTime())) setCursor({ year: d.getFullYear(), month: d.getMonth() });
    // В виде «Неделя» клик по дате внутри полосы только выбирает день;
    // дата вне окна переякоривает неделю на себя.
    if (view === 'week' && (iso < weekAnchor || iso > shiftIsoDate(weekAnchor, 6))) setWeekAnchor(iso);
  };

  const selectSmart = (id: CoachSmartListId) => {
    setSmart(id);
    setConfirmDeleteId(null);
    setConfirmFilterDeleteId(null);
    if (id === 'done') setShowDone(true);
  };

  const toggleTag = (tag: string) => {
    setFilterTags((prev) =>
      prev.some((t) => t.toLowerCase() === tag.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...prev, tag],
    );
  };

  /** Применить сохранённый фильтр: те же состояния, что и у чипов. */
  const applySavedFilter = (id: string) => {
    const filter = filters.items.find((f) => f.id === id);
    if (!filter) return;
    setConfirmFilterDeleteId(null);
    setSmart(filter.smart);
    setFilterList(filter.list);
    setFilterPriority(filter.priority);
    setFilterTags([...filter.tags]);
    setQuery(filter.query);
    setShowDone(filter.includeDone);
    // Атлет из сохранённого фильтра; старые фильтры без поля — «Все атлеты».
    setAthleteFilter(filterAthletes[id] ?? 'all');
    // Старые фильтры вид не запоминали — в этом случае оставляем текущий.
    if (filter.view) setView(filter.view);
    if (filter.groupBy) setGroupBy(filter.groupBy);
    if (filter.sortBy) setSortBy(filter.sortBy);
  };

  /** Сбросить фильтры, не трогая выбранный день и умный список. */
  const resetFilters = () => {
    setConfirmFilterDeleteId(null);
    setFilterList('all');
    setFilterPriority('all');
    setFilterTags([]);
    setQuery('');
    setAthleteFilter('all');
  };

  /** Сохранённый фильтр подсвечиваем, только если экран действительно совпадает. */
  const isSavedFilterActive = (f: CoachSavedFilter) =>
    smart === f.smart &&
    filterList === f.list &&
    filterPriority === f.priority &&
    showDone === f.includeDone &&
    query.trim() === f.query.trim() &&
    filterTags.length === f.tags.length &&
    filterTags.every((t) => f.tags.some((x) => x.toLowerCase() === t.toLowerCase())) &&
    athleteFilter === (filterAthletes[f.id] ?? 'all') &&
    (f.view === undefined || view === f.view) &&
    (f.groupBy === undefined || groupBy === f.groupBy) &&
    (f.sortBy === undefined || sortBy === f.sortBy);

  const saveFilter = () => {
    const res = addCoachFilter(filters, {
      name: filterName,
      smart,
      list: filterList,
      priority: filterPriority,
      tags: filterTags,
      query,
      includeDone: showDone,
      // Вид «Неделя»/«Повестка» — обзорные и не сохраняются: старые клиенты
      // планёра знают только list/kanban/matrix, поэтому при сохранении из них
      // поле view не пишем (фильтр применится в текущем виде).
      view: view === 'week' || view === 'agenda' ? undefined : (view as CoachPlannerView),
      groupBy,
      sortBy,
    });
    if (res.error === 'name') {
      setError(L('Название фильтра пустое — напишите, как его узнать.'));
      return;
    }
    if (res.error === 'limit') {
      setError(L('Слишком много фильтров — удалите один из старых.'));
      return;
    }
    const storage = ls();
    // Сначала пишем фильтры с подтверждением; при квоте состояние не меняем.
    if (!writeCoachFiltersChecked(storage, res.store)) {
      showStorageFail();
      return;
    }
    if (res.filter) {
      const nextAthletes = { ...filterAthletes, [res.filter.id]: athleteFilter };
      if (!writeFilterAthletes(storage, nextAthletes)) {
        // Откат уже записанного фильтра, чтобы хранилище и экран не разошлись.
        writeCoachFiltersChecked(storage, filters);
        showStorageFail();
        return;
      }
      setFilterAthletes(nextAthletes);
    }
    setFilters(res.store);
    setFilterName('');
    setError(null);
    setConfirmFilterDeleteId(null);
  };

  const deleteFilter = (id: string) => {
    const storage = ls();
    const nextFilters = removeCoachFilter(filters, id);
    if (!writeCoachFiltersChecked(storage, nextFilters)) {
      setConfirmFilterDeleteId(null);
      showStorageFail();
      return;
    }
    if (id in filterAthletes) {
      const rest = { ...filterAthletes };
      delete rest[id];
      if (!writeFilterAthletes(storage, rest)) {
        writeCoachFiltersChecked(storage, filters);
        setConfirmFilterDeleteId(null);
        showStorageFail();
        return;
      }
      setFilterAthletes(rest);
    }
    setFilters(nextFilters);
    setConfirmFilterDeleteId(null);
    setError((prev) => (prev === PLANNER_STORAGE_FAIL ? null : prev));
  };

  /** Удаление сохранённого фильтра — два шага (как «Точно?» у задач), без native confirm. */
  const askDeleteFilter = (id: string) => {
    if (confirmFilterDeleteId === id) {
      deleteFilter(id);
      return;
    }
    setConfirmFilterDeleteId(id);
  };

  /** Ручной порядок: поднять/опустить задачу в своём дне (аналог drag). */
  const moveInDay = (t: CoachTask, direction: -1 | 1) => {
    const list = tasksForDate(store, t.date);
    const index = list.findIndex((x) => x.id === t.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= list.length) return;
    const next =
      direction === -1
        ? reorderCoachTasks(store, t.id, list[index - 1].id)
        : reorderCoachTasks(store, t.id, list[index + 2] ? list[index + 2].id : null);
    if (!applyDetail(next)) return;
    // Иначе при сортировке «по названию» нажатие выглядело бы как «ничего не произошло».
    setSortBy('manual');
  };

  /** Открыть карточку задачи без переключения «открыта/закрыта» (для deep-link). */
  const showTaskDetails = (t: CoachTask, trigger?: HTMLElement | null) => {
    setConfirmDeleteId(null);
    detailTriggerRef.current = trigger ?? null;
    detailFocusSelectedRef.current = false;
    setDetailScope('series');
    setDetailId(t.id);
    setDraft(draftFromTask(t));
    setSubtaskDraft('');
    setDetailError(null);
  };

  const openDetails = (t: CoachTask, trigger?: HTMLElement | null) => {
    setConfirmDeleteId(null);
    if (detailId === t.id) {
      closeDetails();
      return;
    }
    showTaskDetails(t, trigger);
  };

  const closeDetails = () => {
    setDetailId(null);
    setDraft(null);
    setSubtaskDraft('');
    setDetailError(null);
    setDetailScope('series');
  };

  // Deep-link на задачу (`initialTask`): один раз на цель выбираем её день,
  // показываем в виде «День», снимаем только те фильтры, что её прячут,
  // и открываем карточку. Закрытие/правки пользователя не открывают её заново.
  useEffect(() => {
    if (!initialTask) {
      deeplinkAppliedKeyRef.current = null;
      return;
    }
    const id = typeof initialTask.id === 'string' ? initialTask.id.trim() : '';
    const date = typeof initialTask.date === 'string' ? initialTask.date.trim() : '';
    const targetKey = `${date}:${id}`;
    if (deeplinkAppliedKeyRef.current === targetKey) return;
    deeplinkAppliedKeyRef.current = targetKey;
    const task = id ? storeRef.current.items.find((t) => t.id === id) : undefined;
    if (!task) {
      deeplinkScrollTaskIdRef.current = null;
      setDeeplinkNotice(TASK_DEEPLINK_NOT_FOUND);
      return;
    }
    setDeeplinkNotice(null);
    selectIso(task.date);
    if (filterList !== 'all' && coachTaskList(task) !== filterList) setFilterList('all');
    if (filterPriority !== 'all' && coachTaskPriority(task) !== filterPriority) setFilterPriority('all');
    if (filterTags.length > 0) {
      const taskTags = coachTaskTags(task).map((tag) => tag.toLowerCase());
      const visible = filterTags.some((tag) => taskTags.includes(tag.toLowerCase()));
      if (!visible) setFilterTags([]);
    }
    if (athleteFilter !== 'all') {
      const visible = athleteFilter === 'none' ? !task.athleteId : task.athleteId === athleteFilter;
      if (!visible) setAthleteFilter('all');
    }
    if (query.trim()) {
      const needle = query.trim().slice(0, 200).toLowerCase();
      const hay = [
        task.title,
        task.note,
        coachTaskTags(task).join(' '),
        coachTaskSubtasks(task)
          .map((s) => s.title)
          .join(' '),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(needle)) setQuery('');
    }
    if (task.done && !showDone) setShowDone(true);
    deeplinkScrollTaskIdRef.current = task.id;
    showTaskDetails(task, null);
  }, [initialTask, store]);

  // Прокрутка к строке задачи, открытой по deep-link: после рендера её дня и
  // фильтров; в jsdom/старых WebView без scrollIntoView — просто пропускаем.
  useEffect(() => {
    if (!detailId) return;
    const targetId = deeplinkScrollTaskIdRef.current;
    if (!targetId || targetId !== detailId) return;
    const rows = rootRef.current?.querySelectorAll<HTMLElement>('[data-planner="item"][data-task-id]') ?? [];
    const row = Array.from(rows).find((el) => el.getAttribute('data-task-id') === targetId);
    if (!row) return;
    deeplinkScrollTaskIdRef.current = null;
    try {
      if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch {
      /* scroll is best-effort */
    }
  }, [
    detailId,
    selected,
    smart,
    view,
    showDone,
    filterList,
    filterPriority,
    filterTags,
    query,
    athleteFilter,
    groupBy,
    sortBy,
    store,
  ]);

  /**
   * Увести текущее вхождение серии на следующую дату, не закрывая задачу.
   * Несохранённые правки карточки сначала применяются — как в «Дублировать»:
   * иначе введённое имя/заметка/время молча терялись бы.
   */
  const skipOccurrence = () => {
    if (!detailId || !draft || !detailTask) return;
    if (!draft.title.trim()) {
      setDetailError(
        L(
          'Название задачи пустое — напишите, что нужно сделать.',
          'Task title is empty — write what needs to be done.',
        ),
      );
      return;
    }
    const updated = updateCoachTask(store, detailId, patchFromDraft(draft));
    if (updated === store) {
      setDetailError(L('Проверьте дату — такая не существует.', 'Check the date — it does not exist.'));
      return;
    }
    const nextStore = skipCoachRepeat(updated, detailId);
    if (nextStore === updated) {
      // Сдвинуть нечего (например, повтор снят в черновике) — сохраняем правки.
      if (!applyDetail(updated)) return;
      return;
    }
    const moved = nextStore.items.find((t) => t.id === detailId);
    if (!applyDetail(nextStore)) return;
    if (moved) detailFocusSelectedRef.current = true;
    closeDetails();
    // Задача не должна «исчезнуть»: показываем день, куда она уехала.
    if (moved) selectIso(moved.date);
  };

  /** Поля карточки → патч задачи (одно место для сохранения и дублирования). */
  const patchFromDraft = (d: CoachTaskDraft) => ({
    title: d.title.trim(),
    note: d.note,
    date: d.date,
    time: d.time || null,
    // Длительность — часть тайм-блока: без времени не хранится (null снимает поле).
    durationMin: normalizeCoachTime(d.time) ? d.durationMin : null,
    reminder: d.reminders[0] || null,
    reminders: d.reminders,
    priority: d.priority,
    list: d.list,
    athleteId: d.athleteId || null,
    repeat: d.repeat,
    repeatDays: d.repeat === 'weekdays' ? d.repeatDays : undefined,
    repeatInterval: d.repeat === 'custom' ? d.repeatInterval : undefined,
    tags: normalizeTags(d.tagsText.split(/[,;]+|\s+/)),
  });

  const saveDetails = () => {
    if (!detailId || !draft || !detailTask) return;
    const title = draft.title.trim();
    if (!title) {
      setDetailError(
        L(
          'Название задачи пустое — напишите, что нужно сделать.',
          'Task title is empty — write what needs to be done.',
        ),
      );
      return;
    }
    // Повторяющаяся задача: выбранная область правки — одно вхождение или вся серия.
    const scope: CoachTaskEditScope = coachTaskRepeat(detailTask) !== 'none' ? detailScope : 'occurrence';
    const next = updateCoachTaskWithScope(store, detailId, patchFromDraft(draft), scope);
    if (next === store) {
      setDetailError(L('Проверьте дату — такая не существует.', 'Check the date — it does not exist.'));
      return;
    }
    const movedToAnotherDay = draft.date !== detailTask.date;
    const saved = next.items.find((t) => t.id === detailId);
    if (!applyDetail(next)) return;
    setError(null);
    // Правка не должна «терять» задачу под фильтром, который её больше не показывает.
    if (saved) {
      if (filterList !== 'all' && filterList !== coachTaskList(saved)) setFilterList('all');
      if (filterPriority !== 'all' && filterPriority !== coachTaskPriority(saved)) setFilterPriority('all');
      if (athleteFilter !== 'all') {
        const visible = athleteFilter === 'none' ? !saved.athleteId : saved.athleteId === athleteFilter;
        if (!visible) setAthleteFilter('all');
      }
      if (query.trim()) {
        const needle = query.trim().toLowerCase();
        const hay = [saved.title, saved.note ?? '', coachTaskTags(saved).join(' ')].join(' ').toLowerCase();
        if (!hay.includes(needle)) setQuery('');
      }
      if (filterTags.length > 0) {
        const savedTags = coachTaskTags(saved).map((x) => x.toLowerCase());
        if (!filterTags.some((tag) => savedTags.includes(tag.toLowerCase()))) setFilterTags([]);
      }
    }
    // Перенесли на другой день или убрали из «Входящих» — показываем день задачи,
    // иначе она «исчезнет» из текущего списка без объяснения.
    const leftInbox = smart === 'inbox' && saved !== undefined && coachTaskList(saved) !== 'inbox';
    if (movedToAnotherDay || leftInbox) {
      detailFocusSelectedRef.current = true;
      selectIso(saved ? saved.date : draft.date);
    }
    closeDetails();
  };

  const addSubtask = () => {
    if (!detailId) return;
    const clean = subtaskDraft.trim();
    if (!clean) return;
    if (!applyDetail(addCoachSubtask(store, detailId, clean))) return;
    setSubtaskDraft('');
  };

  /** Дублировать: сохраняем правки карточки и сразу открываем копию. */
  const duplicateDetails = () => {
    if (!detailId || !draft || !detailTask) return;
    if (!draft.title.trim()) {
      setDetailError(
        L(
          'Название задачи пустое — напишите, что нужно сделать.',
          'Task title is empty — write what needs to be done.',
        ),
      );
      return;
    }
    const updated = updateCoachTask(store, detailId, patchFromDraft(draft));
    if (updated === store) {
      setDetailError(L('Проверьте дату — такая не существует.', 'Check the date — it does not exist.'));
      return;
    }
    const next = duplicateCoachTask(updated, detailId);
    if (next === updated) {
      setDetailError(
        pick(
          locale,
          `Не удалось дублировать: лимит ${COACH_PLANNER_MAX} задач.`,
          `Could not duplicate: limit of ${COACH_PLANNER_MAX} tasks.`,
        ),
      );
      return;
    }
    if (!applyDetail(next)) return;
    setError(null);
    // Копию обычно переименовывают — открываем её вместо оригинала.
    const copy = next.items[next.items.length - 1];
    setDetailId(copy.id);
    setDraft(draftFromTask(copy));
    setSubtaskDraft('');
    setDetailScope('series');
    // В «Сделано» копия ещё не сделана — список её не покажет. Уходим в её день,
    // иначе после закрытия карточки она выглядела бы потерянной.
    if (smart === 'done') selectIso(copy.date);
  };

  /** Добавить ещё одно время напоминания в черновик (до COACH_TASK_REMINDERS_MAX). */
  const addDraftReminder = () => {
    setDraft((d) => {
      if (!d) return d;
      const list = coachTaskReminders({ reminder: null, reminders: d.reminders });
      if (list.length >= COACH_TASK_REMINDERS_MAX) return d;
      const toHm = (total: number) =>
        `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
      const last = list[list.length - 1];
      let next = '09:00';
      if (last) {
        const [h, m] = last.split(':').map(Number);
        const shifted = Math.min(23 * 60 + 30, h * 60 + m + 60);
        next = toHm(shifted);
        if (list.includes(next)) {
          // Слот занят — берём первый свободный получасовой интервал 09:00..21:00.
          for (let t = 9 * 60; t <= 21 * 60; t += 30) {
            const candidate = toHm(t);
            if (!list.includes(candidate)) {
              next = candidate;
              break;
            }
          }
        }
        if (list.includes(next)) return d;
      }
      return { ...d, reminders: [...list, next].sort() };
    });
  };

  /** Выбор пресета длительности в черновике карточки (null — «Нет»). */
  const pickDraftDuration = (min: number | null) => {
    setDraft((d) => (d ? { ...d, durationMin: min, durationText: min === null ? '' : String(min) } : d));
  };

  /**
   * Своя длительность: только целое 5..720. Пусто/невалидно → null без
   * молчаливого округления/зажима; текст остаётся, чтобы показать подсказку.
   */
  const changeDraftDuration = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setDraft((d) => (d ? { ...d, durationMin: null, durationText: '' } : d));
      return;
    }
    const parsed = /^\d+$/.test(trimmed) ? normalizeCoachTaskDuration(Number(trimmed)) : undefined;
    setDraft((d) => (d ? { ...d, durationMin: parsed ?? null, durationText: raw } : d));
  };

  const moveTomorrow = (t: CoachTask) => {
    // В умном списке «завтра» — это завтрашний день, а не «дата задачи + 1»:
    // иначе просроченная задача из «Просрочено» осталась бы в прошлом.
    const target = smart === 'all' ? shiftIsoDate(t.date, 1) : shiftIsoDate(today, 1);
    apply(moveCoachTask(store, t.id, target));
  };

  /* ── Drag-and-drop: задачи между списками/днями и порядок в дне ────── */

  const readDraggedTaskId = (e: React.DragEvent): string => {
    const dt = e.dataTransfer as DataTransfer | null | undefined;
    let fromDt = '';
    try {
      fromDt = dt && typeof dt.getData === 'function' ? dt.getData('text/plain') : '';
    } catch {
      fromDt = '';
    }
    return dragTaskId || fromDt || '';
  };

  const startTaskDrag = (e: React.DragEvent, t: CoachTask) => {
    setDragTaskId(t.id);
    try {
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', t.id);
      }
    } catch {
      /* некоторые WebView не дают dataTransfer — id уже в state */
    }
  };

  const finishTaskDrag = () => {
    setDragTaskId(null);
    setDragOverList(null);
  };

  const moveTaskToList = (taskId: string, targetList: CoachTaskList): boolean => {
    const task = store.items.find((t) => t.id === taskId);
    if (!task) return false;
    if (coachTaskList(task) === targetList) return false;
    if (!apply(updateCoachTask(store, taskId, { list: targetList }))) return false;
    if (filterList !== 'all' && filterList !== targetList) setFilterList('all');
    // «Входящие» — умный список: перенос в другой список скрыл бы задачу — уходим в «Все».
    if (smart === 'inbox' && targetList !== 'inbox') setSmart('all');
    setError(null);
    return true;
  };

  const dropTaskOnList = (e: React.DragEvent, targetList: CoachTaskList) => {
    e.preventDefault();
    const id = readDraggedTaskId(e);
    finishTaskDrag();
    if (id) moveTaskToList(id, targetList);
  };

  const dropTaskOnTask = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const id = readDraggedTaskId(e);
    finishTaskDrag();
    if (!id || id === targetId) return;
    const dragged = store.items.find((t) => t.id === id);
    const target = store.items.find((t) => t.id === targetId);
    if (!dragged || !target) return;
    let next = store;
    const targetList = coachTaskList(target);
    if (coachTaskList(dragged) !== targetList) {
      next = updateCoachTask(next, id, { list: targetList });
    }
    next = reorderCoachTasks(next, id, targetId);
    if (next === store) return;
    if (!apply(next)) return;
    if (filterList !== 'all' && filterList !== targetList) setFilterList('all');
    setError(null);
  };

  const dropTaskOnDate = (e: React.DragEvent, date: string) => {
    e.preventDefault();
    const id = readDraggedTaskId(e);
    finishTaskDrag();
    if (!id || !isIsoDate(date)) return;
    const task = store.items.find((t) => t.id === id);
    if (!task || task.date === date) return;
    const next = moveCoachTask(store, id, date);
    if (next === store || !apply(next)) return;
    setError(null);
    // Если умный список/фильтр скрыл бы перенесённую задачу — показываем день.
    if (
      smart === 'overdue' ||
      smart === 'done' ||
      (smart === 'today' && date !== today) ||
      (smart === 'tomorrow' && date !== shiftIsoDate(today, 1)) ||
      (smart === 'next7' && (date < today || date > shiftIsoDate(today, 6)))
    ) {
      setSmart('all');
    }
    if (date !== selected) selectIso(date);
  };

  /**
   * Snooze разового напоминания задачи: дата и время самой задачи не меняются,
   * откладывается только ближайшее срабатывание (`he_notify_snooze_v1`).
   * null — снять отложенное. Запись честная: при отказе хранилища — notice.
   */
  const applyTaskSnooze = (task: CoachTask, untilMs: number | null) => {
    setSnoozeMenuFor(null);
    const focusTrigger = () => snoozeTriggerRefs.current.get(task.id)?.focus();
    const date = typeof task.date === 'string' ? task.date.slice(0, 10) : '';
    const hm = taskReminderHm(task);
    if (!isIsoDate(date) || !hm) {
      focusTrigger();
      return;
    }
    const key = taskSnoozeKey(task.id, date, hm.hm);
    if (untilMs == null) {
      // Снятие отложенного — чистка хранилища, а не постановка напоминания:
      // мастер/tasks/native-coach здесь не гейты, иначе после выключения
      // напоминаний или закрытия задачи запись осталась бы навсегда и
      // сработала позже при повторном включении. Ошибку квоты сообщаем честно.
      // Чистим и task-ключ, и coach-ключ (если он есть у этой задачи).
      const storage = ls();
      const stored = readNotifySnoozeRaw(storage);
      let ok = true;
      for (const snoozeKey of taskSnoozeKeysOf(task)) {
        if (!(snoozeKey in stored)) continue;
        if (!clearNotifySnooze(snoozeKey, storage)) {
          ok = false;
          break;
        }
      }
      focusTrigger();
      if (!ok) {
        setSnoozeNotice(PLANNER_STORAGE_FAIL);
        return;
      }
      setSnoozeNotice(L('Отложенное напоминание снято'));
      queueDueNotificationSync();
      return;
    }
    const prefs = loadFeatureNotifyPrefs();
    if (!isMasterNotificationsEnabled() || prefs.tasks !== true) {
      focusTrigger();
      setSnoozeNotice(L(TASKS_NOTIFY_OFF));
      return;
    }
    if (readCoachReminderSettings(ls()).enabled && isNativeApp()) {
      focusTrigger();
      setSnoozeNotice(L(COACH_REMINDERS_OWN));
      return;
    }
    const ok = setNotifySnooze(key, untilMs, ls());
    focusTrigger();
    if (!ok) {
      setSnoozeNotice(PLANNER_STORAGE_FAIL);
      return;
    }
    // Показываем реальное время: если отложенное время попадёт в тихие часы,
    // ядро перенесёт его на конец интервала — notice не должен врать.
    const effectiveMs = shiftTimeOutOfQuietHours(untilMs, prefs, Date.now());
    const d = new Date(effectiveMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const sameDay = d.toDateString() === new Date().toDateString();
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    setSnoozeNotice(
      sameDay
        ? pick(locale, `Напоминание отложено до ${hh}:${mm}`, `Reminder snoozed until ${hh}:${mm}`)
        : pick(
            locale,
            `Напоминание отложено до ${hh}:${mm} (${dd}.${mo})`,
            `Reminder snoozed until ${hh}:${mm} (${formatProfileDate(d, locale, { day: '2-digit', month: '2-digit' })})`,
          ),
    );
    queueDueNotificationSync();
  };

  const renderTask = (t: CoachTask) => {
    const sub = coachSubtaskProgress(t);
    const tags = coachTaskTags(t);
    const priority = coachTaskPriority(t);
    const isOpen = detailId === t.id;
    const canSnooze = isTaskSnoozable(t, today);
    const reminderHm = taskReminderHm(t);
    // Явное напоминание vs время задачи: по времени задача тоже напоминает
    // (time-fallback), поэтому строка обязана честно показать этот срок.
    const reminderKind: 'explicit' | 'time' | null = taskReminderHm({ reminder: t.reminder, time: null })
      ? 'explicit'
      : reminderHm
        ? 'time'
        : null;
    const snoozeKey = reminderHm && isIsoDate(t.date) ? taskSnoozeKey(t.id, t.date.slice(0, 10), reminderHm.hm) : null;
    const hasSnooze = Boolean(snoozeKey && snoozeMap[snoozeKey]);
    // Снять отложенное можно и у выполненной задачи: иначе запись осталась бы
    // в хранилище навсегда и сработала бы при следующем включении напоминаний.
    const showSnooze = canSnooze || hasSnooze;
    const clearOnlySnooze = !canSnooze && hasSnooze;
    // Тайм-блок: при заданной длительности чип времени показывает диапазон «HH:MM–HH:MM»
    // (через полночь — «+1д»), а явное напоминание в другое время остаётся видно рядом.
    const durationRange = taskTimeRange(t.time, t.durationMin, locale);
    const durationMinutes = normalizeCoachTaskDuration(t.durationMin);
    const taskStartHm = normalizeCoachTime(t.time);
    const explicitReminderDiffers =
      reminderKind === 'explicit' && reminderHm !== null && durationRange !== null && reminderHm.hm !== taskStartHm;
    const durationAria =
      durationRange && durationMinutes
        ? pick(locale, `, длительность ${durationMinutes} мин`, `, duration ${durationMinutes} min`)
        : '';
    const explicitReminders = coachTaskReminders(t);
    const reminderChipText = !reminderHm
      ? ''
      : explicitReminders.length > 1
        ? `${explicitReminders.join(', ')}${durationRange && taskStartHm && !explicitReminders.includes(taskStartHm) ? ` · ${durationRange.text}` : ''}`
        : durationRange
          ? explicitReminderDiffers
            ? `${reminderHm.hm} · ${durationRange.text}`
            : `${durationRange.text}`
          : `${reminderHm.hm}`;
    const reminderChipAria = !reminderHm
      ? ''
      : explicitReminders.length > 1
        ? pick(
            locale,
            `Напоминания в ${explicitReminders.join(', ')}${durationRange ? `; время задачи ${durationRange.text}${durationAria}` : ''}`,
            `Reminders at ${explicitReminders.join(', ')}${durationRange ? `; task time ${durationRange.text}${durationAria}` : ''}`,
          )
        : reminderKind === 'explicit'
          ? pick(
              locale,
              `Напоминание в ${reminderHm.hm}${durationRange ? `; время задачи ${durationRange.text}${durationAria}` : ''}`,
              `Reminder at ${reminderHm.hm}${durationRange ? `; task time ${durationRange.text}${durationAria}` : ''}`,
            )
          : pick(
              locale,
              `Время задачи ${durationRange ? durationRange.text : reminderHm.hm}${durationAria} — напоминание сработает по времени задачи`,
              `Task time ${durationRange ? durationRange.text : reminderHm.hm}${durationAria} — the reminder fires at task time`,
            );
    const reminderChipTitle = !reminderHm
      ? ''
      : explicitReminders.length > 1
        ? pick(
            locale,
            `Времена напоминаний: ${explicitReminders.join(', ')} (уведомления ставятся при включённых уведомлениях и разрешении)${durationRange ? `; время задачи ${durationRange.text}${durationAria}` : ''}`,
            `Reminder times: ${explicitReminders.join(', ')} (notifications are scheduled when notifications are on and permitted)${durationRange ? `; task time ${durationRange.text}${durationAria}` : ''}`,
          )
        : reminderKind === 'explicit'
          ? pick(
              locale,
              `Время напоминания: ${reminderHm.hm} (уведомление ставится при включённых уведомлениях и разрешении)${durationRange ? `; время задачи ${durationRange.text}${durationAria}` : ''}`,
              `Reminder time: ${reminderHm.hm} (notification is scheduled when notifications are on and permitted)${durationRange ? `; task time ${durationRange.text}${durationAria}` : ''}`,
            )
          : pick(
              locale,
              `Отдельное напоминание не задано — уведомление сработает по времени задачи ${durationRange ? durationRange.text : reminderHm.hm}${durationAria} при включённых уведомлениях`,
              `No separate reminder set — the notification fires at task time ${durationRange ? durationRange.text : reminderHm.hm}${durationAria} when notifications are on`,
            );
    return (
      <div
        key={t.id}
        data-planner="item"
        data-task-id={t.id}
        data-done={t.done}
        data-pinned={t.pinned === true}
        data-bulk-selected={bulkMode ? bulkSelected.includes(t.id) : undefined}
        data-draggable="true"
        data-dragging={dragTaskId === t.id}
        draggable
        onDragStart={(e) => startTaskDrag(e, t)}
        onDragEnd={finishTaskDrag}
        onDragOver={(e) => {
          if (dragTaskId && dragTaskId !== t.id) e.preventDefault();
        }}
        onDrop={(e) => dropTaskOnTask(e, t.id)}
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
          padding: '10px 12px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          border: `1px solid ${t.done ? 'var(--border-subtle, rgba(255,255,255,0.08))' : withAlpha(PRIORITY_COLOR[priority], '3d')}`,
          boxShadow: `inset 3px 0 0 ${PRIORITY_COLOR[priority]}`,
          background: t.done ? 'var(--surface-1, #12161d)' : 'var(--surface-2, #181d26)',
          opacity: t.done ? 0.62 : 1,
        }}
      >
        {bulkMode && (
          <button
            type="button"
            className="pf-focus"
            onClick={() => toggleBulkSelect(t.id)}
            aria-label={
              bulkSelected.includes(t.id)
                ? pick(locale, `Снять выбор с «${t.title}»`, `Deselect “${t.title}”`)
                : pick(locale, `Выбрать «${t.title}»`, `Select “${t.title}”`)
            }
            aria-pressed={bulkSelected.includes(t.id)}
            data-planner="bulk-select"
            data-task-id={t.id}
            data-selected={bulkSelected.includes(t.id)}
            style={{
              flexShrink: 0,
              width: 44,
              minWidth: 44,
              height: 44,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              border: `1px solid ${bulkSelected.includes(t.id) ? withAlpha(BLUE, 'cc') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
              background: bulkSelected.includes(t.id) ? withAlpha(BLUE, '33') : 'transparent',
              color: BLUE,
              fontSize: 13,
              fontWeight: 900,
              lineHeight: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {bulkSelected.includes(t.id) ? '✓' : ''}
          </button>
        )}
        <button
          type="button"
          className="pf-focus"
          onClick={() => apply(completeCoachTask(store, t.id))}
          aria-label={t.done ? L('Отметить невыполненной') : L('Отметить выполненной')}
          aria-pressed={t.done}
          data-planner="toggle"
          style={{
            flexShrink: 0,
            width: 44,
            minWidth: 44,
            height: 44,
            marginTop: 0,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            cursor: 'pointer',
            border: `1px solid ${t.done ? withAlpha(BLUE, '99') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
            background: t.done ? withAlpha(BLUE, '33') : 'transparent',
            color: BLUE,
            fontSize: 14,
            fontWeight: 900,
            lineHeight: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {t.done ? '✓' : ''}
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--text, #f8fafc)',
              textDecoration: t.done ? 'line-through' : undefined,
              wordBreak: 'break-word',
            }}
          >
            {t.pinned === true && (
              <span
                aria-label={L('Закреплено')}
                title={L('Закреплено')}
                data-planner="pinned-badge"
                style={{ marginRight: 5, display: 'inline-flex', verticalAlign: '-1px' }}
              >
                <NativeIcon name="pin" size={12} />
              </span>
            )}
            {t.time && (
              <span style={{ color: BLUE, fontVariantNumeric: 'tabular-nums', marginRight: 7 }}>{t.time}</span>
            )}
            {priority !== 'none' && (
              <span
                aria-label={pick(
                  locale,
                  `Приоритет: ${COACH_PRIORITY_LABELS[priority]}`,
                  `Priority: ${PRIORITY_EN[priority]}`,
                )}
                style={{
                  display: 'inline-block',
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: PRIORITY_COLOR[priority],
                  marginRight: 6,
                  verticalAlign: 'middle',
                }}
              />
            )}
            {t.title}
          </div>
          {(smart !== 'all' ||
            globalSearch ||
            coachTaskList(t) !== 'inbox' ||
            coachTaskRepeat(t) !== 'none' ||
            tags.length > 0 ||
            sub.total > 0 ||
            reminderHm !== null) && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
              {/* В умном списке и в поиске по всем дням строки из разных дней — дата обязана быть видна. */}
              {(smart !== 'all' || globalSearch) && (
                <span
                  data-planner="task-date"
                  title={fmtHuman(t.date, locale)}
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    color: '#bfdbfe',
                    background: 'rgba(59,130,246,0.14)',
                    border: '1px solid rgba(59,130,246,0.32)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {fmtDateLabel(t.date, today, locale)}
                </span>
              )}
              {coachTaskList(t) !== 'inbox' && (
                <span
                  data-planner="task-list"
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    color: '#c7d2fe',
                    background: 'rgba(99,102,241,0.16)',
                    border: '1px solid rgba(99,102,241,0.35)',
                  }}
                >
                  {listLabel(coachTaskList(t))}
                </span>
              )}
              {coachTaskRepeat(t) !== 'none' && (
                <span
                  data-planner="task-repeat"
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    color: '#a7f3d0',
                    background: withAlpha(colors.primary, '24'),
                    border: `1px solid ${withAlpha(colors.primary, '52')}`,
                  }}
                >
                  ↻ {localizedRepeatLabel(t)}
                </span>
              )}
              {sub.total > 0 && (
                <span
                  data-planner="subtask-progress"
                  data-done={sub.done}
                  data-total={sub.total}
                  title={L('Подзадачи')}
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    color: sub.done === sub.total ? '#bbf7d0' : '#fde68a',
                    background: sub.done === sub.total ? withAlpha(colors.primary, '24') : 'rgba(245,158,11,0.12)',
                    border: `1px solid ${sub.done === sub.total ? withAlpha(colors.primary, '52') : 'rgba(245,158,11,0.3)'}`,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {sub.done}/{sub.total}
                </span>
              )}
              {reminderHm && (
                <span
                  data-planner="task-reminder"
                  data-reminder-kind={reminderKind}
                  data-duration-min={durationRange && durationMinutes ? durationMinutes : undefined}
                  aria-label={reminderChipAria}
                  title={reminderChipTitle}
                  style={{
                    fontSize: 10,
                    maxWidth: '100%',
                    boxSizing: 'border-box',
                    padding: '2px 7px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    color: '#fbcfe8',
                    background: 'rgba(236,72,153,0.12)',
                    border: '1px solid rgba(236,72,153,0.3)',
                    fontVariantNumeric: 'tabular-nums',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {reminderChipText}
                </span>
              )}
              {tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="pf-focus"
                  data-planner="tag"
                  data-tag={tag}
                  aria-label={pick(
                    locale,
                    `Фильтр по тегу ${formatCoachTag(tag)}`,
                    `Filter by tag ${formatCoachTag(tag)}`,
                  )}
                  aria-pressed={filterTags.some((t) => t.toLowerCase() === tag.toLowerCase())}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleTag(tag);
                  }}
                  style={{
                    font: 'inherit',
                    fontSize: 10,
                    minHeight: 44,
                    padding: '4px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    color: '#fde68a',
                    background: 'rgba(245,158,11,0.12)',
                    border: '1px solid rgba(245,158,11,0.3)',
                  }}
                >
                  {formatCoachTag(tag)}
                </button>
              ))}
            </div>
          )}
          {nameOf(t.athleteId) && (
            <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 3 }}>{nameOf(t.athleteId)}</div>
          )}
          {t.note && <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 3 }}>{t.note}</div>}
          {showSnooze && reminderHm && snoozeMenuFor === t.id && (
            <div
              ref={snoozeMenuRef}
              id={`planner-snooze-menu-${t.id}`}
              data-planner="snooze-menu"
              role="menu"
              aria-label={canSnooze ? L('Отложить напоминание') : L('Отложенное напоминание')}
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
            >
              {canSnooze &&
                SNOOZE_PRESETS.map((preset) => (
                  <button
                    key={preset.tag}
                    type="button"
                    role="menuitem"
                    className="pf-focus"
                    data-planner={preset.tag}
                    onClick={() => {
                      const now = Date.now();
                      applyTaskSnooze(t, preset.next(taskReminderBaseMs(t, reminderHm, now)));
                    }}
                    style={{ ...btn('ghost'), minWidth: 44, minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                  >
                    {L(preset.label)}
                  </button>
                ))}
              {canSnooze && (
                <button
                  type="button"
                  role="menuitem"
                  className="pf-focus"
                  data-planner="snooze-morning"
                  onClick={() => {
                    const now = Date.now();
                    applyTaskSnooze(t, nextMorningMs(taskReminderBaseMs(t, reminderHm, now)));
                  }}
                  style={{ ...btn('ghost'), minWidth: 44, minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                >
                  {L('До утра (09:00)')}
                </button>
              )}
              {hasSnooze ? (
                <button
                  type="button"
                  role="menuitem"
                  className="pf-focus"
                  data-planner="snooze-clear"
                  aria-label={
                    clearOnlySnooze ? L('Снять отложенное напоминание') : L('Сбросить отложенное напоминание')
                  }
                  onClick={() => applyTaskSnooze(t, null)}
                  style={{ ...btn('ghost'), minWidth: 44, minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                >
                  {clearOnlySnooze ? L('Снять напоминание') : L('Сбросить отложенное')}
                </button>
              ) : null}
            </div>
          )}
          {confirmDeleteId === t.id && deleteNeedsScope && (
            <div
              data-planner="delete-choice"
              role="group"
              aria-label={pick(
                locale,
                `Удалить повторяющуюся задачу «${t.title}»: выбрать, что удалить`,
                `Delete recurring task “${t.title}”: choose what to delete`,
              )}
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
            >
              <button
                type="button"
                className="pf-focus"
                data-planner="delete-occurrence"
                aria-label={L('Удалить только это вхождение')}
                onClick={() => deleteTaskWithScope(t.id, 'occurrence')}
                style={{ ...btn('danger'), minWidth: 44, minHeight: 44, padding: '4px 10px', fontSize: 11 }}
              >
                {L('Это вхождение')}
              </button>
              <button
                type="button"
                className="pf-focus"
                data-planner="delete-series"
                aria-label={L('Удалить всю серию')}
                onClick={() => deleteTaskWithScope(t.id, 'series')}
                style={{ ...btn('danger'), minWidth: 44, minHeight: 44, padding: '4px 10px', fontSize: 11 }}
              >
                {L('Вся серия')}
              </button>
            </div>
          )}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, auto)',
            gap: 4,
            justifyContent: 'end',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            className="pf-focus"
            onClick={() => apply(setCoachTaskPinned(store, t.id, t.pinned !== true))}
            aria-label={t.pinned === true ? L('Открепить задачу') : L('Закрепить задачу')}
            aria-pressed={t.pinned === true}
            title={t.pinned === true ? L('Открепить') : L('Закрепить сверху дня')}
            data-planner="pin"
            data-pinned={t.pinned === true}
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '4px 8px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 800,
              border: `1px solid ${t.pinned === true ? withAlpha(BLUE, '88') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
              background: t.pinned === true ? withAlpha(BLUE, '22') : 'transparent',
              color: t.pinned === true ? 'var(--text, #f8fafc)' : colors.textMuted,
            }}
          >
            <NativeIcon name="pin" size={15} />
          </button>
          {showSnooze && (
            <button
              ref={(el) => {
                if (el) snoozeTriggerRefs.current.set(t.id, el);
                else snoozeTriggerRefs.current.delete(t.id);
              }}
              type="button"
              className="pf-focus"
              data-planner="snooze"
              aria-label={clearOnlySnooze ? L('Снять отложенное напоминание') : L('Отложить напоминание')}
              aria-haspopup="menu"
              aria-expanded={snoozeMenuFor === t.id}
              aria-controls={snoozeMenuFor === t.id ? `planner-snooze-menu-${t.id}` : undefined}
              onClick={() => {
                if (snoozeMenuFor === t.id) {
                  setSnoozeMenuFor(null);
                  return;
                }
                // Мышь открывает меню так же, как клавиатура: фокус едет на первый пункт.
                snoozeFocusFirstRef.current = true;
                setSnoozeMenuFor(t.id);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
                event.preventDefault();
                event.stopPropagation();
                if (snoozeMenuFor === t.id) {
                  setSnoozeMenuFor(null);
                  return;
                }
                snoozeFocusFirstRef.current = true;
                setSnoozeMenuFor(t.id);
              }}
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: '4px 8px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 800,
                border: `1px solid ${snoozeMenuFor === t.id ? withAlpha(BLUE, '88') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                background: snoozeMenuFor === t.id ? withAlpha(BLUE, '22') : 'transparent',
                color: snoozeMenuFor === t.id ? 'var(--text, #f8fafc)' : colors.textMuted,
              }}
            >
              <NativeIcon name="clock" size={15} />
            </button>
          )}
          <button
            type="button"
            className="pf-focus"
            onClick={(event) => openDetails(t, event.currentTarget)}
            aria-label={L('Открыть задачу')}
            aria-expanded={isOpen}
            title={L('Открыть: заметка, теги, подзадачи')}
            data-planner="open"
            data-open={isOpen}
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '4px 8px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 800,
              border: `1px solid ${isOpen ? withAlpha(BLUE, '88') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
              background: isOpen ? withAlpha(BLUE, '22') : 'transparent',
              color: isOpen ? 'var(--text, #f8fafc)' : colors.textMuted,
            }}
          >
            ⋯
          </button>
          <button
            type="button"
            className="pf-focus"
            onClick={() => moveTomorrow(t)}
            aria-label={smart === 'all' ? L('Перенести на следующий день') : L('Перенести на завтра')}
            title={smart === 'all' ? L('Перенести на следующий день') : L('Перенести на завтра')}
            data-planner="move"
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '4px 8px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 800,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'transparent',
              color: colors.textMuted,
            }}
          >
            {pick(locale, '→1д', '→1d')}
          </button>
          <button
            type="button"
            className="pf-focus"
            onClick={() => askDelete(t.id)}
            aria-label={
              confirmDeleteId === t.id && deleteNeedsScope ? L('Отменить удаление задачи') : L('Удалить задачу')
            }
            aria-expanded={confirmDeleteId === t.id && deleteNeedsScope ? true : undefined}
            data-planner="delete"
            data-needs-scope={confirmDeleteId === t.id && deleteNeedsScope ? 'true' : undefined}
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '4px 9px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 800,
              border: `1px solid ${confirmDeleteId === t.id ? 'rgba(239,68,68,0.6)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
              background: confirmDeleteId === t.id ? 'rgba(239,68,68,0.2)' : 'transparent',
              color: confirmDeleteId === t.id ? '#fecaca' : colors.textMuted,
            }}
          >
            {confirmDeleteId === t.id && !deleteNeedsScope ? L('Точно?') : '✕'}
          </button>
        </div>
      </div>
    );
  };

  // Тайм-блок в карточке: длительность доступна только при валидном времени.
  const detailTimeValid = draft ? normalizeCoachTime(draft.time) !== null : false;
  const detailDurationPreview = draft ? taskTimeRange(draft.time, draft.durationMin, locale) : null;
  const detailDurationInvalid = draft ? draft.durationText.trim().length > 0 && draft.durationMin === null : false;

  return (
    <div
      ref={rootRef}
      className="pf-planner"
      data-planner="root"
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      {/* Календарь */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={() => goMonth(-1)}
            aria-label={L('Предыдущий месяц')}
            data-planner="prev"
            style={{ ...btn('ghost'), minWidth: 44, padding: '8px 12px' }}
          >
            ←
          </button>
          <div style={{ flex: 1, textAlign: 'center' }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }} data-planner="month">
              {pick(locale, COACH_MONTH_LABELS[cursor.month], MONTH_EN[cursor.month])} {cursor.year}
            </div>
            <div style={{ fontSize: 11, color: colors.textSubtle }}>
              {pick(
                locale,
                `${store.items.length} задач всего · ${overdue.length} просрочено${agendaInGrid.length > 0 ? ` · ${agendaInGrid.length} событий` : ''}`,
                `${store.items.length} tasks total · ${overdue.length} overdue${agendaInGrid.length > 0 ? ` · ${agendaInGrid.length} events` : ''}`,
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => goMonth(1)}
            aria-label={L('Следующий месяц')}
            data-planner="next"
            style={{ ...btn('ghost'), minWidth: 44, padding: '8px 12px' }}
          >
            →
          </button>
          <button
            type="button"
            onClick={() => setYearOpen((v) => !v)}
            aria-pressed={yearOpen}
            aria-label={yearOpen ? L('Скрыть обзор года', 'Hide year overview') : L('Обзор года', 'Year overview')}
            data-planner="year-toggle"
            data-active={yearOpen}
            style={{ ...btn('ghost'), minWidth: 44, padding: '8px 10px', fontSize: 11 }}
          >
            {yearOpen ? L('Месяц', 'Month') : L('Год', 'Year')}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginTop: 10 }}>
          {COACH_WEEKDAY_LABELS.map((_, wi) => (
            <div
              key={weekdayLabels[wi]}
              style={{
                textAlign: 'center',
                fontSize: 10.5,
                fontWeight: 800,
                color: colors.textSubtle,
                padding: '2px 0',
              }}
            >
              {weekdayLabels[wi]}
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }} data-planner="grid">
          {grid.map((week, wi) => (
            <div key={wi} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
              {week.map((cell) => {
                const count = counts[cell.iso] ?? 0;
                const autoCount = agendaCounts[cell.iso] ?? 0;
                const total = count + autoCount;
                const isSelected = cell.iso === selected;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className="pf-focus"
                    onClick={() => selectIso(cell.iso)}
                    onDragOver={(e) => {
                      if (dragTaskId) e.preventDefault();
                    }}
                    onDrop={(e) => dropTaskOnDate(e, cell.iso)}
                    aria-label={pick(
                      locale,
                      `${cell.iso}${count ? `, задач: ${count}` : ''}${autoCount ? `, событий: ${autoCount}` : ''}`,
                      `${formatProfileDate(cell.iso, locale)}${count ? `, tasks: ${count}` : ''}${autoCount ? `, events: ${autoCount}` : ''}`,
                    )}
                    aria-pressed={isSelected}
                    data-planner="cell"
                    data-date={cell.iso}
                    data-count={count}
                    data-auto-count={autoCount}
                    data-in-month={cell.inMonth}
                    data-selected={isSelected}
                    data-today={cell.isToday}
                    style={{
                      position: 'relative',
                      minHeight: 44,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      padding: '4px 2px 8px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 3,
                      border: `1px solid ${
                        isSelected
                          ? withAlpha(BLUE, '99')
                          : cell.isToday
                            ? withAlpha(BLUE, '4d')
                            : 'var(--border-subtle, rgba(255,255,255,0.08))'
                      }`,
                      background: isSelected
                        ? withAlpha(BLUE, '26')
                        : cell.inMonth
                          ? 'var(--surface-2, #181d26)'
                          : 'transparent',
                      opacity: cell.inMonth ? 1 : 0.42,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: cell.isToday || isSelected ? 800 : 600,
                        color: cell.isToday ? BLUE : cell.inMonth ? 'var(--text, #f8fafc)' : colors.textMuted,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {cell.day}
                    </span>
                    <span style={{ display: 'flex', gap: 2, height: 5 }}>
                      {total > 0 &&
                        Array.from({ length: Math.min(total, 3) }).map((_, i) => (
                          <span
                            key={i}
                            aria-hidden="true"
                            style={{
                              width: 4,
                              height: 4,
                              borderRadius: '50%',
                              // Свои задачи — синие/янтарные, события из разделов — лиловые.
                              background: i < Math.min(count, 3) ? (count >= 3 ? '#f59e0b' : BLUE) : '#a78bfa',
                            }}
                          />
                        ))}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div
          data-planner="grid-legend"
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8, fontSize: 10, color: colors.textSubtle }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', background: BLUE }} />
            {L('свои задачи')}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', background: '#f59e0b' }} />
            {L('3+ задач')}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', background: '#a78bfa' }} />
            {L('из приложения')}
          </span>
        </div>

        {!yearOpen && (
          <div data-planner="next7" style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: colors.textSubtle, letterSpacing: 0.2 }}>
                {L('Ближайшие 7 дней', 'Next 7 days')}
              </div>
              <div style={{ fontSize: 10, color: colors.textSubtle }}>{L('задачи и события', 'tasks and events')}</div>
            </div>
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 6, paddingBottom: 4 }}>
              {next7Days.map((iso, index) => {
                const own = next7Counts[iso] ?? 0;
                const autoCount = agendaCounts[iso] ?? 0;
                const total = own + autoCount;
                const active = iso === selected;
                const isToday = iso === today;
                const dateLabel =
                  index === 0
                    ? L('Сегодня', 'Today')
                    : index === 1
                      ? L('Завтра', 'Tomorrow')
                      : `${weekdayLabels[coachWeekdayIndex(iso)]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
                return (
                  <button
                    key={iso}
                    type="button"
                    className="pf-focus"
                    onClick={() => selectIso(iso)}
                    aria-pressed={active}
                    aria-label={pick(
                      locale,
                      `${dateLabel}: задач ${own}, событий ${autoCount}`,
                      `${dateLabel}: tasks ${own}, events ${autoCount}`,
                    )}
                    data-planner="next7-day"
                    data-date={iso}
                    data-count={own}
                    data-auto-count={autoCount}
                    data-total={total}
                    data-busy={total > 0}
                    data-selected={active}
                    data-today={isToday}
                    style={{
                      flex: '0 0 auto',
                      minWidth: 78,
                      minHeight: 44,
                      padding: '6px 8px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 3,
                      border: `1px solid ${
                        active
                          ? withAlpha(BLUE, '99')
                          : total > 0
                            ? withAlpha(BLUE, '3d')
                            : 'var(--border-subtle, rgba(255,255,255,0.08))'
                      }`,
                      background: active
                        ? withAlpha(BLUE, '26')
                        : total > 0
                          ? withAlpha(BLUE, '0f')
                          : 'var(--surface-1, #12161d)',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        color: isToday ? BLUE : 'var(--text, #f8fafc)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {dateLabel}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4, height: 8 }}>
                      {total === 0 ? (
                        <span
                          aria-hidden="true"
                          style={{
                            width: 6,
                            height: 2,
                            borderRadius: 2,
                            background: 'var(--border-strong, rgba(255,255,255,0.16))',
                          }}
                        />
                      ) : (
                        Array.from({ length: Math.min(total, 4) }).map((_, i) => (
                          <span
                            key={i}
                            aria-hidden="true"
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              background: i < Math.min(own, 4) ? BLUE : '#a78bfa',
                            }}
                          />
                        ))
                      )}
                    </span>
                    <span style={{ fontSize: 10, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
                      {total > 0 ? pick(locale, `${total} дел`, `${total} items`) : L('свободно', 'free')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {yearOpen && yearHeatmap && (
          <div data-planner="year-heatmap" data-year={yearHeatmap.year} style={{ marginTop: 10 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }} data-planner="year-label">
                {L('Год', 'Year')} {yearHeatmap.year}
              </div>
              <div style={{ fontSize: 10.5, color: colors.textSubtle }} data-planner="year-summary">
                {pick(
                  locale,
                  `${yearHeatmap.total} задач · ${yearHeatmap.activeDays} активных дней`,
                  `${yearHeatmap.total} tasks · ${yearHeatmap.activeDays} active days`,
                )}
              </div>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 44px)',
                gap: 3,
                justifyContent: 'center',
                marginTop: 6,
                fontSize: 10,
                color: colors.textSubtle,
              }}
            >
              {COACH_WEEKDAY_LABELS.map((_, wi) => (
                <div key={weekdayLabels[wi]} style={{ textAlign: 'center', fontWeight: 800 }}>
                  {weekdayLabels[wi]}
                </div>
              ))}
            </div>
            <div
              data-planner="year-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 44px)',
                gap: 3,
                justifyContent: 'center',
                marginTop: 4,
                maxHeight: 360,
                overflowY: 'auto',
                paddingRight: 2,
              }}
            >
              {yearHeatmap.weeks.flatMap((week, wi) =>
                week.map((day, di) => {
                  if (!day.inYear) {
                    return <span key={`${wi}-${di}`} aria-hidden="true" style={{ width: 44, height: 44 }} />;
                  }
                  const level = day.count === 0 ? 0 : day.count === 1 ? 1 : day.count <= 3 ? 2 : day.count <= 5 ? 3 : 4;
                  const isSel = day.iso === selected;
                  const isTod = day.iso === today;
                  const bg =
                    level === 0
                      ? 'var(--surface-2, #181d26)'
                      : level === 1
                        ? withAlpha(BLUE, '1f')
                        : level === 2
                          ? withAlpha(BLUE, '40')
                          : level === 3
                            ? withAlpha(BLUE, '73')
                            : withAlpha(BLUE, 'b3');
                  return (
                    <button
                      key={day.iso}
                      type="button"
                      className="pf-focus"
                      onClick={() => {
                        selectIso(day.iso);
                        setYearOpen(false);
                      }}
                      aria-pressed={isSel}
                      aria-label={pick(
                        locale,
                        `${formatProfileDate(day.iso, locale)}: задач ${day.count}${day.done ? `, сделано ${day.done}` : ''}`,
                        `${formatProfileDate(day.iso, locale)}: tasks ${day.count}${day.done ? `, done ${day.done}` : ''}`,
                      )}
                      data-planner="year-cell"
                      data-date={day.iso}
                      data-count={day.count}
                      data-done={day.done}
                      data-level={level}
                      data-selected={isSel}
                      data-today={isTod}
                      style={{
                        width: 44,
                        height: 44,
                        minWidth: 44,
                        minHeight: 44,
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 0,
                        border: `1px solid ${
                          isSel
                            ? withAlpha(BLUE, 'cc')
                            : isTod
                              ? BLUE
                              : level > 0
                                ? withAlpha(BLUE, '40')
                                : 'var(--border-subtle, rgba(255,255,255,0.08))'
                        }`,
                        background: bg,
                        color: level >= 3 ? '#06121f' : 'var(--text, #f8fafc)',
                        fontSize: 10.5,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {day.iso.slice(8, 10)}
                    </button>
                  );
                }),
              )}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <button type="button" onClick={jumpToday} data-planner="today" style={{ ...btn('ghost'), fontSize: 12 }}>
            {L('Сегодня')}
          </button>
          <button
            type="button"
            onClick={() => selectIso(shiftIsoDate(today, 1))}
            data-planner="tomorrow"
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {L('Завтра')}
          </button>
        </div>

        <div
          data-planner="export-bar"
          style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <button
            type="button"
            onClick={() => void exportTasks('json')}
            data-planner="export-json"
            title={L('Скачать все задачи планёра файлом JSON (для переноса или резервной копии)')}
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {L('Экспорт JSON')}
          </button>
          <button
            type="button"
            onClick={() => void exportTasks('ics')}
            data-planner="export-ics"
            title={L('Скачать задачи календарём .ics (iPhone/Android/Google Calendar)')}
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {L('Экспорт ICS')}
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            data-planner="import-trigger"
            title={L('Импортировать задачи из файла JSON или ICS (экспорт планёра или календарь)')}
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {L('Импорт из файла (JSON/ICS)')}
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,.ics,application/json,text/calendar"
            aria-hidden="true"
            tabIndex={-1}
            data-planner="import-file"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = '';
              void readImportFile(file);
            }}
            style={{ display: 'none' }}
          />
        </div>
        {importPending && importPreview && (
          <div
            data-planner="import-preview"
            role="group"
            aria-label={L('Подтверждение импорта задач')}
            style={{
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: `1px solid ${withAlpha(BLUE, '55')}`,
              background: withAlpha(BLUE, '12'),
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.45 }}>
              {pick(
                locale,
                `Файл «${importPending.fileName}»: задач ${importPending.items.length}${importPending.skipped > 0 ? `, пропущено строк: ${importPending.skipped}` : ''}. Существующие задачи не заменяются: совпадающие дубликаты пропускаются, а задачи с занятым id и другим содержимым получают новый id.`,
                `File “${importPending.fileName}”: ${importPending.items.length} tasks${importPending.skipped > 0 ? `, skipped rows: ${importPending.skipped}` : ''}. Existing tasks are not replaced: matching duplicates are skipped, and tasks with a taken id and different content get a new id.`,
              )}
            </div>
            <div
              data-planner="import-counts"
              style={{ fontSize: 11.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
            >
              {pick(
                locale,
                `Будет добавлено: ${importPreview.added}${importPreview.renamed > 0 ? ` · с новыми id: ${importPreview.renamed}` : ''}${importPreview.duplicates > 0 ? ` · уже были: ${importPreview.duplicates}` : ''}${importPreview.dropped > 0 ? ` · не влезет по лимиту: ${importPreview.dropped}` : ''}`,
                `Will be added: ${importPreview.added}${importPreview.renamed > 0 ? ` · with new ids: ${importPreview.renamed}` : ''}${importPreview.duplicates > 0 ? ` · already existed: ${importPreview.duplicates}` : ''}${importPreview.dropped > 0 ? ` · will not fit the limit: ${importPreview.dropped}` : ''}`,
              )}
            </div>
            {importPreview.added === 0 && (
              <div
                data-planner="import-none"
                role="status"
                style={{ fontSize: 11.5, color: '#fde68a', lineHeight: 1.45 }}
              >
                {importPreview.dropped > 0
                  ? pick(
                      locale,
                      `Лимит ${COACH_PLANNER_MAX} задач — новым задачам из файла нет места.`,
                      `Limit of ${COACH_PLANNER_MAX} tasks — no room for new tasks from the file.`,
                    )
                  : L(
                      'Все задачи из файла уже есть в планёре — добавлять нечего.',
                      'All tasks from the file already exist in the planner — nothing to add.',
                    )}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={confirmImport} data-planner="import-confirm" style={btn('primary')}>
                {L('Добавить в планёр')}
              </button>
              <button
                type="button"
                onClick={() => setImportPending(null)}
                data-planner="import-cancel"
                style={btn('ghost')}
              >
                {L('Отмена')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Умные списки, списки, теги и вид (TickTick) */}
      <div style={cardStyle} data-planner="filters">
        <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{L('Умные списки')}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }} data-planner="smart-lists">
          {COACH_SMART_LISTS.map((s) => {
            const active = smart === s.id;
            const dayChip = s.id === 'all';
            const chipCount = smartCounts[s.id];
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => selectSmart(s.id)}
                aria-pressed={active}
                aria-label={
                  dayChip
                    ? pick(
                        locale,
                        `День: задач в выбранном дне — ${chipCount}`,
                        `Day: tasks on the selected day — ${chipCount}`,
                      )
                    : undefined
                }
                title={
                  dayChip
                    ? globalSearch
                      ? L('Задачи выбранного дня (сейчас поиск идёт по всем дням)')
                      : L('Задачи выбранного дня')
                    : localizedSmartHint(s.id)
                }
                data-planner="smart-chip"
                data-smart={s.id}
                data-active={active}
                data-count={chipCount}
                // Счётчик «Дня» всегда дневной, даже во время глобального
                // поиска: он не притворяется числом результатов по всем дням.
                data-count-scope={dayChip ? 'day' : 'smart'}
                data-global-search={dayChip && globalSearch ? 'true' : undefined}
                style={{
                  minHeight: 44,
                  padding: '6px 11px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  cursor: 'pointer',
                  fontSize: 11.5,
                  fontWeight: 800,
                  border: `1px solid ${active ? withAlpha(BLUE, '99') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                  background: active ? withAlpha(BLUE, '26') : 'var(--surface-2, #181d26)',
                  color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                }}
              >
                {dayChip ? L('День') : localizedSmartLabel(s.id)}
                <span style={{ opacity: 0.6, marginLeft: 5, fontVariantNumeric: 'tabular-nums' }}>{chipCount}</span>
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 6, lineHeight: 1.45 }}>
          {L(
            '«День» — задачи выбранной даты. Умный список показывает задачи по всем дням; клик по дате в календаре возвращает день.',
          )}
        </div>
        {smartCounts.overdue > 0 && smart !== 'overdue' && (
          <div
            data-planner="overdue-hint"
            style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 4, lineHeight: 1.45 }}
          >
            {pick(
              locale,
              `Просроченные не переносятся сами — их ${smartCounts.overdue}, все в списке «Просрочено».`,
              `Overdue tasks are not moved automatically — ${smartCounts.overdue} in total, all in the “Overdue” list.`,
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          {[
            { id: 'all' as const, label: L('Все'), count: listChipCounts.all },
            ...allListIds.map((id) => ({ id, label: listLabel(id), count: listChipCounts[id] ?? 0 })),
          ].map((chip) => {
            const active = filterList === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilterList(chip.id)}
                aria-pressed={active}
                data-planner="list-chip"
                data-list={chip.id}
                data-count={chip.count}
                style={{
                  minHeight: 44,
                  padding: '6px 11px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  cursor: 'pointer',
                  fontSize: 11.5,
                  fontWeight: 800,
                  border: `1px solid ${active ? withAlpha(BLUE, '99') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                  background: active ? withAlpha(BLUE, '26') : 'var(--surface-2, #181d26)',
                  color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                }}
              >
                {chip.label}
                <span style={{ opacity: 0.6, marginLeft: 5, fontVariantNumeric: 'tabular-nums' }}>{chip.count}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            data-planner="lists-toggle"
            onClick={() => {
              setListsOpen((v) => !v);
              setListError(null);
              setListNotice(null);
              setListDeleteId(null);
              setListRenameId(null);
            }}
            aria-expanded={listsOpen}
            aria-label={L('Мои списки и проекты')}
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {listsOpen
              ? L('Скрыть списки')
              : pick(locale, `＋ Списки (${userLists.items.length})`, `+ Lists (${userLists.items.length})`)}
          </button>
        </div>

        {listsOpen && (
          <div
            data-planner="lists-manager"
            role="group"
            aria-label={L('Пользовательские списки')}
            style={{
              marginTop: 8,
              padding: 10,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              background: 'var(--surface-2, #181d26)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.45 }}>
              {L(
                'Свои списки/проекты для задач. Встроенные списки остаются всегда; при удалении своего задачи переносятся во «Входящие».',
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="pf-input"
                data-planner="list-new-name"
                value={listDraftName}
                onChange={(e) => setListDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') createUserList();
                }}
                placeholder={L('Новый список: проект, курс, поездка…')}
                aria-label={L('Название нового списка')}
                maxLength={COACH_LIST_NAME_MAX}
                style={{ ...inputStyle, flex: '1 1 180px', minWidth: 0 }}
              />
              <button
                type="button"
                data-planner="list-add"
                onClick={createUserList}
                disabled={!listDraftName.trim()}
                style={{ ...btn('primary'), opacity: listDraftName.trim() ? 1 : 0.55 }}
              >
                {L('Добавить список')}
              </button>
            </div>
            {userLists.items.length === 0 && (
              <div data-planner="lists-empty" style={{ fontSize: 11.5, color: colors.textSubtle }}>
                {L(
                  'Своих списков ещё нет. Создайте первый — он появится в фильтре, карточке задачи, канбане и быстром вводе.',
                )}
              </div>
            )}
            {userLists.items.map((l) => (
              <div
                key={l.id}
                data-planner="list-row"
                data-list-id={l.id}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  padding: '6px 8px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                {listRenameId === l.id ? (
                  <>
                    <input
                      className="pf-input"
                      data-planner="list-rename-input"
                      value={listRenameName}
                      onChange={(e) => setListRenameName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRenameUserList();
                        if (e.key === 'Escape') setListRenameId(null);
                      }}
                      aria-label={pick(locale, `Новое название списка ${l.name}`, `New list name ${l.name}`)}
                      maxLength={COACH_LIST_NAME_MAX}
                      style={{ ...inputStyle, flex: '1 1 160px', minWidth: 0 }}
                    />
                    <button
                      type="button"
                      data-planner="list-rename-save"
                      onClick={commitRenameUserList}
                      style={btn('primary')}
                    >
                      {L('Сохранить')}
                    </button>
                    <button
                      type="button"
                      data-planner="list-rename-cancel"
                      onClick={() => setListRenameId(null)}
                      style={btn('ghost')}
                    >
                      {L('Отмена')}
                    </button>
                  </>
                ) : (
                  <>
                    <span
                      style={{
                        flex: '1 1 120px',
                        minWidth: 0,
                        fontSize: 12.5,
                        fontWeight: 800,
                        color: 'var(--text, #f8fafc)',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {l.name}
                    </span>
                    <button
                      type="button"
                      data-planner="list-rename"
                      onClick={() => startRenameUserList(l)}
                      aria-label={pick(locale, `Переименовать список ${l.name}`, `Rename list ${l.name}`)}
                      style={{ ...btn('ghost'), minWidth: 44 }}
                    >
                      ✎
                    </button>
                    {listDeleteId === l.id ? (
                      <>
                        <button
                          type="button"
                          data-planner="list-delete-confirm"
                          onClick={() => deleteUserList(l.id)}
                          aria-label={pick(
                            locale,
                            `Подтвердить удаление списка ${l.name}`,
                            `Confirm deleting list ${l.name}`,
                          )}
                          style={{ ...btn('danger'), minWidth: 44 }}
                        >
                          {L('Удалить')}
                        </button>
                        <button
                          type="button"
                          data-planner="list-delete-cancel"
                          onClick={() => setListDeleteId(null)}
                          style={btn('ghost')}
                        >
                          {L('Отмена')}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-planner="list-delete"
                        onClick={() => {
                          setListDeleteId(l.id);
                          setListRenameId(null);
                        }}
                        aria-label={pick(locale, `Удалить список ${l.name}`, `Delete list ${l.name}`)}
                        style={{ ...btn('ghost'), minWidth: 44 }}
                      >
                        ✕
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
            {(listError || listNotice) && (
              <div
                data-planner="lists-status"
                role="status"
                aria-live="polite"
                style={{ fontSize: 11.5, lineHeight: 1.45, color: listError ? '#fecaca' : '#bbf7d0' }}
              >
                {listError ?? listNotice}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
          <span style={{ fontSize: 10.5, color: colors.textSubtle }}>{L('Атлет:')}</span>
          <PlannerSelect
            value={athleteFilter}
            onChange={(value) => setAthleteFilter(value)}
            ariaLabel={L('Фильтр задач по атлету')}
            plannerHook="athlete-filter"
            options={[
              { value: 'all', label: L('Все атлеты') },
              { value: 'none', label: L('Без атлета') },
              ...(athleteFilter !== 'all' && athleteFilter !== 'none' && !athletes.some((a) => a.id === athleteFilter)
                ? [{ value: athleteFilter, label: nameOf(athleteFilter) }]
                : []),
              ...athletes.map((a) => ({ value: a.id, label: a.name })),
            ]}
            style={{ flex: '0 1 auto', minWidth: 150 }}
          />
        </div>

        {tagChips.length > 0 && (
          <div
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}
            data-planner="tag-filters"
          >
            {tagChips.map(({ tag, count }) => {
              const active = filterTags.some((t) => t.toLowerCase() === tag.toLowerCase());
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  aria-pressed={active}
                  title={count === 0 ? L('В этом дне задач с таким тегом нет') : undefined}
                  data-planner="tag-chip"
                  data-tag={tag}
                  data-active={active}
                  data-count={count}
                  style={{
                    minHeight: 44,
                    padding: '4px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 800,
                    border: `1px solid ${active ? 'rgba(245,158,11,0.7)' : 'rgba(245,158,11,0.28)'}`,
                    background: active ? 'rgba(245,158,11,0.2)' : 'rgba(245,158,11,0.08)',
                    color: active ? '#fde68a' : colors.textMuted,
                  }}
                >
                  {formatCoachTag(tag)}
                  <span style={{ opacity: 0.65, marginLeft: 5, fontVariantNumeric: 'tabular-nums' }}>{count}</span>
                </button>
              );
            })}
            {filterTags.length > 0 && (
              <button
                type="button"
                onClick={() => setFilterTags([])}
                data-planner="tag-clear"
                style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
              >
                {L('Сбросить теги')}
              </button>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
          <PlannerSelect
            value={filterPriority}
            onChange={(value) => setFilterPriority(value as CoachTaskPriority | 'all')}
            ariaLabel={L('Фильтр по приоритету')}
            plannerHook="priority-filter"
            options={[
              { value: 'all', label: L('Любой приоритет') },
              ...COACH_PRIORITIES.filter((p) => p !== 'none').map((p) => ({
                value: p,
                label: localizedPriority(p),
              })),
            ]}
            style={{ flex: '0 1 auto' }}
          />
          <input
            className="pf-input"
            value={filterName}
            onChange={(e) => setFilterName(e.target.value)}
            placeholder={L('Название фильтра')}
            aria-label={L('Название фильтра')}
            data-planner="filter-name"
            style={{ ...inputStyle, minHeight: 48, flex: '1 1 140px' }}
          />
          <button
            type="button"
            onClick={saveFilter}
            data-planner="filter-save"
            style={{ ...btn('ghost'), minHeight: 44, padding: '6px 10px', fontSize: 11 }}
          >
            {L('Сохранить фильтр')}
          </button>
        </div>
        {filters.items.length > 0 && (
          <div data-planner="saved-filters" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {filters.items.map((f) => {
              const active = isSavedFilterActive(f);
              return (
                <span
                  key={f.id}
                  data-planner="filter-item"
                  data-filter={f.id}
                  data-active={active}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: `1px solid ${active ? 'rgba(167,139,250,0.9)' : 'rgba(167,139,250,0.4)'}`,
                    background: active ? 'rgba(167,139,250,0.28)' : 'rgba(167,139,250,0.12)',
                    overflow: 'hidden',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => applySavedFilter(f.id)}
                    aria-pressed={active}
                    title={active ? L('Этот фильтр сейчас применён') : L('Применить фильтр')}
                    data-planner="filter-chip"
                    data-filter={f.id}
                    data-active={active}
                    style={{
                      minHeight: 44,
                      padding: '4px 10px',
                      cursor: 'pointer',
                      border: 'none',
                      background: 'transparent',
                      color: active ? 'var(--text, #f8fafc)' : '#ddd6fe',
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    {f.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => askDeleteFilter(f.id)}
                    aria-label={
                      confirmFilterDeleteId === f.id
                        ? pick(locale, `Подтвердить удаление фильтра: ${f.name}`, `Confirm deleting filter: ${f.name}`)
                        : pick(locale, `Удалить фильтр: ${f.name}`, `Delete filter: ${f.name}`)
                    }
                    data-planner="filter-remove"
                    data-filter={f.id}
                    data-confirm={confirmFilterDeleteId === f.id ? 'true' : undefined}
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      padding: '4px 9px',
                      cursor: 'pointer',
                      border: 'none',
                      borderLeft: '1px solid rgba(167,139,250,0.3)',
                      background: confirmFilterDeleteId === f.id ? 'rgba(239,68,68,0.22)' : 'transparent',
                      color: confirmFilterDeleteId === f.id ? '#fecaca' : colors.textMuted,
                      fontSize: 10.5,
                      fontWeight: 800,
                    }}
                  >
                    {confirmFilterDeleteId === f.id ? L('Точно?') : '✕'}
                  </button>
                </span>
              );
            })}
          </div>
        )}

        <input
          type="search"
          className="pf-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L('Поиск по задачам, заметкам, тегам')}
          aria-label={L('Поиск по задачам')}
          data-planner="search"
          style={{ ...inputStyle, width: '100%', marginTop: 8 }}
        />

        {query.trim() && (
          <div
            data-planner="search-scope"
            style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 4, lineHeight: 1.45 }}
          >
            {smart === 'all'
              ? L('Поиск идёт по всем дням — выбранный день не ограничивает выдачу.')
              : pick(
                  locale,
                  `Поиск идёт внутри списка «${scopeLabel}».`,
                  `Search runs within the list “${scopeLabel}”.`,
                )}
          </div>
        )}

        {filtersActive && (
          <div
            data-planner="filter-status"
            role="status"
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              alignItems: 'center',
              marginTop: 8,
              fontSize: 11.5,
              color: colors.textMuted,
            }}
          >
            <span>
              {hiddenByFilters > 0
                ? pick(
                    locale,
                    `Скрыто фильтрами: ${hiddenByFilters} из ${unfilteredTotal}`,
                    `Hidden by filters: ${hiddenByFilters} of ${unfilteredTotal}`,
                  )
                : L('Фильтры включены')}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              data-planner="filter-reset"
              style={{ ...btn('ghost'), minHeight: 44, padding: '2px 10px', fontSize: 11 }}
            >
              {L('Сбросить фильтры')}
            </button>
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
          <div
            role="group"
            aria-label={L('Вид задач')}
            data-planner="views"
            style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}
          >
            {(Object.keys(VIEW_LABELS) as PlannerView[]).map((v) => {
              const active = view === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    if (v === 'week') {
                      // Вход в «Неделю» — обзор 7 дней от выбранной даты;
                      // умный список уступает место полосе дней.
                      setSmart('all');
                      setWeekAnchor(selected);
                    }
                    setView(v);
                  }}
                  aria-pressed={active}
                  data-planner="view"
                  data-view={v}
                  data-active={active}
                  style={{
                    minHeight: 44,
                    padding: '6px 11px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    fontSize: 11.5,
                    fontWeight: 800,
                    border: `1px solid ${active ? withAlpha(BLUE, '99') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                    background: active ? withAlpha(BLUE, '26') : 'var(--surface-2, #181d26)',
                    color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                  }}
                >
                  {L(VIEW_LABELS[v])}
                </button>
              );
            })}
          </div>
          {view === 'list' && (
            <PlannerSelect
              value={groupBy}
              onChange={(value) => setGroupBy(value as CoachGroupBy)}
              ariaLabel={L('Группировка задач')}
              plannerHook="group-by"
              options={GROUP_OPTIONS.map((g) => ({ value: g, label: L(GROUP_LABELS[g]) }))}
              style={{ flex: '0 1 auto' }}
            />
          )}
          <PlannerSelect
            value={sortBy}
            onChange={(value) => setSortBy(value as CoachSortBy)}
            ariaLabel={L('Сортировка задач')}
            plannerHook="sort-by"
            options={SORT_OPTIONS.map((s) => ({ value: s, label: L(SORT_LABELS[s]) }))}
            style={{ flex: '0 1 auto' }}
          />
          {smart === 'done' ? (
            <span
              data-planner="show-done-note"
              style={{ fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.4, maxWidth: 200 }}
            >
              {L('В «Сделано» скрывать нечего — это и есть сделанные задачи.')}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setShowDone((v) => !v)}
              aria-pressed={!showDone}
              data-planner="show-done"
              data-hidden={!showDone}
              style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
            >
              {showDone ? L('Скрыть сделанные') : L('Показать сделанные')}
            </button>
          )}
          <button
            type="button"
            onClick={toggleBulkMode}
            aria-pressed={bulkMode}
            data-planner="bulk-toggle"
            data-active={bulkMode}
            style={{ ...btn(bulkMode ? 'primary' : 'ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
          >
            {bulkMode ? L('Готово', 'Done') : L('Выбрать', 'Select')}
          </button>
        </div>
      </div>

      {/* Шаблоны задач / рутины */}
      <div style={cardStyle} data-planner="templates">
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            {L('Шаблоны и рутины', 'Templates & routines')}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              data-planner="templates-count"
              style={{ fontSize: 11, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}
            >
              {templates.items.length}/{COACH_TEMPLATES_MAX}
            </span>
            <button
              type="button"
              onClick={() => {
                setTemplatesOpen((v) => !v);
                setTemplateNotice(null);
                setTemplateDeleteId(null);
                setTemplateRenameId(null);
              }}
              aria-expanded={templatesOpen}
              aria-controls="planner-templates-panel"
              data-planner="templates-toggle"
              style={{ ...btn('ghost'), minHeight: 44, padding: '4px 12px', fontSize: 11.5 }}
            >
              {templatesOpen ? L('Скрыть шаблоны', 'Hide templates') : L('Шаблоны', 'Templates')}
            </button>
          </div>
        </div>
        {templatesOpen && (
          <div id="planner-templates-panel" data-planner="templates-panel" style={{ marginTop: 8 }}>
            <div style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.5 }}>
              {L(
                'Рутины и наборы дел: сохраните задачу из карточки или быстрого ввода, затем применяйте в выбранный день или сегодня.',
                'Routines and task sets: save a task from its card or from quick add, then apply it to the selected day or today.',
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
              <input
                className="pf-input"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder={L('Название шаблона (необязательно)', 'Template name (optional)')}
                aria-label={L('Название нового шаблона', 'New template name')}
                maxLength={COACH_TEMPLATE_NAME_MAX}
                data-planner="template-name"
                style={{ ...inputStyle, flex: '1 1 180px', minWidth: 0 }}
              />
              <button
                type="button"
                onClick={saveQuickAsTemplate}
                data-planner="template-add"
                style={{ ...btn('ghost'), minHeight: 44, padding: '6px 12px', fontSize: 11.5 }}
              >
                {L('Сохранить из быстрого ввода', 'Save from quick add')}
              </button>
            </div>
            {templateNotice && (
              <div
                data-planner="templates-notice"
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 8,
                  padding: '6px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: `1px solid ${withAlpha(BLUE, '3d')}`,
                  background: withAlpha(BLUE, '12'),
                  fontSize: 11.5,
                  color: '#bfdbfe',
                  lineHeight: 1.45,
                }}
              >
                <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>{templateNotice}</span>
                <button
                  type="button"
                  onClick={() => setTemplateNotice(null)}
                  aria-label={L('Скрыть сообщение о шаблоне', 'Dismiss template message')}
                  data-planner="templates-notice-dismiss"
                  style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '2px 9px', fontSize: 11.5 }}
                >
                  ✕
                </button>
              </div>
            )}
            {templates.items.length === 0 && (
              <div
                data-planner="templates-empty"
                style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 8, lineHeight: 1.45 }}
              >
                {L(
                  'Шаблонов пока нет — сохраните задачу из её карточки («В шаблон») или из быстрого ввода.',
                  'No templates yet — save a task from its card (“Save as template”) or from quick add.',
                )}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
              {templates.items.map((tpl) => {
                const renaming = templateRenameId === tpl.id;
                const deleting = templateDeleteId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    data-planner="template-row"
                    data-template-id={tpl.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: 'var(--surface-2, #181d26)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    {renaming ? (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                          className="pf-input"
                          value={templateRenameName}
                          onChange={(e) => setTemplateRenameName(e.target.value)}
                          aria-label={L('Новое название шаблона', 'New template name')}
                          maxLength={COACH_TEMPLATE_NAME_MAX}
                          data-planner="template-rename-input"
                          style={{ ...inputStyle, flex: '1 1 160px', minWidth: 0 }}
                        />
                        <button
                          type="button"
                          onClick={saveTemplateRename}
                          data-planner="template-rename-save"
                          style={{ ...btn('primary'), minHeight: 44, padding: '4px 12px', fontSize: 11.5 }}
                        >
                          {L('Сохранить', 'Save')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTemplateRenameId(null);
                            setTemplateRenameName('');
                          }}
                          data-planner="template-rename-cancel"
                          style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11.5 }}
                        >
                          {L('Отмена', 'Cancel')}
                        </button>
                      </div>
                    ) : (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div
                          data-planner="template-name-label"
                          style={{
                            fontSize: 12.5,
                            fontWeight: 800,
                            color: 'var(--text, #f8fafc)',
                            wordBreak: 'break-word',
                          }}
                        >
                          {tpl.name}
                        </div>
                        <div style={{ fontSize: 10.5, color: colors.textSubtle, wordBreak: 'break-word' }}>
                          {tpl.title}
                          {tpl.time ? ` · ${tpl.time}` : ''}
                          {(tpl.tags ?? []).length > 0
                            ? ` · ${(tpl.tags ?? []).map((tag) => formatCoachTag(tag)).join(' ')}`
                            : ''}
                        </div>
                      </div>
                    )}
                    {!renaming && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() => applyTemplate(tpl, today)}
                          data-planner="template-apply-today"
                          data-template-id={tpl.id}
                          style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
                        >
                          {L('Сегодня', 'Today')}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyTemplate(tpl, selected)}
                          data-planner="template-apply-date"
                          data-template-id={tpl.id}
                          style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
                        >
                          {L('На выбранный день', 'To selected day')}
                        </button>
                        <button
                          type="button"
                          onClick={() => startTemplateRename(tpl)}
                          data-planner="template-rename"
                          data-template-id={tpl.id}
                          style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
                        >
                          {L('Переименовать', 'Rename')}
                        </button>
                        <button
                          type="button"
                          onClick={() => askRemoveTemplate(tpl.id)}
                          data-planner="template-remove"
                          data-template-id={tpl.id}
                          aria-label={
                            deleting
                              ? L('Подтвердить удаление шаблона', 'Confirm template deletion')
                              : L('Удалить шаблон', 'Delete template')
                          }
                          style={{ ...btn('danger'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
                        >
                          {deleting ? L('Точно?', 'Sure?') : L('Удалить', 'Delete')}
                        </button>
                        {deleting && (
                          <button
                            type="button"
                            onClick={() => setTemplateDeleteId(null)}
                            data-planner="template-delete-cancel"
                            style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
                          >
                            {L('Отмена', 'Cancel')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Что подтягивать из приложения */}
      <div style={cardStyle} data-planner="sources">
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            {L('Подтягивать в планёр')}
          </div>
          <div style={{ fontSize: 11, color: colors.textSubtle }}>
            {pick(
              locale,
              `${sources.length}/${AGENDA_SOURCES.length} включено`,
              `${sources.length}/${AGENDA_SOURCES.length} enabled`,
            )}
          </div>
        </div>
        <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 4, lineHeight: 1.5 }}>
          {L(
            'События из разделов появляются в календаре сами и перечитываются при возврате на вкладку. Отмечаются они в своём разделе — планёр их не меняет.',
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          {AGENDA_SOURCES.map((src) => {
            const active = sources.includes(src.id);
            return (
              <button
                key={src.id}
                type="button"
                onClick={() => toggleSource(src.id)}
                aria-pressed={active}
                title={pick(locale, src.hint, SOURCE_EN[src.id].hint)}
                data-planner="source-chip"
                data-source={src.id}
                data-active={active}
                data-count={sourceCounts[src.id]}
                style={{
                  minHeight: 44,
                  padding: '6px 11px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  cursor: 'pointer',
                  fontSize: 11.5,
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: `1px solid ${active ? withAlpha(src.color, '99') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                  background: active ? withAlpha(src.color, '26') : 'var(--surface-2, #181d26)',
                  color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                  opacity: active ? 1 : 0.72,
                }}
              >
                <span aria-hidden="true" style={{ display: 'inline-flex' }}>
                  <NativeIcon name={AGENDA_SOURCE_ICONS[src.id] ?? 'calendar'} size={13} />
                </span>
                {pick(locale, src.label, SOURCE_EN[src.id].label)}
                <span style={{ opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>{sourceCounts[src.id]}</span>
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            data-planner="source-refresh"
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {L('Обновить')}
          </button>
          {sources.length < AGENDA_SOURCES.length && (
            <button
              type="button"
              onClick={enableAllSources}
              data-planner="source-all"
              style={{ ...btn('ghost'), fontSize: 12 }}
            >
              {L('Включить всё')}
            </button>
          )}
        </div>
      </div>

      {/* Задачи: день или умный список; виды «список / канбан / матрица» */}
      <div style={cardStyle} data-planner="day" data-view={view} data-smart={smart}>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text, #f8fafc)' }} data-planner="scope-label">
            {scopeLabel}
          </div>
          <div style={{ fontSize: 11.5, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
            {pick(
              locale,
              `${scopeProgress.done}/${scopeProgress.total} сделано${smart === 'all' && dayAgenda.length > 0 ? ` · ${dayAgenda.length} из приложения` : ''}`,
              `${scopeProgress.done}/${scopeProgress.total} done${smart === 'all' && dayAgenda.length > 0 ? ` · ${dayAgenda.length} from the app` : ''}`,
            )}
          </div>
        </div>

        {bulkMode && (
          <div
            data-planner="bulk-bar"
            role="group"
            aria-label={L('Массовые действия', 'Bulk actions')}
            style={{
              display: 'flex',
              gap: 6,
              flexWrap: 'wrap',
              alignItems: 'center',
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: `1px solid ${withAlpha(BLUE, '3d')}`,
              background: withAlpha(BLUE, '10'),
            }}
          >
            <span
              data-planner="bulk-count"
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {pick(locale, `Выбрано: ${bulkValidIds.length}`, `Selected: ${bulkValidIds.length}`)}
            </span>
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              data-planner="bulk-all"
              style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
            >
              {renderedTasks.length > 0 && renderedTasks.every((t) => bulkSelected.includes(t.id))
                ? L('Снять выбор', 'Clear selection')
                : L('Выбрать всё', 'Select all')}
            </button>
            <button
              type="button"
              onClick={bulkMarkDone}
              disabled={bulkValidIds.length === 0}
              data-planner="bulk-complete"
              style={{
                ...btn('ghost'),
                minHeight: 44,
                padding: '4px 10px',
                fontSize: 11,
                opacity: bulkValidIds.length === 0 ? 0.45 : 1,
              }}
            >
              {L('Отметить выполненными', 'Mark done')}
            </button>
            <button
              type="button"
              onClick={bulkDeleteSelected}
              disabled={bulkValidIds.length === 0}
              data-planner="bulk-delete"
              data-confirm={bulkConfirmDelete}
              style={{
                ...btn('danger'),
                minHeight: 44,
                padding: '4px 10px',
                fontSize: 11,
                opacity: bulkValidIds.length === 0 ? 0.45 : 1,
              }}
            >
              {bulkConfirmDelete ? L('Точно?', 'Sure?') : L('Удалить', 'Delete')}
            </button>
            {bulkConfirmDelete && (
              <button
                type="button"
                onClick={() => setBulkConfirmDelete(false)}
                data-planner="bulk-delete-cancel"
                style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
              >
                {L('Отмена', 'Cancel')}
              </button>
            )}
            <span style={{ flex: '1 1 auto' }} />
            <button
              type="button"
              onClick={toggleBulkMode}
              data-planner="bulk-close"
              style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
            >
              {L('Готово', 'Done')}
            </button>
          </div>
        )}

        {bulkNotice && (
          <div
            data-planner="bulk-notice"
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: `1px solid ${withAlpha(BLUE, '3d')}`,
              background: withAlpha(BLUE, '12'),
              fontSize: 11.5,
              color: '#bfdbfe',
            }}
          >
            <span style={{ flex: '1 1 auto', minWidth: 0, wordBreak: 'break-word' }}>{bulkNotice}</span>
            {lastBulkDeleted && lastBulkDeleted.length > 0 && (
              <button
                type="button"
                onClick={undoBulkDelete}
                data-planner="bulk-undo"
                style={{
                  ...btn('ghost'),
                  minHeight: 44,
                  padding: '2px 10px',
                  fontSize: 11,
                  color: 'var(--text, #f8fafc)',
                }}
              >
                {L('Вернуть', 'Restore')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setBulkNotice(null);
                setLastBulkDeleted(null);
              }}
              aria-label={L('Скрыть сообщение', 'Dismiss message')}
              data-planner="bulk-notice-dismiss"
              style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '2px 8px', fontSize: 11 }}
            >
              ✕
            </button>
          </div>
        )}

        {globalSearch && (
          <div
            data-planner="search-all"
            data-planner-search="all"
            data-capped={searchCapped ? 'true' : undefined}
            data-shown={renderedTasks.length}
            data-total={scopeTasks.length}
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: `1px solid ${withAlpha(BLUE, '3d')}`,
              background: withAlpha(BLUE, '12'),
              fontSize: 11.5,
              color: colors.textMuted,
            }}
          >
            <span style={{ flex: '1 1 auto', minWidth: 0, lineHeight: 1.45 }}>
              {searchCapped
                ? pick(
                    locale,
                    `Показано ${renderedTasks.length} из ${scopeTasks.length} — уточните запрос, чтобы увидеть остальные.`,
                    `Showing ${renderedTasks.length} of ${scopeTasks.length} — refine the query to see the rest.`,
                  )
                : pick(
                    locale,
                    `Поиск по всем дням: ${scopeTasks.length} — показаны все дни.`,
                    `Search across all days: ${scopeTasks.length} — all days shown.`,
                  )}
            </span>
            <button
              type="button"
              onClick={() => setQuery('')}
              data-planner="search-clear"
              style={{ ...btn('ghost'), minHeight: 44, padding: '6px 12px', fontSize: 11.5 }}
            >
              {L('Сбросить поиск')}
            </button>
          </div>
        )}

        {error === PLANNER_STORAGE_FAIL && (
          <div
            data-planner="error"
            role="alert"
            style={{
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid rgba(239,68,68,0.35)',
              background: 'rgba(239,68,68,0.10)',
              fontSize: 11.5,
              color: '#fecaca',
              lineHeight: 1.45,
            }}
          >
            {L(error)}
          </div>
        )}

        {deeplinkNotice && (
          <div
            data-planner="deeplink-notice"
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid rgba(245,158,11,0.35)',
              background: 'rgba(245,158,11,0.10)',
              fontSize: 11.5,
              color: '#fde68a',
              lineHeight: 1.45,
            }}
          >
            <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>{L(deeplinkNotice)}</span>
            <button
              type="button"
              onClick={() => setDeeplinkNotice(null)}
              aria-label={L('Скрыть сообщение о ненайденной задаче')}
              data-planner="deeplink-notice-dismiss"
              style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
            >
              ✕
            </button>
          </div>
        )}

        {snoozeNotice && (
          <div
            data-planner="notice"
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: `1px solid ${withAlpha(BLUE, '3d')}`,
              background: withAlpha(BLUE, '12'),
              fontSize: 11.5,
              color: colors.textMuted,
              lineHeight: 1.45,
            }}
          >
            <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>{L(snoozeNotice)}</span>
            <button
              type="button"
              onClick={() => setSnoozeNotice(null)}
              aria-label={L('Скрыть сообщение')}
              data-planner="notice-dismiss"
              style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
            >
              ✕
            </button>
          </div>
        )}

        {lastDeleted && (
          <div
            data-planner="undo-delete"
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid rgba(239,68,68,0.3)',
              background: 'rgba(239,68,68,0.08)',
              fontSize: 11.5,
              color: '#fecaca',
            }}
          >
            <span style={{ flex: '1 1 auto', minWidth: 0, wordBreak: 'break-word' }}>
              {lastDeleted.removed.length > 1
                ? pick(
                    locale,
                    `Удалено вхождений серии: ${lastDeleted.removed.length} · «${lastDeleted.removed[0]?.title ?? ''}»`,
                    `Deleted series occurrences: ${lastDeleted.removed.length} · “${lastDeleted.removed[0]?.title ?? ''}”`,
                  )
                : pick(
                    locale,
                    `Удалено: «${lastDeleted.removed[0]?.title ?? ''}»`,
                    `Deleted: “${lastDeleted.removed[0]?.title ?? ''}”`,
                  )}
            </span>
            <button
              type="button"
              onClick={undoDelete}
              data-planner="undo-delete-button"
              style={{
                ...btn('ghost'),
                minHeight: 44,
                padding: '2px 10px',
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
              }}
            >
              {L('Вернуть')}
            </button>
            <button
              type="button"
              onClick={() => setLastDeleted(null)}
              aria-label={L('Скрыть сообщение об удалении')}
              data-planner="undo-dismiss"
              style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '2px 8px', fontSize: 11 }}
            >
              ✕
            </button>
          </div>
        )}

        {scopeTasks.length === 0 && scopeProgress.total > 0 && (
          <div data-planner="hidden-done" style={{ fontSize: 12, color: colors.textMuted, marginTop: 8 }}>
            {L('Все задачи здесь уже сделаны — включите «Показать сделанные», чтобы их увидеть.')}
          </div>
        )}

        {view === 'list' && groupBy === 'none' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {scopeTasks.length === 0 && scopeProgress.total === 0 && (
              <div data-planner="empty-hint" style={{ fontSize: 12, color: colors.textMuted }}>
                {filtersActive && unfilteredTotal > 0
                  ? pick(
                      locale,
                      `Под фильтры ничего не подходит — скрыто ${hiddenByFilters} из ${unfilteredTotal}.`,
                      `Nothing matches the filters — ${hiddenByFilters} of ${unfilteredTotal} hidden.`,
                    )
                  : smart !== 'all'
                    ? L('В этом списке задач нет.')
                    : dayAgenda.length > 0
                      ? L('Своих задач нет — ниже события из приложения.')
                      : L('На этот день задач нет.')}
              </div>
            )}
            {renderedTasks.map((t) => renderTask(t))}
          </div>
        )}

        {view === 'list' && groupBy !== 'none' && (
          <div data-planner="groups" style={{ marginTop: 10 }}>
            {scopeTasks.length === 0 && scopeProgress.total === 0 && (
              <div data-planner="empty-hint" style={{ fontSize: 12, color: colors.textMuted }}>
                {filtersActive && unfilteredTotal > 0
                  ? pick(
                      locale,
                      `Под фильтры ничего не подходит — скрыто ${hiddenByFilters} из ${unfilteredTotal}.`,
                      `Nothing matches the filters — ${hiddenByFilters} of ${unfilteredTotal} hidden.`,
                    )
                  : smart !== 'all'
                    ? L('В этом списке задач нет.')
                    : L('На этот день задач нет.')}
              </div>
            )}
            {groupCoachTasks(renderedTasks, groupBy, sortBy).map((group) => (
              <div key={group.key} data-planner="group" data-group={group.key} style={{ marginTop: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 6,
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: colors.textSubtle, letterSpacing: 0.2 }}>
                    {localizedGroupLabel(group)}
                  </div>
                  <div style={{ fontSize: 10.5, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
                    {group.items.length}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {group.items.map((t) => renderTask(t))}
                </div>
              </div>
            ))}
          </div>
        )}

        {view === 'kanban' && (
          <div
            data-planner="kanban"
            style={{ display: 'flex', gap: 8, overflowX: 'auto', marginTop: 10, paddingBottom: 4 }}
          >
            {allListIds.map((listId) => {
              const items = renderedTasks.filter((t) => coachTaskList(t) === listId);
              const dragOver = dragOverList === listId;
              return (
                <div
                  key={listId}
                  data-planner="kanban-column"
                  data-list={listId}
                  data-count={items.length}
                  data-drag-over={dragOver}
                  onDragOver={(e) => {
                    if (!dragTaskId) return;
                    e.preventDefault();
                    if (dragOverList !== listId) setDragOverList(listId);
                  }}
                  onDragLeave={(e) => {
                    if (e.currentTarget === e.target && dragOverList === listId) setDragOverList(null);
                  }}
                  onDrop={(e) => dropTaskOnList(e, listId)}
                  style={{
                    flex: '0 0 236px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 8,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: `1px solid ${dragOver ? withAlpha(BLUE, '99') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                    background: dragOver ? withAlpha(BLUE, '12') : 'var(--surface-1, #12161d)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                      gap: 6,
                      fontSize: 11.5,
                      fontWeight: 800,
                      color: '#c7d2fe',
                    }}
                  >
                    <span>{listLabel(listId)}</span>
                    <span style={{ color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}>{items.length}</span>
                  </div>
                  {items.length === 0 && (
                    <div
                      data-planner="kanban-empty"
                      style={{ fontSize: 11, color: colors.textSubtle, padding: '6px 2px', lineHeight: 1.4 }}
                    >
                      {filtersActive
                        ? L('Пусто — под фильтры задач нет', 'Empty — no tasks match the filters')
                        : L('Пусто — новых задач в этом списке нет', 'Empty — no new tasks in this list')}
                    </div>
                  )}
                  {items.map((t) => renderTask(t))}
                </div>
              );
            })}
          </div>
        )}

        {view === 'matrix' && (
          <div
            data-planner="matrix"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 10 }}
          >
            {COACH_QUADRANTS.map((q) => {
              const items = renderedTasks.filter((t) => coachQuadrant(t, today) === q.id);
              return (
                <div
                  key={q.id}
                  data-planner="matrix-cell"
                  data-quadrant={q.id}
                  data-count={items.length}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 8,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: `1px solid ${withAlpha(q.color, '3d')}`,
                    background: withAlpha(q.color, '0d'),
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 800, color: q.color }}>
                    {pick(locale, q.label, QUADRANT_EN[q.id].label)}
                    <span style={{ color: colors.textSubtle, marginLeft: 5, fontVariantNumeric: 'tabular-nums' }}>
                      {items.length}
                    </span>
                  </div>
                  <div style={{ fontSize: 10, color: colors.textSubtle, marginTop: -4 }}>
                    {pick(locale, q.hint, QUADRANT_EN[q.id].hint)}
                  </div>
                  {items.length === 0 && (
                    <div
                      data-planner="matrix-empty"
                      style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.4 }}
                    >
                      {filtersActive ? L('Под фильтры здесь задач нет') : L('Нет задач в этом квадранте')}
                    </div>
                  )}
                  {items.map((t) => renderTask(t))}
                </div>
              );
            })}
          </div>
        )}

        {view === 'week' && (
          <div
            data-planner="week"
            style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10, minWidth: 0 }}
          >
            {weekGroups.map((g) => {
              const isSelectedDay = g.date === selected;
              const dayTitle =
                g.date === today
                  ? pick(
                      locale,
                      `Сегодня · ${fmtCoachDateLabel(g.date, today)}`,
                      `Today · ${fmtDateLabel(g.date, today, locale)}`,
                    )
                  : g.date === shiftIsoDate(today, 1)
                    ? pick(
                        locale,
                        `Завтра · ${fmtCoachDateLabel(g.date, today)}`,
                        `Tomorrow · ${fmtDateLabel(g.date, today, locale)}`,
                      )
                    : fmtDateLabel(g.date, today, locale);
              return (
                <div
                  key={g.date}
                  data-planner="week-day"
                  data-date={g.date}
                  data-count={g.tasks.length}
                  data-auto-count={g.auto.length}
                  data-selected={isSelectedDay}
                  data-today={g.date === today}
                  onDragOver={(e) => {
                    if (dragTaskId) e.preventDefault();
                  }}
                  onDrop={(e) => dropTaskOnDate(e, g.date)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 8,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: `1px solid ${isSelectedDay ? withAlpha(BLUE, '66') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                    background: isSelectedDay ? withAlpha(BLUE, '0f') : 'var(--surface-1, #12161d)',
                    minWidth: 0,
                  }}
                >
                  <button
                    type="button"
                    className="pf-focus"
                    onClick={() => selectIso(g.date)}
                    aria-pressed={isSelectedDay}
                    aria-label={pick(
                      locale,
                      `${dayTitle}: задач ${g.tasks.length}${g.auto.length > 0 ? `, событий ${g.auto.length}` : ''}`,
                      `${dayTitle}: tasks ${g.tasks.length}${g.auto.length > 0 ? `, events ${g.auto.length}` : ''}`,
                    )}
                    data-planner="week-day-head"
                    data-date={g.date}
                    data-selected={isSelectedDay}
                    style={{
                      minHeight: 44,
                      width: '100%',
                      boxSizing: 'border-box',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      border: `1px solid ${isSelectedDay ? withAlpha(BLUE, '88') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                      background: isSelectedDay ? withAlpha(BLUE, '22') : 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      fontFamily: 'inherit',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 800 }}>{dayTitle}</span>
                    <span
                      style={{
                        fontSize: 10.5,
                        color: colors.textSubtle,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {g.tasks.length > 0
                        ? pick(locale, `задач: ${g.tasks.length}`, `tasks: ${g.tasks.length}`)
                        : L('нет задач', 'no tasks')}
                      {g.auto.length > 0
                        ? pick(locale, ` · событий: ${g.auto.length}`, ` · events: ${g.auto.length}`)
                        : ''}
                    </span>
                  </button>
                  {g.tasks.length === 0 && g.auto.length === 0 && (
                    <div
                      data-planner="week-empty"
                      style={{ fontSize: 11.5, color: colors.textMuted, padding: '2px 2px' }}
                    >
                      {L('На этот день задач нет.')}
                    </div>
                  )}
                  {g.tasks.length === 0 && g.auto.length > 0 && (
                    <div
                      data-planner="week-empty"
                      style={{ fontSize: 11.5, color: colors.textMuted, padding: '2px 2px' }}
                    >
                      {L('Своих задач нет — ниже события из приложения.')}
                    </div>
                  )}
                  {g.tasks.map((t) => renderTask(t))}
                  {g.auto.map((ev) => {
                    const meta = agendaSourceMeta(ev.source, locale);
                    return (
                      <div
                        key={ev.id}
                        data-planner="week-auto"
                        data-date={g.date}
                        data-source={ev.source}
                        data-done={ev.done}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: `1px solid ${withAlpha(meta.color, '33')}`,
                          background: ev.done ? 'var(--surface-1, #12161d)' : withAlpha(meta.color, '14'),
                          opacity: ev.done ? 0.62 : 1,
                          boxShadow: `inset 3px 0 0 ${meta.color}`,
                          minWidth: 0,
                        }}
                      >
                        <span aria-hidden="true" style={{ display: 'inline-flex', marginTop: 2 }}>
                          <NativeIcon name={AGENDA_SOURCE_ICONS[meta.id] ?? 'calendar'} size={12} />
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: 'var(--text, #f8fafc)',
                              wordBreak: 'break-word',
                              textDecoration: ev.done ? 'line-through' : undefined,
                            }}
                          >
                            {ev.title}
                          </div>
                          {ev.detail && (
                            <div style={{ fontSize: 10.5, color: colors.textMuted, marginTop: 2, lineHeight: 1.4 }}>
                              {ev.detail}
                            </div>
                          )}
                        </div>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: meta.color,
                            fontVariantNumeric: 'tabular-nums',
                            flexShrink: 0,
                          }}
                        >
                          {ev.time}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {view === 'agenda' && (
          <div
            data-planner="agenda"
            style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10, minWidth: 0 }}
          >
            <div
              role="group"
              aria-label={L('Период повестки', 'Agenda period')}
              data-planner="agenda-range"
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
            >
              {([7, 30] as const).map((days) => {
                const active = agendaDays === days;
                return (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setAgendaDays(days)}
                    aria-pressed={active}
                    data-planner="agenda-range-btn"
                    data-days={days}
                    data-active={active}
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      padding: '6px 12px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      fontSize: 11.5,
                      fontWeight: 800,
                      border: `1px solid ${active ? withAlpha(BLUE, '99') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                      background: active ? withAlpha(BLUE, '26') : 'var(--surface-2, #181d26)',
                      color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                    }}
                  >
                    {pick(locale, `${days} дней`, `${days} days`)}
                  </button>
                );
              })}
              <span style={{ fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.4 }}>
                {L('сначала просроченные, затем ближайшие дни', 'overdue first, then upcoming days')}
              </span>
            </div>
            {agendaGroups.length === 0 && (
              <div data-planner="agenda-empty" style={{ fontSize: 12, color: colors.textMuted, lineHeight: 1.45 }}>
                {filtersActive && unfilteredTotal > 0
                  ? pick(
                      locale,
                      `Под фильтры ничего не подходит — скрыто ${hiddenByFilters} из ${unfilteredTotal}.`,
                      `Nothing matches the filters — ${hiddenByFilters} of ${unfilteredTotal} hidden.`,
                    )
                  : L(
                      'В повестке пока пусто — на ближайшие дни задач и событий нет.',
                      'Agenda is empty — no tasks or events for the coming days.',
                    )}
              </div>
            )}
            {agendaGroups.map((g) => {
              const isSelectedDay = g.date === selected;
              const dayTitle =
                g.date === today
                  ? pick(
                      locale,
                      `Сегодня · ${fmtCoachDateLabel(g.date, today)}`,
                      `Today · ${fmtDateLabel(g.date, today, locale)}`,
                    )
                  : g.date === shiftIsoDate(today, 1)
                    ? pick(
                        locale,
                        `Завтра · ${fmtCoachDateLabel(g.date, today)}`,
                        `Tomorrow · ${fmtDateLabel(g.date, today, locale)}`,
                      )
                    : fmtDateLabel(g.date, today, locale);
              const headTitle = g.overdue
                ? pick(
                    locale,
                    `Просрочено · ${fmtCoachDateLabel(g.date, today)}`,
                    `Overdue · ${fmtDateLabel(g.date, today, locale)}`,
                  )
                : dayTitle;
              const total = g.tasks.length + g.auto.length;
              return (
                <div
                  key={g.date}
                  data-planner="agenda-day"
                  data-date={g.date}
                  data-count={g.tasks.length}
                  data-auto-count={g.auto.length}
                  data-total={total}
                  data-overdue={g.overdue}
                  data-today={g.date === today}
                  data-selected={isSelectedDay}
                  onDragOver={(e) => {
                    if (dragTaskId) e.preventDefault();
                  }}
                  onDrop={(e) => dropTaskOnDate(e, g.date)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 8,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: `1px solid ${
                      g.overdue
                        ? 'rgba(245,158,11,0.35)'
                        : isSelectedDay
                          ? withAlpha(BLUE, '66')
                          : 'var(--border-subtle, rgba(255,255,255,0.08))'
                    }`,
                    background: g.overdue
                      ? 'rgba(245,158,11,0.05)'
                      : isSelectedDay
                        ? withAlpha(BLUE, '0f')
                        : 'var(--surface-1, #12161d)',
                    minWidth: 0,
                  }}
                >
                  <button
                    type="button"
                    className="pf-focus"
                    onClick={() => selectIso(g.date)}
                    aria-pressed={isSelectedDay}
                    aria-label={pick(
                      locale,
                      `${headTitle}: задач ${g.tasks.length}, событий ${g.auto.length}`,
                      `${headTitle}: tasks ${g.tasks.length}, events ${g.auto.length}`,
                    )}
                    data-planner="agenda-day-head"
                    data-date={g.date}
                    data-selected={isSelectedDay}
                    style={{
                      minHeight: 44,
                      width: '100%',
                      boxSizing: 'border-box',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      border: `1px solid ${
                        isSelectedDay
                          ? withAlpha(BLUE, '88')
                          : g.overdue
                            ? 'rgba(245,158,11,0.4)'
                            : 'var(--border-subtle, rgba(255,255,255,0.08))'
                      }`,
                      background: isSelectedDay ? withAlpha(BLUE, '22') : 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      fontFamily: 'inherit',
                      textAlign: 'left',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: g.overdue ? colors.warning : 'var(--text, #f8fafc)',
                      }}
                    >
                      {headTitle}
                    </span>
                    <span
                      style={{
                        fontSize: 10.5,
                        color: colors.textSubtle,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {g.tasks.length > 0
                        ? pick(locale, `задач: ${g.tasks.length}`, `tasks: ${g.tasks.length}`)
                        : L('нет задач', 'no tasks')}
                      {g.auto.length > 0
                        ? pick(locale, ` · событий: ${g.auto.length}`, ` · events: ${g.auto.length}`)
                        : ''}
                    </span>
                  </button>
                  {total === 0 && (
                    <div
                      data-planner="agenda-day-empty"
                      style={{ fontSize: 11.5, color: colors.textMuted, padding: '2px 2px' }}
                    >
                      {L('На этот день задач нет.', 'No tasks for this day.')}
                    </div>
                  )}
                  {g.tasks.map((t) => renderTask(t))}
                  {g.auto.map((ev) => {
                    const meta = agendaSourceMeta(ev.source, locale);
                    return (
                      <div
                        key={ev.id}
                        data-planner="agenda-auto"
                        data-date={g.date}
                        data-source={ev.source}
                        data-done={ev.done}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: `1px solid ${withAlpha(meta.color, '33')}`,
                          background: ev.done ? 'var(--surface-1, #12161d)' : withAlpha(meta.color, '14'),
                          opacity: ev.done ? 0.62 : 1,
                          boxShadow: `inset 3px 0 0 ${meta.color}`,
                          minWidth: 0,
                        }}
                      >
                        <span aria-hidden="true" style={{ display: 'inline-flex', marginTop: 2 }}>
                          <NativeIcon name={AGENDA_SOURCE_ICONS[meta.id] ?? 'calendar'} size={12} />
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: 'var(--text, #f8fafc)',
                              wordBreak: 'break-word',
                              textDecoration: ev.done ? 'line-through' : undefined,
                            }}
                          >
                            {ev.title}
                          </div>
                          {ev.detail && (
                            <div style={{ fontSize: 10.5, color: colors.textMuted, marginTop: 2, lineHeight: 1.4 }}>
                              {ev.detail}
                            </div>
                          )}
                        </div>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: meta.color,
                            fontVariantNumeric: 'tabular-nums',
                            flexShrink: 0,
                          }}
                        >
                          {ev.time}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {detailTask && draft && (
          <div
            data-planner="detail-backdrop"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeDetails();
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1200,
              background: 'rgba(0,0,0,0.66)',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              padding: `calc(${PLANNER_SAFE_TOP} + 12px) 12px calc(${PLANNER_SAFE_BOTTOM} + 12px)`,
              overflowY: 'auto',
              boxSizing: 'border-box',
            }}
          >
            <style>{PLANNER_DETAIL_CSS}</style>
            <div
              ref={detailDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={pick(
                locale,
                `Задача: ${draft.title.trim() || detailTask.title}`,
                `Task: ${draft.title.trim() || detailTask.title}`,
              )}
              tabIndex={-1}
              data-planner="detail"
              data-task-id={detailTask.id}
              style={{
                width: '100%',
                maxWidth: 560,
                overflowY: 'auto',
                margin: 'auto 0',
                padding: 14,
                borderRadius: 'var(--ath-radius, 14px)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: colors.bgSolid,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                boxShadow: 'var(--ath-shadow-elevated)',
                boxSizing: 'border-box',
                outline: 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  {L('Задача · подробно')}
                </div>
                <button
                  ref={detailCloseRef}
                  type="button"
                  onClick={closeDetails}
                  aria-label={L('Закрыть карточку задачи')}
                  data-planner="detail-close"
                  style={{ ...btn('ghost'), minHeight: 44, padding: '2px 10px', fontSize: 11 }}
                >
                  {L('Закрыть')}
                </button>
              </div>
              <input
                className="pf-input"
                value={draft.title}
                onChange={(e) => setDraft((d) => (d ? { ...d, title: e.target.value } : d))}
                placeholder={L('Название')}
                aria-label={L('Название задачи в карточке')}
                maxLength={COACH_TASK_TITLE_MAX}
                data-planner="detail-title"
                style={{ ...inputStyle, width: '100%' }}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  marginTop: -2,
                  fontSize: 10,
                  color: draft.title.trim().length >= COACH_TASK_TITLE_MAX ? colors.danger : colors.textSubtle,
                  fontVariantNumeric: 'tabular-nums',
                }}
                data-planner="detail-title-count"
              >
                {draft.title.trim().length}/{COACH_TASK_TITLE_MAX}
              </div>
              <textarea
                className="pf-input"
                value={draft.note}
                onChange={(e) => setDraft((d) => (d ? { ...d, note: e.target.value } : d))}
                placeholder={L('Заметка')}
                aria-label={L('Заметка задачи')}
                maxLength={COACH_TASK_NOTE_MAX}
                data-planner="detail-note"
                rows={3}
                style={{ ...inputStyle, width: '100%', resize: 'vertical', fontFamily: 'inherit' }}
              />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="date"
                  className="pf-input"
                  value={draft.date}
                  onChange={(e) => setDraft((d) => (d ? { ...d, date: e.target.value } : d))}
                  aria-label={L('Дата задачи в карточке')}
                  data-planner="detail-date"
                  style={{ ...inputStyle, minWidth: 148 }}
                />
                <input
                  type="time"
                  className="pf-input"
                  value={draft.time}
                  onChange={(e) => {
                    const nextTime = e.target.value;
                    setDraft((d) =>
                      d
                        ? nextTime
                          ? { ...d, time: nextTime }
                          : { ...d, time: '', durationMin: null, durationText: '' }
                        : d,
                    );
                  }}
                  aria-label={L('Время задачи в карточке')}
                  title={L('Время задачи')}
                  data-planner="detail-time"
                  style={{ ...inputStyle, minWidth: 108 }}
                />
                <div
                  data-planner="detail-reminders"
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
                >
                  {draft.reminders.map((hm, index) => (
                    <span key={`${index}-${hm}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="time"
                        className="pf-input"
                        value={hm}
                        onChange={(e) => {
                          const nextTime = e.target.value;
                          setDraft((d) => {
                            if (!d) return d;
                            const list = [...d.reminders];
                            if (!nextTime) list.splice(index, 1);
                            else list[index] = nextTime;
                            return { ...d, reminders: list };
                          });
                        }}
                        aria-label={
                          draft.reminders.length > 1
                            ? pick(
                                locale,
                                `Время напоминания ${index + 1} из ${draft.reminders.length}`,
                                `Reminder time ${index + 1} of ${draft.reminders.length}`,
                              )
                            : L('Время напоминания задачи')
                        }
                        title={L('Время напоминания: уведомление ставится при включённых уведомлениях и разрешении')}
                        data-planner="detail-reminder"
                        style={{ ...inputStyle, minWidth: 108 }}
                      />
                      <button
                        type="button"
                        className="pf-focus"
                        data-planner="detail-reminder-remove"
                        aria-label={pick(locale, `Убрать напоминание ${hm}`, `Remove reminder ${hm}`)}
                        onClick={() =>
                          setDraft((d) => {
                            if (!d) return d;
                            const list = [...d.reminders];
                            list.splice(index, 1);
                            return { ...d, reminders: list };
                          })
                        }
                        style={{
                          minWidth: 44,
                          minHeight: 44,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                          background: 'transparent',
                          color: colors.textMuted,
                          cursor: 'pointer',
                          fontSize: 16,
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {draft.reminders.length < COACH_TASK_REMINDERS_MAX && (
                    <button
                      type="button"
                      className="pf-focus"
                      data-planner="detail-reminder-add"
                      onClick={addDraftReminder}
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: `1px dashed ${withAlpha(BLUE, '59')}`,
                        background: 'transparent',
                        color: colors.textMuted,
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      {L('+ Напоминание')}
                    </button>
                  )}
                </div>
                <PlannerSelect
                  value={draft.priority}
                  onChange={(value) => setDraft((d) => (d ? { ...d, priority: value as CoachTaskPriority } : d))}
                  ariaLabel={L('Приоритет задачи в карточке')}
                  plannerHook="detail-priority"
                  options={COACH_PRIORITIES.map((p) => ({ value: p, label: localizedPriority(p) }))}
                  style={{ flex: '0 0 auto' }}
                />
                <PlannerSelect
                  value={draft.list}
                  onChange={(value) => setDraft((d) => (d ? { ...d, list: value as CoachTaskList } : d))}
                  ariaLabel={L('Список задачи в карточке')}
                  plannerHook="detail-list"
                  options={listOptions}
                  style={{ flex: '0 0 auto' }}
                />
                <PlannerSelect
                  value={draft.athleteId}
                  onChange={(value) => setDraft((d) => (d ? { ...d, athleteId: value } : d))}
                  ariaLabel={L('Атлет задачи в карточке')}
                  plannerHook="detail-athlete"
                  // Удалённого атлета показываем, чтобы привязка не «врала» пустым полем, и её можно снять.
                  options={[
                    { value: '', label: L('Без атлета') },
                    ...(draft.athleteId && !athletes.some((a) => a.id === draft.athleteId)
                      ? [{ value: draft.athleteId, label: nameOf(draft.athleteId) }]
                      : []),
                    ...athletes.map((a) => ({ value: a.id, label: a.name })),
                  ]}
                  style={{ flex: '0 1 auto', minWidth: 120 }}
                />
                <PlannerSelect
                  value={draft.repeat}
                  onChange={(value) => {
                    setDraft((d) =>
                      d
                        ? {
                            ...d,
                            repeat: value as CoachRepeat,
                            repeatDays:
                              value === 'weekdays' && d.repeatDays.length === 0
                                ? [coachWeekdayIndex(d.date)]
                                : d.repeatDays,
                          }
                        : d,
                    );
                  }}
                  ariaLabel={L('Повтор задачи в карточке')}
                  plannerHook="detail-repeat"
                  options={COACH_REPEATS.map((r) => ({ value: r, label: localizedRepeat(r) }))}
                  style={{ flex: '0 0 auto' }}
                />
              </div>
              <div
                data-planner="detail-duration"
                role="group"
                aria-label={L('Длительность задачи')}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 800,
                      color: detailTimeValid ? 'var(--text, #f8fafc)' : colors.textMuted,
                    }}
                  >
                    {L('Длительность')}
                  </span>
                  {detailDurationPreview && (
                    <span
                      data-planner="detail-duration-preview"
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: '#bfdbfe',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {detailDurationPreview.text}
                    </span>
                  )}
                </div>
                {!detailTimeValid && (
                  <div data-planner="detail-duration-hint" style={{ fontSize: 10.5, color: colors.textSubtle }}>
                    {L('Сначала укажите время')}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {DURATION_PRESETS.map((min) => {
                    const active = draft.durationMin === min;
                    const disabled = !detailTimeValid;
                    return (
                      <button
                        key={min === null ? 'none' : min}
                        type="button"
                        className="pf-focus"
                        data-planner="detail-duration-chip"
                        data-min={min === null ? 'none' : String(min)}
                        aria-pressed={active}
                        aria-label={min === null ? L('Нет') : pick(locale, `${min} мин`, `${min} min`)}
                        disabled={disabled}
                        onClick={() => pickDraftDuration(min)}
                        style={{
                          minHeight: 44,
                          minWidth: 44,
                          padding: '4px 10px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          cursor: disabled ? 'not-allowed' : 'pointer',
                          fontSize: 11.5,
                          fontWeight: 800,
                          fontFamily: 'inherit',
                          opacity: disabled ? 0.45 : 1,
                          border: `1px solid ${active ? withAlpha(BLUE, '99') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                          background: active ? withAlpha(BLUE, '26') : 'var(--surface-2, #181d26)',
                          color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                        }}
                      >
                        {min === null ? L('Нет') : pick(locale, `${min} мин`, `${min} min`)}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="number"
                    inputMode="numeric"
                    className="pf-input"
                    min={COACH_TASK_DURATION_MIN}
                    max={COACH_TASK_DURATION_MAX}
                    step={COACH_TASK_DURATION_STEP}
                    value={draft.durationText}
                    onChange={(e) => changeDraftDuration(e.target.value)}
                    placeholder={L('Своя, мин')}
                    aria-label={L('Своя длительность, мин')}
                    data-planner="detail-duration-custom"
                    disabled={!detailTimeValid}
                    style={{ ...inputStyle, width: 110, minWidth: 44 }}
                  />
                  <span style={{ fontSize: 10.5, color: colors.textSubtle }}>
                    {pick(
                      locale,
                      `целое от ${COACH_TASK_DURATION_MIN} до ${COACH_TASK_DURATION_MAX} мин, шаг ${COACH_TASK_DURATION_STEP}`,
                      `integer from ${COACH_TASK_DURATION_MIN} to ${COACH_TASK_DURATION_MAX} min, step ${COACH_TASK_DURATION_STEP}`,
                    )}
                  </span>
                </div>
                {detailDurationInvalid && detailTimeValid && (
                  <div
                    data-planner="detail-duration-invalid"
                    role="status"
                    style={{ fontSize: 10.5, color: '#fde68a', lineHeight: 1.45 }}
                  >
                    {pick(
                      locale,
                      `Своя длительность — целое число минут от ${COACH_TASK_DURATION_MIN} до ${COACH_TASK_DURATION_MAX}.`,
                      `Custom duration — a whole number of minutes from ${COACH_TASK_DURATION_MIN} to ${COACH_TASK_DURATION_MAX}.`,
                    )}
                  </div>
                )}
              </div>
              {draft.repeat === 'weekdays' && (
                <div
                  role="group"
                  aria-label={L('Дни недели повтора в карточке')}
                  data-planner="detail-repeat-days"
                  style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}
                >
                  {COACH_WEEKDAY_LABELS.map((_, day) => {
                    const label = weekdayLabels[day] ?? COACH_WEEKDAY_LABELS[day];
                    const active = draft.repeatDays.includes(day);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() =>
                          setDraft((d) =>
                            d
                              ? {
                                  ...d,
                                  repeatDays: d.repeatDays.includes(day)
                                    ? d.repeatDays.filter((x) => x !== day)
                                    : [...d.repeatDays, day].sort((a, b) => a - b),
                                }
                              : d,
                          )
                        }
                        aria-pressed={active}
                        aria-label={pick(locale, `Повтор в карточке: ${label}`, `Repeat in card: ${label}`)}
                        data-planner="detail-repeat-day"
                        data-day={day}
                        data-active={active}
                        style={{
                          minHeight: 44,
                          minWidth: 44,
                          padding: '3px 6px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          fontSize: 10.5,
                          fontWeight: 800,
                          border: `1px solid ${active ? withAlpha(BLUE, '99') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                          background: active ? withAlpha(BLUE, '26') : 'var(--surface-2, #181d26)',
                          color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
              {draft.repeat === 'custom' && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 11.5,
                    color: colors.textMuted,
                  }}
                >
                  {L('каждые')}
                  <input
                    type="number"
                    className="pf-input"
                    min={COACH_REPEAT_INTERVAL_MIN}
                    max={COACH_REPEAT_INTERVAL_MAX}
                    value={draft.repeatInterval}
                    onChange={(e) =>
                      setDraft((d) =>
                        d ? { ...d, repeatInterval: Number(e.target.value) || COACH_REPEAT_INTERVAL_DEFAULT } : d,
                      )
                    }
                    aria-label={L('Интервал повтора в карточке')}
                    data-planner="detail-repeat-interval"
                    style={{ ...inputStyle, width: 78, minHeight: 48 }}
                  />
                  {L('дн.')}
                </label>
              )}
              {coachTaskRepeat(detailTask) !== 'none' && (
                <div data-planner="detail-scope">
                  <div style={{ fontSize: 11, fontWeight: 800, color: colors.textMuted, marginBottom: 4 }}>
                    {L('Что изменить')}
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={L('Область правки повторяющейся задачи')}
                    onKeyDown={(e) => {
                      const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
                      if (!keys.includes(e.key)) return;
                      e.preventDefault();
                      const opts: CoachTaskEditScope[] = ['occurrence', 'series'];
                      const curIdx = Math.max(0, opts.indexOf(detailScope));
                      const nextIdx =
                        e.key === 'ArrowRight' || e.key === 'ArrowDown'
                          ? (curIdx + 1) % opts.length
                          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                            ? (curIdx - 1 + opts.length) % opts.length
                            : e.key === 'Home'
                              ? 0
                              : opts.length - 1;
                      const nextScope = opts[nextIdx];
                      setDetailScope(nextScope);
                      e.currentTarget
                        .querySelector<HTMLButtonElement>(`[role="radio"][data-scope="${nextScope}"]`)
                        ?.focus();
                    }}
                    style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                  >
                    {(
                      [
                        ['occurrence', 'Только это вхождение'],
                        ['series', 'Вся серия'],
                      ] as const
                    ).map(([value, label]) => {
                      const active = detailScope === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={L(label)}
                          tabIndex={active ? 0 : -1}
                          data-planner="detail-scope-option"
                          data-scope={value}
                          data-active={active}
                          onClick={() => setDetailScope(value)}
                          style={{
                            minHeight: 44,
                            padding: '6px 12px',
                            borderRadius: 'var(--ath-radius-sm, 10px)',
                            cursor: 'pointer',
                            fontSize: 12,
                            fontWeight: 800,
                            fontFamily: 'inherit',
                            border: `1px solid ${active ? withAlpha(BLUE, '99') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                            background: active ? withAlpha(BLUE, '26') : 'var(--surface-2, #181d26)',
                            color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                          }}
                        >
                          {L(label)}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 4, lineHeight: 1.45 }}>
                    {detailScope === 'occurrence'
                      ? detailOccurrenceRepeatSwitch
                        ? L(
                            'Изменится только эта задача; она отцепится от старой серии и станет отдельной серией с выбранным повтором.',
                            'Only this task will change; it will detach from the old series and become a separate series with the chosen repeat.',
                          )
                        : L(
                            'Изменится только эта задача; повтор у неё снимется, остальные вхождения серии останутся как были.',
                            'Only this task will change; its repeat will be removed, and other occurrences of the series stay as they were.',
                          )
                      : L(
                          'Изменения применятся ко всем связанным вхождениям серии; дата, галочка и порядок остаются у каждого свои.',
                          'Changes apply to all linked occurrences of the series; each keeps its own date, checkmark and order.',
                        )}
                  </div>
                  {detailOccurrenceRepeatSwitch && draft && (
                    <div
                      data-planner="detail-occurrence-repeat-hint"
                      role="status"
                      style={{ fontSize: 10.5, color: '#fde68a', marginTop: 4, lineHeight: 1.45 }}
                    >
                      {pick(
                        locale,
                        `Вхождение станет отдельной серией с этим повтором — «${COACH_REPEAT_LABELS[draft.repeat]}». Остальные вхождения старой серии не изменятся.`,
                        `The occurrence will become a separate series with this repeat — “${localizedRepeat(draft.repeat)}”. Other occurrences of the old series will not change.`,
                      )}
                    </div>
                  )}
                </div>
              )}
              {coachTaskRepeat(detailTask) !== 'none' && !detailTask.done && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={skipOccurrence}
                    data-planner="detail-skip"
                    title={L(
                      'Сдвинуть серию на следующую дату, не отмечая задачу сделанной',
                      'Move the series to the next date without marking the task done',
                    )}
                    style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11.5 }}
                  >
                    {L('→ Следующее вхождение')}
                  </button>
                  <span style={{ fontSize: 10.5, color: colors.textSubtle }}>
                    {L(
                      'Не отмечает сделанной — просто сдвигает серию.',
                      'Does not mark it done — just moves the series.',
                    )}
                    {coachTaskSubtasks(detailTask).length > 0
                      ? L(' Чеклист начнётся заново.', ' The checklist will start over.')
                      : ''}
                  </span>
                </div>
              )}
              <input
                className="pf-input"
                value={draft.tagsText}
                onChange={(e) => setDraft((d) => (d ? { ...d, tagsText: e.target.value } : d))}
                placeholder={L('Теги: здоровье, зал')}
                aria-label={L('Теги задачи')}
                data-planner="detail-tags"
                style={{ ...inputStyle, width: '100%' }}
              />
              <div style={{ fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.45 }}>
                {L(
                  'Теги — через запятую, до 10 штук. Второе поле времени — время напоминания: после сохранения планёр пересобирает расписание уведомлений, если уведомления и напоминания задач включены в «Напоминаниях».',
                  'Tags are comma-separated, up to 10. The second time field is the reminder time: after saving, the planner rebuilds the notification schedule if notifications and task reminders are enabled in “Reminders”.',
                )}
              </div>

              <div data-planner="subtasks">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  {L('Подзадачи')}
                  {coachSubtaskProgress(detailTask).total > 0
                    ? ` · ${coachSubtaskProgress(detailTask).done}/${coachSubtaskProgress(detailTask).total}`
                    : ''}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                  {coachTaskSubtasks(detailTask).map((s) => (
                    <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="pf-focus"
                        onClick={() => applyDetail(toggleCoachSubtask(store, detailTask.id, s.id))}
                        aria-pressed={s.done}
                        aria-label={s.done ? L('Снять отметку подзадачи') : L('Отметить подзадачу')}
                        data-planner="subtask-toggle"
                        data-subtask-id={s.id}
                        data-done={s.done}
                        style={{
                          flexShrink: 0,
                          width: 44,
                          minWidth: 44,
                          height: 44,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          cursor: 'pointer',
                          border: `1px solid ${s.done ? withAlpha(BLUE, '99') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                          background: s.done ? withAlpha(BLUE, '33') : 'transparent',
                          color: BLUE,
                          fontSize: 12,
                          fontWeight: 900,
                        }}
                      >
                        {s.done ? '✓' : ''}
                      </button>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 12,
                          color: s.done ? colors.textMuted : 'var(--text, #f8fafc)',
                          textDecoration: s.done ? 'line-through' : undefined,
                          wordBreak: 'break-word',
                        }}
                      >
                        {s.title}
                      </span>
                      <button
                        type="button"
                        className="pf-focus"
                        onClick={() => applyDetail(removeCoachSubtask(store, detailTask.id, s.id))}
                        aria-label={L('Удалить подзадачу')}
                        data-planner="subtask-remove"
                        data-subtask-id={s.id}
                        style={{
                          flexShrink: 0,
                          minHeight: 44,
                          minWidth: 44,
                          padding: '4px 10px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          fontSize: 10.5,
                          fontWeight: 800,
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: 'transparent',
                          color: colors.textMuted,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  {coachTaskSubtasks(detailTask).length === 0 && (
                    <div style={{ fontSize: 11.5, color: colors.textMuted }}>{L('Пока нет подзадач.')}</div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <input
                    className="pf-input"
                    value={subtaskDraft}
                    onChange={(e) => setSubtaskDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addSubtask();
                    }}
                    placeholder={L('Новая подзадача')}
                    aria-label={L('Новая подзадача')}
                    maxLength={COACH_SUBTASK_TITLE_MAX}
                    disabled={coachTaskSubtasks(detailTask).length >= COACH_SUBTASKS_MAX}
                    data-planner="subtask-input"
                    style={{ ...inputStyle, flex: 1, minHeight: 48 }}
                  />
                  <button
                    type="button"
                    onClick={addSubtask}
                    aria-label={L('Добавить подзадачу')}
                    disabled={coachTaskSubtasks(detailTask).length >= COACH_SUBTASKS_MAX}
                    data-planner="subtask-add"
                    style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '4px 12px', fontSize: 12 }}
                  >
                    +
                  </button>
                </div>
                <div data-planner="subtask-limit" style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 4 }}>
                  {coachTaskSubtasks(detailTask).length >= COACH_SUBTASKS_MAX
                    ? pick(
                        locale,
                        `Достигнут лимит — ${COACH_SUBTASKS_MAX} подзадач.`,
                        `Limit reached — ${COACH_SUBTASKS_MAX} subtasks.`,
                      )
                    : pick(
                        locale,
                        `До ${COACH_SUBTASKS_MAX} подзадач. Enter — добавить.`,
                        `Up to ${COACH_SUBTASKS_MAX} subtasks. Enter to add.`,
                      )}
                </div>
              </div>

              <div
                style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
                data-planner="detail-order"
              >
                <span style={{ fontSize: 11, color: colors.textSubtle }}>{L('Порядок в дне:')}</span>
                <button
                  type="button"
                  onClick={() => moveInDay(detailTask, -1)}
                  disabled={!canMoveUp}
                  aria-disabled={!canMoveUp}
                  data-planner="detail-move-up"
                  style={{
                    ...btn('ghost'),
                    minHeight: 44,
                    padding: '3px 10px',
                    fontSize: 11,
                    opacity: canMoveUp ? 1 : 0.45,
                    cursor: canMoveUp ? 'pointer' : 'not-allowed',
                  }}
                >
                  {L('↑ Выше')}
                </button>
                <button
                  type="button"
                  onClick={() => moveInDay(detailTask, 1)}
                  disabled={!canMoveDown}
                  aria-disabled={!canMoveDown}
                  data-planner="detail-move-down"
                  style={{
                    ...btn('ghost'),
                    minHeight: 44,
                    padding: '3px 10px',
                    fontSize: 11,
                    opacity: canMoveDown ? 1 : 0.45,
                    cursor: canMoveDown ? 'pointer' : 'not-allowed',
                  }}
                >
                  {L('↓ Ниже')}
                </button>
              </div>

              {detailError && (
                <div role="alert" data-planner="detail-error" style={{ fontSize: 12, color: colors.danger }}>
                  {L(detailError)}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" onClick={saveDetails} data-planner="detail-save" style={btn('primary')}>
                  {L('Сохранить')}
                </button>
                <button
                  type="button"
                  onClick={closeDetails}
                  data-planner="detail-cancel"
                  style={{ ...btn('ghost'), minHeight: 44 }}
                >
                  {L('Отмена')}
                </button>
                <button
                  type="button"
                  className="pf-focus"
                  onClick={() => {
                    if (!applyDetail(setCoachTaskPinned(store, detailTask.id, detailTask.pinned !== true))) return;
                    setDraft((d) => (d ? { ...d } : d));
                  }}
                  data-planner="detail-pin"
                  data-pinned={detailTask.pinned === true}
                  aria-pressed={detailTask.pinned === true}
                  style={{ ...btn('ghost'), minHeight: 44 }}
                >
                  {detailTask.pinned === true ? L('Открепить') : L('Закрепить')}
                </button>
                <button
                  type="button"
                  onClick={duplicateDetails}
                  title={L(
                    'Сохранит правки карточки и создаст копию задачи',
                    'Saves the card edits and creates a copy of the task',
                  )}
                  data-planner="detail-duplicate"
                  style={{ ...btn('ghost'), minHeight: 44 }}
                >
                  {L('Дублировать')}
                </button>
                <button
                  type="button"
                  onClick={saveDraftAsTemplate}
                  title={L(
                    'Сохранить поля этой задачи как шаблон для повторного использования',
                    'Save this task’s fields as a reusable template',
                  )}
                  data-planner="detail-template"
                  style={{ ...btn('ghost'), minHeight: 44 }}
                >
                  {L('В шаблон', 'Save as template')}
                </button>
              </div>
            </div>
          </div>
        )}

        {view !== 'week' && smart === 'all' && dayAgenda.length > 0 && (
          <div
            data-planner="auto"
            style={{
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#c4b5fd' }}>
                {pick(locale, `Из приложения · ${dayAgenda.length}`, `From the app · ${dayAgenda.length}`)}
              </div>
              <div style={{ fontSize: 10.5, color: colors.textSubtle }}>
                {L('время можно поправить', 'time can be adjusted')}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              {dayAgenda.map((ev) => {
                const meta = agendaSourceMeta(ev.source, locale);
                return (
                  <div
                    key={ev.id}
                    data-planner="auto-item"
                    data-source={ev.source}
                    data-done={ev.done}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 9,
                      padding: '9px 11px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: `1px solid ${withAlpha(meta.color, '33')}`,
                      background: ev.done ? 'var(--surface-1, #12161d)' : withAlpha(meta.color, '14'),
                      opacity: ev.done ? 0.62 : 1,
                      boxShadow: `inset 3px 0 0 ${meta.color}`,
                    }}
                  >
                    <span aria-hidden="true" style={{ display: 'inline-flex', marginTop: 2 }}>
                      <NativeIcon name={AGENDA_SOURCE_ICONS[meta.id] ?? 'calendar'} size={13} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: 'var(--text, #f8fafc)',
                          wordBreak: 'break-word',
                          textDecoration: ev.done ? 'line-through' : undefined,
                        }}
                      >
                        {ev.title}
                      </div>
                      {ev.detail && (
                        <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 3, lineHeight: 1.45 }}>
                          {ev.detail}
                        </div>
                      )}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-end',
                        gap: 4,
                        flexShrink: 0,
                      }}
                    >
                      <input
                        type="time"
                        className="pf-input"
                        value={ev.time}
                        onChange={(e) => setAutoTime(ev.id, e.target.value)}
                        aria-label={pick(locale, `Время события: ${ev.title}`, `Event time: ${ev.title}`)}
                        title={L(
                          'Время события — правка только в планёре, источник не меняется',
                          'Event time — edited only in the planner; the source is not changed',
                        )}
                        data-planner="auto-time"
                        data-event-id={ev.id}
                        style={{
                          width: 104,
                          minHeight: 48,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          padding: '2px 6px',
                          // 16px — порог iOS: меньше — авто-зум страницы при фокусе.
                          fontSize: 16,
                          color: meta.color,
                          fontVariantNumeric: 'tabular-nums',
                          background: 'var(--surface-2, #181d26)',
                          border: `1px solid ${withAlpha(meta.color, '3d')}`,
                          boxSizing: 'border-box',
                        }}
                      />
                      {timeOverrides[ev.id] && (
                        <button
                          type="button"
                          onClick={() => setAutoTime(ev.id, '')}
                          aria-label={L('Вернуть время из источника', 'Restore source time')}
                          title={L('Вернуть время из источника', 'Restore source time')}
                          data-planner="auto-time-reset"
                          style={{
                            minHeight: 44,
                            minWidth: 44,
                            padding: '1px 7px',
                            borderRadius: 8,
                            cursor: 'pointer',
                            fontSize: 10,
                            fontWeight: 800,
                            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                            background: 'transparent',
                            color: colors.textMuted,
                          }}
                        >
                          {L('↺ своё', '↺ custom')}
                        </button>
                      )}
                      <span
                        data-planner="auto-badge"
                        style={{
                          flexShrink: 0,
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          color: meta.color,
                          background: withAlpha(meta.color, '1f'),
                          border: `1px solid ${withAlpha(meta.color, '3d')}`,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {pick(locale, meta.short, SOURCE_EN[ev.source].short)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div
          style={{
            marginTop: 12,
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'stretch', flexWrap: 'wrap' }}>
            <input
              className="pf-input"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (voiceError) setVoiceError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
              }}
              placeholder={pick(
                locale,
                `Задача на ${fmtHuman(quickTargetDate, locale)}`,
                `Task for ${fmtHuman(quickTargetDate, locale)}`,
              )}
              aria-label={L('Название задачи')}
              maxLength={COACH_TASK_TITLE_MAX}
              data-planner="title"
              style={{ ...inputStyle, flex: '1 1 220px', minWidth: 0 }}
            />
            <button
              type="button"
              onClick={toggleQuickVoice}
              data-planner="quick-voice"
              data-voice-state={voiceState}
              aria-label={
                voiceState === 'listening'
                  ? L('Остановить голосовой ввод задачи')
                  : voiceState === 'starting'
                    ? L('Запуск голосового ввода задачи')
                    : L('Голосовой ввод задачи')
              }
              aria-pressed={voiceState === 'listening'}
              title={
                voiceSupported
                  ? L('Скажите задачу: «завтра в 18:30 тренировка» — текст попадёт в поле и разберётся')
                  : L('Голосовой ввод недоступен на этом устройстве')
              }
              disabled={voiceState === 'starting'}
              style={{
                ...btn('ghost'),
                flex: '0 0 auto',
                minWidth: 44,
                minHeight: 44,
                padding: '8px 12px',
                fontSize: 18,
                opacity: voiceSupported ? 1 : 0.58,
              }}
            >
              {voiceState === 'listening' ? (
                <NativeIcon name="pause" size={16} />
              ) : voiceState === 'starting' ? (
                '…'
              ) : (
                <NativeIcon name="mic" size={16} />
              )}
            </button>
          </div>
          {(voiceState !== 'idle' || voiceError) && (
            <div
              data-planner="quick-voice-status"
              data-voice-state={voiceState}
              role="status"
              aria-live="polite"
              style={{
                fontSize: 11.5,
                lineHeight: 1.45,
                color: voiceState === 'error' ? '#fecaca' : '#bfdbfe',
              }}
            >
              {voiceError
                ? L(voiceError)
                : voiceState === 'starting'
                  ? L('Запрашиваю доступ к микрофону…')
                  : voiceInterim
                    ? pick(locale, `Слышу: ${voiceInterim}`, `Hearing: ${voiceInterim}`)
                    : L('Слушаю… Скажите задачу — текст добавится в поле.')}
            </div>
          )}
          {!voiceSupported && !voiceError && (
            <div data-planner="quick-voice-hint" style={{ fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.45 }}>
              {L(
                'Голосовой ввод здесь недоступен: распознавание речи не подключено. Напишите задачу текстом — NLP-разбор дат, времени, повторов и тегов работает и так.',
              )}
            </div>
          )}
          {quickHints.length > 0 && (
            <div data-planner="quick-hints" style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
              {quickHints.map((hint, index) => (
                <span
                  key={`${hint}-${index}`}
                  data-planner="quick-hint"
                  data-hint={hint}
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    color: '#bfdbfe',
                    background: 'rgba(59,130,246,0.16)',
                    border: '1px solid rgba(59,130,246,0.34)',
                  }}
                >
                  {localizedQuickHint(hint)}
                </span>
              ))}
              {quick.title.trim() && (
                <span style={{ fontSize: 10.5, color: colors.textSubtle }}>→ «{quick.title}»</span>
              )}
            </div>
          )}
          <div data-planner="quick-help" style={{ fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.45 }}>
            {L(
              'Быстрый ввод: «завтра 18:30», «в 8 вечера», «через 3 дня», «каждый вторник», «#здоровье», «@тренировки», «!высокий», «//заметка».',
              'Quick add: “tomorrow 18:30”, “at 8 pm”, “in 3 days”, “every Tuesday”, “#health”, “@training”, “!high”, “//note”.',
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="time"
              className="pf-input"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label={L('Время задачи')}
              data-planner="time"
              style={{ ...inputStyle, flex: '0 0 auto', minWidth: 110 }}
            />
            <PlannerSelect
              value={priority}
              onChange={(value) => setPriority(value as CoachTaskPriority)}
              ariaLabel={L('Приоритет задачи')}
              plannerHook="priority"
              options={COACH_PRIORITIES.map((p) => ({ value: p, label: localizedPriority(p) }))}
              style={{ flex: '0 0 auto' }}
            />
            <PlannerSelect
              value={list}
              onChange={(value) => setList(value as CoachTaskList)}
              ariaLabel={L('Список задачи')}
              plannerHook="list"
              options={listOptions}
              style={{ flex: '0 0 auto' }}
            />
            <PlannerSelect
              value={repeat}
              onChange={(value) => changeRepeat(value as CoachRepeat)}
              ariaLabel={L('Повтор задачи')}
              plannerHook="repeat"
              options={COACH_REPEATS.map((r) => ({ value: r, label: localizedRepeat(r) }))}
              style={{ flex: '0 0 auto' }}
            />
            {repeat === 'weekdays' && (
              <div
                role="group"
                aria-label={L('Дни недели повтора')}
                data-planner="repeat-days"
                style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}
              >
                {COACH_WEEKDAY_LABELS.map((_, day) => {
                  const label = weekdayLabels[day] ?? COACH_WEEKDAY_LABELS[day];
                  const active = repeatDays.includes(day);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleRepeatDay(day)}
                      aria-pressed={active}
                      aria-label={pick(locale, `Повтор: ${label}`, `Repeat: ${label}`)}
                      data-planner="repeat-day"
                      data-day={day}
                      data-active={active}
                      style={{
                        minHeight: 44,
                        minWidth: 44,
                        padding: '4px 6px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        cursor: 'pointer',
                        fontSize: 11,
                        fontWeight: 800,
                        border: `1px solid ${active ? withAlpha(BLUE, '99') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                        background: active ? withAlpha(BLUE, '26') : 'var(--surface-2, #181d26)',
                        color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
            {repeat === 'custom' && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11.5,
                  color: colors.textMuted,
                }}
              >
                {L('каждые')}
                <input
                  type="number"
                  className="pf-input"
                  min={COACH_REPEAT_INTERVAL_MIN}
                  max={COACH_REPEAT_INTERVAL_MAX}
                  value={repeatInterval}
                  onChange={(e) => setRepeatInterval(Number(e.target.value) || COACH_REPEAT_INTERVAL_DEFAULT)}
                  aria-label={L('Интервал повтора в днях')}
                  data-planner="repeat-interval"
                  style={{ ...inputStyle, width: 78, flex: '0 0 auto', minHeight: 48 }}
                />
                {L('дн.')}
              </label>
            )}
            <PlannerSelect
              value={athleteId}
              onChange={(value) => setAthleteId(value)}
              ariaLabel={L('Атлет задачи')}
              plannerHook="athlete"
              options={[
                { value: '', label: L('Без атлета') },
                ...(athleteId && !athletes.some((a) => a.id === athleteId)
                  ? [{ value: athleteId, label: nameOf(athleteId) }]
                  : []),
                ...athletes.map((a) => ({ value: a.id, label: a.name })),
              ]}
              style={{ flex: '1 1 140px' }}
            />
            <button type="button" onClick={add} data-planner="add" style={btn('primary')}>
              {L('+ Задача')}
            </button>
          </div>
          {repeat !== 'none' && (
            <div data-planner="repeat-hint" style={{ fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.45 }}>
              {L('Следующее вхождение появится после закрытия этой задачи — планёр не создаёт будущие серии заранее.')}
            </div>
          )}
          {error && error !== PLANNER_STORAGE_FAIL && (
            <div role="alert" data-planner="error" style={{ fontSize: 12, color: colors.danger }}>
              {L(error)}
            </div>
          )}
        </div>
      </div>

      {/* Статистика: честные счётчики по задачам планера */}
      <div style={cardStyle} data-planner="stats">
        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{L('Статистика')}</div>
        <div style={{ fontSize: 11, color: colors.textSubtle, marginTop: 3, lineHeight: 1.45 }}>
          {pick(
            locale,
            `Считается только по задачам планера. «Закрыто» — по времени отметки, а не по дате задачи; «Вовремя» — закрыто в день срока или раньше, среди задач с известным временем закрытия (если таких нет — «—», а не 0%).${filtersActive ? ' Сейчас — с учётом активных фильтров.' : ''}`,
            `Counts only planner tasks. “Closed” is by check time, not task date; “On time” is closed on or before the due day, among tasks with a known close time (if none — “—”, not 0%).${filtersActive ? ' Currently including active filters.' : ''}`,
          )}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))',
            gap: 8,
            marginTop: 10,
          }}
        >
          {[
            { id: 'today', label: L('На сегодня'), value: `${stats.todayDone}/${stats.todayTotal}` },
            { id: 'completed-today', label: L('Закрыто сегодня'), value: String(stats.completedToday) },
            { id: 'open', label: L('Открыто'), value: String(stats.open) },
            { id: 'overdue', label: L('Просрочено'), value: String(stats.overdue) },
            { id: 'completed7', label: L('Закрыто за 7 дней'), value: String(stats.completed7) },
            {
              id: 'on-time',
              label: L('Вовремя'),
              // Без известного времени закрытия доля не 0%, а «нет данных».
              value: stats.onTimeKnown > 0 ? `${Math.round(stats.onTimeRate * 100)}%` : '—',
            },
          ].map((cell) => (
            <div
              key={cell.id}
              data-planner="stat"
              data-stat={cell.id}
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-2, #181d26)',
              }}
            >
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 800,
                  color: 'var(--text, #f8fafc)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {cell.value}
              </div>
              <div style={{ fontSize: 10.5, color: colors.textSubtle }}>{cell.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Просроченные */}
      {overdue.length > 0 && (
        <div style={{ ...cardStyle, borderColor: 'rgba(245,158,11,0.35)' }} data-planner="overdue">
          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, color: colors.warning }}>
              {pick(locale, `Просрочено: ${overdue.length}`, `Overdue: ${overdue.length}`)}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => rescueOverdue()}
                data-planner="overdue-rescue"
                title={L(
                  'Перенести все показанные просроченные задачи на сегодня (вручную, одним действием)',
                  'Move all shown overdue tasks to today (manually, in one action)',
                )}
                style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
              >
                {L('Все → сегодня', 'All → today')}
              </button>
              <button
                type="button"
                onClick={() => rescueOverdue(shiftIsoDate(today, 1))}
                data-planner="overdue-rescue-tomorrow"
                title={L(
                  'Перенести все показанные просроченные задачи на завтра (вручную)',
                  'Move all shown overdue tasks to tomorrow (manually)',
                )}
                style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11 }}
              >
                {L('Все → завтра', 'All → tomorrow')}
              </button>
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 4, lineHeight: 1.5 }}>
            {pick(
              locale,
              `Эти задачи не переносятся автоматически и не пропадают — откройте день и закройте их или перенесите вручную.${filtersActive ? ' Показаны с учётом активных фильтров.' : ''}`,
              `These tasks are not moved automatically and do not disappear — open the day and complete them or move them manually.${filtersActive ? ' Shown with active filters applied.' : ''}`,
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
            {(showAllOverdue ? overdue : overdue.slice(0, 6)).map((t) => {
              const late = daysBetweenIso(t.date, today);
              return (
                <div key={t.id} style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
                  <button
                    type="button"
                    className="pf-focus"
                    onClick={() => selectIso(t.date)}
                    data-planner="overdue-item"
                    data-date={t.date}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 7,
                      textAlign: 'left',
                      minHeight: 44,
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      border: '1px solid rgba(245,158,11,0.24)',
                      background: 'rgba(245,158,11,0.08)',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 12,
                    }}
                  >
                    <span style={{ color: colors.warning, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                      {pick(
                        locale,
                        `${t.date.slice(8, 10)}.${t.date.slice(5, 7)}`,
                        formatProfileDate(t.date, locale, { day: '2-digit', month: '2-digit' }),
                      )}
                    </span>
                    <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>{t.title}</span>
                    {late !== null && late > 0 && (
                      <span
                        data-planner="overdue-days"
                        title={L('Сколько дней прошло с даты срока', 'Days since the due date')}
                        style={{
                          flexShrink: 0,
                          fontSize: 10.5,
                          color: colors.warning,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {pick(locale, `${late} дн.`, `${late} d`)}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="pf-focus"
                    onClick={() => {
                      // Только по явному нажатию: автопереноса просроченных нет.
                      if (apply(moveCoachTask(store, t.id, today))) selectIso(today);
                    }}
                    data-planner="overdue-today"
                    data-task-id={t.id}
                    aria-label={pick(locale, `Перенести «${t.title}» на сегодня`, `Move “${t.title}” to today`)}
                    title={L('Перенести на сегодня (вручную)')}
                    style={{ ...btn('ghost'), minHeight: 44, padding: '4px 9px', fontSize: 10.5 }}
                  >
                    {pick(locale, '→ сегодня', '→ today')}
                  </button>
                </div>
              );
            })}
          </div>
          {overdue.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllOverdue((v) => !v)}
              data-planner="overdue-more"
              data-expanded={showAllOverdue}
              style={{ ...btn('ghost'), marginTop: 8, minHeight: 44, padding: '4px 10px', fontSize: 11 }}
            >
              {showAllOverdue
                ? L('Свернуть до 6', 'Collapse to 6')
                : pick(locale, `Показать все (${overdue.length})`, `Show all (${overdue.length})`)}
            </button>
          )}
        </div>
      )}

      <div
        style={{
          fontSize: 11.5,
          color: colors.textSubtle,
          lineHeight: 1.55,
          padding: '0 4px',
          display: 'flex',
          gap: 6,
        }}
      >
        <span aria-hidden="true" style={{ display: 'inline-flex', color: BLUE, flexShrink: 0, marginTop: 1 }}>
          <NativeIcon name="clock" size={13} />
        </span>
        <span>
          {L(
            'Планёр — это ваш распорядок: события из разделов подтягиваются на просмотр, время можно поправить только здесь, планёр не меняет чужие планы; напоминания задач ставятся через общий слой уведомлений.',
            'The planner is your schedule: events from sections are pulled in for viewing, time can be adjusted only here, and the planner does not change other plans; task reminders are scheduled through the shared notifications layer.',
          )}
        </span>
      </div>
    </div>
  );
};
