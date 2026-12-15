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
import { isIsoDate } from '../../core/local-date';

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

export interface CoachNoteChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export type CoachNoteAttachmentKind = 'photo' | 'audio';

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
}

/** Порядок сортировки заметок внутри групп закреплённых/обычных. */
export type CoachNoteSort = 'updated' | 'created' | 'title';

/** Важность заметки: `high` выше `normal` выше `low` — влияет на сортировку. */
export type CoachNotePriority = 'low' | 'normal' | 'high';

export interface CoachNotesStore {
  version: 1;
  items: CoachNote[];
}

export const COACH_NOTES_HINT =
  'Заметки — это контекст, а не дневник: они не влияют на расчёты планов и не попадают в отчёты автоматически.';

export function emptyCoachNotes(): CoachNotesStore {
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
    if (seen.has(id)) id = `c_${i + 1}_${out.length + 1}`;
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

/**
 * Терпимый парсер вложений: id обязателен, mime — только image/* или audio/*,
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
      a.kind === 'photo' || a.kind === 'audio'
        ? a.kind
        : mime.startsWith('image/')
          ? 'photo'
          : mime.startsWith('audio/')
            ? 'audio'
            : null;
    if (!kind || !/^(image|audio)\/[a-z0-9.+-]+$/i.test(mime)) continue;
    if (kind === 'photo' && !mime.startsWith('image/')) continue;
    if (kind === 'audio' && !mime.startsWith('audio/')) continue;
    const sizeRaw = Number(a.size);
    const size = Number.isFinite(sizeRaw) && sizeRaw > 0 ? Math.round(sizeRaw) : 0;
    if (size > COACH_NOTE_ATTACHMENT_BYTES_MAX) continue;
    let id = text(a.id, COACH_NOTE_ATTACHMENT_ID_MAX) || `a_${i + 1}`;
    if (seen.has(id)) id = `a_${i + 1}_${out.length + 1}`;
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
  const priority = parsePriority(n.priority);
  const deletedAt = typeof n.deletedAt === 'string' ? text(n.deletedAt, 40) : '';
  if (!id || (!title && !body && checklist.length === 0 && attachments.length === 0)) return null;
  const createdAt = text(n.createdAt, 40) || nowIso();
  return {
    id,
    title,
    body,
    athleteId: text(n.athleteId, 80) || null,
    week: weekDay(n.week),
    pinned: n.pinned === true,
    dueAt,
    priority,
    createdAt,
    updatedAt: text(n.updatedAt, 40) || createdAt,
    checklist,
    attachments,
    // старые сохранения без тегов/корзины читаются как раньше — поля не появляются
    ...(tags.length ? { tags } : {}),
    ...(deletedAt ? { deletedAt } : {}),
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

export type CoachNoteError = 'limit' | 'empty' | null;

export interface AddCoachNoteResult {
  store: CoachNotesStore;
  note: CoachNote | null;
  error: CoachNoteError;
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
    /** Важность: `low`/`normal`/`high` (по умолчанию `normal`). */
    priority?: CoachNotePriority;
    checklist?: CoachNoteChecklistItem[];
    attachments?: CoachNoteAttachment[];
    /** Теги заметки (без `#`; лимиты и дедуп — в `normalizeNoteTags`). */
    tags?: string[];
  },
  opts: { id?: string; now?: string } = {},
): AddCoachNoteResult {
  const title = text(input.title, COACH_NOTE_TITLE_MAX);
  const body = text(input.body, COACH_NOTE_BODY_MAX);
  const checklist = normalizeChecklist(input.checklist);
  const attachments = normalizeAttachments(input.attachments);
  const tags = normalizeNoteTags(input.tags);
  if (!title && !body && checklist.length === 0 && attachments.length === 0) {
    return { store, note: null, error: 'empty' };
  }
  // лимит считает только живые заметки: корзина не мешает добавить новую
  if (countLiveCoachNotes(store) >= COACH_NOTES_MAX) return { store, note: null, error: 'limit' };
  const now = opts.now ?? nowIso();
  const stamp = now.replace(/[^0-9]/g, '').slice(0, 14);
  let id = opts.id ?? `n_${stamp}_${store.items.length + 1}`;
  if (!opts.id) {
    // После удаления длина стора уменьшается, и тот же timestamp дал бы id,
    // который уже занят: чтение выбросило бы заметку как дубль.
    for (let k = 2; store.items.some((x) => x.id === id); k++) {
      id = `n_${stamp}_${store.items.length + k}`;
    }
  }
  const note: CoachNote = {
    id,
    title,
    body,
    athleteId: text(input.athleteId, 80) || null,
    week: weekDay(input.week),
    pinned: input.pinned === true,
    dueAt: parseDueAt(input.dueAt),
    priority: parsePriority(input.priority),
    createdAt: now,
    updatedAt: now,
    checklist,
    attachments,
    ...(tags.length ? { tags } : {}),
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
    /** Приоритет: `low`/`normal`/`high` (`undefined` — не менять). */
    priority?: CoachNotePriority;
    checklist?: CoachNoteChecklistItem[];
    attachments?: CoachNoteAttachment[];
    tags?: string[];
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
  // пустая заметка — мусор, не сохраняем (но вложение без текста — валидная заметка)
  if (!title && !body && checklist.length === 0 && attachments.length === 0) return store;
  const items = [...store.items];
  items[idx] = {
    ...prev,
    title,
    body,
    athleteId: patch.athleteId === undefined ? prev.athleteId : text(patch.athleteId, 80) || null,
    week: patch.week === undefined ? prev.week : weekDay(patch.week),
    pinned: patch.pinned === undefined ? prev.pinned : patch.pinned === true,
    dueAt: patch.dueAt === undefined ? prev.dueAt : parseDueAt(patch.dueAt),
    priority: patch.priority === undefined ? prev.priority : parsePriority(patch.priority),
    checklist,
    attachments,
    tags,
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
  return store.items.find((n) => n.athleteId === athleteId && n.week === day && !isCoachNoteDeleted(n)) ?? null;
}

export function toggleCoachNotePin(store: CoachNotesStore, id: string): CoachNotesStore {
  const idx = store.items.findIndex((n) => n.id === id);
  if (idx < 0) return store;
  const items = [...store.items];
  items[idx] = { ...items[idx], pinned: !items[idx].pinned, updatedAt: nowIso() };
  return { version: 1, items };
}

/**
 * Закреплённые всегда сверху; внутри — по сроку (возрастание, без срока — в конец),
 * по приоритету (`high` первым, `low` последним), затем по выбранному порядку:
 * `updated` (по умолчанию) — свежие правки первыми, `created` — свежие созданные,
 * `title` — по алфавиту (русская локаль).
 */
export function sortCoachNotes(items: CoachNote[], sortBy: CoachNoteSort = 'updated'): CoachNote[] {
  const compare: (a: CoachNote, b: CoachNote) => number =
    sortBy === 'title'
      ? (a, b) => (a.title || a.body).localeCompare(b.title || b.body, 'ru')
      : sortBy === 'created'
        ? (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')
        : (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '');
  // `high` выше `normal`, `low` последним.
  const priorityRank = (p: CoachNotePriority): number => (p === 'high' ? 0 : p === 'low' ? 2 : 1);
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    // Срок: `YYYY-MM-DD` — лексикографически = хронологически, возрастание;
    // без срока — в конец.
    if (a.dueAt && b.dueAt) {
      const byDue = a.dueAt.localeCompare(b.dueAt);
      if (byDue !== 0) return byDue;
    } else if (a.dueAt && !b.dueAt) return -1;
    else if (!a.dueAt && b.dueAt) return 1;
    if (a.priority !== b.priority) return priorityRank(a.priority) - priorityRank(b.priority);
    return compare(a, b);
  });
}

/**
 * Поиск и фильтр. Пустой запрос = все; регистронезависимо по заголовку, тексту,
 * пунктам чек-листа и тегам. По умолчанию корзина в выдачу не попадает:
 * `deleted: true` — только корзина, `includeDeleted: true` — и живые, и корзина.
 * `athleteId: 'none'` — только общие заметки, `tag` — регистронезависимо.
 */
export function filterCoachNotes(
  store: CoachNotesStore,
  opts: {
    query?: string;
    athleteId?: string | null;
    tag?: string | null;
    deleted?: boolean;
    includeDeleted?: boolean;
    sort?: CoachNoteSort;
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
  if (tagKey) items = items.filter((n) => noteTags(n).some((t) => t.toLowerCase() === tagKey));
  if (q) {
    const hay = (n: CoachNote): string => {
      const checkText = normalizeChecklist(n.checklist)
        .map((c) => c.text)
        .join(' ');
      return `${n.title} ${n.body} ${checkText} ${noteTags(n).join(' ')}`.toLowerCase();
    };
    items = items.filter((n) => hay(n).includes(q));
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
 * (через `parsePriority`/`parseDueAt`), `tags` (через `normalizeNoteTags`, без поля,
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
  const note: CoachNote = {
    id: dupId,
    title: text(n.title, COACH_NOTE_TITLE_MAX),
    body: text(n.body, COACH_NOTE_BODY_MAX),
    athleteId: text(n.athleteId, 80) || null,
    week: n.week ?? null,
    pinned: false,
    dueAt: parseDueAt(n.dueAt),
    priority: parsePriority(n.priority),
    createdAt: now,
    updatedAt: now,
    checklist: normalizeChecklist(n.checklist),
    attachments,
    ...(tags.length ? { tags } : {}),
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
