/**
 * coach-planner.engine.ts — календарь-планировщик профиля (в духе TickTick).
 *
 * Задачи/события по дням: «в 18:00 присед у Ивана», «сдать ферритин», «созвон».
 * Что важно и что сознательно НЕ делаем:
 *  • даты — ТОЛЬКО календарные (канон `core/local-date`): `toISOString()` в UTC+10
 *    вечером даёт вчерашний день, и задача уезжает на сутки;
 *  • «повторяющиеся» задачи не выдумываем: серия появляется только после
 *    закрытия вхождения и только по выбранному правилу (день/через день/дни
 *    недели/интервал) — без фантомных будущих задач;
 *  • лимит 2000 задач и 140 символов заголовка: localStorage не резиновый,
 *    при переполнении возвращаем ошибку, а не выкидываем чужие задачи;
 *  • просроченные задачи не «сгорают»: они остаются в дне, пока их не закрыли;
 *    UI показывает их отдельным блоком «просрочено».
 *
 * TickTick-паритет (локальный, без облака и совместного доступа):
 *  • теги, подзадачи, заметка, приоритет, закрепление (pin), ручной порядок;
 *  • smart lists «Сегодня / Завтра / 7 дней / Просрочено / Входящие»;
 *  • сохранённые фильтры (вместе с видом/группировкой/сортировкой), список,
 *    канбан и матрица;
 *  • быстрый ввод с разбором «завтра в 8 вечера #здоровье !высокий», включая
 *    «каждый вторник» и «через 3 дня»;
 *  • «напоминание» — только время-подсказка в карточке: планёр не отправляет
 *    пуши и локальные уведомления;
 *  • снятая галочка убирает только что созданное вхождение серии, но не трогает
 *    вхождение, которое человек уже изменил или сдвинул;
 *  • «следующее вхождение» сдвигает серию без отметки «сделано», а удаление
 *    можно отменить — задача возвращается с тем же id;
 *  • «Дублировать» создаёт копию с новым id: без галочки, порядка дня и
 *    «хвоста» серии, чеклист начинается заново.
 */
import { localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';

export const COACH_PLANNER_KEY = 'he_coach_planner';
export const COACH_PLANNER_DAMAGED_KEY = 'he_coach_planner_damaged';
export const COACH_PLANNER_MAX = 2000;
export const COACH_TASK_TITLE_MAX = 140;
export const COACH_TASK_NOTE_MAX = 2000;
/** Длительность задачи-тайм-блока в минутах: границы 5..720 и шаг степпера в UI. */
export const COACH_TASK_DURATION_MIN = 5;
export const COACH_TASK_DURATION_MAX = 720;
export const COACH_TASK_DURATION_STEP = 5;

export type CoachTaskPriority = 'none' | 'low' | 'medium' | 'high';
/**
 * Повтор задачи. `weekdays` — выбранные дни недели (`repeatDays`),
 * `custom` — свой интервал в днях (`repeatInterval`). Старые сохранённые
 * значения (`daily/weekly/monthly/none`) читаются как раньше.
 */
export type CoachRepeat =
  'none' | 'daily' | 'eod' | 'weekdays' | 'weekly' | 'biweekly' | 'monthly' | 'yearly' | 'custom';
export type CoachBuiltInTaskList = 'inbox' | 'training' | 'health' | 'work' | 'personal';
/** Список задачи: встроенный или пользовательский (`ul_…`). */
export type CoachTaskList = CoachBuiltInTaskList | string;
export const COACH_BUILT_IN_TASK_LISTS: readonly CoachBuiltInTaskList[] = [
  'inbox',
  'training',
  'health',
  'work',
  'personal',
];
const USER_LIST_ID_RE = /^ul_[A-Za-z0-9_-]{1,40}$/;
export const COACH_USER_LISTS_MAX = 30;
export const COACH_LIST_NAME_MAX = 40;
export const COACH_USER_LISTS_KEY = 'he_coach_planner_lists';
export interface CoachUserList {
  id: string;
  name: string;
  color?: string;
  createdAt: string;
  updatedAt: string;
}
export interface CoachUserListStore {
  version: 1;
  items: CoachUserList[];
}
export const isBuiltInCoachTaskList = (v: unknown): v is CoachBuiltInTaskList =>
  COACH_BUILT_IN_TASK_LISTS.includes(v as CoachBuiltInTaskList);
export const isUserCoachListId = (v: unknown): v is string => typeof v === 'string' && USER_LIST_ID_RE.test(v);
export const isValidCoachListId = (v: unknown): v is CoachTaskList => isBuiltInCoachTaskList(v) || isUserCoachListId(v);
export function coachTaskListLabel(list: CoachTaskList, lists?: readonly CoachUserList[]): string {
  if (isBuiltInCoachTaskList(list)) return COACH_TASK_LIST_LABELS[list];
  const found = lists?.find((l) => l.id === list);
  return found?.name || COACH_TASK_LIST_LABELS.inbox;
}

export const COACH_PRIORITY_LABELS: Record<CoachTaskPriority, string> = {
  none: 'Обычная',
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
};

export const COACH_REPEAT_LABELS: Record<CoachRepeat, string> = {
  none: 'Один раз',
  daily: 'Каждый день',
  eod: 'Через день',
  weekdays: 'Дни недели',
  weekly: 'Каждую неделю',
  biweekly: 'Каждые 2 недели',
  monthly: 'Каждый месяц',
  yearly: 'Каждый год',
  custom: 'Свой интервал',
};

export const COACH_TASK_LIST_LABELS: Record<CoachBuiltInTaskList, string> = {
  inbox: 'Входящие',
  training: 'Тренировки',
  health: 'Здоровье',
  work: 'Работа',
  personal: 'Личное',
};

export const COACH_TASK_LISTS: readonly CoachBuiltInTaskList[] = COACH_BUILT_IN_TASK_LISTS;
export const COACH_PRIORITIES: readonly CoachTaskPriority[] = ['none', 'low', 'medium', 'high'];
export const COACH_REPEATS: readonly CoachRepeat[] = [
  'none',
  'daily',
  'eod',
  'weekdays',
  'weekly',
  'biweekly',
  'monthly',
  'yearly',
  'custom',
];

/** Границы своего интервала повтора (дни). */
export const COACH_REPEAT_INTERVAL_MIN = 1;
export const COACH_REPEAT_INTERVAL_MAX = 365;
export const COACH_REPEAT_INTERVAL_DEFAULT = 2;

/** Границы тегов и подзадач — чтобы localStorage не разрастался. */
export const COACH_TAGS_MAX = 10;
export const COACH_TAG_MAX = 24;
export const COACH_SUBTASKS_MAX = 30;
export const COACH_SUBTASK_TITLE_MAX = 120;

export interface CoachSubtask {
  id: string;
  title: string;
  done: boolean;
}

/**
 * Умные списки (TickTick: Today / Tomorrow / Next 7 Days / Inbox).
 * Ничего не хранят — считаются из задач на каждый рендер.
 */
export type CoachSmartListId = 'all' | 'today' | 'tomorrow' | 'next7' | 'overdue' | 'inbox' | 'done';

export const COACH_SMART_LISTS: readonly {
  id: CoachSmartListId;
  label: string;
  hint: string;
}[] = [
  { id: 'all', label: 'Все', hint: 'Все задачи планера' },
  { id: 'today', label: 'Сегодня', hint: 'Задачи на сегодня' },
  { id: 'tomorrow', label: 'Завтра', hint: 'Задачи на завтра' },
  { id: 'next7', label: '7 дней', hint: 'Сегодня и ближайшие 6 дней' },
  { id: 'overdue', label: 'Просрочено', hint: 'Незакрытые задачи до сегодня' },
  { id: 'inbox', label: 'Входящие', hint: 'Задачи без своего списка' },
  { id: 'done', label: 'Сделано', hint: 'Выполненные задачи' },
];

/** Группировка карточек (TickTick: Group by list/priority/tag/time). */
export type CoachGroupBy = 'none' | 'list' | 'priority' | 'tag' | 'date';
/** Сортировка внутри группы (TickTick: Group & Sort). */
export type CoachSortBy = 'smart' | 'date' | 'priority' | 'created' | 'updated' | 'title' | 'manual';
/** Вид отображения задач. */
export type CoachPlannerView = 'list' | 'kanban' | 'matrix';
export const COACH_PLANNER_VIEWS: readonly CoachPlannerView[] = ['list', 'kanban', 'matrix'];
export const COACH_GROUP_BYS: readonly CoachGroupBy[] = ['none', 'list', 'priority', 'tag', 'date'];
export const COACH_SORT_BYS: readonly CoachSortBy[] = [
  'smart',
  'date',
  'priority',
  'created',
  'updated',
  'title',
  'manual',
];

export interface CoachTask {
  id: string;
  title: string;
  /** Дата YYYY-MM-DD (локальная). */
  date: string;
  /** Время HH:MM или null — «на весь день». */
  time: string | null;
  /**
   * Длительность задачи-тайм-блока в минутах: целое 5..720. Осмысленна только
   * при валидном `time` (`HH:MM`) — без времени поле не хранится.
   */
  durationMin?: number;
  athleteId: string | null;
  done: boolean;
  note: string;
  createdAt: string;
  updatedAt: string;
  /** Приоритет (TickTick-подобный). Опционален для задач из старых версий. */
  priority?: CoachTaskPriority;
  /** Повтор: при закрытии задачи создаётся следующее вхождение. */
  repeat?: CoachRepeat;
  /** Дни недели для `repeat: 'weekdays'`: 0 = Пн … 6 = Вс. */
  repeatDays?: number[];
  /** Интервал в днях для `repeat: 'custom'`: 1..365. */
  repeatInterval?: number;
  /** День месяца якоря для `repeat: 'monthly' | 'yearly'`: 1..31. */
  repeatAnchorDay?: number;
  /** Месяц якоря для `repeat: 'yearly'`: 1..12. */
  repeatAnchorMonth?: number;
  /** Список/папка задачи. */
  list?: CoachTaskList;
  /** Теги (TickTick tag), без `#`, без дублей. */
  tags?: string[];
  /** Подзадачи-чеклист. Прогресс показывается в карточке. */
  subtasks?: CoachSubtask[];
  /** Закрепление: такие задачи держатся сверху своего дня. */
  pinned?: boolean;
  /** Ручной порядок внутри дня (после перетаскивания). */
  order?: number;
  /** Время-подсказка в карточке, `HH:MM`. Планёр не отправляет уведомлений. */
  reminder?: string | null;
  /**
   * Все времена напоминаний задачи (`HH:MM`, 1..3, отсортированы). `reminder`
   * всегда равен первому из них — для совместимости со старыми читателями.
   * Хранится только когда времён больше одного.
   */
  reminders?: string[];
  /** Место/локация задачи (ICS LOCATION), до 160 символов. */
  location?: string;
  /** UID события ICS (до 300 символов) — по нему импорт пропускает дубликаты. */
  icsUid?: string;
  /** Ограничение повтора COUNT (1..999): сколько вхождений в серии. */
  repeatCount?: number;
  /** Ограничение повтора UNTIL: `YYYY-MM-DD` или `YYYY-MM-DDTHH:MM` (локально). */
  repeatUntil?: string;
  /** IANA-пояс для экспорта времени (`DTSTART;TZID=…`); без него время плавающее. */
  timeZone?: string;
  /** Когда задачу закрыли (ISO-время) — для честной статистики. */
  completedAt?: string;
  /**
   * id задачи, из которой серия создала это вхождение. Нужен, чтобы снятая
   * галочка у предыдущего вхождения убирала только что созданный дубль, но не
   * трогала уже начатую/изменённую задачу.
   */
  spawnedFrom?: string;
  /**
   * Целевая дата, на которую серия породила это вхождение (YYYY-MM-DD).
   * У нетронутого вхождения совпадает с `date`; при переносе ребёнка
   * сбрасывается. Нужен, чтобы снятие галочки у просроченного родителя
   * находило догоняющее вхождение, а не только «следующее от даты».
   */
  spawnedFor?: string;
}

export const coachTaskPriority = (t: CoachTask): CoachTaskPriority => t.priority ?? 'none';
export const coachTaskRepeat = (t: CoachTask): CoachRepeat => t.repeat ?? 'none';
export const coachTaskList = (t: CoachTask): CoachTaskList => t.list ?? 'inbox';

/** Дни недели повтора (пустой массив, если повтор не «по дням»). */
export const coachTaskRepeatDays = (t: CoachTask): number[] => t.repeatDays ?? [];
/** Длительность тайм-блока задачи (минуты); без валидного времени — undefined. */
export function coachTaskDuration(t: CoachTask): number | undefined {
  return normalizeCoachTime(t.time) ? normalizeCoachTaskDuration(t.durationMin) : undefined;
}
/** Теги задачи (пустой массив для старых записей). */
export const coachTaskTags = (t: CoachTask): string[] => t.tags ?? [];
/** Подзадачи задачи. */
export const coachTaskSubtasks = (t: CoachTask): CoachSubtask[] => t.subtasks ?? [];
/** Прогресс по подзадачам: «2/3». */
export function coachSubtaskProgress(t: CoachTask): { done: number; total: number } {
  const list = coachTaskSubtasks(t);
  return { done: list.filter((s) => s.done).length, total: list.length };
}

export interface CoachPlannerStore {
  version: 1;
  items: CoachTask[];
}

export const COACH_PLANNER_HINT =
  'Планер — это ваш распорядок, он не меняет тренировочный план и не отправляет уведомления сам по себе.';

export function emptyCoachPlanner(): CoachPlannerStore {
  return { version: 1, items: [] };
}

const nowIso = (): string => new Date().toISOString();
const text = (v: unknown, max: number): string =>
  String(v ?? '')
    .trim()
    .slice(0, max);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidCoachDate(v: unknown): boolean {
  const s = String(v ?? '');
  if (!ISO_DATE_RE.test(s)) return false;
  const d = parseLocalIsoDate(s);
  // parseLocalIsoDate терпит 2026-02-31 (Date «перекатит» в март) — проверяем обратно.
  return !!d && localIsoDate(d) === s;
}

export function normalizeCoachTime(v: unknown): string | null {
  const s = String(v ?? '').trim();
  return TIME_RE.test(s) ? s : null;
}

/** Максимум напоминаний на одну задачу. */
export const COACH_TASK_REMINDERS_MAX = 3;

/** Нормализовать список времён напоминаний: валидные HH:MM, без дублей, по возрастанию, до 3. */
export function normalizeCoachReminders(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const set = new Set<string>();
  for (const raw of v) {
    const hm = normalizeCoachTime(raw);
    if (hm) set.add(hm);
  }
  return [...set].sort().slice(0, COACH_TASK_REMINDERS_MAX);
}

/** Все времена напоминаний задачи (включая `reminder`); пусто, если их нет. */
export function coachTaskReminders(t: Pick<CoachTask, 'reminder' | 'reminders'>): string[] {
  return normalizeCoachReminders([
    ...(Array.isArray(t.reminders) ? t.reminders : []),
    ...(t.reminder ? [t.reminder] : []),
  ]);
}

export const COACH_TASK_LOCATION_MAX = 160;
export const COACH_TASK_ICS_UID_MAX = 300;
export const COACH_TASK_REPEAT_COUNT_MAX = 999;
const REPEAT_UNTIL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPEAT_UNTIL_DATETIME_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

export function normalizeCoachTaskLocation(v: unknown): string | undefined {
  const s = text(v, COACH_TASK_LOCATION_MAX);
  return s || undefined;
}

/** UID события ICS: без переводов строк/табов, до 300 символов; пусто → undefined. */
export function normalizeCoachTaskIcsUid(v: unknown): string | undefined {
  const s = String(v ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, COACH_TASK_ICS_UID_MAX);
  return s || undefined;
}

/** COUNT повтора: целое 1..999; прочее → undefined (не зажимаем). */
export function normalizeCoachRepeatCount(v: unknown): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v)) return undefined;
  if (v < 1 || v > COACH_TASK_REPEAT_COUNT_MAX) return undefined;
  return v;
}

/** UNTIL повтора: валидная дата или локальные дата+время `YYYY-MM-DDTHH:MM`. */
export function normalizeCoachRepeatUntil(v: unknown): string | undefined {
  const s = String(v ?? '').trim();
  if (!s) return undefined;
  if (REPEAT_UNTIL_DATE_RE.test(s)) return isValidCoachDate(s) ? s : undefined;
  const m = REPEAT_UNTIL_DATETIME_RE.exec(s);
  if (!m || !isValidCoachDate(m[1])) return undefined;
  return s;
}

export function isValidCoachTimeZone(v: unknown): boolean {
  const s = String(v ?? '').trim();
  if (!s || s.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(s)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: s }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function normalizeCoachTaskTimeZone(v: unknown): string | undefined {
  const s = String(v ?? '').trim();
  return isValidCoachTimeZone(s) ? s : undefined;
}

/**
 * Длительность тайм-блока: только конечное целое 5..720 минут. Дробные,
 * строки и значения вне границ не округляем и не зажимаем — undefined.
 */
export function normalizeCoachTaskDuration(v: unknown): number | undefined {
  return typeof v === 'number' &&
    Number.isFinite(v) &&
    Number.isInteger(v) &&
    v >= COACH_TASK_DURATION_MIN &&
    v <= COACH_TASK_DURATION_MAX
    ? v
    : undefined;
}

export function normalizePriority(v: unknown): CoachTaskPriority {
  return COACH_PRIORITIES.includes(v as CoachTaskPriority) ? (v as CoachTaskPriority) : 'none';
}

export function normalizeRepeat(v: unknown): CoachRepeat {
  return COACH_REPEATS.includes(v as CoachRepeat) ? (v as CoachRepeat) : 'none';
}

/** 0 = Пн … 6 = Вс для локальной ISO-даты (невалидная дата → Пн). */
export function coachWeekdayIndex(iso: string): number {
  const d = parseLocalIsoDate(iso);
  return d ? (d.getDay() + 6) % 7 : 0;
}

/** Дни недели повтора: уникальные 0..6, по возрастанию; всё прочее отбрасываем. */
export function normalizeRepeatDays(v: unknown): number[] {
  const out = new Set<number>();
  for (const raw of Array.isArray(v) ? v : []) {
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 0 && n <= 6) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/** Свой интервал повтора в днях: 1..365, иначе значение по умолчанию. */
export function normalizeRepeatInterval(v: unknown): number {
  const n = Math.trunc(Number(v));
  if (!Number.isFinite(n) || n <= 0) return COACH_REPEAT_INTERVAL_DEFAULT;
  return Math.min(COACH_REPEAT_INTERVAL_MAX, Math.max(COACH_REPEAT_INTERVAL_MIN, n));
}

function anchorNumber(v: unknown): number {
  return typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
}

/** День месяца-якоря повтора: целое 1..31, иначе undefined. */
function normalizeRepeatAnchorDay(v: unknown): number | undefined {
  const n = anchorNumber(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
}

/** Месяц-якорь годового повтора: целое 1..12, иначе undefined. */
function normalizeRepeatAnchorMonth(v: unknown): number | undefined {
  const n = anchorNumber(v);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : undefined;
}

/**
 * Поля-якоря повтора для даты: «31 января» остаётся 31-м числом и после
 * короткого февраля, а «29 февраля» возвращается в високосный год.
 * Для остальных правил якорей нет.
 */
function repeatAnchorFields(
  date: string,
  repeat: CoachRepeat,
  keep?: { repeatAnchorDay?: unknown; repeatAnchorMonth?: unknown },
): Pick<CoachTask, 'repeatAnchorDay' | 'repeatAnchorMonth'> {
  if (repeat !== 'monthly' && repeat !== 'yearly') return {};
  const d = parseLocalIsoDate(date);
  if (!d) return {};
  const day = normalizeRepeatAnchorDay(keep?.repeatAnchorDay) ?? d.getDate();
  if (repeat === 'monthly') return { repeatAnchorDay: day };
  const month = normalizeRepeatAnchorMonth(keep?.repeatAnchorMonth) ?? d.getMonth() + 1;
  return { repeatAnchorDay: day, repeatAnchorMonth: month };
}

/**
 * Теги: без `#`, без пустых, уникальные без учёта регистра (первый вариант
 * побеждает) — порядок ввода сохраняется, чтобы чипы не прыгали.
 */
export function normalizeTags(v: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(v) ? v : []) {
    const tag = String(raw ?? '')
      .replace(/^#+/, '')
      .trim()
      .slice(0, COACH_TAG_MAX);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= COACH_TAGS_MAX) break;
  }
  return out;
}

/** Подзадачи: валидный заголовок, уникальный id, не больше лимита. */
export function normalizeSubtasks(v: unknown): CoachSubtask[] {
  const out: CoachSubtask[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(v) ? v : []) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const title = text(row.title, COACH_SUBTASK_TITLE_MAX);
    if (!title) continue;
    let id = text(row.id, 60) || `s_${out.length + 1}`;
    if (seen.has(id)) id = `${id}_${out.length + 1}`;
    seen.add(id);
    out.push({ id, title, done: row.done === true });
    if (out.length >= COACH_SUBTASKS_MAX) break;
  }
  return out;
}

/** Человекочитаемый тег для чипа: `#здоровье`. */
export const formatCoachTag = (tag: string): string => `#${tag}`;

/* ═══════════════════════════════════════════════════════════════════════
   Быстрый ввод (TickTick NLP): «завтра 18:30 #здоровье !высокий @работа»
   ═══════════════════════════════════════════════════════════════════════ */

export interface CoachQuickAdd {
  /** Заголовок без распознанных кусков. */
  title: string;
  /** Локальная дата или null, если дату не называли. */
  date: string | null;
  time: string | null;
  tags: string[];
  priority: CoachTaskPriority | null;
  list: CoachTaskList | null;
  repeat: CoachRepeat | null;
  repeatDays: number[] | null;
  /** Интервал для `repeat: 'custom'`. */
  repeatInterval?: number;
  /** Всё после `//`. */
  note: string;
  /** Что распознали — для подсказки под полем. */
  matched: string[];
}

const WEEKDAY_STEMS: readonly (readonly [string, number])[] = [
  ['пон', 0],
  ['втор', 1],
  ['сред', 2],
  ['четвер', 3],
  ['пятниц', 4],
  ['суббот', 5],
  ['воскрес', 6],
];

function weekdayFromWord(word: string): number | null {
  const w = word.toLowerCase();
  if (w === 'пн') return 0;
  if (w === 'вт') return 1;
  if (w === 'ср') return 2;
  if (w === 'чт') return 3;
  if (w === 'пт') return 4;
  if (w === 'сб') return 5;
  if (w === 'вс') return 6;
  for (const [stem, index] of WEEKDAY_STEMS) if (w.startsWith(stem)) return index;
  return null;
}

function listFromWord(word: string): CoachTaskList | null {
  const w = word.toLowerCase();
  if (w.startsWith('вход') || w === 'inbox') return 'inbox';
  if (w.startsWith('трен') || w === 'training') return 'training';
  if (w.startsWith('здор') || w === 'health') return 'health';
  if (w.startsWith('работ') || w === 'work') return 'work';
  if (w.startsWith('личн') || w === 'personal') return 'personal';
  return null;
}

function priorityFromWord(word: string): CoachTaskPriority {
  const w = word.toLowerCase();
  if (w.startsWith('высок')) return 'high';
  if (w.startsWith('средн')) return 'medium';
  if (w.startsWith('низк')) return 'low';
  return 'none';
}

const MONTH_STEMS: readonly string[] = [
  'янв',
  'фев',
  'мар',
  'апр',
  'ма',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

function monthFromWord(word: string): number | null {
  const w = word.toLowerCase();
  for (let i = 0; i < MONTH_STEMS.length; i++) {
    if (w.startsWith(MONTH_STEMS[i])) {
      // «ма» — только май/мая, чтобы не поймать «март».
      if (MONTH_STEMS[i] === 'ма' && !/^ма[йя]/.test(w)) continue;
      return i;
    }
  }
  return null;
}

/** Дата «YYYY-MM-DD» из дня/месяца; невалидная (31 февраля) → null. */
function dateFromParts(year: number, month: number, day: number): string | null {
  if (day < 1 || day > 31) return null;
  const d = new Date(year, month, day);
  if (d.getMonth() !== month || d.getDate() !== day) return null;
  return localIsoDate(d);
}

/** Календарный сдвиг на N месяцев с зажимом дня (31 января + 1 месяц = 28 февраля). */
function addMonthsIso(iso: string, months: number): string {
  const d = parseLocalIsoDate(iso);
  if (!d) return iso;
  const y = d.getFullYear();
  const m = d.getMonth() + months;
  const lastDay = new Date(y, m + 1, 0).getDate();
  return localIsoDate(new Date(y, m, Math.min(d.getDate(), lastDay)));
}

/** Короткая дата для подсказки: `22.11`. */
export function fmtCoachDateShort(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : iso;
}

/**
 * Дата группы/подписи: «Ср, 22.11», а для другого года — «Ср, 22.11.2027».
 * Год нужен, чтобы список через декабрь не показывал две одинаковые «22.11».
 */
export function fmtCoachDateLabel(iso: string, today = localIsoDate()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const weekday = COACH_WEEKDAY_LABELS[coachWeekdayIndex(iso)];
  const short = fmtCoachDateShort(iso);
  return iso.slice(0, 4) === today.slice(0, 4) ? `${weekday}, ${short}` : `${weekday}, ${short}.${iso.slice(0, 4)}`;
}

/** Разница дней между локальными датами (`to − from`); null — если дата битая. */
export function daysBetweenIso(from: string, to: string): number | null {
  const a = parseLocalIsoDate(from);
  const b = parseLocalIsoDate(to);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/**
 * Разбор быстрой строки. Ничего не выдумывает: непонятное остаётся в
 * заголовке, а UI показывает только реально распознанные поля.
 */
export function parseCoachQuickAdd(input: string, today = localIsoDate()): CoachQuickAdd {
  let work = String(input ?? '');
  const matched: string[] = [];

  // `//` — заметка (как в TickTick), только с границы токена: `https://…` и `a//b` — не заметка.
  let note = '';
  const noteMatch = /(^|\s)\/\//.exec(work);
  if (noteMatch) {
    const noteIdx = noteMatch.index;
    note = work
      .slice(noteIdx + noteMatch[0].length)
      .trim()
      .slice(0, COACH_TASK_NOTE_MAX);
    work = work.slice(0, noteIdx);
  }

  // `#тег`.
  const tags: string[] = [];
  work = work.replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (_m, space: string, tag: string) => {
    tags.push(tag);
    matched.push(formatCoachTag(tag));
    return space;
  });

  // `@список`.
  let list: CoachTaskList | null = null;
  work = work.replace(/(^|\s)@([\p{L}\p{N}_-]+)/gu, (m, space: string, word: string) => {
    const found = listFromWord(word);
    if (!found || list !== null) return m;
    list = found;
    matched.push(coachTaskListLabel(found));
    return space;
  });

  // `!высокий` / `!!` (2 — средний, 3 — высокий). Одиночный `!` — пунктуация,
  // а не низкий приоритет (низкий — только `!низк…`).
  let priority: CoachTaskPriority | null = null;
  work = work.replace(/(^|\s)!(высок\p{L}*|средн\p{L}*|низк\p{L}*)(?=\s|$)/giu, (m, space: string, word: string) => {
    if (priority !== null) return m;
    priority = priorityFromWord(word);
    matched.push(`приоритет: ${COACH_PRIORITY_LABELS[priority]}`);
    return space;
  });
  if (priority === null) {
    work = work.replace(/(^|\s)(!{2,3})(?=\s|$)/g, (m, space: string, marks: string) => {
      if (priority !== null) return m;
      priority = marks.length >= 3 ? 'high' : 'medium';
      matched.push(`приоритет: ${COACH_PRIORITY_LABELS[priority]}`);
      return space;
    });
  }

  // Повтор. Фразы — до дат: «через день» — это не «через 1 день».
  let repeat: CoachRepeat | null = null;
  let repeatDays: number[] | null = null;
  let repeatInterval: number | undefined;
  // «каждый понедельник» / «по вторникам» — это повтор, а не разовая дата.
  let repeatWeekday: number | null = null;
  work = work.replace(
    /(^|\s)(?:каждый|каждую|каждое|по)\s+(понедельник\p{L}*|вторник\p{L}*|сред\p{L}*|четверг\p{L}*|пятниц\p{L}*|суббот\p{L}*|воскресен\p{L}*|пн|вт|ср|чт|пт|сб|вс)(?=\s|$)/giu,
    (m, space: string, word: string) => {
      if (repeat !== null) return m;
      const day = weekdayFromWord(word);
      if (day === null) return m;
      repeat = 'weekdays';
      repeatDays = [day];
      repeatWeekday = day;
      matched.push(`${COACH_REPEAT_LABELS.weekdays}: ${COACH_WEEKDAY_LABELS[day]}`);
      return space;
    },
  );
  const repeatRules: readonly { re: RegExp; repeat: CoachRepeat; days?: number[] }[] = [
    { re: /(^|\s)(каждый день|ежедневно|каждодневно)(?=\s|$)/giu, repeat: 'daily' },
    { re: /(^|\s)(через день|раз в два дня)(?=\s|$)/giu, repeat: 'eod' },
    {
      re: /(^|\s)(по будням|по рабочим дням|каждый будний день)(?=\s|$)/giu,
      repeat: 'weekdays',
      days: [0, 1, 2, 3, 4],
    },
    { re: /(^|\s)(каждую неделю|еженедельно|раз в неделю)(?=\s|$)/giu, repeat: 'weekly' },
    { re: /(^|\s)(каждые две недели|каждые 2 недели|раз в две недели|раз в 2 недели)(?=\s|$)/giu, repeat: 'biweekly' },
    { re: /(^|\s)(каждый месяц|ежемесячно|раз в месяц)(?=\s|$)/giu, repeat: 'monthly' },
    { re: /(^|\s)(каждый год|ежегодно|раз в год)(?=\s|$)/giu, repeat: 'yearly' },
  ];
  for (const rule of repeatRules) {
    work = work.replace(rule.re, (m, space: string) => {
      if (repeat !== null) return m;
      repeat = rule.repeat;
      repeatDays = rule.days ?? null;
      matched.push(COACH_REPEAT_LABELS[rule.repeat]);
      return space;
    });
    if (repeat !== null) break;
  }
  if (repeat === null) {
    work = work.replace(
      /(^|\s)(каждые|раз в)\s+(\d{1,3})\s+дн\p{L}*(?=\s|$)/giu,
      (m, space: string, _w: string, num: string) => {
        if (repeat !== null) return m;
        repeat = 'custom';
        repeatInterval = normalizeRepeatInterval(num);
        matched.push(`Каждые ${repeatInterval} дн.`);
        return space;
      },
    );
  }
  if (repeat === null) {
    // «каждые N недель» — свой интервал в днях (7*N, зажат в 1..365).
    work = work.replace(
      /(^|\s)(каждые|раз в)\s+(\d{1,3})\s+недел\p{L}*(?=\s|$)/giu,
      (m, space: string, _w: string, num: string) => {
        if (repeat !== null) return m;
        repeat = 'custom';
        repeatInterval = normalizeRepeatInterval(Math.max(1, Math.trunc(Number(num))) * 7);
        matched.push(`Каждые ${repeatInterval} дн.`);
        return space;
      },
    );
  }

  // Даты. Первая распознанная побеждает, остальные остаются в заголовке.
  let date: string | null = null;
  const rememberDate = (iso: string): void => {
    if (date !== null) return;
    date = iso;
    matched.push(iso === today ? 'сегодня' : iso === shiftIsoDate(today, 1) ? 'завтра' : fmtCoachDateShort(iso));
  };

  work = work.replace(/(^|\s)(послезавтра|завтра|сегодня)(?=\s|$)/giu, (m, space: string, word: string) => {
    if (date !== null) return m;
    const w = word.toLowerCase();
    const iso = w === 'завтра' ? shiftIsoDate(today, 1) : w === 'послезавтра' ? shiftIsoDate(today, 2) : today;
    rememberDate(iso);
    return space;
  });

  work = work.replace(/(^|\s)через\s+(\d{1,3})\s+дн\p{L}*(?=\s|$)/giu, (m, space: string, num: string) => {
    if (date !== null) return m;
    rememberDate(shiftIsoDate(today, Math.max(1, Math.trunc(Number(num)))));
    return space;
  });

  work = work.replace(/(^|\s)через\s+неделю(?=\s|$)/giu, (m, space: string) => {
    if (date !== null) return m;
    rememberDate(shiftIsoDate(today, 7));
    return space;
  });

  work = work.replace(/(^|\s)через\s+(\d{1,3})\s+недел\p{L}*(?=\s|$)/giu, (m, space: string, num: string) => {
    if (date !== null) return m;
    rememberDate(shiftIsoDate(today, Math.max(1, Math.trunc(Number(num))) * 7));
    return space;
  });

  work = work.replace(/(^|\s)через\s+(\d{1,3}\s+)?месяц\p{L}*(?=\s|$)/giu, (m, space: string, numRaw?: string) => {
    if (date !== null) return m;
    const months = numRaw ? Math.max(1, Math.trunc(Number(numRaw))) : 1;
    rememberDate(addMonthsIso(today, months));
    return space;
  });

  work = work.replace(
    /(^|\s)(?:(?:в|во)\s+(?:эту|этот|это|ближайш\p{L}*|следующ\p{L}*)\s+)?(?:(?:в|во)\s+)?(пн|вт|ср|чт|пт|сб|вс|понед\p{L}*|вторн\p{L}*|сред\p{L}*|четвер\p{L}*|пятниц\p{L}*|суббот\p{L}*|воскрес\p{L}*)(?=\s|$)/giu,
    (m, space: string, word: string) => {
      if (date !== null) return m;
      const target = weekdayFromWord(word);
      if (target === null) return m;
      const delta = (target - coachWeekdayIndex(today) + 7) % 7;
      rememberDate(shiftIsoDate(today, delta));
      return space;
    },
  );

  work = work.replace(
    /(^|\s)(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?=\s|$)/g,
    (m, space: string, dRaw: string, mRaw: string, yRaw: string | undefined, offset: number, whole: string) => {
      if (date !== null) return m;
      // «1.5» — это дробь, а не дата: без года месяц пишем двумя цифрами
      // («22.11»), иначе день/месяц не отличить от десятичного числа.
      if (!yRaw && mRaw.length < 2) return m;
      // «12.05 кг» / «10.25 км» / «12.05 %» — вес/дистанция/процент, а не дата.
      const tail = whole.slice(offset + m.length);
      if (
        /^\s*(?:кг|kg|ккал|kcal|км|km|см|мм|мл|ml|мин|сек|шт|раз|гр|г|л|l|м|с|ч|%|lbs|lb)(?=\s|$|[.,;)/])/i.test(tail)
      ) {
        return m;
      }
      const todayDate = new Date(`${today}T00:00:00`);
      const day = Number(dRaw);
      const month = Number(mRaw) - 1;
      if (month < 0 || month > 11) return m;
      let year: number;
      if (yRaw) {
        // Год — только двузначный (2000+yy) или четыре цифры 1900..2100:
        // «026»/«0026» — мусор, а не 1926 (new Date(26, …) даёт 1926).
        if (yRaw.length === 2) year = 2000 + Number(yRaw);
        else if (yRaw.length === 4) {
          year = Number(yRaw);
          if (year < 1900 || year > 2100) return m;
        } else return m;
      } else {
        year = todayDate.getFullYear();
      }
      let iso = dateFromParts(year, month, day);
      if (!iso) return m;
      // Год не назвали, а дата уже прошла — значит, следующий год.
      if (!yRaw && iso < today) {
        year += 1;
        iso = dateFromParts(year, month, day);
      }
      if (!iso) return m;
      rememberDate(iso);
      return space;
    },
  );

  work = work.replace(
    /(^|\s)(\d{1,2})\s+(январ\p{L}*|феврал\p{L}*|март\p{L}*|апрел\p{L}*|ма[йя]|июн\p{L}*|июл\p{L}*|август\p{L}*|сентябр\p{L}*|октябр\p{L}*|ноябр\p{L}*|декабр\p{L}*)(?:\s+(\d+)(?=$|\s|[.,;:!?)])|(?!\s+\d)(?=$|\s|[.,;:!?)]))/giu,
    (m, space: string, dRaw: string, monthWord: string, yRaw: string | undefined) => {
      if (date !== null) return m;
      const month = monthFromWord(monthWord);
      if (month === null) return m;
      const todayDate = new Date(`${today}T00:00:00`);
      const day = Number(dRaw);
      let year = todayDate.getFullYear();
      if (yRaw) {
        // Год после месяца: только двузначный (2000+yy) или 4 цифры 1900..2100;
        // «026», «20266», «2026г» и прочий мусор — не дата, текст остаётся как есть.
        if (yRaw.length === 2) year = 2000 + Number(yRaw);
        else if (yRaw.length === 4) {
          year = Number(yRaw);
          if (year < 1900 || year > 2100) return m;
        } else return m;
      }
      let iso = dateFromParts(year, month, day);
      if (!iso) return m;
      if (!yRaw && iso < today) {
        year += 1;
        iso = dateFromParts(year, month, day);
      }
      if (!iso) return m;
      rememberDate(iso);
      return space;
    },
  );

  // «Каждый вторник» без явной даты — ближайший такой день, включая сегодня.
  if (date === null && repeatWeekday !== null) {
    rememberDate(shiftIsoDate(today, (repeatWeekday - coachWeekdayIndex(today) + 7) % 7));
  }

  // Время: «18:30», «в 9», «9 ч».
  let time: string | null = null;
  const takeTime = (hRaw: string, mRaw?: string): string | null => {
    const h = Number(hRaw);
    const min = mRaw === undefined ? 0 : Number(mRaw);
    if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(min) || min < 0 || min > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  };

  // «в 8 вечера», «9 часов утра», «в полдень» — время суток, а не число.
  const applyPeriod = (hRaw: string, mRaw: string | undefined, period: string): string | null => {
    if (/^полд/i.test(period)) return '12:00';
    if (/^полноч/i.test(period)) return '00:00';
    const base = takeTime(hRaw, mRaw);
    if (base === null) return null;
    let h = Number(base.slice(0, 2));
    const p = period.toLowerCase();
    if (p.startsWith('ноч')) {
      // «2 ночи» = 02:00 (после полуночи), «11 ночи» = 23:00, «12 ночи» = 00:00.
      if (h === 12) h = 0;
      else if (h >= 6 && h < 12) h += 12;
    } else if (p.startsWith('вечер') || p.startsWith('дн')) h = h < 12 ? h + 12 : h;
    else if (p.startsWith('утр')) h = h === 12 ? 0 : h;
    return `${String(h).padStart(2, '0')}:${base.slice(3)}`;
  };

  work = work.replace(/(^|\s)(?:в\s+|к\s+)?(полдень|полночь)(?=\s|$)/giu, (m, space: string, word: string) => {
    if (time !== null) return m;
    time = applyPeriod('12', undefined, word);
    if (time === null) return m;
    matched.push(time);
    return space;
  });
  if (time === null) {
    work = work.replace(
      /(^|\s)(?:в\s+|к\s+)?(\d{1,2})(?::(\d{2}))?\s*(?:час\p{L}*|ч\.?)?\s*(утра|утром|вечера|вечером|ночи|ночью)(?=\s|$)/giu,
      (m, space: string, h: string, min: string | undefined, period: string) => {
        if (time !== null) return m;
        time = applyPeriod(h, min, period);
        if (time === null) return m;
        matched.push(time);
        return space;
      },
    );
  }
  if (time === null) {
    work = work.replace(
      /(^|\s)(?:в\s+|к\s+)?(\d{1,2})(?::(\d{2}))?\s*(?:час\p{L}*|ч\.?)\s*(дня|днём|днем)(?=\s|$)/giu,
      (m, space: string, h: string, min: string | undefined, period: string) => {
        if (time !== null) return m;
        time = applyPeriod(h, min, period);
        if (time === null) return m;
        matched.push(time);
        return space;
      },
    );
  }
  if (time === null) {
    work = work.replace(
      /(^|\s)(?:в\s+|к\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/g,
      (m, space: string, h: string, min: string) => {
        if (time !== null) return m;
        time = takeTime(h, min);
        if (time === null) return m;
        matched.push(time);
        return space;
      },
    );
  }
  if (time === null) {
    work = work.replace(
      /(^|\s)(?:в|к)\s+(\d{1,2})(?::(\d{2}))?(?=\s|$)/giu,
      (m, space: string, h: string, min?: string) => {
        if (time !== null) return m;
        time = takeTime(h, min);
        if (time === null) return m;
        matched.push(time);
        return space;
      },
    );
  }
  if (time === null) {
    work = work.replace(/(^|\s)(\d{1,2})\s*(?:ч|час\p{L}*)(?=\s|$)/giu, (m, space: string, h: string) => {
      if (time !== null) return m;
      time = takeTime(h);
      if (time === null) return m;
      matched.push(time);
      return space;
    });
  }

  const title = work
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.–—-]+|[\s,;:–—-]+$/g, '')
    .slice(0, COACH_TASK_TITLE_MAX)
    .trim();

  return {
    title,
    date,
    time,
    tags: normalizeTags(tags),
    priority,
    list,
    repeat,
    repeatDays,
    note,
    matched,
    ...(repeat === 'custom' && repeatInterval !== undefined ? { repeatInterval } : {}),
  };
}

/** Готовые подписи распознанного — для чипов под полем ввода. */
export function coachQuickAddHints(q: CoachQuickAdd, today = localIsoDate()): string[] {
  const out: string[] = [];
  if (q.date) {
    const tomorrow = shiftIsoDate(today, 1);
    out.push(q.date === today ? 'сегодня' : q.date === tomorrow ? 'завтра' : fmtCoachDateShort(q.date));
  }
  if (q.time) out.push(q.time);
  if (q.priority) out.push(`приоритет: ${COACH_PRIORITY_LABELS[q.priority]}`);
  if (q.list) out.push(coachTaskListLabel(q.list));
  if (q.repeat) {
    const days = q.repeat === 'weekdays' ? (q.repeatDays ?? []) : [];
    out.push(
      days.length > 0 ? `Дни: ${days.map((d) => COACH_WEEKDAY_LABELS[d]).join(', ')}` : COACH_REPEAT_LABELS[q.repeat],
    );
  }
  for (const tag of q.tags) out.push(formatCoachTag(tag));
  if (q.note) out.push('заметка');
  return out;
}

/** Человекочитаемая подпись повтора — для бейджа в задаче. */
export function coachRepeatLabel(t: CoachTask): string {
  const repeat = coachTaskRepeat(t);
  if (repeat === 'weekdays') {
    const days = coachTaskRepeatDays(t);
    if (days.length === 0) return COACH_REPEAT_LABELS.weekdays;
    return `Дни: ${days.map((d) => COACH_WEEKDAY_LABELS[d]).join(', ')}`;
  }
  if (repeat === 'custom') {
    return `Каждые ${t.repeatInterval ?? COACH_REPEAT_INTERVAL_DEFAULT} дн.`;
  }
  return COACH_REPEAT_LABELS[repeat];
}

export function normalizeList(v: unknown): CoachTaskList {
  if (isBuiltInCoachTaskList(v)) return v;
  if (isUserCoachListId(v)) return v;
  return 'inbox';
}

function normalizeTask(raw: unknown): CoachTask | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Partial<CoachTask> & Record<string, unknown>;
  const id = text(t.id, 80);
  const title = text(t.title, COACH_TASK_TITLE_MAX);
  const date = text(t.date, 10);
  if (!id || !title || !isValidCoachDate(date)) return null;
  const createdAt = text(t.createdAt, 40) || nowIso();
  const repeat = normalizeRepeat(t.repeat);
  const repeatDays = normalizeRepeatDays(t.repeatDays);
  const tags = normalizeTags(t.tags);
  const subtasks = normalizeSubtasks(t.subtasks);
  const time = normalizeCoachTime(t.time);
  const reminders = normalizeCoachReminders([
    ...(Array.isArray(t.reminders) ? t.reminders : []),
    ...(t.reminder ? [t.reminder] : []),
  ]);
  const reminder = reminders[0] ?? null;
  // Длительность — свойство тайм-блока: без валидного времени не хранится.
  const durationMin = time ? normalizeCoachTaskDuration(t.durationMin) : undefined;
  const order = Number.isFinite(Number(t.order)) && Number(t.order) >= 0 ? Math.trunc(Number(t.order)) : undefined;
  const location = normalizeCoachTaskLocation(t.location);
  const icsUid = normalizeCoachTaskIcsUid(t.icsUid);
  const repeatCount = repeat !== 'none' ? normalizeCoachRepeatCount(t.repeatCount) : undefined;
  const repeatUntil = repeat !== 'none' ? normalizeCoachRepeatUntil(t.repeatUntil) : undefined;
  const timeZone = time ? normalizeCoachTaskTimeZone(t.timeZone) : undefined;
  const spawnedFrom = repeat !== 'none' ? text(t.spawnedFrom, 80) : '';
  const spawnedForRaw = text(t.spawnedFor, 10);
  const spawnedFor = repeat !== 'none' && isValidCoachDate(spawnedForRaw) ? spawnedForRaw : '';
  return {
    id,
    title,
    date,
    time,
    ...(durationMin !== undefined ? { durationMin } : {}),
    athleteId: text(t.athleteId, 80) || null,
    done: t.done === true,
    note: text(t.note, COACH_TASK_NOTE_MAX),
    createdAt,
    updatedAt: text(t.updatedAt, 40) || createdAt,
    priority: normalizePriority(t.priority),
    repeat,
    ...(repeat === 'weekdays' ? { repeatDays: repeatDays.length > 0 ? repeatDays : [coachWeekdayIndex(date)] } : {}),
    ...(repeat === 'custom' ? { repeatInterval: normalizeRepeatInterval(t.repeatInterval) } : {}),
    ...repeatAnchorFields(date, repeat, t),
    list: normalizeList(t.list),
    ...(tags.length > 0 ? { tags } : {}),
    ...(subtasks.length > 0 ? { subtasks } : {}),
    ...(t.pinned === true ? { pinned: true } : {}),
    ...(order !== undefined ? { order } : {}),
    ...(reminder ? { reminder } : {}),
    ...(reminders.length > 1 ? { reminders } : {}),
    ...(location ? { location } : {}),
    ...(icsUid ? { icsUid } : {}),
    ...(repeatCount !== undefined ? { repeatCount } : {}),
    ...(repeatUntil ? { repeatUntil } : {}),
    ...(timeZone ? { timeZone } : {}),
    ...(t.completedAt ? { completedAt: text(t.completedAt, 40) } : {}),
    ...(spawnedFrom ? { spawnedFrom } : {}),
    ...(spawnedFor ? { spawnedFor } : {}),
  };
}

export function parseCoachPlanner(raw: string | null | undefined): CoachPlannerStore {
  if (!raw) return emptyCoachPlanner();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return emptyCoachPlanner();
    const obj = parsed as Partial<CoachPlannerStore> & Record<string, unknown>;
    if (obj.version !== 1 || !Array.isArray(obj.items)) return emptyCoachPlanner();
    const seen = new Set<string>();
    const items: CoachTask[] = [];
    for (const row of obj.items) {
      const task = normalizeTask(row);
      if (!task || seen.has(task.id)) continue;
      seen.add(task.id);
      items.push(task);
      if (items.length >= COACH_PLANNER_MAX) break;
    }
    return { version: 1, items };
  } catch {
    return emptyCoachPlanner();
  }
}

export function serializeCoachPlanner(store: CoachPlannerStore): string {
  return JSON.stringify({ version: 1, items: store.items });
}

export function readCoachPlanner(
  storage: { getItem: (k: string) => string | null } | null | undefined,
): CoachPlannerStore {
  if (!storage) return emptyCoachPlanner();
  try {
    return parseCoachPlanner(storage.getItem(COACH_PLANNER_KEY));
  } catch {
    return emptyCoachPlanner();
  }
}

/** Сырые строки значения хранилища: `-1` — значение не разобрать. */
function rawPlannerRows(raw: string): number {
  try {
    const parsed = JSON.parse(raw) as { version?: unknown; items?: unknown };
    return parsed && parsed.version === 1 && Array.isArray(parsed.items) ? parsed.items.length : -1;
  } catch {
    return -1;
  }
}

/**
 * Повреждено ли сырое значение: не разобрать (битый JSON, другая версия) либо
 * нормализация потеряла строки. Такое значение нельзя затирать без резервной копии.
 */
function isDamagedPlannerRaw(raw: string): boolean {
  const rows = rawPlannerRows(raw);
  if (rows < 0) return true;
  return rows > 0 && parseCoachPlanner(raw).items.length < rows;
}

/** Последнее записанное нами значение: повторно его не разбираем. */
let lastHealthyPlannerRaw: string | null = null;

/**
 * Запись с честным результатом: `false` — localStorage не принял данные
 * (квота/приватный режим) или не удалось сохранить копию повреждённого значения.
 * Вызывающий не должен делать вид, что запись сохранена.
 */
export function writeCoachPlannerChecked(
  storage: { getItem?: (k: string) => string | null; setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachPlannerStore,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    if (typeof storage.getItem === 'function') {
      const raw = storage.getItem(COACH_PLANNER_KEY);
      if (raw && raw.trim() && raw !== lastHealthyPlannerRaw && isDamagedPlannerRaw(raw)) {
        try {
          storage.setItem(COACH_PLANNER_DAMAGED_KEY, raw);
        } catch {
          // Копию не положили — затирать повреждённое значение нельзя.
          return false;
        }
      }
    }
    const payload = serializeCoachPlanner(store);
    storage.setItem(COACH_PLANNER_KEY, payload);
    lastHealthyPlannerRaw = payload;
    return true;
  } catch {
    return false;
  }
}

export function writeCoachPlanner(
  storage: { setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachPlannerStore,
): CoachPlannerStore {
  // Совместимая обёртка: старые вызовы получают store и не знают про квоту.
  writeCoachPlannerChecked(storage, store);
  return store;
}

export type CoachTaskError = 'limit' | 'title' | 'date' | null;

/**
 * Collision-safe id задачи: длина стора меняется после удаления, поэтому
 * `..._${items.length + 1}` в ту же секунду мог совпасть с существующим id,
 * и parseCoachPlanner выбросил бы задачу как дубль.
 */
function nextCoachTaskId(existing: readonly CoachTask[], now: string, suffix = ''): string {
  const stamp = now.replace(/[^0-9]/g, '').slice(0, 14);
  const used = new Set(existing.map((t) => t.id));
  let id = `t_${stamp}_${existing.length + 1}${suffix}`;
  for (let k = 2; used.has(id); k += 1) {
    id = `t_${stamp}_${existing.length + k}${suffix}`;
  }
  return id;
}

export interface AddCoachTaskResult {
  store: CoachPlannerStore;
  task: CoachTask | null;
  error: CoachTaskError;
}

export function addCoachTask(
  store: CoachPlannerStore,
  input: {
    title?: string;
    date?: string;
    time?: string | null;
    /** Длительность тайм-блока (минуты, 5..720); без валидного времени не хранится. */
    durationMin?: number | null;
    athleteId?: string | null;
    note?: string;
    priority?: CoachTaskPriority;
    repeat?: CoachRepeat;
    repeatDays?: readonly number[];
    repeatInterval?: number;
    list?: CoachTaskList;
    tags?: readonly string[];
    subtasks?: readonly CoachSubtask[];
    pinned?: boolean;
    reminder?: string | null;
    /** Полный список времён напоминаний (1..3): `reminder` станет первым. */
    reminders?: readonly string[] | null;
    order?: number;
    location?: string | null;
    /** UID события ICS (дубликаты при импорте пропускаются по нему). */
    icsUid?: string | null;
    repeatCount?: number | null;
    repeatUntil?: string | null;
    timeZone?: string | null;
  },
  opts: { id?: string; now?: string } = {},
): AddCoachTaskResult {
  const title = text(input.title, COACH_TASK_TITLE_MAX);
  if (!title) return { store, task: null, error: 'title' };
  const date = text(input.date, 10) || localIsoDate();
  if (!isValidCoachDate(date)) return { store, task: null, error: 'date' };
  if (store.items.length >= COACH_PLANNER_MAX) return { store, task: null, error: 'limit' };
  const now = opts.now ?? nowIso();
  const repeat = normalizeRepeat(input.repeat);
  const repeatDays = normalizeRepeatDays(input.repeatDays);
  const tags = normalizeTags(input.tags);
  const subtasks = normalizeSubtasks(input.subtasks);
  const time = normalizeCoachTime(input.time);
  const reminders = normalizeCoachReminders([
    ...(normalizeCoachTime(input.reminder) ? [normalizeCoachTime(input.reminder)] : []),
    ...(Array.isArray(input.reminders) ? input.reminders : []),
  ]);
  const reminder = reminders[0] ?? null;
  const durationMin = time ? normalizeCoachTaskDuration(input.durationMin) : undefined;
  const location = normalizeCoachTaskLocation(input.location);
  const icsUid = normalizeCoachTaskIcsUid(input.icsUid);
  const repeatCount = repeat !== 'none' ? normalizeCoachRepeatCount(input.repeatCount) : undefined;
  const repeatUntil = repeat !== 'none' ? normalizeCoachRepeatUntil(input.repeatUntil) : undefined;
  const timeZone = time ? normalizeCoachTaskTimeZone(input.timeZone) : undefined;
  // Новую карточку кладём в конец ручного порядка, если он уже задан в дне.
  const sameDayOrders = store.items
    .filter((t) => t.date === date && typeof t.order === 'number')
    .map((t) => t.order as number);
  const order =
    input.order !== undefined && Number.isFinite(Number(input.order))
      ? Math.max(0, Math.trunc(Number(input.order)))
      : sameDayOrders.length > 0
        ? Math.max(...sameDayOrders) + 1
        : undefined;
  const task: CoachTask = {
    id: opts.id ?? nextCoachTaskId(store.items, now),
    title,
    date,
    time,
    ...(durationMin !== undefined ? { durationMin } : {}),
    athleteId: text(input.athleteId, 80) || null,
    done: false,
    note: text(input.note, COACH_TASK_NOTE_MAX),
    createdAt: now,
    updatedAt: now,
    priority: normalizePriority(input.priority),
    repeat,
    ...(repeat === 'weekdays' ? { repeatDays: repeatDays.length > 0 ? repeatDays : [coachWeekdayIndex(date)] } : {}),
    ...(repeat === 'custom' ? { repeatInterval: normalizeRepeatInterval(input.repeatInterval) } : {}),
    ...repeatAnchorFields(date, repeat),
    list: normalizeList(input.list),
    ...(tags.length > 0 ? { tags } : {}),
    ...(subtasks.length > 0 ? { subtasks } : {}),
    ...(input.pinned === true ? { pinned: true } : {}),
    ...(order !== undefined ? { order } : {}),
    ...(reminder ? { reminder } : {}),
    ...(reminders.length > 1 ? { reminders } : {}),
    ...(location ? { location } : {}),
    ...(icsUid ? { icsUid } : {}),
    ...(repeatCount !== undefined ? { repeatCount } : {}),
    ...(repeatUntil ? { repeatUntil } : {}),
    ...(timeZone ? { timeZone } : {}),
  };
  return { store: { version: 1, items: [...store.items, task] }, task, error: null };
}

export function updateCoachTask(
  store: CoachPlannerStore,
  id: string,
  patch: {
    title?: string;
    date?: string;
    time?: string | null;
    /**
     * Длительность тайм-блока (минуты, целое 5..720): число задаёт, `null`
     * снимает; невалидное значение тоже снимает поле. `undefined` — оставить
     * как было, пока время остаётся валидным; без времени поле не хранится.
     */
    durationMin?: number | null;
    athleteId?: string | null;
    done?: boolean;
    note?: string;
    priority?: CoachTaskPriority;
    repeat?: CoachRepeat;
    /** Пустой массив/undefined — дни не выбраны (для «по дням» возьмём день задачи). */
    repeatDays?: readonly number[];
    repeatInterval?: number;
    list?: CoachTaskList;
    tags?: readonly string[];
    subtasks?: readonly CoachSubtask[];
    pinned?: boolean;
    reminder?: string | null;
    /** Полный список времён напоминаний (1..3): `reminder` станет первым. */
    reminders?: readonly string[] | null;
    order?: number;
    location?: string | null;
    /** UID события ICS: `null` снимает, `undefined` — оставить как было. */
    icsUid?: string | null;
    repeatCount?: number | null;
    repeatUntil?: string | null;
    timeZone?: string | null;
  },
  opts: { now?: string } = {},
): CoachPlannerStore {
  const idx = store.items.findIndex((t) => t.id === id);
  if (idx < 0) return store;
  const prev = store.items[idx];
  const title = patch.title === undefined ? prev.title : text(patch.title, COACH_TASK_TITLE_MAX);
  if (!title) return store;
  const date = patch.date === undefined ? prev.date : text(patch.date, 10);
  if (!isValidCoachDate(date)) return store;
  const repeat = patch.repeat === undefined ? coachTaskRepeat(prev) : normalizeRepeat(patch.repeat);
  const repeatDays = patch.repeatDays === undefined ? coachTaskRepeatDays(prev) : normalizeRepeatDays(patch.repeatDays);
  const repeatInterval =
    patch.repeatInterval === undefined
      ? (prev.repeatInterval ?? COACH_REPEAT_INTERVAL_DEFAULT)
      : normalizeRepeatInterval(patch.repeatInterval);
  const tags = patch.tags === undefined ? coachTaskTags(prev) : normalizeTags(patch.tags);
  const subtasks = patch.subtasks === undefined ? coachTaskSubtasks(prev) : normalizeSubtasks(patch.subtasks);
  // Напоминания: `reminders` — полный список (UI шлёт его), иначе правим
  // только первое `reminder`, сохраняя остальные. `reminder` = первое время.
  const explicitPrimary = patch.reminder === undefined ? undefined : normalizeCoachTime(patch.reminder);
  const prevReminders = coachTaskReminders(prev);
  const baseReminders =
    patch.reminders === undefined
      ? patch.reminder === undefined
        ? prevReminders
        : prevReminders.filter((hm) => hm !== (prev.reminder ?? ''))
      : Array.isArray(patch.reminders)
        ? patch.reminders
        : [];
  const keepPrevPrimary =
    patch.reminder === undefined && patch.reminders === undefined ? (prev.reminder ?? null) : null;
  const reminders = normalizeCoachReminders([
    ...(explicitPrimary ? [explicitPrimary] : []),
    ...(keepPrevPrimary ? [keepPrevPrimary] : []),
    ...baseReminders,
  ]);
  const reminder = reminders[0] ?? null;
  const time = patch.time === undefined ? prev.time : normalizeCoachTime(patch.time);
  // Длительность — свойство тайм-блока: без валидного времени не хранится.
  // Явный патч (число или null) нормализуем, невалидное значение снимает поле;
  // без durationMin в патче длительность сохраняется, пока время валидно.
  const rawDuration = patch.durationMin === undefined ? prev.durationMin : patch.durationMin;
  const durationMin = normalizeCoachTime(time) ? normalizeCoachTaskDuration(rawDuration) : undefined;
  const location =
    patch.location === undefined
      ? normalizeCoachTaskLocation(prev.location)
      : normalizeCoachTaskLocation(patch.location);
  const icsUid =
    patch.icsUid === undefined ? normalizeCoachTaskIcsUid(prev.icsUid) : normalizeCoachTaskIcsUid(patch.icsUid);
  const repeatCount =
    repeat === 'none'
      ? undefined
      : patch.repeatCount === undefined
        ? normalizeCoachRepeatCount(prev.repeatCount)
        : normalizeCoachRepeatCount(patch.repeatCount);
  const repeatUntil =
    repeat === 'none'
      ? undefined
      : patch.repeatUntil === undefined
        ? normalizeCoachRepeatUntil(prev.repeatUntil)
        : normalizeCoachRepeatUntil(patch.repeatUntil);
  const timeZone = time
    ? patch.timeZone === undefined
      ? normalizeCoachTaskTimeZone(prev.timeZone)
      : normalizeCoachTaskTimeZone(patch.timeZone)
    : undefined;
  const pinned = patch.pinned === undefined ? prev.pinned === true : patch.pinned === true;
  const dateChanged = date !== prev.date;
  const repeatChanged = repeat !== coachTaskRepeat(prev);
  const order =
    patch.order === undefined
      ? prev.order
      : Number.isFinite(Number(patch.order))
        ? Math.max(0, Math.trunc(Number(patch.order)))
        : undefined;
  const next: CoachTask = {
    ...prev,
    title,
    date,
    time,
    athleteId: patch.athleteId === undefined ? prev.athleteId : text(patch.athleteId, 80) || null,
    done: patch.done === undefined ? prev.done : patch.done === true,
    note: patch.note === undefined ? prev.note : text(patch.note, COACH_TASK_NOTE_MAX),
    priority: patch.priority === undefined ? coachTaskPriority(prev) : normalizePriority(patch.priority),
    repeat,
    list: patch.list === undefined ? coachTaskList(prev) : normalizeList(patch.list),
    updatedAt: opts.now ?? nowIso(),
  };
  // Выключаем повтор / меняем тип — не тащим «хвосты» прошлой настройки.
  delete next.repeatDays;
  delete next.repeatInterval;
  delete next.repeatAnchorDay;
  delete next.repeatAnchorMonth;
  if (repeat === 'weekdays') {
    next.repeatDays = repeatDays.length > 0 ? repeatDays : [coachWeekdayIndex(date)];
  } else if (repeat === 'custom') {
    next.repeatInterval = repeatInterval;
  } else if (repeat === 'monthly' || repeat === 'yearly') {
    // Якорь сохраняем, пока дата и правило не менялись; при явной смене даты
    // пересчитываем от неё, чтобы серия не «плыла» (31 янв → 28 фев → 31 мар).
    Object.assign(next, repeatAnchorFields(date, repeat, !dateChanged && !repeatChanged ? prev : undefined));
  }
  // Теги/подзадачи/закрепление/напоминание/порядок: пустые не храним.
  delete next.tags;
  delete next.subtasks;
  delete next.pinned;
  delete next.reminder;
  delete next.reminders;
  delete next.order;
  delete next.durationMin;
  delete next.location;
  delete next.icsUid;
  delete next.repeatCount;
  delete next.repeatUntil;
  delete next.timeZone;
  if (tags.length > 0) next.tags = tags;
  if (subtasks.length > 0) next.subtasks = subtasks;
  if (pinned) next.pinned = true;
  if (reminder) next.reminder = reminder;
  if (reminders.length > 1) next.reminders = reminders;
  if (durationMin !== undefined) next.durationMin = durationMin;
  if (location) next.location = location;
  if (icsUid) next.icsUid = icsUid;
  if (repeat !== 'none' && repeatCount !== undefined) next.repeatCount = repeatCount;
  if (repeat !== 'none' && repeatUntil) next.repeatUntil = repeatUntil;
  if (time && timeZone) next.timeZone = timeZone;
  // Отключили повтор — вхождение больше не «хвост» серии: снимать его нельзя.
  // Перенос на другую дату сбрасывает целевую дату порождения: вхождение
  // больше не «нетронутый ребёнок» и чисткой серии не стирается.
  if (repeat === 'none') {
    delete next.spawnedFrom;
    delete next.spawnedFor;
  } else if (dateChanged || (next.spawnedFor !== undefined && next.spawnedFor !== date)) {
    delete next.spawnedFor;
  }
  // Ручной порядок — свойство конкретного дня: перенос на другой день его не тащит.
  if (order !== undefined && !dateChanged) next.order = order;
  if (patch.done !== undefined) {
    if (next.done) next.completedAt = next.updatedAt;
    else delete next.completedAt;
  }
  const items = [...store.items];
  items[idx] = next;
  return { version: 1, items };
}

export type CoachTaskEditScope = 'occurrence' | 'series';

/**
 * Связанные вхождения серии: сама задача, её родители по `spawnedFrom` и все
 * потомки (вхождения, порождённые цепочкой). Отцепленные вхождения
 * (`repeat: 'none'` без `spawnedFrom`) в серию не входят.
 */
export function coachTaskSeriesIds(store: CoachPlannerStore, id: string): string[] {
  const byId = new Map(store.items.map((t) => [t.id, t]));
  const target = byId.get(id);
  if (!target) return [];
  // Отцепленное вхождение (repeat: 'none') — само по себе, даже если старые
  // потомки ещё ссылаются на него через spawnedFrom.
  if (coachTaskRepeat(target) === 'none') return [id];
  const linked = new Set<string>([id]);
  // Вверх по цепочке spawnedFrom (с защитой от циклов). Отцепленный родитель
  // (repeat: 'none') — граница серии: его и его предков не добавляем.
  let current: typeof target | undefined = target;
  while (current) {
    const parentId = current.spawnedFrom;
    if (!parentId) break;
    const parent = byId.get(parentId);
    if (!parent || linked.has(parent.id) || coachTaskRepeat(parent) === 'none') break;
    linked.add(parent.id);
    current = parent;
  }
  // Вниз: транзитивно добавляем вхождения, чей spawnedFrom уже в серии.
  // Отцепленные (repeat: 'none') в серию не входят и цепочку не продолжают.
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of store.items) {
      if (linked.has(t.id) || !t.spawnedFrom) continue;
      if (coachTaskRepeat(t) === 'none') continue;
      if (linked.has(t.spawnedFrom)) {
        linked.add(t.id);
        grew = true;
      }
    }
  }
  return store.items.filter((t) => linked.has(t.id)).map((t) => t.id);
}

/**
 * Правка задачи с областью действия для повторяющейся серии:
 *  • `occurrence` — меняется только это вхождение; если патч явно задаёт
 *    другое не-none правило повтора, вхождение отцепляется от серии
 *    (`spawnedFrom` снимается) и продолжает самостоятельную серию с выбранным
 *    правилом (якоря — от его даты); иначе повтор снимается (`repeat: 'none'`),
 *    `spawnedFrom` отцепляется — серия его больше не трогает;
 *  • `series` — патч применяется к самой задаче и ко всем связанным вхождениям
 *    серии (`spawnedFrom`), включая теги; дата, галочка и ручной порядок
 *    остаются свойством конкретного вхождения.
 * Для несерийной задачи (repeat: 'none') — обычный `updateCoachTask`.
 */
export function updateCoachTaskWithScope(
  store: CoachPlannerStore,
  id: string,
  patch: Parameters<typeof updateCoachTask>[2],
  scope: CoachTaskEditScope,
  opts: { now?: string } = {},
): CoachPlannerStore {
  const target = store.items.find((t) => t.id === id);
  if (!target) return store;
  const nowOpts = opts.now === undefined ? { now: nowIso() } : opts;
  if (scope !== 'series') {
    const currentRepeat = coachTaskRepeat(target);
    // Не повторяющаяся задача — отцеплять нечего.
    if (currentRepeat === 'none') return updateCoachTask(store, id, patch, nowOpts);
    const chosenRepeat = patch.repeat === undefined ? null : normalizeRepeat(patch.repeat);
    if (chosenRepeat && chosenRepeat !== 'none' && chosenRepeat !== currentRepeat) {
      // Пользователь явно выбрал другое правило повтора для вхождения:
      // отцепляем от старой серии и начинаем самостоятельную серию.
      const edited = updateCoachTask(store, id, patch, nowOpts);
      if (edited === store) return store;
      return {
        version: 1,
        items: edited.items.map((t) => {
          if (t.id !== id || !t.spawnedFrom) return t;
          const detached: CoachTask = { ...t };
          delete detached.spawnedFrom;
          delete detached.spawnedFor;
          return detached;
        }),
      };
    }
    // «Только это вхождение»: выключаем повтор и отцепляем от цепочки серии.
    return updateCoachTask(store, id, { ...patch, repeat: 'none' }, nowOpts);
  }
  const seriesIds = coachTaskSeriesIds(store, id);
  if (seriesIds.length <= 1) return updateCoachTask(store, id, patch, nowOpts);
  // Сначала правим выбранное вхождение целиком (включая дату) — это же и
  // валидация патча: при пустом названии/битой дате store не меняется.
  let next = updateCoachTask(store, id, patch, nowOpts);
  if (next === store) return store;
  // Остальным вхождениям — общие поля (включая теги); дата/галочка/порядок у каждого свои.
  const shared: Parameters<typeof updateCoachTask>[2] = {};
  for (const key of Object.keys(patch) as Array<keyof typeof patch>) {
    if (key === 'date' || key === 'done' || key === 'order') continue;
    const value = patch[key];
    if (value === undefined) continue;
    Object.assign(shared, { [key]: value });
  }
  if (Object.keys(shared).length === 0) return next;
  for (const otherId of seriesIds) {
    if (otherId === id) continue;
    next = updateCoachTask(next, otherId, shared, nowOpts);
  }
  return next;
}

export interface CoachRepeatConfig {
  /** Дни недели для `weekdays` (0 = Пн … 6 = Вс). */
  days?: readonly number[];
  /** Интервал в днях для `custom`. */
  interval?: number;
  /** День месяца-якоря для `monthly`/`yearly` (1..31): 31 янв → 28 фев → 31 мар. */
  anchorDay?: number;
  /** Месяц-якорь для `yearly` (1..12): 29 фев → 28 фев → 29 фев в високосный. */
  anchorMonth?: number;
}

/** Конфиг повтора задачи с якорями (для старых записей якорь выводим из даты). */
function repeatConfigFromTask(t: CoachTask): CoachRepeatConfig {
  const d = parseLocalIsoDate(t.date);
  return {
    days: t.repeatDays,
    interval: t.repeatInterval,
    anchorDay: normalizeRepeatAnchorDay(t.repeatAnchorDay) ?? d?.getDate(),
    anchorMonth: normalizeRepeatAnchorMonth(t.repeatAnchorMonth) ?? (d ? d.getMonth() + 1 : undefined),
  };
}

/**
 * Следующее вхождение повтора (локальная дата), либо null.
 * Для `weekdays` — ближайший выбранный день после текущего (сканируем 1..7),
 * для `custom` — через `interval` дней. Для `monthly`/`yearly` якорь
 * (`anchorDay`/`anchorMonth`) не даёт серии «сползти» после короткого месяца.
 */
export function nextRepeatDate(iso: string, repeat: CoachRepeat, config: CoachRepeatConfig = {}): string | null {
  if (!isValidCoachDate(iso) || repeat === 'none') return null;
  const d = parseLocalIsoDate(iso);
  if (!d) return null;
  const plus = (days: number): string => localIsoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
  const anchorDay = normalizeRepeatAnchorDay(config.anchorDay);
  const anchorMonth = normalizeRepeatAnchorMonth(config.anchorMonth);
  const inMonth = (year: number, month: number, day: number): string => {
    const lastDay = new Date(year, month + 1, 0).getDate();
    return localIsoDate(new Date(year, month, Math.min(day, lastDay)));
  };
  switch (repeat) {
    case 'daily':
      return plus(1);
    case 'eod':
      return plus(2);
    case 'weekly':
      return plus(7);
    case 'biweekly':
      return plus(14);
    case 'custom':
      return plus(normalizeRepeatInterval(config.interval));
    case 'weekdays': {
      const days = normalizeRepeatDays(config.days);
      const chosen = new Set(days.length > 0 ? days : [coachWeekdayIndex(iso)]);
      for (let step = 1; step <= 7; step++) {
        const candidate = plus(step);
        if (chosen.has(coachWeekdayIndex(candidate))) return candidate;
      }
      return null;
    }
    case 'monthly':
      return inMonth(d.getFullYear(), d.getMonth() + 1, anchorDay ?? d.getDate());
    case 'yearly':
      return inMonth(
        d.getFullYear() + 1,
        anchorMonth !== undefined ? anchorMonth - 1 : d.getMonth(),
        anchorDay ?? d.getDate(),
      );
    default:
      return null;
  }
}

/** Предохранитель циклов догона для weekdays/monthly/yearly: максимум шагов nextRepeatDate. */
const COACH_REPEAT_CATCHUP_MAX = 10000;
/** Предохранитель арифметического догона fixed-step повторов: максимум шагов. */
const COACH_REPEAT_ARITH_MAX_STEPS = 1_000_000;

/** Длина шага в днях для повторов с фиксированным интервалом (иначе null). */
function fixedRepeatStepDays(repeat: CoachRepeat, config: CoachRepeatConfig): number | null {
  switch (repeat) {
    case 'daily':
      return 1;
    case 'eod':
      return 2;
    case 'weekly':
      return 7;
    case 'biweekly':
      return 14;
    case 'custom':
      return normalizeRepeatInterval(config.interval);
    default:
      return null;
  }
}

/**
 * Первое вхождение серии строго после `today`, начиная с `from` (дата задачи).
 * Фиксированные интервалы (день/неделя/свой) догоняются арифметикой — без
 * цикла и без зависимости от древности даты; `weekdays`/`monthly`/`yearly`
 * идут шагами `nextRepeatDate`, чтобы не сбить фазу и якорь. null — лимит шагов.
 */
function nextRepeatAfter(from: string, today: string, repeat: CoachRepeat, config: CoachRepeatConfig): string | null {
  const stepDays = fixedRepeatStepDays(repeat, config);
  if (stepDays !== null) {
    let steps = 1;
    if (from < today) {
      const diff = daysBetweenIso(from, today);
      if (diff === null) return null;
      steps = Math.floor(Math.max(0, diff) / stepDays) + 1;
    }
    if (!Number.isFinite(steps) || steps > COACH_REPEAT_ARITH_MAX_STEPS) return null;
    const candidate = shiftIsoDate(from, steps * stepDays);
    return isValidCoachDate(candidate) ? candidate : null;
  }
  let cursor = from;
  for (let step = 0; step < COACH_REPEAT_CATCHUP_MAX; step += 1) {
    const next = nextRepeatDate(cursor, repeat, config);
    if (!next) return null;
    if (next > today) return next;
    cursor = next;
  }
  return null;
}

const sameListValues = <T>(a: readonly T[], b: readonly T[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/**
 * Ребёнок серии нетронут человеком относительно родителя: поля скопированы
 * spawn'ом (чеклист начинается заново, порядок дня и завершение не тащим),
 * а дата — цель порождения (`spawnedFor`, для старых записей — следующий шаг
 * серии от даты родителя). Любая правка (название, заметка, время, пин и т.п.)
 * при чистке оставляет задачу человека в покое.
 */
function isUntouchedSpawnedChild(child: CoachTask, parent: CoachTask): boolean {
  if (child.done) return false;
  if (child.date <= parent.date) return false;
  const spawnedDateMatches = child.spawnedFor
    ? child.spawnedFor === child.date
    : child.date === nextRepeatDate(parent.date, coachTaskRepeat(parent), repeatConfigFromTask(parent));
  if (!spawnedDateMatches) return false;
  const repeat = coachTaskRepeat(parent);
  if (coachTaskRepeat(child) !== repeat) return false;
  if (child.title !== parent.title) return false;
  if ((child.note ?? '') !== (parent.note ?? '')) return false;
  if ((child.time ?? null) !== (parent.time ?? null)) return false;
  if ((coachTaskDuration(child) ?? null) !== (coachTaskDuration(parent) ?? null)) return false;
  if (!sameListValues(coachTaskReminders(child), coachTaskReminders(parent))) return false;
  if (coachTaskPriority(child) !== coachTaskPriority(parent)) return false;
  if (coachTaskList(child) !== coachTaskList(parent)) return false;
  if ((child.athleteId ?? null) !== (parent.athleteId ?? null)) return false;
  if ((child.pinned === true) !== (parent.pinned === true)) return false;
  if (!sameListValues(coachTaskTags(child), coachTaskTags(parent))) return false;
  if (repeat === 'weekdays' && !sameListValues(coachTaskRepeatDays(child), coachTaskRepeatDays(parent))) return false;
  if (
    repeat === 'custom' &&
    normalizeRepeatInterval(child.repeatInterval) !== normalizeRepeatInterval(parent.repeatInterval)
  ) {
    return false;
  }
  if (repeat === 'monthly' || repeat === 'yearly') {
    const childDate = parseLocalIsoDate(child.date);
    const parentDate = parseLocalIsoDate(parent.date);
    const childAnchorDay = normalizeRepeatAnchorDay(child.repeatAnchorDay) ?? childDate?.getDate();
    const parentAnchorDay = normalizeRepeatAnchorDay(parent.repeatAnchorDay) ?? parentDate?.getDate();
    if (childAnchorDay !== parentAnchorDay) return false;
    if (repeat === 'yearly') {
      const childAnchorMonth =
        normalizeRepeatAnchorMonth(child.repeatAnchorMonth) ?? (childDate ? childDate.getMonth() + 1 : undefined);
      const parentAnchorMonth =
        normalizeRepeatAnchorMonth(parent.repeatAnchorMonth) ?? (parentDate ? parentDate.getMonth() + 1 : undefined);
      if (childAnchorMonth !== parentAnchorMonth) return false;
    }
  }
  // Порядок дня и завершение — свойства конкретной строки: spawn их не тащит.
  if (child.order !== undefined) return false;
  if (child.completedAt !== undefined) return false;
  // Чеклист при spawn начинается заново: те же шаги, все done=false.
  const childSubtasks = coachTaskSubtasks(child);
  const parentSubtasks = coachTaskSubtasks(parent);
  if (childSubtasks.length !== parentSubtasks.length) return false;
  return childSubtasks.every(
    (s, index) => s.id === parentSubtasks[index].id && s.title === parentSubtasks[index].title && s.done === false,
  );
}

/**
 * Закрыть/открыть задачу. Повторяющаяся задача при закрытии создаёт
 * следующее вхождение (без дублей: только своё вхождение серии на целевую
 * дату, чужая ручная задача с тем же названием серию не блокирует).
 * Просроченная задача догоняет серию шагами от исходной даты до первого
 * вхождения строго после `today` — фаза недели и будущие числа не теряются.
 */
export function completeCoachTask(
  store: CoachPlannerStore,
  id: string,
  opts: { now?: string; today?: string } = {},
): CoachPlannerStore {
  const idx = store.items.findIndex((t) => t.id === id);
  if (idx < 0) return store;
  const prev = store.items[idx];
  const nextDone = !prev.done;
  const now = opts.now ?? nowIso();
  const today = opts.today && isValidCoachDate(opts.today) ? opts.today : localIsoDate();
  const repeat = coachTaskRepeat(prev);
  const repeatConfig = repeatConfigFromTask(prev);
  // Закрытие: следующее вхождение строго после сегодня (для будущих/сегодня —
  // ровно один шаг, как раньше). Лимит шагов исчерпан — store не меняем.
  let nextDate: string | null = null;
  if (nextDone && repeat !== 'none') {
    nextDate = nextRepeatAfter(prev.date, today, repeat, repeatConfig);
    if (nextDate === null) return store;
  }
  const items = [...store.items];
  const toggled: CoachTask = { ...prev, done: nextDone, updatedAt: now };
  if (nextDone) toggled.completedAt = now;
  else delete toggled.completedAt;
  items[idx] = toggled;
  // Снятая галочка: если серия только что создала вхождения и их ещё не
  // трогали, убираем их — иначе «передумал» оставляет фантомные задачи.
  // Чистим и прямых детей, и потомков по цепочке `spawnedFrom`; день снятия
  // галочки не важен — дату порождения помнит `spawnedFor` (у старых записей
  // без него — ожидаемый следующий шаг серии от даты родителя).
  if (!nextDone && repeat !== 'none') {
    const byId = new Map(items.map((t) => [t.id, t]));
    const remove = new Set<string>();
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of items) {
        if (t.id === prev.id || t.done || remove.has(t.id)) continue;
        const parentId = t.spawnedFrom;
        if (!parentId) continue;
        const parentTask = parentId === prev.id ? prev : remove.has(parentId) ? byId.get(parentId) : undefined;
        if (!parentTask) continue;
        // Изменённую человеком задачу (и её потомков) серия не имеет права стирать.
        if (!isUntouchedSpawnedChild(t, parentTask)) continue;
        remove.add(t.id);
        grew = true;
      }
    }
    if (remove.size > 0) {
      return { version: 1, items: items.filter((t) => !remove.has(t.id)) };
    }
  }
  if (nextDone && repeat !== 'none' && nextDate !== null) {
    // Дубль — только своё вхождение серии на целевую дату (spawnedFrom === prev.id
    // или потомок в той же цепочке). Ручная задача с тем же названием/датой/списком
    // серию не блокирует.
    const byId = new Map(items.map((t) => [t.id, t]));
    const alreadySpawned = items.some((t) => {
      if (t.date !== nextDate || t.id === prev.id) return false;
      let cursor: CoachTask | undefined = t;
      const seen = new Set<string>();
      while (cursor?.spawnedFrom && !seen.has(cursor.id)) {
        if (cursor.spawnedFrom === prev.id) return true;
        seen.add(cursor.id);
        cursor = byId.get(cursor.spawnedFrom);
      }
      return false;
    });
    if (!alreadySpawned && items.length < COACH_PLANNER_MAX) {
      const nextSubtasks = coachTaskSubtasks(prev).map((s) => ({ ...s, done: false }));
      const spawned: CoachTask = {
        ...prev,
        id: nextCoachTaskId(items, now, '_r'),
        date: nextDate,
        done: false,
        createdAt: now,
        updatedAt: now,
        // Новое вхождение серии начинает чеклист заново.
        ...(nextSubtasks.length > 0 ? { subtasks: nextSubtasks } : {}),
        tags: [...coachTaskTags(prev)],
        spawnedFrom: prev.id,
        // Целевая дата порождения: по ней чистка находит догоняющее вхождение
        // даже если галочку сняли на следующий день или родитель был просрочен.
        spawnedFor: nextDate,
      };
      // Ручной порядок — свойство конкретного дня, а не серии.
      delete spawned.order;
      delete spawned.completedAt;
      // UID ICS принадлежит исходному событию: новое вхождение — уже другое событие.
      delete spawned.icsUid;
      // Якорь повтора переносим в следующее вхождение (или выводим из даты,
      // если задача пришла из старого хранилища без якоря).
      delete spawned.repeatAnchorDay;
      delete spawned.repeatAnchorMonth;
      Object.assign(spawned, repeatAnchorFields(prev.date, repeat, prev));
      items.push(spawned);
    }
  }
  return { version: 1, items };
}

/** Перенос задачи на другой день (без изменения остальных полей). */
export function moveCoachTask(
  store: CoachPlannerStore,
  id: string,
  date: string,
  opts: { now?: string } = {},
): CoachPlannerStore {
  if (!isValidCoachDate(date)) return store;
  return updateCoachTask(store, id, { date }, opts);
}

/**
 * Пропустить текущее вхождение серии: следующая дата повтора, без отметки
 * «сделано». Задача без повтора (или уже закрытая) не меняется.
 * Просроченное вхождение догоняет серию шагами от исходной даты: минимум
 * `times` шагов и до первого вхождения строго после `today` (будущее — ровно
 * `times` шагов, как раньше).
 *
 * Перенос — это новое вхождение: чеклист начинается заново (как при закрытии
 * серии), ручной порядок не тащится — он принадлежит конкретному дню.
 */
export function skipCoachRepeat(
  store: CoachPlannerStore,
  id: string,
  opts: { now?: string; times?: number; today?: string } = {},
): CoachPlannerStore {
  const idx = store.items.findIndex((t) => t.id === id);
  if (idx < 0) return store;
  const task = store.items[idx];
  if (task.done) return store;
  const repeat = coachTaskRepeat(task);
  if (repeat === 'none') return store;
  const times = Math.max(1, Math.trunc(Number(opts.times ?? 1)) || 1);
  const today = opts.today && isValidCoachDate(opts.today) ? opts.today : localIsoDate();
  const overdue = task.date < today;
  const repeatConfig = repeatConfigFromTask(task);
  const fixedStep = fixedRepeatStepDays(repeat, repeatConfig);
  let date: string;
  if (fixedStep !== null) {
    // Фиксированный шаг (день/неделя/свой интервал): арифметика вместо цикла.
    // Просроченной нужно минимум `times` шагов и строго после сегодня;
    // будущей/сегодня — ровно `times` шагов, как раньше.
    let steps = times;
    if (overdue) {
      const diff = daysBetweenIso(task.date, today);
      if (diff === null) return store;
      steps = Math.max(times, Math.floor(Math.max(0, diff) / fixedStep) + 1);
    }
    if (!Number.isFinite(steps) || steps > COACH_REPEAT_ARITH_MAX_STEPS) return store;
    const shifted = shiftIsoDate(task.date, steps * fixedStep);
    if (!isValidCoachDate(shifted)) return store;
    date = shifted;
  } else {
    date = task.date;
    let steps = 0;
    while (steps < times || (overdue && date <= today)) {
      if (steps >= COACH_REPEAT_CATCHUP_MAX) return store;
      const next = nextRepeatDate(date, repeat, repeatConfig);
      if (!next) return store;
      date = next;
      steps += 1;
    }
  }
  if (date === task.date) return store;
  const next: CoachTask = {
    ...task,
    date,
    done: false,
    updatedAt: opts.now ?? nowIso(),
  };
  delete next.completedAt;
  delete next.order;
  // Перенос — новая дата вхождения: старая цель порождения больше не актуальна.
  delete next.spawnedFor;
  const subtasks = coachTaskSubtasks(task).map((s) => ({ ...s, done: false }));
  if (subtasks.length > 0) next.subtasks = subtasks;
  else delete next.subtasks;
  // Якорь повтора сохраняем (или выводим из исходной даты для старых задач).
  delete next.repeatAnchorDay;
  delete next.repeatAnchorMonth;
  Object.assign(next, repeatAnchorFields(task.date, repeat, task));
  const items = [...store.items];
  items[idx] = next;
  return { version: 1, items };
}

export function toggleCoachTaskDone(store: CoachPlannerStore, id: string): CoachPlannerStore {
  const idx = store.items.findIndex((t) => t.id === id);
  if (idx < 0) return store;
  const items = [...store.items];
  const prev = items[idx];
  const done = !prev.done;
  const now = nowIso();
  const next: CoachTask = { ...prev, done, updatedAt: now };
  if (done) next.completedAt = now;
  else delete next.completedAt;
  items[idx] = next;
  return { version: 1, items };
}

export function removeCoachTask(store: CoachPlannerStore, id: string): CoachPlannerStore {
  const items = store.items.filter((t) => t.id !== id);
  return items.length === store.items.length ? store : { version: 1, items };
}

/**
 * Удаление с областью действия для повторяющейся серии:
 *  • `occurrence` — убирает только это вхождение; прямые потомки
 *    (`spawnedFrom === id`) переподвешиваются к родителю удалённой задачи
 *    (или теряют `spawnedFrom`, если родителя не было) — цепочка серии жива;
 *  • `series` — убирает все вхождения из `coachTaskSeriesIds(store, id)`.
 * Неизвестный id возвращает тот же store.
 */
export function removeCoachTaskWithScope(
  store: CoachPlannerStore,
  id: string,
  scope: CoachTaskEditScope,
): CoachPlannerStore {
  const target = store.items.find((t) => t.id === id);
  if (!target) return store;
  if (scope === 'series') {
    const ids = new Set(coachTaskSeriesIds(store, id));
    ids.add(id);
    const items = store.items.filter((t) => !ids.has(t.id));
    return items.length === store.items.length ? store : { version: 1, items };
  }
  const parentId = target.spawnedFrom;
  const items: CoachTask[] = [];
  for (const t of store.items) {
    if (t.id === id) continue;
    if (t.spawnedFrom === id) {
      const reparented: CoachTask = { ...t };
      if (parentId) reparented.spawnedFrom = parentId;
      else delete reparented.spawnedFrom;
      items.push(reparented);
    } else {
      items.push(t);
    }
  }
  return { version: 1, items };
}

/**
 * Вернуть удалённую задачу как была (тот же id, те же поля) — отмена удаления.
 * Ничего не дублирует: занятый id или лимит оставляют store без изменений.
 */
export function restoreCoachTask(store: CoachPlannerStore, task: CoachTask): CoachPlannerStore {
  if (!task || !task.id || store.items.some((t) => t.id === task.id)) return store;
  if (store.items.length >= COACH_PLANNER_MAX) return store;
  if (!isValidCoachDate(task.date) || !text(task.title, COACH_TASK_TITLE_MAX)) return store;
  const restored: CoachTask = { ...task };
  // Инвариант тайм-блока: время нормализуем, длительность храним только при
  // валидном времени и только целую 5..720 — сырой объект из отмены удаления
  // не должен протащить durationMin без времени или вне границ.
  const time = normalizeCoachTime(task.time);
  restored.time = time;
  delete restored.durationMin;
  const durationMin = time ? normalizeCoachTaskDuration(task.durationMin) : undefined;
  if (durationMin !== undefined) restored.durationMin = durationMin;
  const icsUid = normalizeCoachTaskIcsUid(task.icsUid);
  delete restored.icsUid;
  if (icsUid) restored.icsUid = icsUid;
  return { version: 1, items: [...store.items, restored] };
}

/**
 * Дублировать задачу (как в TickTick): копия с теми же полями, но новым id.
 * Галочки не наследуются — копия это «сделать ещё раз»; чеклист начинается
 * заново, ручной порядок дня не копируется (это свойство конкретной строки).
 * Лимит задач и отсутствие оригинала оставляют store без изменений.
 */
export function duplicateCoachTask(
  store: CoachPlannerStore,
  id: string,
  opts: { now?: string; id?: string } = {},
): CoachPlannerStore {
  const src = store.items.find((t) => t.id === id);
  if (!src) return store;
  if (store.items.length >= COACH_PLANNER_MAX) return store;
  const now = opts.now ?? nowIso();
  const subtasks = coachTaskSubtasks(src).map((s) => ({ ...s, done: false }));
  const copy: CoachTask = {
    ...src,
    id: opts.id ?? nextCoachTaskId(store.items, now, '_c'),
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  delete copy.completedAt;
  delete copy.spawnedFrom;
  delete copy.spawnedFor;
  delete copy.order;
  delete copy.subtasks;
  delete copy.icsUid;
  if (subtasks.length > 0) copy.subtasks = subtasks;
  return { version: 1, items: [...store.items, copy] };
}

/* ═══════════════════════════════════════════════════════════════════════
   Подзадачи, закрепление, ручной порядок
   ═══════════════════════════════════════════════════════════════════════ */

/** Добавить подзадачу в чеклист задачи. Пустой заголовок — no-op. */
export function addCoachSubtask(
  store: CoachPlannerStore,
  taskId: string,
  title: string,
  opts: { id?: string } = {},
): CoachPlannerStore {
  const idx = store.items.findIndex((t) => t.id === taskId);
  if (idx < 0) return store;
  const prev = store.items[idx];
  const subtasks = coachTaskSubtasks(prev);
  if (subtasks.length >= COACH_SUBTASKS_MAX) return store;
  const clean = text(title, COACH_SUBTASK_TITLE_MAX);
  if (!clean) return store;
  const used = new Set(subtasks.map((s) => s.id));
  let id = text(opts.id, 60) || `s_${Date.now().toString(36)}_${subtasks.length + 1}`;
  while (used.has(id)) id = `${id}_x`;
  const items = [...store.items];
  items[idx] = {
    ...prev,
    subtasks: [...subtasks, { id, title: clean, done: false }],
    updatedAt: nowIso(),
  };
  return { version: 1, items };
}

export function toggleCoachSubtask(store: CoachPlannerStore, taskId: string, subtaskId: string): CoachPlannerStore {
  const idx = store.items.findIndex((t) => t.id === taskId);
  if (idx < 0) return store;
  const prev = store.items[idx];
  const subtasks = coachTaskSubtasks(prev);
  if (!subtasks.some((s) => s.id === subtaskId)) return store;
  const items = [...store.items];
  items[idx] = {
    ...prev,
    subtasks: subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s)),
    updatedAt: nowIso(),
  };
  return { version: 1, items };
}

export function removeCoachSubtask(store: CoachPlannerStore, taskId: string, subtaskId: string): CoachPlannerStore {
  const idx = store.items.findIndex((t) => t.id === taskId);
  if (idx < 0) return store;
  const prev = store.items[idx];
  const subtasks = coachTaskSubtasks(prev);
  const left = subtasks.filter((s) => s.id !== subtaskId);
  if (left.length === subtasks.length) return store;
  const next: CoachTask = { ...prev, updatedAt: nowIso() };
  delete next.subtasks;
  if (left.length > 0) next.subtasks = left;
  const items = [...store.items];
  items[idx] = next;
  return { version: 1, items };
}

/** Закрепить/открепить задачу (TickTick «Pin»). */
export function setCoachTaskPinned(
  store: CoachPlannerStore,
  id: string,
  pinned: boolean,
  opts: { now?: string } = {},
): CoachPlannerStore {
  const idx = store.items.findIndex((t) => t.id === id);
  if (idx < 0) return store;
  const prev = store.items[idx];
  if ((prev.pinned === true) === pinned) return store;
  const next: CoachTask = { ...prev, updatedAt: opts.now ?? nowIso() };
  if (pinned) next.pinned = true;
  else delete next.pinned;
  const items = [...store.items];
  items[idx] = next;
  return { version: 1, items };
}

/**
 * Ручной порядок (TickTick drag & drop): переносит `movedId` перед
 * `beforeId` (null — в конец дня) и нумерует порядок задач этого дня.
 */
export function reorderCoachTasks(
  store: CoachPlannerStore,
  movedId: string,
  beforeId: string | null,
  opts: { now?: string } = {},
): CoachPlannerStore {
  const moved = store.items.find((t) => t.id === movedId);
  if (!moved || movedId === beforeId) return store;
  const ordered = sortCoachTasks(store.items.filter((t) => t.date === moved.date)).filter((t) => t.id !== movedId);
  const idx = beforeId === null ? ordered.length : ordered.findIndex((t) => t.id === beforeId);
  const position = idx < 0 ? ordered.length : idx;
  ordered.splice(position, 0, moved);
  const orderById = new Map(ordered.map((t, i) => [t.id, i]));
  const now = opts.now ?? nowIso();
  const items = store.items.map((t) =>
    orderById.has(t.id) ? { ...t, order: orderById.get(t.id)!, updatedAt: now } : t,
  );
  return { version: 1, items };
}

/* ═══════════════════════════════════════════════════════════════════════
   Статистика
   ═══════════════════════════════════════════════════════════════════════ */

export interface CoachPlannerStats {
  total: number;
  open: number;
  done: number;
  overdue: number;
  todayTotal: number;
  todayDone: number;
  /** Выполнено сегодня (по `completedAt`, а не по дате задачи). */
  completedToday: number;
  /** Выполнено за последние 7 дней включительно. */
  completed7: number;
  /** Доля закрытых вовремя среди задач с известным временем закрытия. */
  onTimeRate: number;
  /** Сколько задач вообще можно судить по времени закрытия (для «—» в UI). */
  onTimeKnown: number;
}

/**
 * Честная статистика: «выполнено» считается по времени закрытия, а не по
 * дате задачи; задачи без `completedAt` (старые записи) в счётчики закрытия
 * и в «вовремя» не попадают — их просто нечем судить.
 */
export function coachPlannerStats(store: CoachPlannerStore, today = localIsoDate()): CoachPlannerStats {
  const total = store.items.length;
  const done = store.items.filter((t) => t.done).length;
  const overdue = store.items.filter((t) => t.date < today && !t.done).length;
  const todayTotal = store.items.filter((t) => t.date === today).length;
  const todayDone = store.items.filter((t) => t.date === today && t.done).length;
  const weekFrom = shiftIsoDate(today, -6);
  let completedToday = 0;
  let completed7 = 0;
  let closedKnown = 0;
  let closedOnTime = 0;
  for (const t of store.items) {
    // completedAt — момент времени (UTC), а день закрытия — локальный: в UTC+10
    // утреннее закрытие иначе считалось бы вчерашним.
    const closedAt = t.completedAt ? new Date(t.completedAt) : null;
    const at = closedAt && Number.isFinite(closedAt.getTime()) ? localIsoDate(closedAt) : '';
    if (!at) continue;
    if (at === today) completedToday += 1;
    if (at >= weekFrom && at <= today) completed7 += 1;
    if (t.done) {
      closedKnown += 1;
      if (at <= t.date) closedOnTime += 1;
    }
  }
  return {
    total,
    open: total - done,
    done,
    overdue,
    todayTotal,
    todayDone,
    completedToday,
    completed7,
    onTimeRate: closedKnown > 0 ? closedOnTime / closedKnown : 0,
    onTimeKnown: closedKnown,
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   Сохранённые фильтры (TickTick «Filters»)
   ═══════════════════════════════════════════════════════════════════════ */

export const COACH_FILTERS_KEY = 'he_coach_planner_filters';
export const COACH_FILTERS_MAX = 30;
export const COACH_FILTER_NAME_MAX = 40;

export interface CoachSavedFilter {
  id: string;
  name: string;
  smart: CoachSmartListId;
  list: CoachTaskList | 'all';
  priority: CoachTaskPriority | 'all';
  tags: string[];
  query: string;
  includeDone: boolean;
  /** Как смотреть результат. У старых фильтров полей нет — вид остаётся текущим. */
  view?: CoachPlannerView;
  groupBy?: CoachGroupBy;
  sortBy?: CoachSortBy;
}

export interface CoachFilterStore {
  version: 1;
  items: CoachSavedFilter[];
}

export const emptyCoachFilters = (): CoachFilterStore => ({ version: 1, items: [] });

function normalizeSavedFilter(raw: unknown): CoachSavedFilter | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = text(row.id, 60);
  const name = text(row.name, COACH_FILTER_NAME_MAX);
  if (!id || !name) return null;
  const smart = COACH_SMART_LISTS.some((s) => s.id === row.smart) ? (row.smart as CoachSmartListId) : 'all';
  const list = row.list === 'all' || isValidCoachListId(row.list) ? (row.list as CoachTaskList | 'all') : 'all';
  const priority =
    row.priority === 'all' || COACH_PRIORITIES.includes(row.priority as CoachTaskPriority)
      ? (row.priority as CoachTaskPriority | 'all')
      : 'all';
  const view = COACH_PLANNER_VIEWS.includes(row.view as CoachPlannerView) ? (row.view as CoachPlannerView) : undefined;
  const groupBy = COACH_GROUP_BYS.includes(row.groupBy as CoachGroupBy) ? (row.groupBy as CoachGroupBy) : undefined;
  const sortBy = COACH_SORT_BYS.includes(row.sortBy as CoachSortBy) ? (row.sortBy as CoachSortBy) : undefined;
  return {
    id,
    name,
    smart,
    list,
    priority,
    tags: normalizeTags(row.tags),
    query: text(row.query, 200),
    includeDone: row.includeDone !== false,
    ...(view ? { view } : {}),
    ...(groupBy ? { groupBy } : {}),
    ...(sortBy ? { sortBy } : {}),
  };
}

export function parseCoachFilters(raw: string | null | undefined): CoachFilterStore {
  if (!raw) return emptyCoachFilters();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return emptyCoachFilters();
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1 || !Array.isArray(obj.items)) return emptyCoachFilters();
    const seen = new Set<string>();
    const items: CoachSavedFilter[] = [];
    for (const row of obj.items) {
      const filter = normalizeSavedFilter(row);
      if (!filter || seen.has(filter.id)) continue;
      seen.add(filter.id);
      items.push(filter);
      if (items.length >= COACH_FILTERS_MAX) break;
    }
    return { version: 1, items };
  } catch {
    return emptyCoachFilters();
  }
}

export function readCoachFilters(
  storage: { getItem: (k: string) => string | null } | null | undefined,
): CoachFilterStore {
  if (!storage) return emptyCoachFilters();
  try {
    return parseCoachFilters(storage.getItem(COACH_FILTERS_KEY));
  } catch {
    return emptyCoachFilters();
  }
}

export function writeCoachFilters(
  storage: { setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachFilterStore,
): CoachFilterStore {
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(COACH_FILTERS_KEY, JSON.stringify({ version: 1, items: store.items }));
    } catch {
      /* quota */
    }
  }
  return store;
}

/**
 * Запись фильтров с честным результатом: `false` — квота/исключение или
 * хранилище не подтвердило запись обратным чтением (если `getItem` есть).
 */
export function writeCoachFiltersChecked(
  storage: { getItem?: (k: string) => string | null; setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachFilterStore,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const payload = JSON.stringify({ version: 1, items: store.items });
  try {
    storage.setItem(COACH_FILTERS_KEY, payload);
    if (typeof storage.getItem === 'function') {
      if (storage.getItem(COACH_FILTERS_KEY) !== payload) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface AddCoachFilterResult {
  store: CoachFilterStore;
  filter: CoachSavedFilter | null;
  error: 'name' | 'limit' | null;
}

export function addCoachFilter(
  store: CoachFilterStore,
  input: {
    name?: string;
    smart?: CoachSmartListId;
    list?: CoachTaskList | 'all';
    priority?: CoachTaskPriority | 'all';
    tags?: readonly string[];
    query?: string;
    includeDone?: boolean;
    view?: CoachPlannerView;
    groupBy?: CoachGroupBy;
    sortBy?: CoachSortBy;
  },
  opts: { id?: string } = {},
): AddCoachFilterResult {
  const name = text(input.name, COACH_FILTER_NAME_MAX);
  if (!name) return { store, filter: null, error: 'name' };
  if (store.items.length >= COACH_FILTERS_MAX) return { store, filter: null, error: 'limit' };
  const view = COACH_PLANNER_VIEWS.includes(input.view as CoachPlannerView)
    ? (input.view as CoachPlannerView)
    : undefined;
  const groupBy = COACH_GROUP_BYS.includes(input.groupBy as CoachGroupBy) ? (input.groupBy as CoachGroupBy) : undefined;
  const sortBy = COACH_SORT_BYS.includes(input.sortBy as CoachSortBy) ? (input.sortBy as CoachSortBy) : undefined;
  const filter: CoachSavedFilter = {
    id: opts.id ?? `f_${Date.now().toString(36)}_${store.items.length + 1}`,
    name,
    smart: COACH_SMART_LISTS.some((s) => s.id === input.smart) ? input.smart! : 'all',
    list: input.list ?? 'all',
    priority: input.priority ?? 'all',
    tags: normalizeTags(input.tags),
    query: text(input.query, 200),
    includeDone: input.includeDone !== false,
    ...(view ? { view } : {}),
    ...(groupBy ? { groupBy } : {}),
    ...(sortBy ? { sortBy } : {}),
  };
  return { store: { version: 1, items: [...store.items, filter] }, filter, error: null };
}

export function removeCoachFilter(store: CoachFilterStore, id: string): CoachFilterStore {
  const items = store.items.filter((f) => f.id !== id);
  return items.length === store.items.length ? store : { version: 1, items };
}

export function applyCoachFilter(
  store: CoachPlannerStore,
  filter: CoachSavedFilter,
  today = localIsoDate(),
): CoachTask[] {
  return filterCoachTasks(store, {
    smart: filter.smart,
    list: filter.list,
    priority: filter.priority,
    tags: filter.tags,
    query: filter.query,
    includeDone: filter.includeDone,
    today,
  });
}

const timeRank = (t: CoachTask): string => t.time ?? '99:99';
const orderRank = (t: CoachTask): number => (typeof t.order === 'number' ? t.order : Number.MAX_SAFE_INTEGER);
const priorityRank = (t: CoachTask): number => {
  switch (coachTaskPriority(t)) {
    case 'high':
      return 0;
    case 'medium':
      return 1;
    case 'low':
      return 2;
    default:
      return 3;
  }
};

/**
 * Сортировка: по дате; явный ручной порядок важнее закрепления (иначе
 * «выше/ниже» у закреплённой задачи были бы no-op); закреплённые сверху
 * дня, когда ручного порядка нет; затем время; «на весь день» — после задач
 * со временем.
 */
export function sortCoachTasks(items: CoachTask[]): CoachTask[] {
  return [...items].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      orderRank(a) - orderRank(b) ||
      (a.pinned === true ? 0 : 1) - (b.pinned === true ? 0 : 1) ||
      timeRank(a).localeCompare(timeRank(b)) ||
      priorityRank(a) - priorityRank(b) ||
      a.title.localeCompare(b.title),
  );
}

/** Задачи умного списка (TickTick smart list). `done` — все выполненные. */
export function smartListTasks(
  store: CoachPlannerStore,
  smart: CoachSmartListId,
  today = localIsoDate(),
  opts: { includeDone?: boolean } = {},
): CoachTask[] {
  const includeDone = opts.includeDone !== false;
  const open = (t: CoachTask): boolean => includeDone || !t.done;
  switch (smart) {
    case 'today':
      return sortCoachTasks(store.items.filter((t) => t.date === today && open(t)));
    case 'tomorrow': {
      const tomorrow = shiftIsoDate(today, 1);
      return sortCoachTasks(store.items.filter((t) => t.date === tomorrow && open(t)));
    }
    case 'next7': {
      // «7 дней» — сегодня и следующие шесть, а не восемь суток.
      const to = shiftIsoDate(today, 6);
      return sortCoachTasks(store.items.filter((t) => t.date >= today && t.date <= to && open(t)));
    }
    case 'overdue':
      return sortCoachTasks(store.items.filter((t) => t.date < today && !t.done));
    case 'inbox':
      return sortCoachTasks(store.items.filter((t) => coachTaskList(t) === 'inbox' && open(t)));
    case 'done':
      // Свежие закрытия сверху; без времени закрытия — в конце, стабильно.
      return [...store.items.filter((t) => t.done)].sort((a, b) => {
        const at = (t: CoachTask): string => t.completedAt ?? '';
        return at(b).localeCompare(at(a)) || a.date.localeCompare(b.date) || a.title.localeCompare(b.title);
      });
    case 'all':
    default:
      return sortCoachTasks(store.items.filter(open));
  }
}

/** Сколько задач в умном списке — для счётчика на чипе. */
export function countSmartList(
  store: CoachPlannerStore,
  smart: CoachSmartListId,
  today = localIsoDate(),
  opts: { includeDone?: boolean } = {},
): number {
  return smartListTasks(store, smart, today, opts).length;
}

/** Сортировка «как в TickTick» — отдельно от канонической дневной. */
export function sortCoachTasksBy(items: readonly CoachTask[], sort: CoachSortBy): CoachTask[] {
  const rows = [...items];
  switch (sort) {
    case 'date':
      return rows.sort(
        (a, b) =>
          a.date.localeCompare(b.date) || timeRank(a).localeCompare(timeRank(b)) || priorityRank(a) - priorityRank(b),
      );
    case 'priority':
      return rows.sort(
        (a, b) =>
          priorityRank(a) - priorityRank(b) || a.date.localeCompare(b.date) || timeRank(a).localeCompare(timeRank(b)),
      );
    case 'created':
      return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case 'updated':
      return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    case 'title':
      return rows.sort((a, b) => a.title.localeCompare(b.title));
    case 'manual':
      return rows.sort(
        (a, b) => a.date.localeCompare(b.date) || orderRank(a) - orderRank(b) || timeRank(a).localeCompare(timeRank(b)),
      );
    case 'smart':
    default:
      return sortCoachTasks(rows);
  }
}

export interface CoachTaskGroup {
  key: string;
  label: string;
  items: CoachTask[];
}

const PRIORITY_GROUP_ORDER: CoachTaskPriority[] = ['high', 'medium', 'low', 'none'];

/**
 * Группировка карточек: по списку, приоритету, тегу или дню.
 * `sortBy` применяется внутри каждой группы (если не задан — канонический
 * дневной порядок), чтобы выбранная сортировка не терялась при группировке.
 */
export function groupCoachTasks(items: readonly CoachTask[], by: CoachGroupBy, sortBy?: CoachSortBy): CoachTaskGroup[] {
  if (by === 'none') return [{ key: 'all', label: 'Все', items: [...items] }];
  const map = new Map<string, CoachTask[]>();
  // Тег в группе показываем так, как его ввели (а не в нижнем регистре ключа).
  const tagLabels = new Map<string, string>();
  const add = (key: string, task: CoachTask): void => {
    const list = map.get(key);
    if (list) list.push(task);
    else map.set(key, [task]);
  };
  for (const task of items) {
    if (by === 'list') add(coachTaskList(task), task);
    else if (by === 'priority') add(coachTaskPriority(task), task);
    else if (by === 'date') add(task.date, task);
    else {
      const tags = coachTaskTags(task);
      if (tags.length === 0) add('__none__', task);
      else {
        for (const tag of tags) {
          const key = `tag:${tag.toLowerCase()}`;
          if (!tagLabels.has(key)) tagLabels.set(key, tag);
          add(key, task);
        }
      }
    }
  }
  const keys = [...map.keys()];
  if (by === 'list') {
    const listIdx = (x: string): number => {
      const i = COACH_BUILT_IN_TASK_LISTS.indexOf(x as CoachBuiltInTaskList);
      return i >= 0 ? i : COACH_BUILT_IN_TASK_LISTS.length;
    };
    keys.sort((a, b) => listIdx(a) - listIdx(b) || a.localeCompare(b, 'ru'));
  }
  if (by === 'priority')
    keys.sort(
      (a, b) =>
        PRIORITY_GROUP_ORDER.indexOf(a as CoachTaskPriority) - PRIORITY_GROUP_ORDER.indexOf(b as CoachTaskPriority),
    );
  if (by === 'date') keys.sort((a, b) => a.localeCompare(b));
  if (by === 'tag') keys.sort((a, b) => (a === '__none__' ? 1 : b === '__none__' ? -1 : a.localeCompare(b)));
  return keys.map((key) => {
    const label =
      by === 'list'
        ? coachTaskListLabel(key as CoachTaskList)
        : by === 'priority'
          ? COACH_PRIORITY_LABELS[key as CoachTaskPriority]
          : by === 'date'
            ? fmtCoachDateLabel(key)
            : key === '__none__'
              ? 'Без тегов'
              : formatCoachTag(tagLabels.get(key) ?? key.slice(4));
    const groupItems = map.get(key) ?? [];
    return { key, label, items: sortBy ? sortCoachTasksBy(groupItems, sortBy) : sortCoachTasks(groupItems) };
  });
}

/** Фильтр по списку/приоритету/поиску/тегам/умному списку. */
export function filterCoachTasks(
  store: CoachPlannerStore,
  opts: {
    query?: string;
    list?: CoachTaskList | 'all';
    priority?: CoachTaskPriority | 'all';
    from?: string;
    to?: string;
    includeDone?: boolean;
    /** Хотя бы один из тегов (без учёта регистра). */
    tags?: readonly string[];
    smart?: CoachSmartListId;
    today?: string;
    pinnedOnly?: boolean;
  } = {},
): CoachTask[] {
  const q = text(opts.query, 200).toLowerCase();
  const tagFilter = normalizeTags(opts.tags).map((t) => t.toLowerCase());
  let items =
    opts.smart && opts.smart !== 'all'
      ? smartListTasks(store, opts.smart, opts.today ?? localIsoDate(), { includeDone: opts.includeDone })
      : store.items;
  if (opts.list && opts.list !== 'all') items = items.filter((t) => coachTaskList(t) === opts.list);
  if (opts.priority && opts.priority !== 'all') items = items.filter((t) => coachTaskPriority(t) === opts.priority);
  if (opts.from && isValidCoachDate(opts.from)) items = items.filter((t) => t.date >= opts.from!);
  if (opts.to && isValidCoachDate(opts.to)) items = items.filter((t) => t.date <= opts.to!);
  if (opts.includeDone === false) items = items.filter((t) => !t.done);
  if (opts.pinnedOnly === true) items = items.filter((t) => t.pinned === true);
  if (tagFilter.length > 0) {
    items = items.filter((t) => {
      const tags = coachTaskTags(t).map((x) => x.toLowerCase());
      return tagFilter.some((tag) => tags.includes(tag));
    });
  }
  if (q) {
    items = items.filter((t) => {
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
      return hay.includes(q);
    });
  }
  return sortCoachTasks(items);
}

/** Сколько задач в каждом списке — для чипов-фильтров. */
export function countTasksByList(
  store: CoachPlannerStore,
  opts: { includeDone?: boolean } = {},
): Record<CoachTaskList, number> {
  const out = { inbox: 0, training: 0, health: 0, work: 0, personal: 0 } as Record<CoachTaskList, number>;
  for (const t of store.items) {
    if (opts.includeDone === false && t.done) continue;
    out[coachTaskList(t)] += 1;
  }
  return out;
}

/** Все теги планера с количеством задач — для чипов-фильтров и панели тегов. */
export function collectCoachTags(
  store: CoachPlannerStore,
  opts: { includeDone?: boolean; from?: string; to?: string } = {},
): { tag: string; count: number }[] {
  const map = new Map<string, { tag: string; count: number }>();
  for (const t of store.items) {
    if (opts.includeDone === false && t.done) continue;
    if (opts.from && isValidCoachDate(opts.from) && t.date < opts.from) continue;
    if (opts.to && isValidCoachDate(opts.to) && t.date > opts.to) continue;
    for (const tag of coachTaskTags(t)) {
      const key = tag.toLowerCase();
      const row = map.get(key);
      if (row) row.count += 1;
      else map.set(key, { tag, count: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/* ═══════════════════════════════════════════════════════════════════════
   Матрица Эйзенхауэра (TickTick: Eisenhower Matrix)
   ═══════════════════════════════════════════════════════════════════════ */

export type CoachQuadrant = 'do' | 'plan' | 'delegate' | 'drop';

export const COACH_QUADRANTS: readonly {
  id: CoachQuadrant;
  label: string;
  hint: string;
  color: string;
}[] = [
  { id: 'do', label: 'Сделать сейчас', hint: 'Важно и срочно', color: '#ef4444' },
  { id: 'plan', label: 'Запланировать', hint: 'Важно, но не срочно', color: '#f59e0b' },
  { id: 'delegate', label: 'Разгрузить', hint: 'Срочно, но не важно', color: '#38bdf8' },
  { id: 'drop', label: 'Отложить', hint: 'Не важно и не срочно', color: '#64748b' },
];

/**
 * Квадрант задачи: «срочно» — дата сегодня или раньше, «важно» — средний и
 * высокий приоритет. Оценка грубая, но честная: она не меняет задачу.
 */
export function coachQuadrant(t: CoachTask, today = localIsoDate()): CoachQuadrant {
  const urgent = t.date <= today;
  const important = priorityRank(t) <= 1;
  if (urgent && important) return 'do';
  if (!urgent && important) return 'plan';
  if (urgent && !important) return 'delegate';
  return 'drop';
}

export function tasksForDate(store: CoachPlannerStore, date: string): CoachTask[] {
  return sortCoachTasks(store.items.filter((t) => t.date === date));
}

export function tasksInRange(store: CoachPlannerStore, from: string, to: string): CoachTask[] {
  return sortCoachTasks(store.items.filter((t) => t.date >= from && t.date <= to));
}

/** Сколько задач на каждом дне диапазона — для точек в сетке календаря. */
export function countTasksByDate(
  store: CoachPlannerStore,
  from: string,
  to: string,
  opts: { includeDone?: boolean } = {},
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of store.items) {
    if (opts.includeDone === false && t.done) continue;
    if (t.date < from || t.date > to) continue;
    out[t.date] = (out[t.date] ?? 0) + 1;
  }
  return out;
}

/** Незакрытые задачи начиная с `from` (по умолчанию — с сегодня). */
export function upcomingCoachTasks(
  store: CoachPlannerStore,
  opts: { from?: string; limit?: number; includeDone?: boolean } = {},
): CoachTask[] {
  const from = opts.from && isValidCoachDate(opts.from) ? opts.from : localIsoDate();
  const limit = Math.max(1, Math.trunc(opts.limit ?? 10));
  const items = store.items.filter((t) => t.date >= from && (opts.includeDone === true || !t.done));
  return sortCoachTasks(items).slice(0, limit);
}

/** Просроченные — до `today` и не закрыты. Отдельным блоком, а не «сгорели». */
export function overdueCoachTasks(store: CoachPlannerStore, today = localIsoDate()): CoachTask[] {
  return sortCoachTasks(store.items.filter((t) => t.date < today && !t.done));
}

export interface CoachMonthCell {
  /** YYYY-MM-DD (локальная дата). */
  iso: string;
  /** День месяца 1..31. */
  day: number;
  /** Принадлежит отображаемому месяцу (иначе — хвост соседнего). */
  inMonth: boolean;
  isToday: boolean;
  /** 0 = понедельник … 6 = воскресенье. */
  weekday: number;
}

/**
 * Сетка месяца, недели с понедельника (как в российском календаре).
 * `month` — 0..11, как в Date. Выход — строки недель по 7 ячеек.
 */
export function buildCoachMonthGrid(year: number, month: number, today = localIsoDate()): CoachMonthCell[][] {
  const first = new Date(year, month, 1);
  const y = first.getFullYear();
  const m = first.getMonth();
  const offset = (first.getDay() + 6) % 7; // Пн = 0
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const rows = Math.ceil((offset + daysInMonth) / 7);
  const grid: CoachMonthCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const week: CoachMonthCell[] = [];
    for (let c = 0; c < 7; c++) {
      const d = new Date(y, m, 1 - offset + r * 7 + c);
      const iso = localIsoDate(d);
      week.push({
        iso,
        day: d.getDate(),
        inMonth: d.getMonth() === m && d.getFullYear() === y,
        isToday: iso === today,
        weekday: c,
      });
    }
    grid.push(week);
  }
  return grid;
}

/** Сдвиг месяца (для «← / →» в шапке календаря). */
export function shiftCoachMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month + Math.trunc(delta), 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export const COACH_WEEKDAY_LABELS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export const COACH_MONTH_LABELS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;

/* ═══════════════════════════════════════════════════════════════════════
   Пользовательские списки/проекты (встроенные списки остаются всегда)
   ═══════════════════════════════════════════════════════════════════════ */

export function emptyCoachUserLists(): CoachUserListStore {
  return { version: 1, items: [] };
}

function sanitizeListColor(v: unknown): string | undefined {
  const s = String(v ?? '').trim();
  if (!s) return undefined;
  return /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{2,16})$/.test(s) ? s.slice(0, 20) : undefined;
}

export function parseCoachUserLists(raw: unknown): CoachUserListStore {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return emptyCoachUserLists();
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyCoachUserLists();
  const obj = parsed as { version?: unknown; items?: unknown };
  if (obj.version !== 1 || !Array.isArray(obj.items)) return emptyCoachUserLists();
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const items: CoachUserList[] = [];
  for (const row of obj.items) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Partial<CoachUserList>;
    if (!isUserCoachListId(r.id) || seenIds.has(r.id)) continue;
    const name = String(r.name ?? '')
      .trim()
      .slice(0, COACH_LIST_NAME_MAX);
    if (!name || seenNames.has(name.toLowerCase())) continue;
    seenIds.add(r.id);
    seenNames.add(name.toLowerCase());
    const createdAt = text(r.createdAt, 40) || nowIso();
    items.push({
      id: r.id,
      name,
      ...(sanitizeListColor(r.color) ? { color: sanitizeListColor(r.color) } : {}),
      createdAt,
      updatedAt: text(r.updatedAt, 40) || createdAt,
    });
    if (items.length >= COACH_USER_LISTS_MAX) break;
  }
  return { version: 1, items };
}

export function readCoachUserLists(storage: Pick<Storage, 'getItem'> | null | undefined): CoachUserListStore {
  if (!storage) return emptyCoachUserLists();
  try {
    const raw = storage.getItem(COACH_USER_LISTS_KEY);
    return raw ? parseCoachUserLists(raw) : emptyCoachUserLists();
  } catch {
    return emptyCoachUserLists();
  }
}

export function writeCoachUserListsChecked(
  storage:
    { setItem?: (key: string, value: string) => void; getItem?: (key: string) => string | null } | null | undefined,
  store: CoachUserListStore,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const clean = parseCoachUserLists({ version: 1, items: store.items });
  const payload = JSON.stringify({ version: 1, items: clean.items });
  try {
    storage.setItem(COACH_USER_LISTS_KEY, payload);
    return typeof storage.getItem === 'function' ? storage.getItem(COACH_USER_LISTS_KEY) === payload : true;
  } catch {
    return false;
  }
}

export interface CoachListMutationResult {
  ok: boolean;
  store: CoachUserListStore;
  list: CoachUserList | null;
  error?: 'name' | 'duplicate' | 'limit' | 'not_found' | 'quota';
}

function listNameTaken(store: CoachUserListStore, name: string, exceptId?: string): boolean {
  const normalized = name.trim().toLowerCase();
  if (COACH_BUILT_IN_TASK_LISTS.some((id) => COACH_TASK_LIST_LABELS[id].toLowerCase() === normalized)) return true;
  return store.items.some((l) => l.id !== exceptId && l.name.toLowerCase() === normalized);
}

export function addCoachUserList(
  store: CoachUserListStore,
  input: { name: string; color?: string },
  opts: { id?: string; now?: string } = {},
): CoachListMutationResult {
  const base = parseCoachUserLists({ version: 1, items: store.items });
  const name = String(input?.name ?? '')
    .trim()
    .slice(0, COACH_LIST_NAME_MAX);
  if (!name) return { ok: false, store: base, list: null, error: 'name' };
  if (listNameTaken(base, name)) return { ok: false, store: base, list: null, error: 'duplicate' };
  if (base.items.length >= COACH_USER_LISTS_MAX) return { ok: false, store: base, list: null, error: 'limit' };
  const now = opts.now ?? nowIso();
  const used = new Set(base.items.map((l) => l.id));
  let id = isUserCoachListId(opts.id) ? opts.id : '';
  if (!id) {
    const stamp = now.replace(/[^0-9]/g, '').slice(0, 12) || Date.now().toString(36);
    id = `ul_${stamp}`;
    let n = 1;
    while (used.has(id)) id = `ul_${stamp}_${n++}`;
  }
  if (used.has(id)) {
    const stem = id.slice(0, 34);
    let n = 2;
    while (used.has(`${stem}_${n}`)) n += 1;
    id = `${stem}_${n}`;
  }
  const list: CoachUserList = {
    id,
    name,
    ...(sanitizeListColor(input.color) ? { color: sanitizeListColor(input.color) } : {}),
    createdAt: now,
    updatedAt: now,
  };
  return { ok: true, store: { version: 1, items: [...base.items, list] }, list };
}

export function renameCoachUserList(
  store: CoachUserListStore,
  id: string,
  nameRaw: string,
  opts: { now?: string } = {},
): CoachListMutationResult {
  const base = parseCoachUserLists({ version: 1, items: store.items });
  const idx = base.items.findIndex((l) => l.id === id);
  if (idx < 0) return { ok: false, store: base, list: null, error: 'not_found' };
  const name = String(nameRaw ?? '')
    .trim()
    .slice(0, COACH_LIST_NAME_MAX);
  if (!name) return { ok: false, store: base, list: null, error: 'name' };
  if (listNameTaken(base, name, id)) return { ok: false, store: base, list: null, error: 'duplicate' };
  const prev = base.items[idx];
  if (prev.name === name) return { ok: true, store: base, list: prev };
  const list: CoachUserList = { ...prev, name, updatedAt: opts.now ?? nowIso() };
  const items = [...base.items];
  items[idx] = list;
  return { ok: true, store: { version: 1, items }, list };
}

export function removeCoachUserList(store: CoachUserListStore, id: string): CoachListMutationResult {
  const base = parseCoachUserLists({ version: 1, items: store.items });
  const found = base.items.find((l) => l.id === id) ?? null;
  if (!found) return { ok: false, store: base, list: null, error: 'not_found' };
  return { ok: true, store: { version: 1, items: base.items.filter((l) => l.id !== id) }, list: found };
}

/** Удаляемый пользовательский список: задачи из него возвращаются во «Входящие». */
export function clearCoachTaskList(store: CoachPlannerStore, listId: string): CoachPlannerStore {
  if (!isUserCoachListId(listId)) return store;
  let changed = false;
  const items = store.items.map((t) => {
    if (normalizeList(t.list) !== listId) return t;
    changed = true;
    const next = { ...t, list: 'inbox' as CoachTaskList };
    return next;
  });
  return changed ? { version: 1, items } : store;
}

/* ═══════════════════════════════════════════════════════════════════════
   Шаблоны задач / рутины (TickTick «Templates»)
   ═══════════════════════════════════════════════════════════════════════ */

export const COACH_TEMPLATES_KEY = 'he_coach_planner_templates';
export const COACH_TEMPLATES_MAX = 30;
export const COACH_TEMPLATE_NAME_MAX = 60;
const COACH_TEMPLATE_ID_RE = /^tp_[A-Za-z0-9_-]{1,40}$/;

export const isCoachTemplateId = (v: unknown): v is string => typeof v === 'string' && COACH_TEMPLATE_ID_RE.test(v);

export interface CoachTaskTemplate {
  id: string;
  /** Название шаблона/рутины (уникально без учёта регистра). */
  name: string;
  title: string;
  time: string | null;
  durationMin?: number;
  priority: CoachTaskPriority;
  repeat: CoachRepeat;
  repeatDays?: number[];
  repeatInterval?: number;
  repeatCount?: number;
  repeatUntil?: string;
  list: CoachTaskList;
  tags?: string[];
  subtasks?: CoachSubtask[];
  pinned?: boolean;
  note: string;
  reminder?: string;
  reminders?: string[];
  location?: string;
  timeZone?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CoachTaskTemplateStore {
  version: 1;
  items: CoachTaskTemplate[];
}

export interface CoachTemplateMutationResult {
  ok: boolean;
  store: CoachTaskTemplateStore;
  template: CoachTaskTemplate | null;
  error?: 'name' | 'title' | 'duplicate' | 'limit' | 'not_found';
}

export const emptyCoachTemplates = (): CoachTaskTemplateStore => ({ version: 1, items: [] });

function normalizeCoachTemplate(raw: unknown): CoachTaskTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CoachTaskTemplate> & Record<string, unknown>;
  const id = text(r.id, 60);
  const name = text(r.name, COACH_TEMPLATE_NAME_MAX);
  const title = text(r.title, COACH_TASK_TITLE_MAX);
  if (!isCoachTemplateId(id) || !name || !title) return null;
  const time = normalizeCoachTime(r.time);
  const repeat = normalizeRepeat(r.repeat);
  const repeatDays = normalizeRepeatDays(r.repeatDays);
  const tags = normalizeTags(r.tags);
  const subtasks = normalizeSubtasks(r.subtasks).map((s) => ({ ...s, done: false }));
  const reminders = normalizeCoachReminders([
    ...(Array.isArray(r.reminders) ? r.reminders : []),
    ...(r.reminder ? [r.reminder] : []),
  ]);
  const reminder = reminders[0];
  const durationMin = time ? normalizeCoachTaskDuration(r.durationMin) : undefined;
  const location = normalizeCoachTaskLocation(r.location);
  const repeatCount = repeat !== 'none' ? normalizeCoachRepeatCount(r.repeatCount) : undefined;
  const repeatUntil = repeat !== 'none' ? normalizeCoachRepeatUntil(r.repeatUntil) : undefined;
  const timeZone = time ? normalizeCoachTaskTimeZone(r.timeZone) : undefined;
  const createdAt = text(r.createdAt, 40) || nowIso();
  return {
    id,
    name,
    title,
    time,
    ...(durationMin !== undefined ? { durationMin } : {}),
    priority: normalizePriority(r.priority),
    repeat,
    ...(repeat === 'weekdays' && repeatDays.length > 0 ? { repeatDays } : {}),
    ...(repeat === 'custom' ? { repeatInterval: normalizeRepeatInterval(r.repeatInterval) } : {}),
    ...(repeatCount !== undefined ? { repeatCount } : {}),
    ...(repeatUntil ? { repeatUntil } : {}),
    list: normalizeList(r.list),
    ...(tags.length > 0 ? { tags } : {}),
    ...(subtasks.length > 0 ? { subtasks } : {}),
    ...(r.pinned === true ? { pinned: true } : {}),
    note: text(r.note, COACH_TASK_NOTE_MAX),
    ...(reminder ? { reminder } : {}),
    ...(reminders.length > 1 ? { reminders } : {}),
    ...(location ? { location } : {}),
    ...(timeZone ? { timeZone } : {}),
    createdAt,
    updatedAt: text(r.updatedAt, 40) || createdAt,
  };
}

export function parseCoachTemplates(raw: unknown): CoachTaskTemplateStore {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return emptyCoachTemplates();
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyCoachTemplates();
  const obj = parsed as { version?: unknown; items?: unknown };
  if (obj.version !== 1 || !Array.isArray(obj.items)) return emptyCoachTemplates();
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const items: CoachTaskTemplate[] = [];
  for (const row of obj.items) {
    const template = normalizeCoachTemplate(row);
    if (!template || seenIds.has(template.id) || seenNames.has(template.name.toLowerCase())) continue;
    seenIds.add(template.id);
    seenNames.add(template.name.toLowerCase());
    items.push(template);
    if (items.length >= COACH_TEMPLATES_MAX) break;
  }
  return { version: 1, items };
}

export function readCoachTemplates(
  storage: { getItem: (k: string) => string | null } | null | undefined,
): CoachTaskTemplateStore {
  if (!storage) return emptyCoachTemplates();
  try {
    const raw = storage.getItem(COACH_TEMPLATES_KEY);
    return raw ? parseCoachTemplates(raw) : emptyCoachTemplates();
  } catch {
    return emptyCoachTemplates();
  }
}

export function writeCoachTemplatesChecked(
  storage:
    { setItem?: (key: string, value: string) => void; getItem?: (key: string) => string | null } | null | undefined,
  store: CoachTaskTemplateStore,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const clean = parseCoachTemplates({ version: 1, items: store.items });
  const payload = JSON.stringify({ version: 1, items: clean.items });
  try {
    storage.setItem(COACH_TEMPLATES_KEY, payload);
    return typeof storage.getItem === 'function' ? storage.getItem(COACH_TEMPLATES_KEY) === payload : true;
  } catch {
    return false;
  }
}

function templateNameTaken(store: CoachTaskTemplateStore, name: string, exceptId?: string): boolean {
  const normalized = name.trim().toLowerCase();
  return store.items.some((t) => t.id !== exceptId && t.name.toLowerCase() === normalized);
}

export interface CoachTemplateInput {
  name?: string;
  title?: string;
  time?: string | null;
  durationMin?: number | null;
  priority?: CoachTaskPriority;
  repeat?: CoachRepeat;
  repeatDays?: readonly number[];
  repeatInterval?: number;
  repeatCount?: number | null;
  repeatUntil?: string | null;
  list?: CoachTaskList;
  tags?: readonly string[];
  subtasks?: readonly CoachSubtask[];
  pinned?: boolean;
  note?: string;
  reminder?: string | null;
  reminders?: readonly string[] | null;
  location?: string | null;
  timeZone?: string | null;
}

export function addCoachTemplate(
  store: CoachTaskTemplateStore,
  input: CoachTemplateInput,
  opts: { id?: string; now?: string } = {},
): CoachTemplateMutationResult {
  const base = parseCoachTemplates({ version: 1, items: store.items });
  const name = text(input?.name, COACH_TEMPLATE_NAME_MAX);
  if (!name) return { ok: false, store: base, template: null, error: 'name' };
  const title = text(input?.title, COACH_TASK_TITLE_MAX);
  if (!title) return { ok: false, store: base, template: null, error: 'title' };
  if (templateNameTaken(base, name)) return { ok: false, store: base, template: null, error: 'duplicate' };
  if (base.items.length >= COACH_TEMPLATES_MAX) return { ok: false, store: base, template: null, error: 'limit' };
  const now = opts.now ?? nowIso();
  const used = new Set(base.items.map((t) => t.id));
  let id = isCoachTemplateId(opts.id) ? opts.id : '';
  if (!id) {
    const stamp = now.replace(/[^0-9]/g, '').slice(0, 14) || Date.now().toString(36);
    id = `tp_${stamp}`;
    let n = 1;
    while (used.has(id)) id = `tp_${stamp}_${n++}`;
  }
  if (used.has(id)) {
    const stem = id.slice(0, 34);
    let n = 2;
    while (used.has(`${stem}_${n}`)) n += 1;
    id = `${stem}_${n}`;
  }
  const time = normalizeCoachTime(input?.time);
  const repeat = normalizeRepeat(input?.repeat);
  const repeatDays = normalizeRepeatDays(input?.repeatDays);
  const tags = normalizeTags(input?.tags);
  const subtasks = normalizeSubtasks(input?.subtasks).map((s) => ({ ...s, done: false }));
  const reminders = normalizeCoachReminders([
    ...(normalizeCoachTime(input?.reminder) ? [normalizeCoachTime(input?.reminder)] : []),
    ...(Array.isArray(input?.reminders) ? input.reminders : []),
  ]);
  const reminder = reminders[0];
  const durationMin = time ? normalizeCoachTaskDuration(input?.durationMin) : undefined;
  const location = normalizeCoachTaskLocation(input?.location);
  const repeatCount = repeat !== 'none' ? normalizeCoachRepeatCount(input?.repeatCount) : undefined;
  const repeatUntil = repeat !== 'none' ? normalizeCoachRepeatUntil(input?.repeatUntil) : undefined;
  const timeZone = time ? normalizeCoachTaskTimeZone(input?.timeZone) : undefined;
  const template: CoachTaskTemplate = {
    id,
    name,
    title,
    time,
    ...(durationMin !== undefined ? { durationMin } : {}),
    priority: normalizePriority(input?.priority),
    repeat,
    ...(repeat === 'weekdays' && repeatDays.length > 0 ? { repeatDays } : {}),
    ...(repeat === 'custom' ? { repeatInterval: normalizeRepeatInterval(input?.repeatInterval) } : {}),
    ...(repeatCount !== undefined ? { repeatCount } : {}),
    ...(repeatUntil ? { repeatUntil } : {}),
    list: normalizeList(input?.list),
    ...(tags.length > 0 ? { tags } : {}),
    ...(subtasks.length > 0 ? { subtasks } : {}),
    ...(input?.pinned === true ? { pinned: true } : {}),
    note: text(input?.note, COACH_TASK_NOTE_MAX),
    ...(reminder ? { reminder } : {}),
    ...(reminders.length > 1 ? { reminders } : {}),
    ...(location ? { location } : {}),
    ...(timeZone ? { timeZone } : {}),
    createdAt: now,
    updatedAt: now,
  };
  return { ok: true, store: { version: 1, items: [...base.items, template] }, template };
}

/** Сохранить существующую задачу как шаблон (название по умолчанию — заголовок). */
export function addCoachTemplateFromTask(
  store: CoachTaskTemplateStore,
  task: CoachTask,
  name?: string,
  opts: { id?: string; now?: string } = {},
): CoachTemplateMutationResult {
  if (!task) return { ok: false, store, template: null, error: 'title' };
  const cleanName = text(name ?? '', COACH_TEMPLATE_NAME_MAX) || text(task.title, COACH_TEMPLATE_NAME_MAX);
  return addCoachTemplate(
    store,
    {
      name: cleanName,
      title: task.title,
      time: task.time,
      durationMin: task.durationMin ?? null,
      priority: coachTaskPriority(task),
      repeat: coachTaskRepeat(task),
      repeatDays: coachTaskRepeatDays(task),
      repeatInterval: task.repeatInterval,
      repeatCount: task.repeatCount ?? null,
      repeatUntil: task.repeatUntil ?? null,
      list: coachTaskList(task),
      tags: coachTaskTags(task),
      subtasks: coachTaskSubtasks(task).map((s) => ({ ...s, done: false })),
      pinned: task.pinned === true,
      note: task.note,
      reminders: coachTaskReminders(task),
      location: task.location ?? null,
      timeZone: task.timeZone ?? null,
    },
    opts,
  );
}

export function renameCoachTemplate(
  store: CoachTaskTemplateStore,
  id: string,
  nameRaw: string,
  opts: { now?: string } = {},
): CoachTemplateMutationResult {
  const base = parseCoachTemplates({ version: 1, items: store.items });
  const idx = base.items.findIndex((t) => t.id === id);
  if (idx < 0) return { ok: false, store: base, template: null, error: 'not_found' };
  const name = text(nameRaw, COACH_TEMPLATE_NAME_MAX);
  if (!name) return { ok: false, store: base, template: null, error: 'name' };
  if (templateNameTaken(base, name, id)) return { ok: false, store: base, template: null, error: 'duplicate' };
  const prev = base.items[idx];
  if (prev.name === name) return { ok: true, store: base, template: prev };
  const template: CoachTaskTemplate = { ...prev, name, updatedAt: opts.now ?? nowIso() };
  const items = [...base.items];
  items[idx] = template;
  return { ok: true, store: { version: 1, items }, template };
}

export function removeCoachTemplate(store: CoachTaskTemplateStore, id: string): CoachTemplateMutationResult {
  const base = parseCoachTemplates({ version: 1, items: store.items });
  const found = base.items.find((t) => t.id === id) ?? null;
  if (!found) return { ok: false, store: base, template: null, error: 'not_found' };
  return { ok: true, store: { version: 1, items: base.items.filter((t) => t.id !== id) }, template: found };
}

export interface ApplyCoachTemplateResult {
  store: CoachPlannerStore;
  task: CoachTask | null;
  error: 'not_found' | 'limit' | 'date' | 'title' | null;
}

/**
 * Применить шаблон: создать задачу на выбранную дату (по умолчанию — сегодня).
 * Чеклист стартует заново, лимит задач соблюдается.
 */
export function applyCoachTemplate(
  store: CoachPlannerStore,
  templates: CoachTaskTemplateStore | readonly CoachTaskTemplate[],
  templateId: string,
  opts: { date?: string; today?: string; now?: string; id?: string } = {},
): ApplyCoachTemplateResult {
  const list: readonly CoachTaskTemplate[] = Array.isArray(templates)
    ? templates
    : ((templates as CoachTaskTemplateStore | null)?.items ?? []);
  const template = list.find((t) => t && t.id === templateId);
  if (!template) return { store, task: null, error: 'not_found' };
  const date = opts.date ?? opts.today ?? localIsoDate();
  if (!isValidCoachDate(date)) return { store, task: null, error: 'date' };
  const res = addCoachTask(
    store,
    {
      title: template.title,
      date,
      time: template.time ?? null,
      durationMin: template.durationMin ?? null,
      priority: template.priority,
      repeat: template.repeat,
      repeatDays: template.repeatDays ?? [],
      repeatInterval: template.repeatInterval,
      repeatCount: template.repeatCount ?? null,
      repeatUntil: template.repeatUntil ?? null,
      list: template.list,
      tags: template.tags ?? [],
      subtasks: (Array.isArray(template.subtasks) ? template.subtasks : []).map((s) => ({ ...s, done: false })),
      pinned: template.pinned === true,
      note: template.note,
      reminders: coachTaskReminders(template),
      location: template.location ?? null,
      timeZone: template.timeZone ?? null,
    },
    { id: opts.id, now: opts.now },
  );
  if (res.error) return { store: res.store, task: res.task, error: res.error };
  return { store: res.store, task: res.task, error: null };
}

/* ═══════════════════════════════════════════════════════════════════════
   Массовые действия, спасение просроченных, повестка и годовой heatmap
   ═══════════════════════════════════════════════════════════════════════ */

export interface CoachBulkResult {
  store: CoachPlannerStore;
  changed: number;
}

/**
 * Перенести все незакрытые просроченные задачи на дату `to` (по умолчанию
 * сегодня). Только по явному вызову — сам планёр ничего не переносит.
 */
export function rescueOverdueCoachTasks(
  store: CoachPlannerStore,
  opts: { to?: string; today?: string; now?: string; ids?: readonly string[] } = {},
): CoachBulkResult {
  const today = opts.today && isValidCoachDate(opts.today) ? opts.today : localIsoDate();
  const to = opts.to === undefined ? today : opts.to;
  if (!isValidCoachDate(to)) return { store, changed: 0 };
  const only = Array.isArray(opts.ids) ? new Set(opts.ids.map((id) => String(id ?? '').trim())) : null;
  let next = store;
  let changed = 0;
  for (const t of store.items) {
    if (t.done || t.date >= today) continue;
    if (only && !only.has(t.id)) continue;
    const moved = moveCoachTask(next, t.id, to, opts.now === undefined ? {} : { now: opts.now });
    if (moved !== next) {
      next = moved;
      changed += 1;
    }
  }
  return { store: next, changed };
}

/**
 * Массово отметить выбранные незакрытые задачи выполненными. Повторяющиеся
 * закрываются через `completeCoachTask` — следующее вхождение создаётся как обычно.
 */
export function bulkCompleteCoachTasks(
  store: CoachPlannerStore,
  ids: readonly string[],
  opts: { today?: string; now?: string } = {},
): CoachBulkResult {
  const wanted = new Set((Array.isArray(ids) ? ids : []).map((id) => String(id ?? '').trim()).filter(Boolean));
  if (wanted.size === 0) return { store, changed: 0 };
  let next = store;
  let changed = 0;
  for (const id of wanted) {
    const task = next.items.find((t) => t.id === id);
    if (!task || task.done) continue;
    const updated = completeCoachTask(next, id, opts);
    if (updated !== next) {
      next = updated;
      changed += 1;
    }
  }
  return { store: next, changed };
}

/**
 * Удалить выбранные задачи: `occurrence` — только эти вхождения, `series` —
 * все связанные вхождения серии. Неизвестные id игнорируются.
 */
export function bulkRemoveCoachTasks(
  store: CoachPlannerStore,
  ids: readonly string[],
  scope: CoachTaskEditScope = 'occurrence',
): CoachPlannerStore {
  const wanted = new Set((Array.isArray(ids) ? ids : []).map((id) => String(id ?? '').trim()).filter(Boolean));
  if (wanted.size === 0) return store;
  let next = store;
  for (const id of wanted) {
    if (!next.items.some((t) => t.id === id)) continue;
    next = removeCoachTaskWithScope(next, id, scope);
  }
  return next;
}

export interface CoachAgendaGroup {
  /** YYYY-MM-DD локальная дата группы. */
  date: string;
  /** Все задачи группы — просроченные (дата раньше сегодняшней). */
  overdue: boolean;
  items: CoachTask[];
}

/**
 * Лента «Повестка»: просроченные незакрытые (по своим датам), затем дни от
 * сегодня на `days` дней включительно. Внутри дня — канонический порядок.
 */
export function buildCoachAgenda(
  store: CoachPlannerStore,
  opts: { today?: string; days?: number; includeDone?: boolean; includeOverdue?: boolean } = {},
): CoachAgendaGroup[] {
  const today = opts.today && isValidCoachDate(opts.today) ? opts.today : localIsoDate();
  const rawDays = Math.trunc(Number(opts.days ?? 7));
  const days = Number.isFinite(rawDays) ? Math.min(366, Math.max(1, rawDays)) : 7;
  const to = shiftIsoDate(today, days - 1);
  const includeDone = opts.includeDone !== false;
  const includeOverdue = opts.includeOverdue !== false;
  const map = new Map<string, CoachTask[]>();
  for (const t of store.items) {
    if (!includeDone && t.done) continue;
    const overdue = t.date < today;
    if (overdue && (!includeOverdue || t.done)) continue;
    if (t.date > to) continue;
    const list = map.get(t.date);
    if (list) list.push(t);
    else map.set(t.date, [t]);
  }
  return [...map.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((date) => ({ date, overdue: date < today, items: sortCoachTasks(map.get(date) ?? []) }));
}

export interface CoachYearDay {
  iso: string;
  /** День принадлежит запрошенному году (хвосты соседних лет — false). */
  inYear: boolean;
  /** Задач за день с учётом `includeDone`. */
  count: number;
  done: number;
  open: number;
}

export interface CoachYearHeatmap {
  year: number;
  /** Недельные колонки (Пн..Вс) — как вкладки-хитмап GitHub. */
  weeks: CoachYearDay[][];
  total: number;
  activeDays: number;
  maxCount: number;
}

/** Календарный год как недельные колонки (Пн..Вс) — для обзора «Год». */
export function buildCoachYearHeatmap(
  store: CoachPlannerStore,
  year: number,
  opts: { includeDone?: boolean } = {},
): CoachYearHeatmap {
  const y = Math.trunc(Number(year));
  const empty: CoachYearHeatmap = { year: 1970, weeks: [], total: 0, activeDays: 0, maxCount: 0 };
  if (!Number.isFinite(y) || y < 1970 || y > 2100) return empty;
  const counts = new Map<string, { count: number; done: number }>();
  const from = `${y}-01-01`;
  const to = `${y}-12-31`;
  for (const t of store.items) {
    if (opts.includeDone === false && t.done) continue;
    if (t.date < from || t.date > to) continue;
    const row = counts.get(t.date) ?? { count: 0, done: 0 };
    row.count += 1;
    if (t.done) row.done += 1;
    counts.set(t.date, row);
  }
  const jan1 = new Date(y, 0, 1);
  const offset = (jan1.getDay() + 6) % 7; // Пн = 0
  const start = new Date(y, 0, 1 - offset);
  const dec31 = new Date(y, 11, 31);
  const endOffset = (7 - ((dec31.getDay() + 6) % 7) - 1) % 7;
  const spanMs = dec31.getTime() - start.getTime();
  const totalDays = Math.round(spanMs / 86400000) + 1 + endOffset;
  const weekCount = Math.ceil(totalDays / 7);
  const weeks: CoachYearDay[][] = [];
  let total = 0;
  let activeDays = 0;
  let maxCount = 0;
  for (let w = 0; w < weekCount; w += 1) {
    const week: CoachYearDay[] = [];
    for (let d = 0; d < 7; d += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      const iso = localIsoDate(date);
      const inYear = date.getFullYear() === y;
      const row = inYear ? counts.get(iso) : undefined;
      const count = row?.count ?? 0;
      const done = row?.done ?? 0;
      if (inYear) {
        total += count;
        if (count > 0) activeDays += 1;
        if (count > maxCount) maxCount = count;
      }
      week.push({ iso, inYear, count, done, open: count - done });
    }
    weeks.push(week);
  }
  return { year: y, weeks, total, activeDays, maxCount };
}
