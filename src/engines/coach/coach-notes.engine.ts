/**
 * coach-notes.engine.ts — заметки тренера (профиль, общий слой).
 *
 * Зачем: у тренера знания живут не в голове — «колено правое, не грузить больше 100»,
 * «после курса пересдать ферритин», «клиент боится приседа». Дневники для этого не
 * годятся: они про замеры, а не про контекст. Поэтому отдельное хранилище заметок.
 *
 * Правила:
 *  • заметка может быть привязана к атлету (`athleteId`) или быть общей (null);
 *  • закреплённые заметки всегда сверху — это «памятка на виду»;
 *  • лимит 500 заметок и 8000 символов: localStorage не резиновый, а молча
 *    выкидывать старые заметки нельзя (это чужие данные) — при переполнении
 *    возвращаем ошибку `limit` и просим удалить лишнее;
 *  • вложения (фото/аудио) живут НЕ здесь: в заметке только метаданные
 *    (`attachments`), сами байты — в IndexedDB (`note-media-store.ts`).
 *    Иначе одно фото в base64 раздуло бы localStorage и убило все заметки;
 *  • парсер терпимый, чужая версия/битый JSON → пусто, без исключений.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { hashPin, pinAlgoAvailable, type CoachPinAlgo } from './coach-lock.engine';

export const COACH_NOTES_KEY = 'he_coach_notes';
export const COACH_NOTES_MAX = 500;
export const COACH_NOTE_TITLE_MAX = 120;
export const COACH_NOTE_BODY_MAX = 8000;
export const COACH_NOTE_CHECKLIST_MAX = 100;
export const COACH_NOTE_CHECKLIST_TEXT_MAX = 300;
/** Сколько вложений можно прикрепить к одной заметке. */
export const COACH_NOTE_ATTACHMENTS_MAX = 6;
/** Потолок одного вложения: дальше файл просто не сохраняем (и говорим об этом). */
export const COACH_NOTE_ATTACHMENT_BYTES_MAX = 25 * 1024 * 1024;
export const COACH_NOTE_ATTACHMENT_NAME_MAX = 120;
export const COACH_NOTE_ATTACHMENT_ID_MAX = 80;
/** Аудио длиннее суток — это уже не голосовая заметка, а архив. */
export const COACH_NOTE_AUDIO_MS_MAX = 24 * 60 * 60 * 1000;
/** Сколько тегов можно повесить на одну заметку. */
export const COACH_NOTE_TAGS_MAX = 10;
/** Потолок длины одного тега (без `#`). */
export const COACH_NOTE_TAG_MAX = 24;
/** Сколько времён напоминаний можно задать у одной заметки (первое — основное `remindTime`). */
export const COACH_NOTE_REMINDERS_MAX = 3;
/** Блоки-таблицы в заметке: лимиты, чтобы localStorage не раздувался. */
export const COACH_NOTE_TABLES_MAX = 5;
export const COACH_NOTE_TABLE_COLS_MAX = 12;
export const COACH_NOTE_TABLE_ROWS_MAX = 50;
export const COACH_NOTE_TABLE_CELL_MAX = 300;
export const COACH_NOTE_TABLE_ID_MAX = 80;
/** Горизонт (дни) и потолок срабатываний повторяющейся заметки при планировании. */
export const COACH_NOTE_RECURRENCE_HORIZON_DAYS = 60;
export const COACH_NOTE_RECURRENCE_MAX_OCCURRENCES = 30;
/** Ручной порядок заметки (sort 'manual'): меньше — выше; отсутствует — после явных. */
export const COACH_NOTE_ORDER_MAX = 1_000_000_000;
export const COACH_NOTE_ORDER_MIN = -1_000_000_000;
/** Максимум символов в вики-ссылке `[[Заголовок]]`. */
export const COACH_NOTE_WIKI_LINK_MAX = 120;
/** История версий заметок — отдельный устройственный ключ (v1). */
export const COACH_NOTES_HISTORY_KEY = 'he_coach_notes_history_v1';
export const COACH_NOTE_HISTORY_MAX_NOTES = 100;
export const COACH_NOTE_HISTORY_MAX_VERSIONS = 10;

/** Реестр папок заметок — отдельный устройственный ключ (v1, обратно совместимый). */
export const COACH_NOTE_FOLDERS_KEY = 'he_coach_notes_folders';
export const COACH_NOTE_FOLDERS_MAX = 30;
export const COACH_NOTE_FOLDER_NAME_MAX = 40;
export const COACH_NOTE_FOLDER_ID_MAX = 64;
export const COACH_NOTE_FOLDER_COLOR_MAX = 20;
/** Безопасная палитра цветов папок (плюс hex `#rgb`/`#rrggbb`). */
export const COACH_NOTE_FOLDER_COLORS = [
  'gray',
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
] as const;
/** Потолок длины текстового условия умной папки. */
export const COACH_NOTE_SMART_QUERY_MAX = 200;

/** Приоритет в правилах умной папки (`medium` соответствует `normal` заметки). */
export type CoachNoteSmartPriority = 'high' | 'medium' | 'low';

/**
 * Правила умной папки-представления: заметка совпадает с папкой, если
 * удовлетворяет всем заполненным условиям. Пустые поля игнорируются.
 */
export interface CoachNoteFolderSmart {
  tag?: string;
  hasReminder?: boolean;
  hasAttachments?: boolean;
  priority?: CoachNoteSmartPriority;
  query?: string;
}

/** Отдельный устройственный ключ: соль и хэш PIN заметок (не сам PIN). */
export const COACH_NOTE_LOCK_KEY = 'he_coach_notes_lock';
/** Заметки блокируются 4-значным PIN. */
export const COACH_NOTE_PIN_LENGTH = 4;

export type CoachNotePinError = 'nondigit' | 'length' | null;

export interface CoachNoteLockSettings {
  version: 1;
  enabled: boolean;
  algo: CoachPinAlgo;
  salt: string;
  hash: string;
  updatedAt: string;
}

export interface CoachNoteChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

/** Таблица-блок в теле заметки: заголовок задаёт число колонок, строки — данные. */
export interface CoachNoteTable {
  id: string;
  header: string[];
  rows: string[][];
}

/** Повтор заметки: следующее срабатывание после срока с тем же временем. */
export type CoachNoteRepeat = 'daily' | 'weekly' | 'monthly';

export type CoachNoteAttachmentKind = 'photo' | 'audio' | 'pdf' | 'scan';

/**
 * Вложение заметки — только метаданные. `id` — ключ записи в IndexedDB;
 * без самого файла метаданные бесполезны, поэтому UI обязан показать
 * «файл не найден», а не пустую картинку.
 */
export interface CoachNoteAttachment {
  id: string;
  kind: CoachNoteAttachmentKind;
  mime: string;
  /** Размер в байтах (0 — неизвестен, например у старого импорта). */
  size: number;
  /** Длительность аудио в мс (у фото отсутствует). */
  durationMs?: number;
  /** Имя файла или короткая подпись. */
  name?: string;
  createdAt: string;
}

export interface CoachNote {
  id: string;
  title: string;
  body: string;
  /** Атлет, к которому относится заметка (null — общая заметка тренера). */
  athleteId: string | null;
  /**
   * Неделя, к которой относится заметка (`YYYY-MM-DD`, понедельник), либо null.
   * Так «комментарий к неделе» находит своё место, не превращая заметки в чат.
   */
  week: string | null;
  pinned: boolean;
  /** Срок заметки: календарный день `YYYY-MM-DD` либо null (срок не задан). */
  dueAt: string | null;
  /**
   * Папка заметки: id из реестра `he_coach_notes_folders` либо null.
   * Опционально для старых заметок; неизвестный реестру id сохраняется как
   * есть (движок заметок не читает реестр — решает UI: показать как «без
   * папки» или отдельной группой; `filterCoachNotes({ folderId: 'none' })`
   * неизвестный id не включает).
   */
  folderId?: string | null;
  /**
   * Время напоминания `HH:MM` (локальное, 00:00–23:59) либо null.
   * Хранится только когда задан валидный `dueAt`; без срока всегда null.
   */
  remindTime?: string | null;
  /**
   * Все времена напоминаний `HH:MM` (отсортированы, 2–3 значения). Основное
   * время — `remindTime` (первое в списке); при одном времени поля нет
   * (обратная совместимость). Хранится только при валидном `dueAt`.
   */
  remindTimes?: string[];
  /** Повтор заметки; отсутствует/невалиден без срока. */
  repeat?: CoachNoteRepeat;
  /** Таблицы-блоки в теле заметки; пустой список — поля нет (совместимо). */
  tables?: CoachNoteTable[];
  /** Важность заметки: `high` выше `normal` выше `low`. */
  priority: CoachNotePriority;
  createdAt: string;
  updatedAt: string;
  /** Чек-лист (TickTick-подобный): пункты с отметками. Опционален для старых заметок. */
  checklist?: CoachNoteChecklistItem[];
  /** Фото/аудио заметки — только метаданные, байты в IndexedDB. */
  attachments?: CoachNoteAttachment[];
  /** Теги в стиле TickTick (без `#`). Опциональны для старых заметок. */
  tags?: string[];
  /**
   * Когда заметку отправили в корзину (`null`/нет поля — живая заметка).
   * Физически удаляет только purge — так случайное удаление обратимо.
   */
  deletedAt?: string | null;
  /**
   * Заметка под PIN-замком: список и поиск не показывают её текст, а редактор
   * просит PIN. Хранится только флаг; соль/хэш PIN — в `he_coach_notes_lock`.
   * Отсутствие поля/`false` — обычная открытая заметка (совместимо со старыми).
   */
  locked?: boolean;
  /**
   * Ручной порядок в списке (`sort: 'manual'`): меньше — выше внутри своей
   * группы «закреплённые/обычные». Отсутствует — заметка не переставлялась
   * вручную (сортируется по свежести правки после явных).
   */
  order?: number;
}

/** Порядок сортировки заметок внутри групп закреплённых/обычных. */
export type CoachNoteSort = 'updated' | 'created' | 'title' | 'due' | 'priority' | 'manual';

/** Важность заметки: `high` выше `normal` выше `low` — влияет на сортировку. */
export type CoachNotePriority = 'low' | 'normal' | 'high';

/**
 * Быстрый фильтр по сроку: `overdue` — срок раньше сегодняшнего дня,
 * `today` — сегодня, `week` — с сегодня по ближайшие 7 дней включительно,
 * `none` — без срока, `any` — без ограничения.
 */
export type CoachNoteDueFilter = 'any' | 'overdue' | 'today' | 'week' | 'none';

/** Корзина срока заметки для чипов/фильтров. */
export type CoachNoteDueBucket = 'none' | 'overdue' | 'today' | 'week' | 'later';

/** Фильтр по чек-листу: `has` — есть пункты, `open` — есть невыполненные, `done` — все выполнены. */
export type CoachNoteChecklistFilter = 'any' | 'has' | 'open' | 'done';

export interface CoachNotesStore {
  version: 1;
  items: CoachNote[];
}

export interface CoachNoteFolder {
  id: string;
  name: string;
  /** Цвет из безопасной палитры (`COACH_NOTE_FOLDER_COLORS`) или hex `#rgb`/`#rrggbb`. */
  color?: string;
  /**
   * Правила умной папки. Нет поля — обычная папка-контейнер (старые записи
   * читаются как есть). Умная папка — живое представление по правилам, а не
   * место хранения заметок.
   */
  smart?: CoachNoteFolderSmart;
  createdAt: string;
  updatedAt: string;
}

export interface CoachNoteFolderStore {
  version: 1;
  items: CoachNoteFolder[];
}

export const COACH_NOTES_HINT =
  'Заметки — это контекст, а не дневник: они не влияют на расчёты планов и не попадают в отчёты автоматически.';

export function emptyCoachNotes(): CoachNotesStore {
  return { version: 1, items: [] };
}

export function emptyCoachNoteFolders(): CoachNoteFolderStore {
  return { version: 1, items: [] };
}

const nowIso = (): string => new Date().toISOString();
const text = (v: unknown, max: number): string =>
  String(v ?? '')
    .trim()
    .slice(0, max);

/** Неделя — только настоящий календарный день `YYYY-MM-DD`; всё остальное → null. */
const weekDay = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  return isIsoDate(day) ? day : null;
};

/**
 * Теги: снимаем ведущие `#`, обрезаем пробелы, пустые пропускаем, длина не больше
 * `COACH_NOTE_TAG_MAX`, дедуп без учёта регистра (первое написание побеждает),
 * максимум `COACH_NOTE_TAGS_MAX`. Чужие/битые значения не бросают исключений.
 */
export function normalizeNoteTags(v: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(v) ? v : []) {
    const tag = String(raw ?? '')
      .trim()
      .replace(/^#+/, '')
      .trim()
      .slice(0, COACH_NOTE_TAG_MAX);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= COACH_NOTE_TAGS_MAX) break;
  }
  return out;
}

/**
 * Ручной порядок заметки: целое число в пределах `COACH_NOTE_ORDER_MIN..MAX`.
 * Терпимо принимает и числовую строку; пустое/битое/NaN → undefined (поле не пишется).
 */
export function normalizeNoteOrder(v: unknown): number | undefined {
  let n: number;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^-?\d{1,12}$/.test(v.trim())) n = Number(v.trim());
  else return undefined;
  if (!Number.isFinite(n)) return undefined;
  const i = Math.trunc(n);
  if (i < COACH_NOTE_ORDER_MIN) return COACH_NOTE_ORDER_MIN;
  if (i > COACH_NOTE_ORDER_MAX) return COACH_NOTE_ORDER_MAX;
  return i;
}

/** Заметка в корзине или живая. `null`/мусор в `deletedAt` — живая. */
export function isCoachNoteDeleted(note: CoachNote): boolean {
  return typeof note.deletedAt === 'string' && note.deletedAt.length > 0;
}

/** Теги заметки в нормализованном виде (для чипов/поиска/панели тегов). */
export function noteTags(note: CoachNote): string[] {
  return normalizeNoteTags(note.tags);
}

/** Терпимый парсер чек-листа: битые/пустые пункты пропускаются, лимит сохраняется. */
export function normalizeChecklist(raw: unknown): CoachNoteChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CoachNoteChecklistItem[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!row || typeof row !== 'object') continue;
    const item = row as Partial<CoachNoteChecklistItem> & Record<string, unknown>;
    const textValue = text(item.text, COACH_NOTE_CHECKLIST_TEXT_MAX);
    if (!textValue) continue;
    let id = text(item.id, 80) || `c_${i + 1}`;
    if (seen.has(id)) {
      let k = 2;
      do {
        id = `c_${i + 1}_${k}`;
        k += 1;
      } while (seen.has(id));
    }
    seen.add(id);
    out.push({ id, text: textValue, done: item.done === true });
    if (out.length >= COACH_NOTE_CHECKLIST_MAX) break;
  }
  return out;
}

/** Срок заметки: настоящий календарный день `YYYY-MM-DD`; битые/чужие значения → null. */
const parseDueAt = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = text(v, 40);
  if (!/^\d{4}-\d{2}-\d{2}/.test(t)) return null;
  const day = t.slice(0, 10);
  return isIsoDate(day) ? day : null;
};

/** Приоритет заметки: только `low`/`high`; всё остальное → `normal`. */
const parsePriority = (v: unknown): CoachNotePriority => (v === 'low' || v === 'high' ? v : 'normal');

/** id папки заметки: обрезаем пробелы, не длиннее 64; пусто/не строка/служебный сентинел → null. */
export function normalizeNoteFolderId(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const id = text(v, COACH_NOTE_FOLDER_ID_MAX);
  if (!id || isReservedNoteFolderId(id)) return null;
  return id;
}

/** Служебные значения фильтра папок — не могут быть id реальной папки. */
function isReservedNoteFolderId(id: string): boolean {
  const l = id.trim().toLowerCase();
  return l === 'all' || l === 'none';
}

/** Цвет папки: id из безопасной палитры или hex `#rgb`/`#rrggbb`; остальное → undefined. */
export function normalizeNoteFolderColor(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const raw = v.trim().toLowerCase().slice(0, COACH_NOTE_FOLDER_COLOR_MAX);
  if (!raw) return undefined;
  if ((COACH_NOTE_FOLDER_COLORS as readonly string[]).includes(raw)) return raw;
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(raw)) return raw;
  return undefined;
}

/**
 * Правила умной папки: терпимый разбор и валидация. Тег чистится как тег
 * заметки (`#` снимается, дедуп не нужен), приоритет — только `high`/`medium`/
 * `low` (`normal` понимаем как `medium`), булевы условия храним только когда
 * `true`. Без единого условия → undefined (папка не умная).
 */
export function normalizeNoteFolderSmart(v: unknown): CoachNoteFolderSmart | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  const out: CoachNoteFolderSmart = {};
  const tag = normalizeNoteTags(r.tag !== undefined ? [r.tag] : [])[0];
  if (tag) out.tag = tag;
  if (r.hasReminder === true) out.hasReminder = true;
  if (r.hasAttachments === true) out.hasAttachments = true;
  const rawPriority = typeof r.priority === 'string' ? r.priority.trim().toLowerCase() : '';
  if (rawPriority === 'high' || rawPriority === 'medium' || rawPriority === 'low') out.priority = rawPriority;
  else if (rawPriority === 'normal') out.priority = 'medium';
  const query = text(r.query, COACH_NOTE_SMART_QUERY_MAX);
  if (query) out.query = query;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Время напоминания `HH:MM` (локальное, 00:00–23:59). Принимаем и `H:MM`,
 * нормализуем час к двум цифрам; пусто/битое/вне диапазона → null.
 */
export function normalizeRemindTime(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Список времён напоминаний: валидные `HH:MM`, дедуп, сортировка по времени,
 * максимум `COACH_NOTE_REMINDERS_MAX`. Битые/чужие значения отбрасываются.
 */
export function normalizeNoteRemindTimes(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const all: string[] = [];
  for (const raw of v) {
    const hm = normalizeRemindTime(raw);
    if (hm && !all.includes(hm)) all.push(hm);
  }
  all.sort();
  return all.slice(0, COACH_NOTE_REMINDERS_MAX);
}

/**
 * Эффективные времена напоминаний заметки (отсортированный список `HH:MM`):
 * основное `remindTime` + `remindTimes`, только при валидном `dueAt`. Без даты — [].
 */
export function coachNoteReminders(note: Pick<CoachNote, 'dueAt' | 'remindTime' | 'remindTimes'>): string[] {
  if (!parseDueAt(note.dueAt)) return [];
  const raw: unknown[] = [...(Array.isArray(note.remindTimes) ? note.remindTimes : []), note.remindTime];
  return normalizeNoteRemindTimes(raw);
}

/** Повтор заметки: только `daily`/`weekly`/`monthly`, остальное → null. */
export function normalizeNoteRepeat(v: unknown): CoachNoteRepeat | null {
  return v === 'daily' || v === 'weekly' || v === 'monthly' ? v : null;
}

/**
 * Терпимый разбор таблиц заметки: ширина = максимум из заголовка и строк
 * (не больше `COACH_NOTE_TABLE_COLS_MAX`), строки выравниваются по ширине,
 * ячейки обрезаются до `COACH_NOTE_TABLE_CELL_MAX`, пустые/битые таблицы
 * пропускаются, лимиты `COACH_NOTE_TABLES_MAX`/`COACH_NOTE_TABLE_ROWS_MAX`
 * соблюдаются, id уникальны.
 */
export function normalizeNoteTables(raw: unknown): CoachNoteTable[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CoachNoteTable[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const t = row as Partial<CoachNoteTable> & Record<string, unknown>;
    const rawHeader = Array.isArray(t.header) ? t.header : [];
    const rawRows = Array.isArray(t.rows) ? t.rows : [];
    let width = rawHeader.length;
    for (const rr of rawRows) {
      if (Array.isArray(rr) && rr.length > width) width = rr.length;
    }
    width = Math.min(COACH_NOTE_TABLE_COLS_MAX, width);
    if (width <= 0) continue;
    const header: string[] = [];
    for (let c = 0; c < width; c++) header.push(text(rawHeader[c], COACH_NOTE_TABLE_CELL_MAX));
    const rows: string[][] = [];
    for (let ri = 0; ri < rawRows.length && rows.length < COACH_NOTE_TABLE_ROWS_MAX; ri++) {
      const rr = rawRows[ri];
      if (!Array.isArray(rr)) continue;
      const cells: string[] = [];
      for (let c = 0; c < width; c++) cells.push(text(rr[c], COACH_NOTE_TABLE_CELL_MAX));
      rows.push(cells);
    }
    const hasContent = header.some((c) => c.length > 0) || rows.some((r) => r.some((c) => c.length > 0));
    if (!hasContent) continue;
    let id = text(t.id, COACH_NOTE_TABLE_ID_MAX) || `t_${i + 1}`;
    if (seen.has(id)) {
      let k = 2;
      do {
        id = `t_${i + 1}_${k}`;
        k += 1;
      } while (seen.has(id));
    }
    seen.add(id);
    out.push({ id, header, rows });
    if (out.length >= COACH_NOTE_TABLES_MAX) break;
  }
  return out;
}

/** Таблицы заметки в нормализованном виде (для UI/экспорта/поиска). */
export function noteTables(note: Pick<CoachNote, 'tables'>): CoachNoteTable[] {
  return normalizeNoteTables(note.tables);
}

const isoUtcMs = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
};

const daysInMonthOf = (year: number, month0: number): number => new Date(year, month0 + 1, 0).getDate();

const isoFromYmd = (year: number, month0: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(month0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** Месяц-сдвиг якоря с детерминированным клампингом дня (31 января → 28/29 февраля). */
const addMonthsClamped = (anchorIso: string, months: number): string => {
  const [y, mo, d] = anchorIso.split('-').map(Number);
  const total = mo - 1 + months;
  const ty = y + Math.floor(total / 12);
  const tm = ((total % 12) + 12) % 12;
  const day = Math.min(d, daysInMonthOf(ty, tm));
  return isoFromYmd(ty, tm, day);
};

/**
 * Ближайшая дата срабатывания заметки (`YYYY-MM-DD`) начиная с `todayIso`:
 * для повторяющейся — первая-occurrence не раньше сегодня (прошлый якорь
 * сдвигается вперёд; месячный якорь клампится по длине месяца: 31 янв → 28/29 фев);
 * для обычной — её срок как есть (или null без валидного срока).
 */
export function noteNextOccurrenceDate(
  note: { dueAt?: string | null; repeat?: CoachNoteRepeat | null },
  todayIso: string = localIsoDate(),
): string | null {
  const anchor = parseDueAt(note.dueAt);
  if (!anchor) return null;
  const repeat = normalizeNoteRepeat(note.repeat);
  if (!repeat) return anchor;
  const today = isIsoDate(todayIso) ? todayIso : localIsoDate();
  if (anchor >= today) return anchor;
  if (repeat === 'monthly') {
    const [ay, am] = anchor.split('-').map(Number);
    const [ty, tm] = today.split('-').map(Number);
    let k = Math.max(1, (ty - ay) * 12 + (tm - am));
    let occ = addMonthsClamped(anchor, k);
    let guard = 0;
    while (occ < today && guard < 10_000) {
      k += 1;
      occ = addMonthsClamped(anchor, k);
      guard += 1;
    }
    return occ;
  }
  const step = repeat === 'daily' ? 1 : 7;
  const diffDays = Math.round((isoUtcMs(today) - isoUtcMs(anchor)) / 86_400_000);
  let k = Math.max(1, Math.ceil(diffDays / step));
  let occ = shiftIsoDate(anchor, k * step);
  if (occ < today) occ = shiftIsoDate(anchor, (k + 1) * step);
  return occ;
}

/**
 * Даты срабатываний заметки в окне `[fromIso, fromIso + horizonDays]` (локальные
 * `YYYY-MM-DD`). Горизонт ограничен `COACH_NOTE_RECURRENCE_HORIZON_DAYS` (60),
 * число срабатываний — `COACH_NOTE_RECURRENCE_MAX_OCCURRENCES` (30). Обычная
 * заметка даёт свой срок (если он в окне), повторяющаяся — все occurrence.
 */
export function noteOccurrenceDates(
  note: { dueAt?: string | null; repeat?: CoachNoteRepeat | null },
  fromIso: string = localIsoDate(),
  horizonDays: number = COACH_NOTE_RECURRENCE_HORIZON_DAYS,
): string[] {
  const anchor = parseDueAt(note.dueAt);
  if (!anchor) return [];
  const from = isIsoDate(fromIso) ? fromIso : localIsoDate();
  const rawHorizon = Number.isFinite(horizonDays) ? Math.trunc(horizonDays) : COACH_NOTE_RECURRENCE_HORIZON_DAYS;
  const horizon = Math.max(0, Math.min(COACH_NOTE_RECURRENCE_HORIZON_DAYS, rawHorizon));
  const end = shiftIsoDate(from, horizon);
  const repeat = normalizeNoteRepeat(note.repeat);
  if (!repeat) return anchor >= from && anchor <= end ? [anchor] : [];
  if (anchor > end) return [];
  const out: string[] = [];
  if (repeat === 'monthly') {
    const [ay, am] = anchor.split('-').map(Number);
    const [fy, fm] = from.split('-').map(Number);
    const startK = anchor >= from ? 0 : Math.max(1, (fy - ay) * 12 + (fm - am));
    for (let k = startK; out.length < COACH_NOTE_RECURRENCE_MAX_OCCURRENCES; k++) {
      const occ = addMonthsClamped(anchor, k);
      if (occ > end) break;
      if (occ >= from) out.push(occ);
    }
    return out;
  }
  const step = repeat === 'daily' ? 1 : 7;
  let k = 0;
  if (anchor < from) {
    const diffDays = Math.round((isoUtcMs(from) - isoUtcMs(anchor)) / 86_400_000);
    k = Math.max(1, Math.ceil(diffDays / step));
  }
  for (let guard = 0; guard < 10_000 && out.length < COACH_NOTE_RECURRENCE_MAX_OCCURRENCES; k++) {
    const occ = shiftIsoDate(anchor, k * step);
    if (occ > end) break;
    if (occ >= from) out.push(occ);
  }
  return out;
}

/**
 * Корзина срока заметки относительно календарного «сегодня» (локальный день
 * `YYYY-MM-DD`, его можно передать для тестов). `dueAt` — календарный день,
 * поэтому сравниваем строки, а не моменты времени. Без срока/битый срок → `none`.
 */
export function coachNoteDueBucket(note: Pick<CoachNote, 'dueAt'>, today: string = localIsoDate()): CoachNoteDueBucket {
  const day = parseDueAt(note.dueAt);
  if (!day) return 'none';
  const todayDay = isIsoDate(today) ? today : localIsoDate();
  if (day < todayDay) return 'overdue';
  if (day === todayDay) return 'today';
  if (day <= shiftIsoDate(todayDay, 7)) return 'week';
  return 'later';
}

/**
 * Терпимый парсер вложений: id обязателен, mime — только image/* или audio/*
 * (фото/скан — image/*, аудио — audio/*) либо application/pdf для PDF;
 * размер больше потолка выбрасывается (иначе метаданные ссылались бы на файл,
 * которого в хранилище нет). Лимит на заметку сохраняется.
 */
export function normalizeAttachments(raw: unknown): CoachNoteAttachment[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CoachNoteAttachment[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!row || typeof row !== 'object') continue;
    const a = row as Partial<CoachNoteAttachment> & Record<string, unknown>;
    const mime = text(a.mime, 60).toLowerCase();
    const kind: CoachNoteAttachmentKind | null =
      a.kind === 'photo' || a.kind === 'audio' || a.kind === 'pdf' || a.kind === 'scan'
        ? a.kind
        : mime === 'application/pdf'
          ? 'pdf'
          : mime.startsWith('image/')
            ? 'photo'
            : mime.startsWith('audio/')
              ? 'audio'
              : null;
    if (!kind) continue;
    if (kind === 'pdf') {
      if (mime !== 'application/pdf') continue;
    } else if (!/^(image|audio)\/[a-z0-9.+-]+$/i.test(mime)) {
      continue;
    }
    if (kind === 'photo' || kind === 'scan') {
      if (!mime.startsWith('image/')) continue;
    } else if (kind === 'audio') {
      if (!mime.startsWith('audio/')) continue;
    }
    const sizeRaw = Number(a.size);
    const size = Number.isFinite(sizeRaw) && sizeRaw > 0 ? Math.round(sizeRaw) : 0;
    if (size > COACH_NOTE_ATTACHMENT_BYTES_MAX) continue;
    let id = text(a.id, COACH_NOTE_ATTACHMENT_ID_MAX) || `a_${i + 1}`;
    if (seen.has(id)) {
      let k = 2;
      do {
        id = `a_${i + 1}_${k}`;
        k += 1;
      } while (seen.has(id));
    }
    const durRaw = Number(a.durationMs);
    const durationMs =
      kind === 'audio' && Number.isFinite(durRaw) && durRaw > 0
        ? Math.min(Math.round(durRaw), COACH_NOTE_AUDIO_MS_MAX)
        : undefined;
    const name = text(a.name, COACH_NOTE_ATTACHMENT_NAME_MAX);
    seen.add(id);
    out.push({
      id,
      kind,
      mime,
      size,
      ...(durationMs === undefined ? {} : { durationMs }),
      ...(name ? { name } : {}),
      createdAt: text(a.createdAt, 40) || nowIso(),
    });
    if (out.length >= COACH_NOTE_ATTACHMENTS_MAX) break;
  }
  return out;
}

/** Вложения заметки в нормализованном виде (для UI/виджета). */
export function noteAttachments(note: CoachNote): CoachNoteAttachment[] {
  return normalizeAttachments(note.attachments);
}

/** id вложений заметки — нужно хранилищу, чтобы вычистить осиротевшие файлы. */
export function noteAttachmentIds(note: CoachNote): string[] {
  return noteAttachments(note).map((a) => a.id);
}

/** Текст, по которому ищет заметка: заголовок, тело, чек-лист, таблицы, теги. */
function noteSearchText(note: CoachNote): string {
  const checkText = normalizeChecklist(note.checklist)
    .map((c) => c.text)
    .join(' ');
  const tableText = normalizeNoteTables(note.tables)
    .map((t) => `${t.header.join(' ')} ${t.rows.map((r) => r.join(' ')).join(' ')}`)
    .join(' ');
  return `${note.title} ${note.body} ${checkText} ${tableText} ${noteTags(note).join(' ')}`.toLowerCase();
}

function matchesSmartCriteria(note: CoachNote, smart: CoachNoteFolderSmart): boolean {
  if (smart.tag) {
    const key = smart.tag.toLowerCase();
    if (!noteTags(note).some((t) => t.toLowerCase() === key)) return false;
  }
  if (smart.hasReminder) {
    // Напоминание имеет смысл только при валидном сроке (без него время не хранится).
    if (!parseDueAt(note.dueAt)) return false;
  }
  if (smart.hasAttachments) {
    if (noteAttachments(note).length === 0) return false;
  }
  if (smart.priority) {
    const want: CoachNotePriority = smart.priority === 'medium' ? 'normal' : smart.priority;
    if (parsePriority(note.priority) !== want) return false;
  }
  if (smart.query) {
    // Текстовая часть умной папки не раскрывает содержимое заблокированных заметок.
    if (note.locked === true) return false;
    const q = smart.query.replace(/^#+/, '').trim().toLowerCase();
    if (q && !noteSearchText(note).includes(q)) return false;
  }
  return true;
}

/** Совпадает ли заметка с правилами умной папки (пустые правила — совпадает). */
export function noteMatchesSmart(note: CoachNote, smart: CoachNoteFolderSmart | null | undefined): boolean {
  const criteria = normalizeNoteFolderSmart(smart);
  return criteria ? matchesSmartCriteria(note, criteria) : true;
}

function normalizeNote(raw: unknown): CoachNote | null {
  if (!raw || typeof raw !== 'object') return null;
  const n = raw as Partial<CoachNote> & Record<string, unknown>;
  const id = text(n.id, 80);
  const title = text(n.title, COACH_NOTE_TITLE_MAX);
  const body = text(n.body, COACH_NOTE_BODY_MAX);
  const checklist = normalizeChecklist(n.checklist);
  const attachments = normalizeAttachments(n.attachments);
  const tags = normalizeNoteTags(n.tags);
  const dueAt = parseDueAt(n.dueAt);
  const folderId = normalizeNoteFolderId(n.folderId);
  const tables = normalizeNoteTables(n.tables);
  // Напоминания имеют смысл только вместе с валидным сроком — без срока отбрасываем.
  const reminders = dueAt
    ? normalizeNoteRemindTimes([...(Array.isArray(n.remindTimes) ? (n.remindTimes as unknown[]) : []), n.remindTime])
    : [];
  const remindTime = reminders[0] ?? null;
  const remindTimes = reminders.length > 1 ? reminders : undefined;
  const repeat = dueAt ? normalizeNoteRepeat(n.repeat) : null;
  const priority = parsePriority(n.priority);
  const deletedAt = typeof n.deletedAt === 'string' ? text(n.deletedAt, 40) : '';
  const locked = n.locked === true;
  const order = normalizeNoteOrder(n.order);
  if (!id || (!title && !body && checklist.length === 0 && attachments.length === 0 && tables.length === 0)) {
    return null;
  }
  const createdAt = text(n.createdAt, 40) || nowIso();
  return {
    id,
    title,
    body,
    athleteId: text(n.athleteId, 80) || null,
    week: weekDay(n.week),
    pinned: n.pinned === true,
    dueAt,
    folderId,
    remindTime,
    ...(remindTimes ? { remindTimes } : {}),
    ...(repeat ? { repeat } : {}),
    ...(tables.length ? { tables } : {}),
    priority,
    createdAt,
    updatedAt: text(n.updatedAt, 40) || createdAt,
    checklist,
    attachments,
    // старые сохранения без тегов/корзины/замка читаются как раньше — поля не появляются
    ...(tags.length ? { tags } : {}),
    ...(deletedAt ? { deletedAt } : {}),
    ...(locked ? { locked: true } : {}),
    ...(order !== undefined ? { order } : {}),
  };
}

export function parseCoachNotes(raw: string | null | undefined): CoachNotesStore {
  if (!raw) return emptyCoachNotes();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return emptyCoachNotes();
    const obj = parsed as Partial<CoachNotesStore> & Record<string, unknown>;
    if (obj.version !== 1 || !Array.isArray(obj.items)) return emptyCoachNotes();
    const seen = new Set<string>();
    const items: CoachNote[] = [];
    let live = 0;
    let trash = 0;
    for (const row of obj.items) {
      const note = normalizeNote(row);
      if (!note || seen.has(note.id)) continue;
      seen.add(note.id);
      if (isCoachNoteDeleted(note)) {
        // корзина не выедает лимит живых заметок и сама ограничена. Лишние
        // строки корзины пропускаем, но чтение НЕ обрываем: иначе живые
        // заметки в конце списка потерялись бы навсегда.
        if (trash >= COACH_NOTES_MAX) continue;
        trash++;
      } else {
        if (live >= COACH_NOTES_MAX) continue;
        live++;
      }
      items.push(note);
    }
    return { version: 1, items };
  } catch {
    return emptyCoachNotes();
  }
}

export function serializeCoachNotes(store: CoachNotesStore): string {
  return JSON.stringify({ version: 1, items: store.items });
}

/**
 * Сколько сырых строк в значении хранилища: `-1` — разобрать нельзя (битый JSON,
 * другая версия, не объект). Число нужно, чтобы отличить честный пустой стор от
 * повреждённого: повреждённое значение нельзя затирать без копии.
 */
function rawStoreRows(raw: string): number {
  try {
    const parsed = JSON.parse(raw) as { version?: unknown; items?: unknown };
    return parsed && parsed.version === 1 && Array.isArray(parsed.items) ? parsed.items.length : -1;
  } catch {
    return -1;
  }
}

/**
 * Повреждено ли сырое значение хранилища — ОДИН предикат и для чтения, и для
 * записи. Повреждение: значение не разобрать (битый JSON, другая версия) либо
 * при нормализации потерялись строки. Во втором случае часть файлов осталась бы
 * безвладелой, поэтому по такому стору уборка сирот запрещена.
 */
function isDamagedRaw(raw: string): boolean {
  const rows = rawStoreRows(raw);
  if (rows < 0) return true;
  return rows > 0 && parseCoachNotes(raw).items.length < rows;
}

export const COACH_NOTES_DAMAGED_KEY = 'he_coach_notes_damaged';

export interface CoachNotesReadResult {
  store: CoachNotesStore;
  /**
   * В хранилище лежит непустое значение, которое не удалось разобрать (битый
   * JSON, другая версия, все строки невалидны). Такой стор НЕ доказывает, что
   * вложений нет: уборка сирот по нему стирала бы живые файлы.
   */
  damaged: boolean;
}

export function readCoachNotesResult(
  storage: { getItem: (k: string) => string | null } | null | undefined,
): CoachNotesReadResult {
  if (!storage) return { store: emptyCoachNotes(), damaged: false };
  let raw: string | null = null;
  try {
    raw = storage.getItem(COACH_NOTES_KEY);
  } catch {
    return { store: emptyCoachNotes(), damaged: false };
  }
  if (!raw || !raw.trim()) return { store: emptyCoachNotes(), damaged: false };
  // Честная пустая коллекция (items: []) — не повреждение; всё остальное,
  // что не разобралось целиком, — повреждение.
  return { store: parseCoachNotes(raw), damaged: isDamagedRaw(raw) };
}

export function readCoachNotes(storage: { getItem: (k: string) => string | null } | null | undefined): CoachNotesStore {
  return readCoachNotesResult(storage).store;
}

/** Последнее записанное нами значение: повторно его не разбираем. */
let lastHealthyRaw: string | null = null;

/**
 * Запись с честным результатом: `false` — localStorage не принял данные
 * (квота/приватный режим), и вызывающий обязан сказать об этом, а не делать
 * вид, что заметка сохранена.
 */
export function writeCoachNotesChecked(
  storage: { getItem?: (k: string) => string | null; setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachNotesStore,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    // Повреждённое значение не затираем молча — откладываем копию под отдельным
    // ключом. Это единственное место записи, поэтому копия появляется и когда
    // заметки правит режим тренера, а не только вкладка заметок.
    if (typeof storage.getItem === 'function') {
      const raw = storage.getItem(COACH_NOTES_KEY);
      // Своё же значение проверять незачем: разбор всего стора на каждый тап
      // (закрепить/чек-лист) — лишняя работа на главном потоке WebView.
      if (raw && raw.trim() && raw !== lastHealthyRaw && isDamagedRaw(raw)) {
        try {
          storage.setItem(COACH_NOTES_DAMAGED_KEY, raw);
        } catch {
          // Копию не положили — затирать повреждённое значение нельзя: скажем
          // «не сохранилось» и оставим данные как есть.
          return false;
        }
      }
    }
    const payload = serializeCoachNotes(store);
    storage.setItem(COACH_NOTES_KEY, payload);
    lastHealthyRaw = payload;
    return true;
  } catch {
    return false;
  }
}

export function writeCoachNotes(
  storage: { setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachNotesStore,
): CoachNotesStore {
  // Совместимая обёртка: старые вызовы получают store и не знают про квоту.
  writeCoachNotesChecked(storage, store);
  return store;
}

/* ------------------------------------------------------------------ */
/* Папки заметок (отдельный устройственный реестр, v1)                 */
/* ------------------------------------------------------------------ */

export type CoachNoteFolderError = 'name' | 'limit' | 'duplicate' | 'not_found' | null;

export interface AddCoachNoteFolderResult {
  store: CoachNoteFolderStore;
  folder: CoachNoteFolder | null;
  error: CoachNoteFolderError;
}

export interface UpdateCoachNoteFolderResult {
  store: CoachNoteFolderStore;
  folder: CoachNoteFolder | null;
  error: CoachNoteFolderError;
}

export interface CoachNoteFolderMergeResult {
  store: CoachNoteFolderStore;
  added: number;
  renamed: number;
  duplicates: number;
  dropped: number;
}

export type CoachNoteFolderSource = CoachNoteFolderStore | readonly CoachNoteFolder[] | null | undefined;

function normalizeCoachNoteFolder(raw: unknown, usedIds?: Set<string>): CoachNoteFolder | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CoachNoteFolder> & Record<string, unknown>;
  const rawId = text(r.id, COACH_NOTE_FOLDER_ID_MAX);
  const name = text(r.name, COACH_NOTE_FOLDER_NAME_MAX);
  if (!rawId || !name) return null;
  let id = rawId;
  // Сентинелы фильтра `all`/`none` нельзя занимать реальной папкой: переименовываем
  // детерминированно и не пересекаемся с уже занятыми id (алиасы для заметок
  // восстанавливает mergeNoteFoldersInternal).
  if (isReservedNoteFolderId(rawId)) {
    const base = `folder_${rawId}`.slice(0, COACH_NOTE_FOLDER_ID_MAX);
    id = base;
    let n = 2;
    while (usedIds?.has(id)) {
      const tail = `_${n++}`;
      id = `${base.slice(0, COACH_NOTE_FOLDER_ID_MAX - tail.length)}${tail}`;
    }
  }
  const color = normalizeNoteFolderColor(r.color);
  const smart = normalizeNoteFolderSmart(r.smart);
  const createdAt = text(r.createdAt, 40) || nowIso();
  return {
    id,
    name,
    ...(color ? { color } : {}),
    ...(smart ? { smart } : {}),
    createdAt,
    updatedAt: text(r.updatedAt, 40) || createdAt,
  };
}

/** Терпимый разбор списка папок: дубли id/имени (без регистра) пропускаются, лимит 30. */
function normalizeCoachNoteFolderList(raw: unknown): CoachNoteFolder[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const out: CoachNoteFolder[] = [];
  for (const row of raw) {
    const folder = normalizeCoachNoteFolder(row, seenIds);
    if (!folder) continue;
    const nameKey = folder.name.toLowerCase();
    if (seenIds.has(folder.id) || seenNames.has(nameKey)) continue;
    seenIds.add(folder.id);
    seenNames.add(nameKey);
    out.push(folder);
    if (out.length >= COACH_NOTE_FOLDERS_MAX) break;
  }
  return out;
}

function normalizeFolderSource(source: CoachNoteFolderSource): CoachNoteFolder[] {
  if (!source) return [];
  if (Array.isArray(source)) return normalizeCoachNoteFolderList(source);
  return normalizeCoachNoteFolderList((source as CoachNoteFolderStore).items);
}

export function serializeCoachNoteFolders(store: CoachNoteFolderStore): string {
  return JSON.stringify({ version: 1, items: store.items });
}

export function parseCoachNoteFolders(raw: string | null | undefined): CoachNoteFolderStore {
  if (!raw) return emptyCoachNoteFolders();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyCoachNoteFolders();
    const obj = parsed as Partial<CoachNoteFolderStore> & Record<string, unknown>;
    if (obj.version !== 1 || !Array.isArray(obj.items)) return emptyCoachNoteFolders();
    return { version: 1, items: normalizeCoachNoteFolderList(obj.items) };
  } catch {
    return emptyCoachNoteFolders();
  }
}

export function readCoachNoteFolders(
  storage: { getItem: (k: string) => string | null } | null | undefined,
): CoachNoteFolderStore {
  if (!storage) return emptyCoachNoteFolders();
  try {
    return parseCoachNoteFolders(storage.getItem(COACH_NOTE_FOLDERS_KEY));
  } catch {
    return emptyCoachNoteFolders();
  }
}

/**
 * Запись реестра папок с проверкой обратным чтением: `false` — исключение
 * (квота/приватный режим) или хранилище не подтвердило запись. Без `getItem`
 * проверяется только отсутствие исключения (как у сохранённых фильтров).
 */
export function writeCoachNoteFoldersChecked(
  storage: { getItem?: (k: string) => string | null; setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachNoteFolderStore,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const payload = serializeCoachNoteFolders(store);
  try {
    storage.setItem(COACH_NOTE_FOLDERS_KEY, payload);
    if (typeof storage.getItem === 'function') {
      if (storage.getItem(COACH_NOTE_FOLDERS_KEY) !== payload) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Совместимая обёртка без результата (по аналогии с `writeCoachNotes`). */
export function writeCoachNoteFolders(
  storage: { setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachNoteFolderStore,
): CoachNoteFolderStore {
  writeCoachNoteFoldersChecked(storage, store);
  return store;
}

let folderIdSequence = 0;

/**
 * Свободный id новой папки. Счётчик монотонный в пределах сессии, поэтому
 * удалённый id не выдаётся повторно, даже если `now` совпадает; занятые id
 * из стора дополнительно обходятся.
 */
export function nextCoachNoteFolderId(store: CoachNoteFolderStore, opts: { now?: string } = {}): string {
  const now = opts.now ?? nowIso();
  const stamp = now.replace(/[^0-9]/g, '').slice(0, 14) || Date.now().toString(36);
  const used = new Set(store.items.map((f) => f.id));
  let id = '';
  do {
    folderIdSequence += 1;
    id = `fl_${stamp}_${folderIdSequence.toString(36)}`;
  } while (used.has(id));
  return id;
}

function freeFolderId(base: string, used: Set<string>, suffix = '_imp'): string {
  let tail = suffix;
  let candidate = `${base.slice(0, COACH_NOTE_FOLDER_ID_MAX - tail.length)}${tail}`;
  let n = 2;
  while (used.has(candidate)) {
    tail = `${suffix}${n++}`;
    candidate = `${base.slice(0, COACH_NOTE_FOLDER_ID_MAX - tail.length)}${tail}`;
  }
  return candidate;
}

function normalizeFolderName(v: unknown): string {
  return text(v, COACH_NOTE_FOLDER_NAME_MAX);
}

export function addCoachNoteFolder(
  store: CoachNoteFolderStore,
  input: { name?: string; color?: string | null; smart?: CoachNoteFolderSmart | null },
  opts: { id?: string; now?: string } = {},
): AddCoachNoteFolderResult {
  const name = normalizeFolderName(input.name);
  if (!name) return { store, folder: null, error: 'name' };
  if (store.items.length >= COACH_NOTE_FOLDERS_MAX) return { store, folder: null, error: 'limit' };
  const nameKey = name.toLowerCase();
  if (store.items.some((f) => f.name.toLowerCase() === nameKey)) {
    return { store, folder: null, error: 'duplicate' };
  }
  const now = opts.now ?? nowIso();
  const provided = opts.id !== undefined ? normalizeNoteFolderId(opts.id) : null;
  const id = provided && !store.items.some((f) => f.id === provided) ? provided : nextCoachNoteFolderId(store, { now });
  const color = normalizeNoteFolderColor(input.color);
  const smart = normalizeNoteFolderSmart(input.smart);
  const folder: CoachNoteFolder = {
    id,
    name,
    ...(color ? { color } : {}),
    ...(smart ? { smart } : {}),
    createdAt: now,
    updatedAt: now,
  };
  return { store: { version: 1, items: [...store.items, folder] }, folder, error: null };
}

export function updateCoachNoteFolder(
  store: CoachNoteFolderStore,
  id: string,
  patch: { name?: string; color?: string | null; smart?: CoachNoteFolderSmart | null },
  opts: { now?: string } = {},
): UpdateCoachNoteFolderResult {
  // `all`/`none` — служебные значения фильтра/чипов, а не id папки: даже в
  // сыром сторе такую папку не обновляем (её нормализует чтение/импорт).
  if (typeof id === 'string' && isReservedNoteFolderId(id)) return { store, folder: null, error: 'not_found' };
  const idx = store.items.findIndex((f) => f.id === id);
  if (idx < 0) return { store, folder: null, error: 'not_found' };
  const prev = store.items[idx];
  const name = patch.name === undefined ? prev.name : normalizeFolderName(patch.name);
  if (!name) return { store, folder: null, error: 'name' };
  if (store.items.some((f, i) => i !== idx && f.name.toLowerCase() === name.toLowerCase())) {
    return { store, folder: null, error: 'duplicate' };
  }
  const prevColor = normalizeNoteFolderColor(prev.color);
  const color = patch.color === undefined ? prevColor : normalizeNoteFolderColor(patch.color);
  const prevSmart = normalizeNoteFolderSmart(prev.smart);
  const smart = patch.smart === undefined ? prevSmart : normalizeNoteFolderSmart(patch.smart);
  if (
    name === prev.name &&
    color === prevColor &&
    JSON.stringify(prevSmart ?? null) === JSON.stringify(smart ?? null)
  ) {
    return { store, folder: prev, error: null };
  }
  const folder: CoachNoteFolder = {
    id: prev.id,
    name,
    ...(color ? { color } : {}),
    ...(smart ? { smart } : {}),
    createdAt: prev.createdAt,
    updatedAt: opts.now ?? nowIso(),
  };
  const items = [...store.items];
  items[idx] = folder;
  return { store: { version: 1, items }, folder, error: null };
}

export function renameCoachNoteFolder(
  store: CoachNoteFolderStore,
  id: string,
  name: string,
  opts: { now?: string } = {},
): UpdateCoachNoteFolderResult {
  return updateCoachNoteFolder(store, id, { name }, opts);
}

export function removeCoachNoteFolder(store: CoachNoteFolderStore, id: string): CoachNoteFolderStore {
  const items = store.items.filter((f) => f.id !== id);
  return items.length === store.items.length ? store : { version: 1, items };
}

/**
 * Снять папку с заметок (живых и в корзине), когда папка удалена из реестра.
 * Остальные поля и `updatedAt` не трогаем — порядок списка не прыгает.
 */
export function clearCoachNoteFolder(notesStore: CoachNotesStore, folderId: string): CoachNotesStore {
  const target = normalizeNoteFolderId(folderId);
  if (!target) return notesStore;
  let changed = false;
  const items = notesStore.items.map((n) => {
    if (normalizeNoteFolderId(n.folderId) !== target) return n;
    changed = true;
    return { ...n, folderId: null };
  });
  return changed ? { version: 1, items } : notesStore;
}

export interface CoachNoteFolderWithCount extends CoachNoteFolder {
  count: number;
}

/**
 * Реестр папок с числом заметок (по умолчанию живых; корзина — по
 * `includeDeleted`). Для умной папки счётчик — число заметок, совпадающих с её
 * правилами (живое представление), а не привязанных к id папки.
 */
export function collectCoachNoteFolders(
  folders: CoachNoteFolderSource,
  notes: CoachNotesStore,
  opts: { includeDeleted?: boolean } = {},
): CoachNoteFolderWithCount[] {
  const items = normalizeFolderSource(folders);
  const scoped: CoachNote[] = [];
  const counts = new Map<string, number>();
  for (const n of notes.items) {
    if (!opts.includeDeleted && isCoachNoteDeleted(n)) continue;
    scoped.push(n);
    const fid = normalizeNoteFolderId(n.folderId);
    if (!fid) continue;
    counts.set(fid, (counts.get(fid) ?? 0) + 1);
  }
  const smartCounts = new Map<string, number>();
  for (const f of items) {
    if (!f.smart) continue;
    smartCounts.set(f.id, scoped.filter((n) => matchesSmartCriteria(n, f.smart as CoachNoteFolderSmart)).length);
  }
  return items.map((f) => ({ ...f, count: f.smart ? (smartCounts.get(f.id) ?? 0) : (counts.get(f.id) ?? 0) }));
}

interface FolderMergeInternal extends CoachNoteFolderMergeResult {
  /** id папки из входящего набора → итоговый id (их нет, если папка отброшена лимитом). */
  idMap: Map<string, string>;
}

function mergeNoteFoldersInternal(
  currentSource: CoachNoteFolderSource,
  incomingSource: CoachNoteFolderSource,
): FolderMergeInternal {
  const current = normalizeCoachNoteFolderList(normalizeFolderSource(currentSource));
  const currentSourceItems =
    currentSource && !Array.isArray(currentSource) ? (currentSource as CoachNoteFolderStore).items : null;
  // Сырой реестр с зарезервированным id (`all`/`none`) не возвращаем как есть
  // даже без изменений: чтение/импорт обязаны выдать нормализованные id.
  const currentHadReserved =
    Array.isArray(currentSourceItems) &&
    currentSourceItems.some((row) => {
      const rawId = text((row as { id?: unknown } | null)?.id, COACH_NOTE_FOLDER_ID_MAX);
      return !!rawId && isReservedNoteFolderId(rawId);
    });
  const currentStore: CoachNoteFolderStore =
    currentSource && currentSourceItems && Array.isArray(currentSourceItems) && !currentHadReserved
      ? (currentSource as CoachNoteFolderStore)
      : { version: 1, items: current };
  const incomingRaw = !incomingSource
    ? []
    : Array.isArray(incomingSource)
      ? incomingSource
      : (() => {
          const items = (incomingSource as CoachNoteFolderStore).items;
          return Array.isArray(items) ? items : [];
        })();
  // Нормализуем входящий список, но сохраняем алиасы дублей внутри него:
  // заметка, ссылавшаяся на отброшенный дубль по имени/id, должна переехать
  // в оставшуюся папку, а не потерять привязку.
  const incoming: CoachNoteFolder[] = [];
  const preAliases = new Map<string, string>();
  const seenIncomingIds = new Set<string>();
  const seenIncomingNames = new Map<string, string>();
  let preDuplicates = 0;
  let preDropped = 0;
  for (const row of incomingRaw) {
    const rawId = text((row as { id?: unknown } | null)?.id, COACH_NOTE_FOLDER_ID_MAX);
    const folder = normalizeCoachNoteFolder(row, seenIncomingIds);
    if (!folder) continue;
    const rawAlias = rawId && rawId !== folder.id ? rawId : null;
    const nameKey = folder.name.toLowerCase();
    const keptByName = seenIncomingNames.get(nameKey);
    if (seenIncomingIds.has(folder.id) || keptByName) {
      const keptId = keptByName ?? folder.id;
      preAliases.set(folder.id, keptId);
      if (rawAlias) preAliases.set(rawAlias, keptId);
      preDuplicates += 1;
      continue;
    }
    if (incoming.length >= COACH_NOTE_FOLDERS_MAX) {
      preDropped += 1;
      continue;
    }
    if (rawAlias) preAliases.set(rawAlias, folder.id);
    seenIncomingIds.add(folder.id);
    seenIncomingNames.set(nameKey, folder.id);
    incoming.push(folder);
  }
  const items = [...current];
  const byId = new Map(items.map((f) => [f.id, f]));
  const byName = new Map(items.map((f) => [f.name.toLowerCase(), f]));
  const usedIds = new Set(items.map((f) => f.id));
  const idMap = new Map<string, string>();
  let added = 0;
  let renamed = 0;
  let duplicates = preDuplicates;
  let dropped = preDropped;
  for (const f of incoming) {
    const nameKey = f.name.toLowerCase();
    const sameId = byId.get(f.id);
    if (sameId) {
      if (sameId.name.toLowerCase() === nameKey) {
        // Та же папка (id и имя совпали) — существующая не трогается.
        idMap.set(f.id, sameId.id);
        duplicates += 1;
        continue;
      }
      const sameName = byName.get(nameKey);
      if (sameName) {
        // Имя уже есть у другой папки — входящая сливается с ней.
        idMap.set(f.id, sameName.id);
        duplicates += 1;
        continue;
      }
      if (items.length >= COACH_NOTE_FOLDERS_MAX) {
        dropped += 1;
        continue;
      }
      // Коллизия id с папкой с другим именем — входящая получает новый id.
      const nextId = freeFolderId(f.id, usedIds, '_imp');
      const folder: CoachNoteFolder = { ...f, id: nextId };
      items.push(folder);
      usedIds.add(nextId);
      byId.set(nextId, folder);
      byName.set(nameKey, folder);
      idMap.set(f.id, nextId);
      renamed += 1;
      continue;
    }
    const sameName = byName.get(nameKey);
    if (sameName) {
      // Другая папка с тем же именем — сливаем по имени, входящие заметки переводим на неё.
      idMap.set(f.id, sameName.id);
      duplicates += 1;
      continue;
    }
    if (items.length >= COACH_NOTE_FOLDERS_MAX) {
      dropped += 1;
      continue;
    }
    const folder: CoachNoteFolder = { ...f };
    items.push(folder);
    usedIds.add(folder.id);
    byId.set(folder.id, folder);
    byName.set(nameKey, folder);
    idMap.set(f.id, folder.id);
    added += 1;
  }
  // Алиасы внутри входящего набора переводим на итоговый id оставшейся папки
  // (если она переименована при коллизии id или отброшена лимитом — учитываем).
  for (const [alias, keptId] of preAliases) {
    const finalId = idMap.get(keptId);
    if (finalId) idMap.set(alias, finalId);
  }
  const changed = added > 0 || renamed > 0;
  return {
    store: changed ? { version: 1, items } : currentStore,
    added,
    renamed,
    duplicates,
    dropped,
    idMap,
  };
}

/** Слияние реестров папок: существующие не заменяются, дубли по id/имени пропускаются. */
export function mergeCoachNoteFoldersImport(
  current: CoachNoteFolderStore,
  incoming: CoachNoteFolderSource,
): CoachNoteFolderMergeResult {
  const res = mergeNoteFoldersInternal(current, incoming);
  return { store: res.store, added: res.added, renamed: res.renamed, duplicates: res.duplicates, dropped: res.dropped };
}

export type CoachNoteError = 'limit' | 'empty' | null;

export interface AddCoachNoteResult {
  store: CoachNotesStore;
  note: CoachNote | null;
  error: CoachNoteError;
}

/**
 * Свободный id новой заметки для стора: `n_<timestamp>_<n>`. Нужен и
 * `addCoachNote`, и UI, который пишет байты вложения под id заметки ДО
 * сохранения метаданных — id обязан быть уникальным, иначе чтение выбросит
 * дубль и пометит стор повреждённым.
 */
export function nextCoachNoteId(store: CoachNotesStore, opts: { now?: string } = {}): string {
  const now = opts.now ?? nowIso();
  const stamp = now.replace(/[^0-9]/g, '').slice(0, 14);
  let id = `n_${stamp}_${store.items.length + 1}`;
  // После удаления длина стора уменьшается, и тот же timestamp дал бы id,
  // который уже занят: чтение выбросило бы заметку как дубль.
  for (let k = 2; store.items.some((x) => x.id === id); k++) {
    id = `n_${stamp}_${store.items.length + k}`;
  }
  return id;
}

export function addCoachNote(
  store: CoachNotesStore,
  input: {
    title?: string;
    body?: string;
    athleteId?: string | null;
    pinned?: boolean;
    /** Неделя `YYYY-MM-DD` (понедельник) — для «комментария к неделе». */
    week?: string | null;
    /** Срок заметки: календарный день `YYYY-MM-DD` либо null. */
    dueAt?: string | null;
    /** Папка заметки: id из реестра папок либо null. */
    folderId?: string | null;
    /** Время напоминания `HH:MM`; учитывается только при валидном `dueAt`. */
    remindTime?: string | null;
    /** Все времена напоминаний `HH:MM` (1–3); основное — первое в отсортированном списке. */
    remindTimes?: string[];
    /** Повтор заметки (только при валидном `dueAt`). */
    repeat?: CoachNoteRepeat | null;
    /** Таблицы-блоки заметки. */
    tables?: CoachNoteTable[];
    /** Важность: `low`/`normal`/`high` (по умолчанию `normal`). */
    priority?: CoachNotePriority;
    checklist?: CoachNoteChecklistItem[];
    attachments?: CoachNoteAttachment[];
    /** Теги заметки (без `#`; лимиты и дедуп — в `normalizeNoteTags`). */
    tags?: string[];
    /** Заметка под PIN-замком (по умолчанию открытая). */
    locked?: boolean;
    /** Ручной порядок в списке (`sort: 'manual'`). */
    order?: number;
  },
  opts: { id?: string; now?: string } = {},
): AddCoachNoteResult {
  const title = text(input.title, COACH_NOTE_TITLE_MAX);
  const body = text(input.body, COACH_NOTE_BODY_MAX);
  const checklist = normalizeChecklist(input.checklist);
  const attachments = normalizeAttachments(input.attachments);
  const tags = normalizeNoteTags(input.tags);
  const tables = normalizeNoteTables(input.tables);
  const dueAt = parseDueAt(input.dueAt);
  if (!title && !body && checklist.length === 0 && attachments.length === 0 && tables.length === 0) {
    return { store, note: null, error: 'empty' };
  }
  const reminders = dueAt
    ? normalizeNoteRemindTimes([...(Array.isArray(input.remindTimes) ? input.remindTimes : []), input.remindTime])
    : [];
  const repeat = dueAt ? normalizeNoteRepeat(input.repeat) : null;
  const order = normalizeNoteOrder(input.order);
  // лимит считает только живые заметки: корзина не мешает добавить новую
  if (countLiveCoachNotes(store) >= COACH_NOTES_MAX) return { store, note: null, error: 'limit' };
  const now = opts.now ?? nowIso();
  const provided = opts.id !== undefined ? text(opts.id, 80) : '';
  // Занятый (или пустой) переданный id — не повод писать дубль: чтение
  // выбросило бы одну из заметок и пометило стор повреждённым. Выдаём свободный.
  const id = provided && !store.items.some((x) => x.id === provided) ? provided : nextCoachNoteId(store, { now });
  const note: CoachNote = {
    id,
    title,
    body,
    athleteId: text(input.athleteId, 80) || null,
    week: weekDay(input.week),
    pinned: input.pinned === true,
    dueAt,
    folderId: normalizeNoteFolderId(input.folderId),
    // Без срока напоминание/повтор не имеют смысла — молча отбрасываем.
    remindTime: reminders[0] ?? null,
    ...(reminders.length > 1 ? { remindTimes: reminders } : {}),
    ...(repeat ? { repeat } : {}),
    ...(tables.length ? { tables } : {}),
    priority: parsePriority(input.priority),
    createdAt: now,
    updatedAt: now,
    checklist,
    attachments,
    ...(tags.length ? { tags } : {}),
    ...(input.locked === true ? { locked: true } : {}),
    ...(order !== undefined ? { order } : {}),
  };
  return { store: { version: 1, items: [note, ...store.items] }, note, error: null };
}

export function updateCoachNote(
  store: CoachNotesStore,
  id: string,
  patch: {
    title?: string;
    body?: string;
    athleteId?: string | null;
    pinned?: boolean;
    week?: string | null;
    /** Срок заметки: календарный день `YYYY-MM-DD` либо null (`undefined` — не менять). */
    dueAt?: string | null;
    /** Папка заметки: id из реестра либо null (`undefined` — не менять). */
    folderId?: string | null;
    /**
     * Время напоминания `HH:MM` либо null (`undefined` — не менять). Если у
     * заметки нет валидного `dueAt` (в т.ч. патч без срока её не задаёт),
     * напоминание игнорируется/сбрасывается в null.
     */
    remindTime?: string | null;
    /**
     * Все времена напоминаний `HH:MM` (1–3; `undefined` — не менять). Вместе
     * с `remindTime` объединяются, сортируются и дедуплицируются; основное
     * `remindTime` становится первым. Пустой список очищает напоминания.
     */
    remindTimes?: string[];
    /** Повтор заметки (`null` — не повторять; `undefined` — не менять). */
    repeat?: CoachNoteRepeat | null;
    /** Таблицы заметки (`undefined` — не менять). */
    tables?: CoachNoteTable[];
    /** Приоритет: `low`/`normal`/`high` (`undefined` — не менять). */
    priority?: CoachNotePriority;
    checklist?: CoachNoteChecklistItem[];
    attachments?: CoachNoteAttachment[];
    tags?: string[];
    /** PIN-замок заметки (`undefined` — не менять; `false` снимает поле). */
    locked?: boolean;
    /** Ручной порядок в списке (`undefined` — не менять; `null` — снять поле). */
    order?: number | null;
  },
  opts: { now?: string } = {},
): CoachNotesStore {
  const idx = store.items.findIndex((n) => n.id === id);
  if (idx < 0) return store;
  const prev = store.items[idx];
  // Корзина read-only: правку принимаем только после восстановления.
  if (isCoachNoteDeleted(prev)) return store;
  const title = patch.title === undefined ? prev.title : text(patch.title, COACH_NOTE_TITLE_MAX);
  const body = patch.body === undefined ? prev.body : text(patch.body, COACH_NOTE_BODY_MAX);
  const checklist =
    patch.checklist === undefined ? normalizeChecklist(prev.checklist) : normalizeChecklist(patch.checklist);
  const attachments =
    patch.attachments === undefined ? normalizeAttachments(prev.attachments) : normalizeAttachments(patch.attachments);
  const tags = patch.tags === undefined ? normalizeNoteTags(prev.tags) : normalizeNoteTags(patch.tags);
  const tables = patch.tables === undefined ? normalizeNoteTables(prev.tables) : normalizeNoteTables(patch.tables);
  // пустая заметка — мусор, не сохраняем (вложение/таблица без текста — валидная заметка)
  if (!title && !body && checklist.length === 0 && attachments.length === 0 && tables.length === 0) return store;
  const dueAt = patch.dueAt === undefined ? parseDueAt(prev.dueAt) : parseDueAt(patch.dueAt);
  const folderId =
    patch.folderId === undefined ? normalizeNoteFolderId(prev.folderId) : normalizeNoteFolderId(patch.folderId);
  // Напоминания живут только при валидном сроке: сняли/испортили срок — снимаем и времена.
  let reminders: string[] = [];
  if (dueAt !== null) {
    if (patch.remindTimes !== undefined || patch.remindTime !== undefined) {
      const rawTimes: unknown[] = [];
      if (patch.remindTimes !== undefined) {
        if (Array.isArray(patch.remindTimes)) rawTimes.push(...patch.remindTimes);
      }
      if (patch.remindTime !== undefined) rawTimes.push(patch.remindTime);
      reminders = normalizeNoteRemindTimes(rawTimes);
    } else {
      reminders = normalizeNoteRemindTimes([
        ...(Array.isArray(prev.remindTimes) ? prev.remindTimes : []),
        prev.remindTime,
      ]);
    }
  }
  const remindTime = reminders[0] ?? null;
  const remindTimes = reminders.length > 1 ? reminders : undefined;
  const repeatSource = patch.repeat === undefined ? prev.repeat : patch.repeat;
  const repeat = dueAt !== null ? normalizeNoteRepeat(repeatSource) : null;
  const prevLocked = prev.locked === true;
  const locked = patch.locked === undefined ? prevLocked : patch.locked === true;
  const order =
    patch.order === undefined
      ? normalizeNoteOrder(prev.order)
      : patch.order === null
        ? undefined
        : normalizeNoteOrder(patch.order);
  const {
    locked: _prevLocked,
    remindTimes: _prevRemindTimes,
    tables: _prevTables,
    repeat: _prevRepeat,
    order: _prevOrder,
    ...prevRest
  } = prev;
  const items = [...store.items];
  items[idx] = {
    ...prevRest,
    title,
    body,
    athleteId: patch.athleteId === undefined ? prev.athleteId : text(patch.athleteId, 80) || null,
    week: patch.week === undefined ? prev.week : weekDay(patch.week),
    pinned: patch.pinned === undefined ? prev.pinned : patch.pinned === true,
    dueAt,
    folderId,
    remindTime,
    ...(remindTimes ? { remindTimes } : {}),
    ...(repeat ? { repeat } : {}),
    ...(tables.length ? { tables } : {}),
    priority: patch.priority === undefined ? prev.priority : parsePriority(patch.priority),
    checklist,
    attachments,
    tags,
    ...(locked ? { locked: true } : {}),
    ...(order !== undefined ? { order } : {}),
    updatedAt: opts.now ?? nowIso(),
  };
  return { version: 1, items };
}

/**
 * Прикрепить вложение к заметке. Возвращает тот же store, если лимит исчерпан
 * или вложение битое — UI обязан сказать «больше 6 не влезет», а не молчать.
 */
export function addNoteAttachment(
  store: CoachNotesStore,
  noteId: string,
  attachment: CoachNoteAttachment,
  opts: { now?: string } = {},
): CoachNotesStore {
  const idx = store.items.findIndex((n) => n.id === noteId);
  if (idx < 0) return store;
  const note = store.items[idx];
  const current = normalizeAttachments(note.attachments);
  const next = normalizeAttachments([
    ...current,
    { ...attachment, createdAt: attachment.createdAt || (opts.now ?? nowIso()) },
  ]);
  if (next.length === current.length) return store; // лимит/битое вложение
  const items = [...store.items];
  items[idx] = { ...note, attachments: next, updatedAt: opts.now ?? nowIso() };
  return { version: 1, items };
}

/** Убрать вложение из заметки (сам файл из IndexedDB удаляет UI). */
export function removeNoteAttachment(
  store: CoachNotesStore,
  noteId: string,
  attachmentId: string,
  opts: { now?: string } = {},
): CoachNotesStore {
  const idx = store.items.findIndex((n) => n.id === noteId);
  if (idx < 0) return store;
  const note = store.items[idx];
  const current = normalizeAttachments(note.attachments);
  const next = current.filter((a) => a.id !== attachmentId);
  if (next.length === current.length) return store;
  const items = [...store.items];
  items[idx] = { ...note, attachments: next, updatedAt: opts.now ?? nowIso() };
  return { version: 1, items };
}

/** Отметить пункт чек-листа. Прогресс считает UI/виджет. */
export function toggleNoteChecklistItem(
  store: CoachNotesStore,
  noteId: string,
  itemId: string,
  opts: { now?: string } = {},
): CoachNotesStore {
  const idx = store.items.findIndex((n) => n.id === noteId);
  if (idx < 0) return store;
  const note = store.items[idx];
  if (isCoachNoteDeleted(note)) return store; // корзина read-only
  const checklist = normalizeChecklist(note.checklist);
  const itemIdx = checklist.findIndex((c) => c.id === itemId);
  if (itemIdx < 0) return store;
  checklist[itemIdx] = { ...checklist[itemIdx], done: !checklist[itemIdx].done };
  const items = [...store.items];
  items[idx] = { ...note, checklist, updatedAt: opts.now ?? nowIso() };
  return { version: 1, items };
}

/** Сколько пунктов чек-листа выполнено: { done, total }. */
export function noteChecklistProgress(note: CoachNote): { done: number; total: number } {
  const checklist = normalizeChecklist(note.checklist);
  return { done: checklist.filter((c) => c.done).length, total: checklist.length };
}

export function removeCoachNote(store: CoachNotesStore, id: string): CoachNotesStore {
  const items = store.items.filter((n) => n.id !== id);
  return items.length === store.items.length ? store : { version: 1, items };
}

/** Комментарий тренера к неделе атлета (самый свежий живой), либо null. Корзину не видит. */
export function weekNoteFor(store: CoachNotesStore, athleteId: string, week: string): CoachNote | null {
  const day = weekDay(week);
  if (!day) return null;
  // Заметка под PIN не отдаётся в недельный комментарий/отчёт без разблокировки.
  return (
    store.items.find(
      (n) => n.athleteId === athleteId && n.week === day && !isCoachNoteDeleted(n) && n.locked !== true,
    ) ?? null
  );
}

export function toggleCoachNotePin(store: CoachNotesStore, id: string): CoachNotesStore {
  const idx = store.items.findIndex((n) => n.id === id);
  if (idx < 0) return store;
  const items = [...store.items];
  items[idx] = { ...items[idx], pinned: !items[idx].pinned, updatedAt: nowIso() };
  return { version: 1, items };
}

/** Поставить/снять PIN-замок заметки (через `updateCoachNote`, без правки текста). */
export function setCoachNoteLocked(
  store: CoachNotesStore,
  id: string,
  locked: boolean,
  opts: { now?: string } = {},
): CoachNotesStore {
  return updateCoachNote(store, id, { locked: locked === true }, opts);
}

/**
 * Снять PIN-замок со всех заметок. Используется при удалении PIN: иначе
 * заблокированные заметки остались бы недоступны без возможности открыть их.
 */
export function unlockAllCoachNotes(store: CoachNotesStore): CoachNotesStore {
  let changed = false;
  const items = store.items.map((n) => {
    if (n.locked !== true) return n;
    changed = true;
    const { locked: _locked, ...rest } = n;
    return rest;
  });
  return changed ? { version: 1, items } : store;
}

/**
 * Закреплённые всегда сверху; внутри — по сроку (возрастание, без срока — в конец),
 * по приоритету (`high` первым, `low` последним), затем по выбранному порядку:
 * `updated` (по умолчанию) — свежие правки первыми, `created` — свежие созданные,
 * `title` — по алфавиту (русская локаль), `due` — явная сортировка по сроку
 * (тот же порядок, хвост по свежести правки), `priority` — приоритет первым,
 * затем срок, затем свежесть правки. Закреплённые всегда сверху.
 */
export function sortCoachNotes(items: CoachNote[], sortBy: CoachNoteSort = 'updated'): CoachNote[] {
  // `high` выше `normal`, `low` последним.
  const priorityRank = (p: CoachNotePriority): number => (p === 'high' ? 0 : p === 'low' ? 2 : 1);
  const byUpdated = (a: CoachNote, b: CoachNote): number => (b.updatedAt || '').localeCompare(a.updatedAt || '');
  const compare: (a: CoachNote, b: CoachNote) => number =
    sortBy === 'title'
      ? (a, b) => (a.title || a.body).localeCompare(b.title || b.body, 'ru')
      : sortBy === 'created'
        ? (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')
        : byUpdated;
  const byDue = (a: CoachNote, b: CoachNote): number => {
    // Срок: `YYYY-MM-DD` — лексикографически = хронологически, возрастание;
    // без срока — в конец.
    if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
    if (a.dueAt && !b.dueAt) return -1;
    if (!a.dueAt && b.dueAt) return 1;
    return 0;
  };
  if (sortBy === 'manual') {
    // Ручной порядок: закреплённые сверху; внутри — явный `order` по возрастанию,
    // без `order` — в конец, далее по свежести правки и заголовку (детерминированно).
    return [...items].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const oa = normalizeNoteOrder(a.order) ?? Number.POSITIVE_INFINITY;
      const ob = normalizeNoteOrder(b.order) ?? Number.POSITIVE_INFINITY;
      if (oa !== ob) return oa - ob;
      const upd = byUpdated(a, b);
      if (upd !== 0) return upd;
      return (a.title || a.body).localeCompare(b.title || b.body, 'ru');
    });
  }
  if (sortBy === 'priority') {
    return [...items].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.priority !== b.priority) return priorityRank(a.priority) - priorityRank(b.priority);
      const due = byDue(a, b);
      if (due !== 0) return due;
      return byUpdated(a, b);
    });
  }
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const due = byDue(a, b);
    if (due !== 0) return due;
    if (a.priority !== b.priority) return priorityRank(a.priority) - priorityRank(b.priority);
    return compare(a, b);
  });
}

/** Следующий `order` для новой заметки: на 1 меньше минимального в её группе (сверху). */
export function nextCoachNoteOrder(store: Pick<CoachNotesStore, 'items'>, pinned = false): number {
  let min = Number.POSITIVE_INFINITY;
  for (const n of store.items) {
    if (isCoachNoteDeleted(n)) continue;
    if ((n.pinned === true) !== pinned) continue;
    const o = normalizeNoteOrder(n.order);
    if (o !== undefined && o < min) min = o;
  }
  if (!Number.isFinite(min)) return 0;
  return Math.max(COACH_NOTE_ORDER_MIN, min - 1);
}

/**
 * Переставить заметку на шаг выше/ниже в ручном порядке (`sort: 'manual'`).
 * Двигается только внутри своей группы «закреплённые/обычные» (и того же
 * списка живых/корзины). `amongIds` — видимый подсписок (фильтр): сосед
 * выбирается среди видимых, но `order` материализуется для всей группы
 * (0..n-1 в текущем ручном порядке), чтобы скрытые фильтром заметки не
 * прыгали. `updatedAt` не меняется — ручная перестановка не «правка текста».
 */
export function moveCoachNote(
  store: CoachNotesStore,
  id: string,
  direction: 'up' | 'down',
  opts: { amongIds?: readonly string[] } = {},
): CoachNotesStore {
  const target = store.items.find((n) => n.id === id);
  if (!target) return store;
  const deleted = isCoachNoteDeleted(target);
  const pinned = target.pinned === true;
  const group = store.items.filter((n) => isCoachNoteDeleted(n) === deleted && (n.pinned === true) === pinned);
  if (group.length < 2) return store;
  const ordered = sortCoachNotes(group, 'manual');
  const among = opts.amongIds ? new Set(opts.amongIds) : null;
  const visible = among ? ordered.filter((n) => among.has(n.id)) : ordered;
  const visibleIdx = visible.findIndex((n) => n.id === id);
  if (visibleIdx < 0) return store;
  const neighbor = visible[visibleIdx + (direction === 'up' ? -1 : 1)];
  if (!neighbor) return store;
  const rank = new Map(ordered.map((n, i) => [n.id, i]));
  const targetRank = rank.get(id);
  const neighborRank = rank.get(neighbor.id);
  if (targetRank === undefined || neighborRank === undefined) return store;
  const nextRank = new Map(rank);
  nextRank.set(id, neighborRank);
  nextRank.set(neighbor.id, targetRank);
  let changed = false;
  const items = store.items.map((n) => {
    const r = nextRank.get(n.id);
    if (r === undefined) return n;
    if (normalizeNoteOrder(n.order) === r) return n;
    changed = true;
    return { ...n, order: r };
  });
  return changed ? { version: 1, items } : store;
}

/**
 * Поиск и фильтр. Пустой запрос = все; регистронезависимо по заголовку, тексту,
 * пунктам чек-листа и тегам. По умолчанию корзина в выдачу не попадает:
 * `deleted: true` — только корзина, `includeDeleted: true` — и живые, и корзина.
 * `athleteId: 'none'` — только общие заметки, `tag` — регистронезависимо.
 * `folderId` — точное совпадение с папкой заметки; `'none'`/`null`/пустая
 * строка — только заметки без папки (неизвестный реестру id сюда не попадает,
 * но его можно найти точным `folderId`, если UI так решит).
 * Быстрые фильтры: `priority`, `pinned`, `checklist`, `due` (по сроку;
 * `today` можно зафиксировать в `opts.today` — локальный день `YYYY-MM-DD`).
 * `smart` — правила умной папки (живое представление, комбинируется с
 * остальными фильтрами). Поиск по тексту не зависит от реестра папок и id
 * папки не ищет и НИКОГДА не матчит заблокированные заметки.
 */
export function filterCoachNotes(
  store: CoachNotesStore,
  opts: {
    query?: string;
    athleteId?: string | null;
    tag?: string | null;
    folderId?: string | null | 'none';
    smart?: CoachNoteFolderSmart | null;
    deleted?: boolean;
    includeDeleted?: boolean;
    sort?: CoachNoteSort;
    priority?: CoachNotePriority;
    pinned?: boolean;
    checklist?: CoachNoteChecklistFilter;
    due?: CoachNoteDueFilter;
    /** Календарный «сегодня» для due-фильтра (`YYYY-MM-DD`); по умолчанию локальная дата. */
    today?: string;
  } = {},
): CoachNote[] {
  const q = text(opts.query, 200).replace(/^#+/, '').toLowerCase();
  const tagKey = normalizeNoteTags(opts.tag ? [opts.tag] : [])[0]?.toLowerCase() ?? '';
  let items = store.items;
  if (!opts.includeDeleted) {
    const inTrash = opts.deleted === true;
    items = items.filter((n) => isCoachNoteDeleted(n) === inTrash);
  }
  if (opts.athleteId === 'none') items = items.filter((n) => !n.athleteId);
  else if (opts.athleteId) items = items.filter((n) => n.athleteId === opts.athleteId);
  const folderFilter = opts.folderId;
  if (folderFilter !== undefined) {
    if (folderFilter === null || folderFilter === 'none' || !normalizeNoteFolderId(folderFilter)) {
      items = items.filter((n) => normalizeNoteFolderId(n.folderId) === null);
    } else {
      const fid = normalizeNoteFolderId(folderFilter);
      items = items.filter((n) => normalizeNoteFolderId(n.folderId) === fid);
    }
  }
  if (tagKey) items = items.filter((n) => noteTags(n).some((t) => t.toLowerCase() === tagKey));
  if (opts.priority) items = items.filter((n) => n.priority === opts.priority);
  if (opts.pinned !== undefined) items = items.filter((n) => n.pinned === opts.pinned);
  if (opts.checklist && opts.checklist !== 'any') {
    const mode = opts.checklist;
    items = items.filter((n) => {
      const list = normalizeChecklist(n.checklist);
      if (mode === 'has') return list.length > 0;
      if (mode === 'open') return list.some((c) => !c.done);
      return list.length > 0 && list.every((c) => c.done);
    });
  }
  const due = opts.due ?? 'any';
  if (due !== 'any') {
    const today = opts.today ?? localIsoDate();
    items = items.filter((n) => {
      const bucket = coachNoteDueBucket(n, today);
      if (due === 'none') return bucket === 'none';
      if (due === 'overdue') return bucket === 'overdue';
      if (due === 'today') return bucket === 'today';
      return bucket === 'today' || bucket === 'week';
    });
  }
  const smart = normalizeNoteFolderSmart(opts.smart);
  if (smart) items = items.filter((n) => matchesSmartCriteria(n, smart));
  if (q) {
    // Заблокированная заметка не участвует в текстовом поиске: иначе поиск
    // раскрывал бы её содержимое в обход PIN.
    items = items.filter((n) => n.locked !== true && noteSearchText(n).includes(q));
  }
  return sortCoachNotes(items, opts.sort);
}

/** Все теги заметок с количеством (для панели/чипов тегов). Корзина — только по запросу. */
export function collectCoachNoteTags(
  store: CoachNotesStore,
  opts: { includeDeleted?: boolean } = {},
): Array<{ tag: string; count: number }> {
  const map = new Map<string, { tag: string; count: number }>();
  for (const n of store.items) {
    if (!opts.includeDeleted && isCoachNoteDeleted(n)) continue;
    // Теги заблокированных заметок не светим в чипах и умных папках.
    if (n.locked === true) continue;
    for (const tag of noteTags(n)) {
      const key = tag.toLowerCase();
      const row = map.get(key);
      if (row) row.count += 1;
      else map.set(key, { tag, count: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ru'));
}

/** Сколько живых заметок (корзина не считается) — для счётчика/лимита. */
export function countLiveCoachNotes(store: CoachNotesStore): number {
  return store.items.filter((n) => !isCoachNoteDeleted(n)).length;
}

/** Отправить заметку в корзину: ставит `deletedAt`, остальные поля и вложения не трогает. */
export function trashCoachNote(store: CoachNotesStore, id: string, opts: { now?: string } = {}): CoachNotesStore {
  const idx = store.items.findIndex((n) => n.id === id);
  if (idx < 0) return store;
  const note = store.items[idx];
  if (isCoachNoteDeleted(note)) return store; // повторное удаление — no-op
  // Корзина сама ограничена COACH_NOTES_MAX (её лишние строки чтение пропускает):
  // переполнение молча теряло бы старые удалённые заметки, поэтому отказываем.
  if (store.items.length - countLiveCoachNotes(store) >= COACH_NOTES_MAX) return store;
  const items = [...store.items];
  items[idx] = { ...note, deletedAt: opts.now ?? nowIso() };
  return { version: 1, items };
}

/**
 * Массовый `trashCoachNote`: ставит `deletedAt` на каждой живой заметке из `ids`
 * (уже в корзине — оставляем как есть). Пустой список и отсутствие живых — тот же стор.
 */
export function trashCoachNotes(store: CoachNotesStore, ids: string[], opts: { now?: string } = {}): CoachNotesStore {
  const idSet = new Set(ids);
  const items = [...store.items];
  let trash = store.items.length - countLiveCoachNotes(store);
  let changed = false;
  for (let i = 0; i < items.length; i++) {
    const note = items[i];
    if (!idSet.has(note.id) || isCoachNoteDeleted(note)) continue;
    // Мест в корзине нет — остальные остаются живыми (UI скажет, сколько влезло).
    if (trash >= COACH_NOTES_MAX) break;
    items[i] = { ...note, deletedAt: opts.now ?? nowIso() };
    trash += 1;
    changed = true;
  }
  return changed ? { version: 1, items } : store;
}

/** Вернуть заметку из корзины (очищает `deletedAt`, остальные поля не трогает). */
export function restoreCoachNote(store: CoachNotesStore, id: string, opts: { now?: string } = {}): CoachNotesStore {
  const idx = store.items.findIndex((n) => n.id === id);
  if (idx < 0) return store;
  const note = store.items[idx];
  // opts.now не нужен: восстановление не должно переставлять заметку в списке
  if (!isCoachNoteDeleted(note)) return store; // живая заметка — no-op
  // На лимите живых заметок восстановление превысило бы инвариант, и
  // следующее чтение молча выбросило бы заметку. Пусть UI честно скажет.
  if (countLiveCoachNotes(store) >= COACH_NOTES_MAX) return store;
  const items = [...store.items];
  items[idx] = { ...note, deletedAt: null };
  return { version: 1, items };
}

/**
 * Массовый `restoreCoachNote`: снимает `deletedAt` у заметок из `ids` (поле удаляется).
 * Инвариант живых заметок держим и здесь: «лишние» остаются в корзине, чтобы
 * следующее чтение не выбросило их молча — UI честно скажет, сколько не поместилось.
 */
export function restoreCoachNotes(store: CoachNotesStore, ids: string[]): CoachNotesStore {
  const idSet = new Set(ids);
  let live = countLiveCoachNotes(store);
  const items = [...store.items];
  let changed = false;
  for (let i = 0; i < items.length; i++) {
    const note = items[i];
    if (!idSet.has(note.id) || !isCoachNoteDeleted(note)) continue;
    if (live >= COACH_NOTES_MAX) continue;
    items[i] = { ...note, deletedAt: null };
    live += 1;
    changed = true;
  }
  return changed ? { version: 1, items } : store;
}

/**
 * Дублировать заметку: новая заметка в начале стора с копией полей —
 * `title`/`body` (обрезки лимитами), `athleteId`, `week`, `priority`/`dueAt`
 * (через `parsePriority`/`parseDueAt`), `folderId`/`remindTime` (напоминание —
 * только при валидном сроке), `tags` (через `normalizeNoteTags`, без поля,
 * если пусто), `checklist` (глубокая копия через `normalizeChecklist`),
 * `attachments` (через `normalizeAttachments` — свежие id, порядок сохранён).
 * `pinned: false`, `createdAt`/`updatedAt` = now, без `deletedAt`.
 * Лимит живых заметок (`countLiveCoachNotes >= COACH_NOTES_MAX`) и отсутствие
 * исходника по `id` — тот же стор.
 */
export function duplicateCoachNote(store: CoachNotesStore, id: string, opts: { now?: string } = {}): CoachNotesStore {
  if (countLiveCoachNotes(store) >= COACH_NOTES_MAX) return store;
  const idx = store.items.findIndex((n) => n.id === id);
  if (idx < 0) return store;
  const n = store.items[idx];
  const now = opts.now ?? nowIso();
  const stamp = new Date(now).getTime().toString(36);
  let dupId = `n_${stamp}_${store.items.length + 1}`;
  // Коллизия id заставила бы чтение выбросить заметку и пометить стор повреждённым.
  for (let k = 2; store.items.some((x) => x.id === dupId); k++) {
    dupId = `n_${stamp}_${store.items.length + k}`;
  }
  const tags = normalizeNoteTags(n.tags);
  const attachments = normalizeAttachments(n.attachments).map((a, i) => ({
    ...a,
    id: `a_${dupId}_${i + 1}`,
  }));
  const dueAt = parseDueAt(n.dueAt);
  const reminders = dueAt ? coachNoteReminders(n) : [];
  const repeat = dueAt ? normalizeNoteRepeat(n.repeat) : null;
  const tables = normalizeNoteTables(n.tables);
  const order = normalizeNoteOrder(n.order);
  const note: CoachNote = {
    id: dupId,
    title: text(n.title, COACH_NOTE_TITLE_MAX),
    body: text(n.body, COACH_NOTE_BODY_MAX),
    athleteId: text(n.athleteId, 80) || null,
    week: n.week ?? null,
    pinned: false,
    dueAt,
    folderId: normalizeNoteFolderId(n.folderId),
    remindTime: reminders[0] ?? null,
    ...(reminders.length > 1 ? { remindTimes: reminders } : {}),
    ...(repeat ? { repeat } : {}),
    ...(tables.length ? { tables } : {}),
    priority: parsePriority(n.priority),
    createdAt: now,
    updatedAt: now,
    checklist: normalizeChecklist(n.checklist),
    attachments,
    ...(tags.length ? { tags } : {}),
    // Замок — часть состояния заметки: копия заблокированной заметки тоже
    // заблокирована, иначе дублирование раскрывало бы её содержимое в списке.
    ...(n.locked === true ? { locked: true } : {}),
    ...(order !== undefined ? { order } : {}),
  };
  return { version: 1, items: [note, ...store.items] };
}

/** Физически удалить одну заметку (вложение из IndexedDB чистит UI). */
export function purgeCoachNote(store: CoachNotesStore, id: string): CoachNotesStore {
  const items = store.items.filter((n) => n.id !== id);
  return items.length === store.items.length ? store : { version: 1, items };
}

/** Очистить корзину целиком. */
export function purgeCoachTrash(store: CoachNotesStore): CoachNotesStore {
  const items = store.items.filter((n) => !isCoachNoteDeleted(n));
  return items.length === store.items.length ? store : { version: 1, items };
}

/** Сколько заметок привязано к атлету (для карточки атлета). Корзину не считаем. */
export function countNotesForAthlete(store: CoachNotesStore, athleteId: string): number {
  return store.items.filter((n) => n.athleteId === athleteId && !isCoachNoteDeleted(n)).length;
}

/* ------------------------------------------------------------------ */
/* PIN-блокировка заметок (отдельный ключ: соль + хэш, не сам PIN)      */
/* ------------------------------------------------------------------ */

export function emptyCoachNoteLockSettings(): CoachNoteLockSettings {
  return {
    version: 1,
    enabled: false,
    algo: pinAlgoAvailable(),
    salt: '',
    hash: '',
    updatedAt: '',
  };
}

/** Политика PIN заметок: ровно `COACH_NOTE_PIN_LENGTH` цифр. */
export function notePinPolicyError(pin: string): CoachNotePinError {
  if (typeof pin !== 'string' || !/^\d+$/.test(pin)) return 'nondigit';
  if (pin.length !== COACH_NOTE_PIN_LENGTH) return 'length';
  return null;
}

export function notePinPolicyErrorText(error: CoachNotePinError): string {
  if (error === 'length') return `PIN — ровно ${COACH_NOTE_PIN_LENGTH} цифры.`;
  if (error === 'nondigit') return 'PIN — только цифры.';
  return '';
}

/** Нормализованный PIN: строка ровно из 4 цифр, иначе null. */
export function normalizeNotePin(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const pin = v.trim();
  return notePinPolicyError(pin) === null ? pin : null;
}

function randomNoteLockSalt(): string {
  try {
    const arr = new Uint8Array(16);
    globalThis.crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}

/** Терпимый разбор настроек замка: битое/чужое значение → пустые настройки. */
export function parseCoachNoteLockSettings(raw: string | null | undefined): CoachNoteLockSettings {
  if (!raw) return emptyCoachNoteLockSettings();
  try {
    const parsed = JSON.parse(raw) as Partial<CoachNoteLockSettings> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.version !== 1) {
      return emptyCoachNoteLockSettings();
    }
    const algo: CoachPinAlgo =
      parsed.algo === 'pbkdf2-sha256' || parsed.algo === 'sha256' || parsed.algo === 'fnv1a'
        ? parsed.algo
        : pinAlgoAvailable();
    const salt = text(parsed.salt, 128);
    const hash = text(parsed.hash, 256);
    const enabled = parsed.enabled === true && !!salt && !!hash;
    return {
      version: 1,
      enabled,
      algo,
      salt: enabled ? salt : '',
      hash: enabled ? hash : '',
      updatedAt: text(parsed.updatedAt, 40),
    };
  } catch {
    return emptyCoachNoteLockSettings();
  }
}

export function readCoachNoteLockSettings(
  storage: { getItem?: (k: string) => string | null } | null | undefined,
): CoachNoteLockSettings {
  if (!storage || typeof storage.getItem !== 'function') return emptyCoachNoteLockSettings();
  try {
    return parseCoachNoteLockSettings(storage.getItem(COACH_NOTE_LOCK_KEY));
  } catch {
    return emptyCoachNoteLockSettings();
  }
}

/**
 * Запись настроек замка с проверкой обратным чтением (как у реестра папок).
 * В ключ попадают только соль/алгоритм/хэш — сам PIN не сохраняется никогда.
 */
export function writeCoachNoteLockSettings(
  storage: { getItem?: (k: string) => string | null; setItem?: (k: string, v: string) => void } | null | undefined,
  settings: CoachNoteLockSettings,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const enabled = settings.enabled === true && !!settings.salt && !!settings.hash;
  const normalized: CoachNoteLockSettings = {
    version: 1,
    enabled,
    algo: settings.algo,
    salt: enabled ? text(settings.salt, 128) : '',
    hash: enabled ? text(settings.hash, 256) : '',
    updatedAt: text(settings.updatedAt, 40) || nowIso(),
  };
  const payload = JSON.stringify(normalized);
  try {
    storage.setItem(COACH_NOTE_LOCK_KEY, payload);
    if (typeof storage.getItem === 'function' && storage.getItem(COACH_NOTE_LOCK_KEY) !== payload) return false;
    return true;
  } catch {
    return false;
  }
}

/** Есть ли настроенный PIN (соль + хэш) — без него заблокированные заметки не открыть. */
export function hasCoachNotePin(settings: CoachNoteLockSettings | null | undefined): boolean {
  return !!settings && settings.enabled === true && !!settings.salt && !!settings.hash;
}

/**
 * Создать/сменить PIN: случайная соль + медленный хэш существующим помощником
 * (`hashPin` из coach-lock.engine; при отсутствии WebCrypto — честный fallback).
 */
export async function createCoachNoteLock(
  pin: string,
  opts: { now?: string; salt?: string } = {},
): Promise<{ settings: CoachNoteLockSettings | null; error: CoachNotePinError }> {
  const policy = notePinPolicyError(pin);
  if (policy) return { settings: null, error: policy };
  const algo = pinAlgoAvailable();
  const salt = text(opts.salt, 128) || randomNoteLockSalt();
  const hash = await hashPin(pin, salt, algo);
  return {
    settings: {
      version: 1,
      enabled: true,
      algo,
      salt,
      hash,
      updatedAt: opts.now ?? nowIso(),
    },
    error: null,
  };
}

/** Сравнение без раннего выхода по длине. */
function noteLockSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyCoachNotePin(
  settings: CoachNoteLockSettings | null | undefined,
  pin: string,
): Promise<boolean> {
  if (!hasCoachNotePin(settings)) return false;
  if (notePinPolicyError(pin)) return false;
  const actual = settings as CoachNoteLockSettings;
  const hash = await hashPin(pin, actual.salt, actual.algo);
  return noteLockSafeEqual(hash, actual.hash);
}

/** Выключить PIN-замок (соль и хэш стираются; заметки разблокирует вызывающий). */
export function disableCoachNoteLock(
  settings: CoachNoteLockSettings,
  opts: { now?: string } = {},
): CoachNoteLockSettings {
  return {
    ...settings,
    version: 1,
    enabled: false,
    salt: '',
    hash: '',
    updatedAt: opts.now ?? nowIso(),
  };
}

/* ------------------------------------------------------------------ */
/* Экспорт/импорт заметок (JSON и Markdown)                            */
/* ------------------------------------------------------------------ */

export const COACH_NOTES_EXPORT_VERSION = 1 as const;

export interface CoachNotesExportFile {
  version: typeof COACH_NOTES_EXPORT_VERSION;
  exportedAt: string;
  items: CoachNote[];
  /** Реестр папок — появляется, только если его передали третьим аргументом. */
  folders?: CoachNoteFolder[];
}

/**
 * JSON-снимок живых заметок (корзина не экспортируется). Вложения — только
 * метаданные: байты фото/аудио лежат в IndexedDB и в JSON не попадают.
 * Третий аргумент `folders` (реестр или список папок) добавляет в файл
 * `folders`; старые вызовы с двумя аргументами получают прежний формат без папок.
 */
export function buildNotesExportJson(
  store: CoachNotesStore,
  exportedAt: Date = new Date(),
  folders?: CoachNoteFolderSource,
): string {
  const items = store.items
    .filter((n) => !isCoachNoteDeleted(n))
    .map((n) => {
      const dueAt = parseDueAt(n.dueAt);
      const reminders = dueAt ? coachNoteReminders(n) : [];
      const tables = normalizeNoteTables(n.tables);
      const repeat = dueAt ? normalizeNoteRepeat(n.repeat) : null;
      const order = normalizeNoteOrder(n.order);
      const {
        locked: rawLocked,
        remindTimes: _rawRemindTimes,
        tables: _rawTables,
        repeat: _rawRepeat,
        order: _rawOrder,
        ...rest
      } = n;
      return {
        ...rest,
        ...(rawLocked === true ? { locked: true } : {}),
        ...(order !== undefined ? { order } : {}),
        dueAt,
        checklist: normalizeChecklist(n.checklist),
        tags: noteTags(n),
        attachments: noteAttachments(n).map((a) => ({ ...a })),
        folderId: normalizeNoteFolderId(n.folderId),
        remindTime: reminders[0] ?? null,
        ...(reminders.length > 1 ? { remindTimes: reminders } : {}),
        ...(tables.length ? { tables } : {}),
        ...(repeat ? { repeat } : {}),
      };
    });
  const file: CoachNotesExportFile = {
    version: COACH_NOTES_EXPORT_VERSION,
    exportedAt: exportedAt.toISOString(),
    items,
    ...(folders === undefined || folders === null ? {} : { folders: normalizeFolderSource(folders) }),
  };
  return JSON.stringify(file, null, 2);
}

/** Экранирование markdown-разметки в заголовке/тегах/пунктах чек-листа. */
const escapeMdInline = (raw: string): string => raw.replace(/([\\`*_{}[\]<>#|])/g, '\\$1');

/**
 * Markdown-версия заметок для чтения/печати: заголовок `# Заметки`, затем
 * каждая живая заметка с метаданными (атлет, папка, закрепление, теги, срок,
 * напоминание, приоритет), чек-листом и текстом. Текст заметки не
 * переписывается — только inline-разметка заголовка/чек-листа экранируется,
 * чтобы не ломать структуру. Имя папки берётся из `opts.folderName`, затем из
 * `opts.folders`, иначе показывается id.
 */
export function buildNotesMarkdown(
  store: CoachNotesStore,
  opts: {
    athleteName?: (id: string) => string;
    folderName?: (id: string) => string;
    folders?: CoachNoteFolderSource;
    locale?: 'ru' | 'en';
  } = {},
  localeArg?: 'ru' | 'en',
): string {
  const locale = localeArg ?? opts.locale ?? 'ru';
  const en = locale === 'en';
  const folderNames = new Map(normalizeFolderSource(opts.folders).map((f) => [f.id, f.name]));
  const live = sortCoachNotes(
    store.items.filter((n) => !isCoachNoteDeleted(n)),
    'updated',
  );
  const lines: string[] = [en ? '# Notes' : '# Заметки', ''];
  if (live.length === 0) {
    lines.push(en ? '_No notes yet._' : '_Заметок пока нет._', '');
    return lines.join('\n');
  }
  for (const n of live) {
    const title = n.title || n.body.split('\n')[0].trim().slice(0, 80) || (en ? 'Note' : 'Заметка');
    lines.push(`## ${escapeMdInline(title)}`, '');
    const meta: string[] = [];
    if (n.athleteId) {
      const name = opts.athleteName?.(n.athleteId) || n.athleteId;
      meta.push(`${en ? 'Athlete' : 'Атлет'}: ${escapeMdInline(name)}`);
    }
    const folderId = normalizeNoteFolderId(n.folderId);
    if (folderId) {
      const name = opts.folderName?.(folderId) || folderNames.get(folderId) || folderId;
      meta.push(`${en ? 'Folder' : 'Папка'}: ${escapeMdInline(name)}`);
    }
    if (n.pinned) meta.push(en ? 'Pinned' : 'Закреплена');
    if (n.locked === true) meta.push(en ? 'PIN locked' : 'Заблокирована PIN');
    const tags = noteTags(n);
    if (tags.length > 0) meta.push(`${en ? 'Tags' : 'Теги'}: ${tags.map((t) => `#${escapeMdInline(t)}`).join(' ')}`);
    const dueAt = parseDueAt(n.dueAt);
    if (dueAt) meta.push(`${en ? 'Due' : 'Срок'}: ${dueAt}`);
    const remindTimes = dueAt ? coachNoteReminders(n) : [];
    if (remindTimes.length > 0) meta.push(`${en ? 'Reminder' : 'Напоминание'}: ${remindTimes.join(', ')}`);
    const repeat = dueAt ? normalizeNoteRepeat(n.repeat) : null;
    if (repeat) {
      const repeatLabel = en
        ? repeat === 'daily'
          ? 'daily'
          : repeat === 'weekly'
            ? 'weekly'
            : 'monthly'
        : repeat === 'daily'
          ? 'ежедневно'
          : repeat === 'weekly'
            ? 'еженедельно'
            : 'ежемесячно';
      meta.push(`${en ? 'Repeat' : 'Повтор'}: ${repeatLabel}`);
    }
    if (n.priority === 'high') meta.push(en ? 'Priority: high' : 'Приоритет: высокий');
    else if (n.priority === 'low') meta.push(en ? 'Priority: low' : 'Приоритет: низкий');
    if (meta.length > 0) lines.push(meta.join(' · '), '');
    const checklist = normalizeChecklist(n.checklist);
    if (checklist.length > 0) {
      for (const c of checklist) lines.push(`- [${c.done ? 'x' : ' '}] ${escapeMdInline(c.text)}`);
      lines.push('');
    }
    const body = n.body.trim();
    if (body) lines.push(body, '');
    for (const table of normalizeNoteTables(n.tables)) {
      const mdRow = (cells: string[]): string =>
        `| ${cells.map((c) => escapeMdInline(c).replace(/\r?\n/g, ' ') || ' ').join(' | ')} |`;
      lines.push(mdRow(table.header));
      lines.push(`| ${table.header.map(() => '---').join(' | ')} |`);
      for (const row of table.rows) lines.push(mdRow(row));
      lines.push('');
    }
    const atts = noteAttachments(n);
    if (atts.length > 0) {
      const kindLabel = (kind: CoachNoteAttachmentKind): string =>
        en
          ? kind === 'photo'
            ? 'photo'
            : kind === 'audio'
              ? 'audio'
              : kind === 'pdf'
                ? 'PDF'
                : 'scan'
          : kind === 'photo'
            ? 'фото'
            : kind === 'audio'
              ? 'аудио'
              : kind === 'pdf'
                ? 'PDF'
                : 'скан';
      const list = atts
        .map(
          (a) =>
            `${kindLabel(a.kind)}${a.name ? (en ? ` “${a.name}”` : ` «${a.name}»`) : ''} (${a.size} ${en ? 'B' : 'Б'})`,
        )
        .join(', ');
      lines.push(
        `${en ? 'Attachments (files are not included in Markdown)' : 'Вложения (файлы не входят в Markdown)'}: ${list}`,
        '',
      );
    }
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

export type NotesImportResult =
  | {
      ok: true;
      items: CoachNote[];
      /** Нормализованные папки из файла (`[]`, если старый экспорт без них). */
      folders: CoachNoteFolder[];
      skipped: number;
      attachmentsDropped: number;
    }
  | { ok: false; error: string };

/**
 * Разбор и проверка JSON-экспорта заметок. Вложения из файла не
 * восстанавливаются (байтов в JSON нет) — метаданные снимаются, а число таких
 * заметок возвращается в `attachmentsDropped`, чтобы UI сказал об этом честно.
 * Необязательный `folders` из файла валидируется/нормализуется с лимитом;
 * старые экспорты без папок читаются как раньше (`folders: []`).
 */
export function parseNotesImport(text: string): NotesImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(text ?? '')) as unknown;
  } catch {
    return { ok: false, error: 'Это не JSON-файл заметок — проверьте, что выбран экспорт заметок.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Файл не похож на экспорт заметок профиля.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== COACH_NOTES_EXPORT_VERSION) {
    return {
      ok: false,
      error:
        obj.version === undefined
          ? 'В файле нет версии формата — это не экспорт заметок.'
          : `Неподдерживаемая версия файла заметок: ${String(obj.version)}.`,
    };
  }
  if (!Array.isArray(obj.items)) {
    return { ok: false, error: 'В файле нет списка заметок.' };
  }
  if (obj.items.length === 0) {
    return { ok: false, error: 'В файле нет заметок для импорта.' };
  }
  const normalized = parseCoachNotes(JSON.stringify({ version: 1, items: obj.items })).items;
  if (normalized.length === 0) {
    return { ok: false, error: 'В файле нет корректных заметок: проверьте поля id, заголовка и текста.' };
  }
  let attachmentsDropped = 0;
  const items = normalized.map((n) => {
    if (noteAttachments(n).length > 0) attachmentsDropped += 1;
    const { attachments: _dropped, ...rest } = n;
    return rest as CoachNote;
  });
  const folders = Array.isArray(obj.folders) ? normalizeCoachNoteFolderList(obj.folders) : [];
  return {
    ok: true,
    items,
    folders,
    skipped: Math.max(0, obj.items.length - normalized.length),
    attachmentsDropped,
  };
}

/**
 * Семантический отпечаток заметки для импорта: без id и служебных
 * createdAt/updatedAt/вложений. Повторный импорт того же файла не плодит копии,
 * даже если id пришлось сменить.
 */
function noteImportFingerprint(n: CoachNote): string {
  const dueAt = parseDueAt(n.dueAt);
  return JSON.stringify([
    n.title,
    n.body,
    n.athleteId ?? null,
    n.week ?? null,
    n.pinned === true,
    dueAt,
    n.priority ?? 'normal',
    normalizeChecklist(n.checklist),
    noteTags(n),
    normalizeNoteFolderId(n.folderId),
    dueAt ? normalizeRemindTime(n.remindTime) : null,
    n.locked === true,
    normalizeNoteTables(n.tables),
    dueAt ? coachNoteReminders(n) : [],
    dueAt ? normalizeNoteRepeat(n.repeat) : null,
    normalizeNoteOrder(n.order) ?? null,
  ]);
}

export interface MergeCoachNotesImportOptions {
  currentFolders?: CoachNoteFolderSource;
  incomingFolders?: CoachNoteFolderSource;
}

export interface NotesMergeResult {
  store: CoachNotesStore;
  added: number;
  renamed: number;
  /** Та же заметка уже была (по id или содержимому) — не дублируем. */
  duplicates: number;
  /** Не влезли в лимит живых заметок/корзины. */
  dropped: number;
  /** Итоговый реестр папок (пустой, если папки не передавали). */
  folders: CoachNoteFolderStore;
  foldersAdded: number;
  foldersRenamed: number;
  foldersDuplicates: number;
  foldersDropped: number;
}

/**
 * Безопасное слияние импортированных заметок с текущими: существующие не
 * заменяются, заметка с тем же содержимым — дубликат (пропускается) независимо
 * от id, совпадающий id с другим содержимым получает новый уникальный id,
 * лимиты `COACH_NOTES_MAX` для живых и корзины соблюдаются. Вход не мутируется.
 *
 * Если переданы `currentFolders`/`incomingFolders`, сначала сливается реестр
 * папок (существующие не заменяются; дубли по id/имени сливаются, коллизия id
 * с другим именем даёт входящей папке новый id), а `folderId` входящих заметок
 * переводится на итоговый id. Ссылка на папку, которой нет ни в текущем, ни во
 * входящем реестре (или папка отброшена лимитом), обнуляется в `null` — без
 * висячих ссылок. Отпечаток дубликата включает `folderId` и `remindTime`.
 */
export function mergeCoachNotesImport(
  current: CoachNotesStore,
  incoming: readonly CoachNote[],
  opts: MergeCoachNotesImportOptions = {},
): NotesMergeResult {
  const folderMerge = mergeNoteFoldersInternal(opts.currentFolders, opts.incomingFolders);
  const mergedFolders = folderMerge.store;
  const knownFolderIds = new Set(mergedFolders.items.map((f) => f.id));
  /** Текущие заметки: их id папок не переписываем через idMap входящих. */
  const resolveCurrentFolderId = (raw: unknown): string | null => {
    const id = normalizeNoteFolderId(raw);
    return id && knownFolderIds.has(id) ? id : null;
  };
  /** Входящие заметки: raw id (включая переименованные сентинелы) → итоговый id. */
  const resolveIncomingFolderId = (raw: unknown): string | null => {
    const rawText = typeof raw === 'string' ? raw.trim().slice(0, COACH_NOTE_FOLDER_ID_MAX) : '';
    const mapped = rawText ? folderMerge.idMap.get(rawText) : undefined;
    if (mapped && knownFolderIds.has(mapped)) return mapped;
    const id = normalizeNoteFolderId(raw);
    if (id && knownFolderIds.has(id)) return id;
    return null;
  };
  const normalizeIncomingNote = (raw: CoachNote): CoachNote => {
    const dueAt = parseDueAt(raw.dueAt);
    const locked = raw.locked === true;
    const reminders = dueAt ? coachNoteReminders(raw) : [];
    const tables = normalizeNoteTables(raw.tables);
    const repeat = dueAt ? normalizeNoteRepeat(raw.repeat) : null;
    const {
      locked: _rawLocked,
      remindTimes: _rawRemindTimes,
      tables: _rawTables,
      repeat: _rawRepeat,
      order: _rawOrder,
      ...rawRest
    } = raw;
    const incomingOrder = normalizeNoteOrder(raw.order);
    return {
      ...rawRest,
      ...(locked ? { locked: true } : {}),
      ...(incomingOrder !== undefined ? { order: incomingOrder } : {}),
      dueAt,
      folderId: resolveIncomingFolderId(raw.folderId),
      remindTime: reminders[0] ?? null,
      ...(reminders.length > 1 ? { remindTimes: reminders } : {}),
      ...(tables.length ? { tables } : {}),
      ...(repeat ? { repeat } : {}),
      checklist: normalizeChecklist(raw.checklist),
      tags: noteTags(raw),
    };
  };
  const items: CoachNote[] = [...current.items];
  const byId = new Map(current.items.map((n) => [n.id, n]));
  const used = new Set(byId.keys());
  const fingerprints = new Set(
    current.items.map((n) => noteImportFingerprint({ ...n, folderId: resolveCurrentFolderId(n.folderId) })),
  );
  let live = countLiveCoachNotes(current);
  let trash = current.items.length - live;
  let added = 0;
  let renamed = 0;
  let duplicates = 0;
  let dropped = 0;
  for (const raw of incoming) {
    const normalized = normalizeIncomingNote(raw);
    const fp = noteImportFingerprint(normalized);
    // Дубликат по содержимому пропускаем независимо от id: иначе тот же текст
    // из файла с другими id плодил бы копии. Совпадающий id с тем же
    // содержимым тоже попадает сюда (его отпечаток уже в множестве).
    if (fingerprints.has(fp)) {
      duplicates += 1;
      continue;
    }
    const deleted = isCoachNoteDeleted(normalized);
    if (deleted ? trash >= COACH_NOTES_MAX : live >= COACH_NOTES_MAX) {
      dropped += 1;
      continue;
    }
    const existing = byId.get(normalized.id);
    let note: CoachNote = normalized;
    if (existing) {
      const base = note.id.slice(0, 70);
      let nextId = `${base}_imp`;
      let n = 2;
      while (used.has(nextId)) nextId = `${base}_imp${n++}`;
      note = { ...note, id: nextId };
      renamed += 1;
    }
    used.add(note.id);
    byId.set(note.id, note);
    fingerprints.add(fp);
    items.push(note);
    if (deleted) trash += 1;
    else live += 1;
    added += 1;
  }
  return {
    store: added > 0 ? { version: 1, items } : current,
    added,
    renamed,
    duplicates,
    dropped,
    folders: mergedFolders,
    foldersAdded: folderMerge.added,
    foldersRenamed: folderMerge.renamed,
    foldersDuplicates: folderMerge.duplicates,
    foldersDropped: folderMerge.dropped,
  };
}

/* ------------------------------------------------------------------ */
/* Rebase локального действия на актуальный стор (другая вкладка/синк)  */
/* ------------------------------------------------------------------ */

const NOTE_REBASE_FIELDS = [
  'title',
  'body',
  'athleteId',
  'week',
  'pinned',
  'dueAt',
  'folderId',
  'remindTime',
  'remindTimes',
  'repeat',
  'tables',
  'priority',
  'createdAt',
  'updatedAt',
  'checklist',
  'attachments',
  'tags',
  'deletedAt',
  'locked',
  'order',
] as const;

const canonicalNotes = (store: CoachNotesStore): CoachNote[] => parseCoachNotes(serializeCoachNotes(store)).items;

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const sameNote = (a: CoachNote, b: CoachNote): boolean => sameJson(a, b);

/**
 * Полевой 3-way merge заметки: поля, которые локальное действие изменило
 * относительно base, берутся из next (действие пользователя важнее), остальные —
 * из latest (внешняя правка другой вкладки/синка сохраняется).
 */
function mergeRebasedNote(base: CoachNote, next: CoachNote, latest: CoachNote): CoachNote {
  const out: Record<string, unknown> = { ...(latest as unknown as Record<string, unknown>) };
  const baseRec = base as unknown as Record<string, unknown>;
  const nextRec = next as unknown as Record<string, unknown>;
  for (const field of NOTE_REBASE_FIELDS) {
    const localValue = nextRec[field];
    if (sameJson(localValue, baseRec[field])) continue; // локально не менялось — берём latest
    if (localValue === undefined) delete out[field];
    else out[field] = localValue;
  }
  // Инварианты: напоминания/повтор существуют только при валидном dueAt, а
  // remindTime — первое из отсортированного списка времен. Иначе конфликт
  // «локально очистил дату / внешне добавил время» оставлял бы время без даты.
  if (!parseDueAt(out.dueAt)) {
    out.remindTime = null;
    delete out.remindTimes;
    delete out.repeat;
  } else {
    const reminders = normalizeNoteRemindTimes([
      ...(Array.isArray(out.remindTimes) ? (out.remindTimes as unknown[]) : []),
      typeof out.remindTime === 'string' ? out.remindTime : null,
    ]);
    out.remindTime = reminders[0] ?? null;
    if (reminders.length > 1) out.remindTimes = reminders;
    else delete out.remindTimes;
    const repeat = normalizeNoteRepeat(out.repeat);
    if (repeat) out.repeat = repeat;
    else delete out.repeat;
  }
  const tables = normalizeNoteTables(out.tables);
  if (tables.length > 0) out.tables = tables;
  else delete out.tables;
  return out as unknown as CoachNote;
}

/** Есть ли в сыром сторе перебор по живым или удалённым заметкам. */
const exceedsNotesCap = (store: CoachNotesStore): boolean => {
  let live = 0;
  let trash = 0;
  for (const n of store.items) {
    if (isCoachNoteDeleted(n)) trash += 1;
    else live += 1;
    if (live > COACH_NOTES_MAX || trash > COACH_NOTES_MAX) return true;
  }
  return false;
};

interface RebasedNoteEntry {
  note: CoachNote;
  /** Добавлено/изменено локальным действием — при переполнении сохраняем в первую очередь. */
  local: boolean;
  /** Внешнее добавление (заметки не было в base) — при переполнении жертвуем им первым. */
  externalAdd: boolean;
}

/**
 * Держит результат rebase в тех же лимитах, что и `parseCoachNotes`: не больше
 * `COACH_NOTES_MAX` живых и столько же удалённых. Иначе следующее чтение молча
 * отбросило бы хвост и пометило стор повреждённым. Вытеснение детерминировано:
 * сначала внешние добавления, затем прочие внешние заметки, в последнюю очередь
 * локальные — внутри класса с конца списка.
 */
function capRebasedNotes(entries: RebasedNoteEntry[]): CoachNote[] {
  const drop = new Set<number>();
  const trim = (indices: number[]) => {
    let overflow = indices.length - COACH_NOTES_MAX;
    if (overflow <= 0) return;
    const tiers: Array<(e: RebasedNoteEntry) => boolean> = [
      (e) => !e.local && e.externalAdd,
      (e) => !e.local && !e.externalAdd,
      (e) => e.local,
    ];
    for (const inTier of tiers) {
      for (let k = indices.length - 1; k >= 0 && overflow > 0; k--) {
        const i = indices[k];
        if (drop.has(i) || !inTier(entries[i])) continue;
        drop.add(i);
        overflow -= 1;
      }
    }
  };
  const liveIdx: number[] = [];
  const trashIdx: number[] = [];
  entries.forEach((e, i) => {
    if (isCoachNoteDeleted(e.note)) trashIdx.push(i);
    else liveIdx.push(i);
  });
  trim(liveIdx);
  trim(trashIdx);
  if (drop.size === 0) return entries.map((e) => e.note);
  return entries.filter((_, i) => !drop.has(i)).map((e) => e.note);
}

/**
 * Rebase локального действия на актуальный стор (другая вкладка/синк):
 *  • внешние добавления в latest сохраняются;
 *  • заметки, не тронутые локально, остаются в версии latest (включая внешние
 *    правки и удаления);
 *  • локально изменённые заметки сливаются по полям: изменённые поля — из next,
 *    остальные — из latest (конфликт по одному полю решается в пользу локального);
 *  • локальные добавления попадают в начало; при коллизии id с latest заметка
 *    получает свободный id (дубль id повредил бы стор при чтении);
 *  • локальная правка заметки, которую внешне удалили, сохраняется (правка
 *    пользователя не теряется); если локальной правки не было — внешнее удаление
 *    уважается;
 *  • результат не превышает лимитов `COACH_NOTES_MAX` для живых и для удалённых
 *    заметок (как при чтении): при переполнении вытесняются сначала внешние
 *    добавления, потом прочие внешние заметки, локальные — в последнюю очередь.
 *
 * Если внешних изменений нет (latest совпадает с base) — возвращается next как
 * есть (или его обрезанная до лимитов каноническая версия); если локальных
 * изменений нет (next совпадает с base) — возвращается latest. Вход не мутируется.
 */
export function rebaseCoachNotes(
  base: CoachNotesStore,
  next: CoachNotesStore,
  latest: CoachNotesStore,
): CoachNotesStore {
  const baseItems = canonicalNotes(base);
  const nextItems = canonicalNotes(next);
  const latestItems = canonicalNotes(latest);
  const baseKey = JSON.stringify(baseItems);
  const nextKey = JSON.stringify(nextItems);
  const latestKey = JSON.stringify(latestItems);
  if (latestKey === baseKey) {
    return exceedsNotesCap(next) ? { version: 1, items: nextItems } : next;
  }
  if (nextKey === baseKey) {
    return exceedsNotesCap(latest) ? { version: 1, items: latestItems } : latest;
  }
  const baseById = new Map(baseItems.map((n) => [n.id, n]));
  const nextById = new Map(nextItems.map((n) => [n.id, n]));
  const latestById = new Map(latestItems.map((n) => [n.id, n]));
  const usedIds = new Set(latestItems.map((n) => n.id));
  const entries: RebasedNoteEntry[] = [];
  for (const l of latestItems) {
    const b = baseById.get(l.id);
    const n = nextById.get(l.id);
    if (b && !n) continue; // локально удалено (purge) — применяем удаление
    if (b && n) {
      entries.push({ note: mergeRebasedNote(b, n, l), local: !sameNote(b, n), externalAdd: false });
      continue;
    }
    // Заметка добавлена внешне (нет в base) — сохраняем версию latest.
    entries.push({ note: l, local: false, externalAdd: true });
  }
  const prepend: RebasedNoteEntry[] = [];
  for (const n of nextItems) {
    const b = baseById.get(n.id);
    if (!b) {
      // Локальное добавление. Коллизия id с внешней заметкой — новый свободный id.
      let note = n;
      if (usedIds.has(note.id)) {
        const stem = note.id.slice(0, 70);
        let suffix = 2;
        let candidate = `${stem}_r${suffix}`;
        while (usedIds.has(candidate)) candidate = `${stem}_r${++suffix}`;
        note = { ...note, id: candidate };
      }
      usedIds.add(note.id);
      prepend.push({ note, local: true, externalAdd: false });
      continue;
    }
    if (latestById.has(n.id)) continue; // уже слито выше
    if (sameNote(b, n)) continue; // внешнее удаление уважаем
    // Локальная правка внешне удалённой заметки — сохраняем правку.
    prepend.push({ note: n, local: true, externalAdd: false });
  }
  return { version: 1, items: capRebasedNotes([...prepend, ...entries]) };
}

/* ------------------------------------------------------------------ */
/* Markdown-предпросмотр (безопасный структурный разбор, без HTML)     */
/* ------------------------------------------------------------------ */

export type CoachNoteMarkdownInline =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string }
  | { type: 'wiki'; title: string; raw: string };

export type CoachNoteMarkdownBlock =
  | { type: 'heading'; level: number; inlines: CoachNoteMarkdownInline[] }
  | { type: 'paragraph'; inlines: CoachNoteMarkdownInline[] }
  | { type: 'list'; ordered: boolean; items: Array<{ inlines: CoachNoteMarkdownInline[]; checked?: boolean }> }
  | { type: 'code'; text: string }
  | { type: 'quote'; inlines: CoachNoteMarkdownInline[] }
  | { type: 'hr' };

/** Безопасный href: только http(s)/mailto, без пробелов, кавычек и угловых скобок. */
function mdSafeHref(raw: string): string | null {
  const href = raw.trim();
  if (!href || href.length > 2048) return null;
  if (/[\s<>"']/.test(href)) return null;
  if (!/^(https?:\/\/|mailto:)/i.test(href)) return null;
  return href;
}

/** Инлайн-разметка: текст, **жирный**, *курсив*, `код`, [ссылка](url), [[вики]]. HTML — текст. */
function parseInlineMarkdown(raw: string): CoachNoteMarkdownInline[] {
  const out: CoachNoteMarkdownInline[] = [];
  let buf = '';
  const flush = (): void => {
    if (buf) {
      out.push({ type: 'text', text: buf });
      buf = '';
    }
  };
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length && '\\`*_{}[]()#+-.!|>'.includes(raw[i + 1])) {
      buf += raw[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const end = raw.indexOf('`', i + 1);
      if (end > i + 1 && !raw.slice(i + 1, end).includes('\n')) {
        flush();
        out.push({ type: 'code', text: raw.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '*' && raw[i + 1] === '*') {
      const end = raw.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: 'bold', text: raw.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    if (ch === '_' && raw[i + 1] === '_') {
      const end = raw.indexOf('__', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: 'bold', text: raw.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    if (ch === '*' && raw[i + 1] !== '*') {
      const end = raw.indexOf('*', i + 1);
      if (end > i + 1 && !raw.slice(i + 1, end).includes('\n')) {
        flush();
        out.push({ type: 'italic', text: raw.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '_' && raw[i + 1] !== '_') {
      const prev = i === 0 ? '' : raw[i - 1];
      if (!/[A-Za-zА-Яа-яЁё0-9]/.test(prev)) {
        const end = raw.indexOf('_', i + 1);
        if (end > i + 1 && !raw.slice(i + 1, end).includes('\n')) {
          flush();
          out.push({ type: 'italic', text: raw.slice(i + 1, end) });
          i = end + 1;
          continue;
        }
      }
    }
    if (ch === '[' && raw[i + 1] === '[') {
      const end = raw.indexOf(']]', i + 2);
      if (end > i + 2) {
        const inner = raw
          .slice(i + 2, end)
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, COACH_NOTE_WIKI_LINK_MAX);
        if (inner && !/[\[\]\n]/.test(inner)) {
          flush();
          out.push({ type: 'wiki', title: inner, raw: `[[${inner}]]` });
          i = end + 2;
          continue;
        }
      }
    }
    if (ch === '[') {
      const close = raw.indexOf(']', i + 1);
      if (close > i && raw[close + 1] === '(') {
        const closeParen = raw.indexOf(')', close + 2);
        if (closeParen > close + 2) {
          const label = raw.slice(i + 1, close).trim();
          const href = mdSafeHref(raw.slice(close + 2, closeParen));
          if (label && href) {
            flush();
            out.push({ type: 'link', text: label, href });
            i = closeParen + 1;
            continue;
          }
        }
      }
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out;
}

/**
 * Терпимый разбор Markdown-подмножества в блоки для безопасного рендера React
 * (никакого innerHTML): заголовки, абзацы, списки/чек-листы (read-only),
 * цитаты, блоки кода ``` и `---`; ссылки — только безопасные http(s)/mailto.
 * Сырой HTML остаётся обычным текстом.
 */
export function parseNoteMarkdown(source: string | null | undefined): CoachNoteMarkdownBlock[] {
  const textValue = String(source ?? '').replace(/\r\n?/g, '\n');
  if (!textValue.trim()) return [];
  const lines = textValue.split('\n');
  const blocks: CoachNoteMarkdownBlock[] = [];
  const isBlank = (l: string): boolean => l.trim() === '';
  const isHr = (l: string): boolean => /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(l);
  const isHeading = (l: string): boolean => /^\s{0,3}#{1,6}\s+/.test(l);
  const isQuote = (l: string): boolean => /^\s{0,3}>\s?/.test(l);
  const listMatch = (l: string): RegExpExecArray | null => /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(l);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i += 1;
      continue;
    }
    if (/^\s{0,3}```/.test(line)) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s{0,3}```/.test(lines[i])) {
        body.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', text: body.join('\n') });
      continue;
    }
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      blocks.push({ type: 'heading', level: h[1].length, inlines: parseInlineMarkdown(h[2]) });
      i += 1;
      continue;
    }
    if (isHr(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }
    if (isQuote(line)) {
      const quote: string[] = [];
      while (i < lines.length && isQuote(lines[i])) {
        quote.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'quote', inlines: parseInlineMarkdown(quote.join('\n')) });
      continue;
    }
    const firstItem = listMatch(line);
    if (firstItem) {
      const ordered = /\d/.test(firstItem[2]);
      const items: Array<{ inlines: CoachNoteMarkdownInline[]; checked?: boolean }> = [];
      while (i < lines.length) {
        if (/^\s{0,3}```/.test(lines[i])) break;
        const m = listMatch(lines[i]);
        if (!m) break;
        if (/\d/.test(m[2]) !== ordered) break;
        let content = m[3];
        let checked: boolean | undefined;
        const task = /^\[([ xX])\]\s+(.*)$/.exec(content);
        if (task) {
          checked = task[1].toLowerCase() === 'x';
          content = task[2];
        }
        items.push({
          inlines: parseInlineMarkdown(content),
          ...(checked === undefined ? {} : { checked }),
        });
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length) {
      const l = lines[i];
      if (isBlank(l)) break;
      if (/^\s{0,3}```/.test(l) || isHeading(l) || isHr(l) || isQuote(l) || listMatch(l)) break;
      para.push(l);
      i += 1;
    }
    if (para.length > 0) {
      blocks.push({ type: 'paragraph', inlines: parseInlineMarkdown(para.join('\n')) });
    } else {
      // Страховка от зацикливания на неожиданной строке.
      i += 1;
    }
  }
  return blocks;
}

/* ------------------------------------------------------------------ */
/* Вики-ссылки [[Заголовок]] и обратные ссылки                        */
/* ------------------------------------------------------------------ */

/** Ключ заголовка для сравнения вики-ссылок: trim, схлопнутые пробелы, нижний регистр. */
export function normalizeNoteTitleKey(title: string | null | undefined): string {
  return String(title ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

type NoteWikiSource = string | Pick<CoachNote, 'body' | 'checklist' | 'tables'> | null | undefined;

/**
 * Достать уникальные вики-ссылки `[[Заголовок]]` из текста или заметки
 * (тело + пункты чек-листа + заголовки/ячейки таблиц). Заголовок чистится
 * (пробелы, длина ≤ `COACH_NOTE_WIKI_LINK_MAX`), дедуп без учёта регистра.
 */
export function extractNoteWikiLinks(source: NoteWikiSource): string[] {
  let raw = '';
  if (typeof source === 'string') {
    raw = source;
  } else if (source && typeof source === 'object') {
    const parts: string[] = [];
    if (typeof source.body === 'string') parts.push(source.body);
    if (Array.isArray(source.checklist)) {
      for (const item of source.checklist) {
        if (item && typeof item === 'object' && typeof item.text === 'string') parts.push(item.text);
      }
    }
    if (Array.isArray(source.tables)) {
      for (const table of source.tables) {
        if (!table || typeof table !== 'object') continue;
        if (Array.isArray(table.header)) {
          parts.push(table.header.filter((c): c is string => typeof c === 'string').join(' '));
        }
        if (Array.isArray(table.rows)) {
          for (const row of table.rows) {
            if (Array.isArray(row)) parts.push(row.filter((c): c is string => typeof c === 'string').join(' '));
          }
        }
      }
    }
    raw = parts.join('\n');
  }
  if (!raw) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /\[\[([^\[\]\n]{1,300})\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const title = m[1].replace(/\s+/g, ' ').trim().slice(0, COACH_NOTE_WIKI_LINK_MAX);
    if (!title) continue;
    const key = normalizeNoteTitleKey(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(title);
  }
  return out;
}

function notesItemsOfSource(source: CoachNotesStore | readonly CoachNote[] | null | undefined): readonly CoachNote[] {
  if (!source) return [];
  if (Array.isArray(source)) return source;
  const items = (source as CoachNotesStore).items;
  return Array.isArray(items) ? items : [];
}

/**
 * Найти живую открытую заметку по точному нормализованному заголовку
 * (регистр/пробелы не важны). Закрытые PIN и корзина по умолчанию не видны —
 * `opts.includeLocked` / `opts.includeDeleted` снимают фильтр (для движка/тестов).
 */
export function findNoteByTitle(
  store: CoachNotesStore | readonly CoachNote[] | null | undefined,
  title: string | null | undefined,
  opts: { includeLocked?: boolean; includeDeleted?: boolean } = {},
): CoachNote | null {
  const key = normalizeNoteTitleKey(title);
  if (!key) return null;
  const matches = notesItemsOfSource(store).filter(
    (n) =>
      (opts.includeDeleted || !isCoachNoteDeleted(n)) &&
      (opts.includeLocked || n.locked !== true) &&
      normalizeNoteTitleKey(n.title) === key,
  );
  if (matches.length === 0) return null;
  return sortCoachNotes(matches, 'updated')[0] ?? null;
}

/**
 * Обратные ссылки: живые открытые заметки, в теле/чек-листе/таблицах которых
 * есть `[[Заголовок]]`, совпадающий с заголовком цели (нормализованно).
 * Сама цель и заблокированные/удалённые источники исключены; цель под PIN
 * не отдаёт свой список. Сортировка — по свежести правки.
 */
export function collectNoteBacklinks(
  store: CoachNotesStore | readonly CoachNote[] | null | undefined,
  target: CoachNote | string | null | undefined,
  opts: { includeDeleted?: boolean; sort?: CoachNoteSort } = {},
): CoachNote[] {
  if (!target) return [];
  if (typeof target === 'object' && target.locked === true) return [];
  const targetKey = normalizeNoteTitleKey(typeof target === 'string' ? target : target.title);
  if (!targetKey) return [];
  const targetId = typeof target === 'object' ? target.id : null;
  const matches = notesItemsOfSource(store).filter((n) => {
    if (n.locked === true) return false;
    if (!opts.includeDeleted && isCoachNoteDeleted(n)) return false;
    if (targetId && n.id === targetId) return false;
    // Заметка со своим же заголовком — это само-ссылка, а не обратная ссылка.
    if (normalizeNoteTitleKey(n.title) === targetKey) return false;
    return extractNoteWikiLinks(n).some((t) => normalizeNoteTitleKey(t) === targetKey);
  });
  return sortCoachNotes(matches, opts.sort ?? 'updated');
}

/* ------------------------------------------------------------------ */
/* История версий заметок (отдельный ключ he_coach_notes_history_v1)    */
/* ------------------------------------------------------------------ */

export interface CoachNoteHistoryEntry {
  id: string;
  savedAt: string;
  title: string;
  body: string;
  checklist: CoachNoteChecklistItem[];
  tables?: CoachNoteTable[];
  tags?: string[];
  dueAt: string | null;
  remindTime: string | null;
  remindTimes?: string[];
  repeat?: CoachNoteRepeat;
  priority: CoachNotePriority;
  pinned: boolean;
  folderId: string | null;
  athleteId: string | null;
  week: string | null;
}

export interface CoachNoteHistoryRecord {
  noteId: string;
  versions: CoachNoteHistoryEntry[];
}

export interface CoachNoteHistoryStore {
  version: 1;
  items: CoachNoteHistoryRecord[];
}

export function emptyCoachNoteHistory(): CoachNoteHistoryStore {
  return { version: 1, items: [] };
}

function normalizeHistoryEntry(raw: unknown, fallbackIndex = 0): CoachNoteHistoryEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<CoachNoteHistoryEntry> & Record<string, unknown>;
  const savedAt = text(r.savedAt, 40);
  if (!savedAt || Number.isNaN(Date.parse(savedAt))) return null;
  const title = text(r.title, COACH_NOTE_TITLE_MAX);
  const body = text(r.body, COACH_NOTE_BODY_MAX);
  const checklist = normalizeChecklist(r.checklist);
  const tables = normalizeNoteTables(r.tables);
  const tags = normalizeNoteTags(r.tags);
  if (!title && !body && checklist.length === 0 && tables.length === 0) return null;
  const dueAt = parseDueAt(r.dueAt);
  const reminders = dueAt
    ? normalizeNoteRemindTimes([...(Array.isArray(r.remindTimes) ? (r.remindTimes as unknown[]) : []), r.remindTime])
    : [];
  const repeat = dueAt ? normalizeNoteRepeat(r.repeat) : null;
  let id = text(r.id, 80);
  if (!id) {
    const stamp = savedAt.replace(/[^0-9]/g, '').slice(0, 14) || String(fallbackIndex + 1);
    id = `h_${stamp}_${fallbackIndex + 1}`;
  }
  return {
    id,
    savedAt,
    title,
    body,
    checklist,
    ...(tables.length ? { tables } : {}),
    ...(tags.length ? { tags } : {}),
    dueAt,
    remindTime: reminders[0] ?? null,
    ...(reminders.length > 1 ? { remindTimes: reminders } : {}),
    ...(repeat ? { repeat } : {}),
    priority: parsePriority(r.priority),
    pinned: r.pinned === true,
    folderId: normalizeNoteFolderId(r.folderId),
    athleteId: text(r.athleteId, 80) || null,
    week: weekDay(r.week),
  };
}

function normalizeHistoryRecord(raw: unknown): CoachNoteHistoryRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<CoachNoteHistoryRecord> & Record<string, unknown>;
  const noteId = text(r.noteId, 80);
  if (!noteId) return null;
  const rawVersions = Array.isArray(r.versions) ? r.versions : [];
  const versions: CoachNoteHistoryEntry[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < rawVersions.length; i++) {
    const entry = normalizeHistoryEntry(rawVersions[i], i);
    if (!entry || seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    versions.push(entry);
    if (versions.length >= COACH_NOTE_HISTORY_MAX_VERSIONS) break;
  }
  if (versions.length === 0) return null;
  versions.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return { noteId, versions: versions.slice(0, COACH_NOTE_HISTORY_MAX_VERSIONS) };
}

function normalizeHistoryStore(raw: unknown): CoachNoteHistoryStore {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyCoachNoteHistory();
  const obj = raw as Partial<CoachNoteHistoryStore> & Record<string, unknown>;
  if (obj.version !== 1 || !Array.isArray(obj.items)) return emptyCoachNoteHistory();
  const items: CoachNoteHistoryRecord[] = [];
  const seenNotes = new Set<string>();
  for (const row of obj.items) {
    const rec = normalizeHistoryRecord(row);
    if (!rec || seenNotes.has(rec.noteId)) continue;
    seenNotes.add(rec.noteId);
    items.push(rec);
    if (items.length >= COACH_NOTE_HISTORY_MAX_NOTES) break;
  }
  return { version: 1, items };
}

export function serializeNoteHistory(store: CoachNoteHistoryStore): string {
  return JSON.stringify({ version: 1, items: store.items });
}

export function parseNoteHistory(raw: string | null | undefined): CoachNoteHistoryStore {
  if (!raw) return emptyCoachNoteHistory();
  try {
    return normalizeHistoryStore(JSON.parse(raw) as unknown);
  } catch {
    return emptyCoachNoteHistory();
  }
}

type NoteHistoryStorage = {
  getItem?: (k: string) => string | null;
  setItem?: (k: string, v: string) => void;
  removeItem?: (k: string) => void;
};

function isHistoryStorage(x: unknown): x is NoteHistoryStorage {
  if (!x || typeof x !== 'object') return false;
  const rec = x as Record<string, unknown>;
  return typeof rec.getItem === 'function' || typeof rec.setItem === 'function';
}

/** Запись истории с проверкой обратного чтения (как у реестра папок). */
export function writeNoteHistoryChecked(
  storage: { getItem?: (k: string) => string | null; setItem?: (k: string, v: string) => void } | null | undefined,
  store: CoachNoteHistoryStore,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const payload = serializeNoteHistory(normalizeHistoryStore(store));
  try {
    storage.setItem(COACH_NOTES_HISTORY_KEY, payload);
    if (typeof storage.getItem === 'function' && storage.getItem(COACH_NOTES_HISTORY_KEY) !== payload) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Прочитать историю версий. Если передан `notes` (стор или список), записи
 * удалённых/заблокированных заметок скрываются (не отдаются наружу).
 */
export function readNoteHistory(
  storage: { getItem?: (k: string) => string | null } | null | undefined,
  notes?: CoachNotesStore | readonly CoachNote[] | null,
): CoachNoteHistoryStore {
  if (!storage || typeof storage.getItem !== 'function') return emptyCoachNoteHistory();
  let parsed: CoachNoteHistoryStore;
  try {
    parsed = parseNoteHistory(storage.getItem(COACH_NOTES_HISTORY_KEY));
  } catch {
    return emptyCoachNoteHistory();
  }
  if (!notes) return parsed;
  const list = notesItemsOfSource(notes);
  const byId = new Map(list.map((n) => [n.id, n]));
  const visible = parsed.items.filter((rec) => {
    const note = byId.get(rec.noteId);
    return !!note && !isCoachNoteDeleted(note) && note.locked !== true;
  });
  return visible.length === parsed.items.length ? parsed : { version: 1, items: visible };
}

function removeHistoryRecord(history: CoachNoteHistoryStore, noteId: string): CoachNoteHistoryStore {
  const base = normalizeHistoryStore(history);
  const items = base.items.filter((r) => r.noteId !== noteId);
  return items.length === base.items.length ? base : { version: 1, items };
}

function buildHistoryEntry(note: CoachNote, savedAt: string, existing: CoachNoteHistoryEntry[]): CoachNoteHistoryEntry {
  const dueAt = parseDueAt(note.dueAt);
  const reminders = dueAt ? coachNoteReminders(note) : [];
  const repeat = dueAt ? normalizeNoteRepeat(note.repeat) : null;
  const tables = normalizeNoteTables(note.tables);
  const tags = normalizeNoteTags(note.tags);
  const checklist = normalizeChecklist(note.checklist);
  let id = '';
  for (let k = existing.length + 1; k < existing.length + 50; k++) {
    const candidate = `h_${savedAt.replace(/[^0-9a-zA-Z]/g, '').slice(0, 18)}_${k}`;
    if (!existing.some((v) => v.id === candidate)) {
      id = candidate;
      break;
    }
  }
  if (!id) id = `h_${Date.now().toString(36)}_${existing.length + 1}`;
  return {
    id,
    savedAt,
    title: text(note.title, COACH_NOTE_TITLE_MAX),
    body: text(note.body, COACH_NOTE_BODY_MAX),
    checklist,
    ...(tables.length ? { tables } : {}),
    ...(tags.length ? { tags } : {}),
    dueAt,
    remindTime: reminders[0] ?? null,
    ...(reminders.length > 1 ? { remindTimes: reminders } : {}),
    ...(repeat ? { repeat } : {}),
    priority: parsePriority(note.priority),
    pinned: note.pinned === true,
    folderId: normalizeNoteFolderId(note.folderId),
    athleteId: text(note.athleteId, 80) || null,
    week: weekDay(note.week),
  };
}

/**
 * Добавить снимок заметки в историю (новые версии первыми, до 10 на заметку,
 * до 100 заметок). Заблокированная/удалённая заметка историю ОЧИЩАЕТ и
 * снимок не создаёт (приватность). Заметка без текста/чек-листа/таблиц
 * снимков не плодит (в истории хранится только восстанавливаемое содержимое;
 * вложения остаются текущими при восстановлении).
 */
export function pushNoteHistory(
  history: CoachNoteHistoryStore | NoteHistoryStorage,
  note: CoachNote | null | undefined,
  opts: { now?: string } = {},
): CoachNoteHistoryStore {
  const storage = isHistoryStorage(history) ? history : null;
  const base = normalizeHistoryStore(storage ? readNoteHistory(storage) : (history as CoachNoteHistoryStore));
  const finish = (next: CoachNoteHistoryStore): CoachNoteHistoryStore => {
    if (storage) writeNoteHistoryChecked(storage, next);
    return next;
  };
  if (!note || typeof note !== 'object' || typeof note.id !== 'string' || !note.id.trim()) return base;
  if (note.locked === true || isCoachNoteDeleted(note)) {
    return finish(removeHistoryRecord(base, note.id));
  }
  const savedAt = opts.now ?? nowIso();
  const record = base.items.find((r) => r.noteId === note.id);
  const existing = record?.versions ?? [];
  const entry = buildHistoryEntry(note, savedAt, existing);
  if (!entry.title && !entry.body && entry.checklist.length === 0 && !entry.tables?.length) return base;
  const versions = [entry, ...existing].slice(0, COACH_NOTE_HISTORY_MAX_VERSIONS);
  const items = [{ noteId: note.id, versions }, ...base.items.filter((r) => r.noteId !== note.id)].slice(
    0,
    COACH_NOTE_HISTORY_MAX_NOTES,
  );
  return finish({ version: 1, items });
}

/**
 * Очистить историю: для одной заметки или всю. Принимает стор истории (чистая
 * операция) либо хранилище localStorage (тогда сразу пишет/удаляет ключ).
 */
export function clearNoteHistory(
  target: CoachNoteHistoryStore | NoteHistoryStorage | null | undefined,
  noteId?: string | null,
): CoachNoteHistoryStore {
  const clearPure = (history: CoachNoteHistoryStore): CoachNoteHistoryStore => {
    const base = normalizeHistoryStore(history);
    if (noteId && typeof noteId === 'string' && noteId.trim()) return removeHistoryRecord(base, noteId.trim());
    return emptyCoachNoteHistory();
  };
  if (isHistoryStorage(target)) {
    const current = readNoteHistory(target);
    const next = clearPure(current);
    if (noteId && typeof noteId === 'string' && noteId.trim()) {
      writeNoteHistoryChecked(target, next);
    } else if (typeof target.removeItem === 'function') {
      try {
        target.removeItem(COACH_NOTES_HISTORY_KEY);
      } catch {
        writeNoteHistoryChecked(target, emptyCoachNoteHistory());
      }
    } else {
      writeNoteHistoryChecked(target, emptyCoachNoteHistory());
    }
    return next;
  }
  return clearPure(target && typeof target === 'object' ? (target as CoachNoteHistoryStore) : emptyCoachNoteHistory());
}

/**
 * Восстановить версию заметки из истории: текст, чек-лист, таблицы, теги,
 * срок/напоминания/повтор, приоритет, закрепление, папка/атлет/неделя.
 * Вложения, PIN-замок и id заметки не меняются. Заблокированная, удалённая
 * или отсутствующая заметка и отсутствующая версия → тот же стор (no-op).
 */
export function restoreNoteFromHistory(
  store: CoachNotesStore,
  history: CoachNoteHistoryStore,
  noteId: string,
  versionId: string,
  opts: { now?: string } = {},
): CoachNotesStore {
  const base = normalizeHistoryStore(history);
  const record = base.items.find((r) => r.noteId === noteId);
  const version = record?.versions.find((v) => v.id === versionId);
  if (!version) return store;
  const note = store.items.find((n) => n.id === noteId);
  if (!note || isCoachNoteDeleted(note) || note.locked === true) return store;
  const next = updateCoachNote(
    store,
    noteId,
    {
      title: version.title,
      body: version.body,
      checklist: version.checklist,
      tables: version.tables ?? [],
      tags: version.tags ?? [],
      dueAt: version.dueAt,
      remindTime: version.remindTime,
      remindTimes: version.remindTimes ?? (version.remindTime ? [version.remindTime] : []),
      repeat: version.repeat ?? null,
      priority: version.priority,
      pinned: version.pinned,
      folderId: version.folderId,
      athleteId: version.athleteId,
      week: version.week,
    },
    opts,
  );
  return next;
}
