/**
 * ProfileNotesTab — заметки профиля (общие и по атлетам).
 *
 * Зачем отдельная вкладка: «колено не грузить», «пересдать ферритин», «клиент
 * боится приседа» — это контекст, который нельзя держать в дневниках замеров.
 * Заметки закрепляются (памятка на виду), ищутся по заголовку и тексту и могут
 * быть привязаны к атлету из режима тренера.
 *
 * Вложения (2026-11): к заметке можно приложить фото и аудио, записать голос,
 * надиктовать текст (речь → текст) и озвучить заметку (текст → речь).
 * Байты живут в IndexedDB (`note-media-store`), в localStorage — только
 * метаданные: иначе один снимок в base64 выжег бы квоту всех заметок.
 * Там же байты шифруются AES-GCM ключом устройства, а забрать файл наружу
 * можно кнопкой «Сохранить/Поделиться» (Documents + системный шаринг).
 *
 * Как выбирается голосовой движок (`note-speech`): сначала нативный мост APK
 * (системные SpeechRecognizer/TextToSpeech), затем web-API, иначе — честное
 * «недоступно» без кнопок-пустышек.
 *
 * Честно:
 *  • заметки не влияют на расчёты планов и не уходят в отчёты — это блокнот,
 *    а не медицинский документ;
 *  • микрофон работает только при разрешении RECORD_AUDIO (оно в манифесте,
 *    спрашивает сам Capacitor). Если система всё же отказала, UI прямо говорит
 *    «здесь недоступно» и предлагает рабочий путь: записать диктофоном и
 *    приложить файл;
 *  • расшифровка приложенного аудио не выдумывается: «голос в текст» работает
 *    только вживую во время диктовки;
 *  • файлы входят в резервную копию, пока влезают в её лимит; если нет — копия
 *    прямо говорит «вложения не вошли», а не делает вид, что их не было.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NativeIcon } from '../../native/NativeIcons';
import { colors, withAlpha } from './ui';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { pickPhoto } from '../../../core/native-bridge';
import { readCoachState } from '../../../engines/coach/coach-mode.engine';
import {
  COACH_NOTE_ATTACHMENT_BYTES_MAX,
  COACH_NOTE_ATTACHMENTS_MAX,
  COACH_NOTE_BODY_MAX,
  COACH_NOTE_CHECKLIST_MAX,
  COACH_NOTE_CHECKLIST_TEXT_MAX,
  COACH_NOTE_FOLDER_COLORS,
  COACH_NOTE_FOLDER_NAME_MAX,
  COACH_NOTE_FOLDERS_MAX,
  COACH_NOTE_PIN_LENGTH,
  COACH_NOTE_REMINDERS_MAX,
  COACH_NOTE_SMART_QUERY_MAX,
  COACH_NOTE_TABLE_CELL_MAX,
  COACH_NOTE_TABLE_COLS_MAX,
  COACH_NOTE_TABLE_ROWS_MAX,
  COACH_NOTE_TABLES_MAX,
  COACH_NOTE_TAG_MAX,
  COACH_NOTE_TAGS_MAX,
  COACH_NOTE_TITLE_MAX,
  COACH_NOTES_DAMAGED_KEY,
  COACH_NOTES_MAX,
  addCoachNote,
  addCoachNoteFolder,
  buildNotesExportJson,
  buildNotesMarkdown,
  clearCoachNoteFolder,
  clearNoteHistory,
  coachNoteReminders,
  CoachNotePriority,
  collectCoachNoteFolders,
  collectCoachNoteTags,
  countLiveCoachNotes,
  createCoachNoteLock,
  disableCoachNoteLock,
  duplicateCoachNote,
  emptyCoachNoteFolders,
  extractNoteWikiLinks,
  filterCoachNotes,
  findNoteByTitle,
  hasCoachNotePin,
  isCoachNoteDeleted,
  mergeCoachNotesImport,
  moveCoachNote,
  nextCoachNoteId,
  nextCoachNoteOrder,
  normalizeNoteFolderSmart,
  normalizeNotePin,
  normalizeNoteRemindTimes,
  normalizeNoteTables,
  normalizeNoteTitleKey,
  normalizeRemindTime,
  noteAttachmentIds,
  noteAttachments,
  noteChecklistProgress,
  noteNextOccurrenceDate,
  noteOccurrenceDates,
  noteTags,
  parseCoachNotes,
  parseNoteMarkdown,
  parseNotesImport,
  purgeCoachNote,
  purgeCoachTrash,
  pushNoteHistory,
  readCoachNoteFolders,
  readCoachNoteLockSettings,
  readCoachNotesResult,
  readNoteHistory,
  rebaseCoachNotes,
  removeCoachNoteFolder,
  restoreCoachNote,
  restoreCoachNotes,
  restoreNoteFromHistory,
  sortCoachNotes,
  toggleCoachNotePin,
  toggleNoteChecklistItem,
  trashCoachNote,
  trashCoachNotes,
  unlockAllCoachNotes,
  updateCoachNote,
  updateCoachNoteFolder,
  verifyCoachNotePin,
  writeCoachNoteFoldersChecked,
  writeCoachNoteLockSettings,
  writeCoachNotesChecked,
  writeNoteHistoryChecked,
  type CoachNote,
  type CoachNoteAttachment,
  type CoachNoteAttachmentKind,
  type CoachNoteChecklistItem,
  type CoachNoteFolder,
  type CoachNoteFolderSmart,
  type CoachNoteFolderStore,
  type CoachNoteHistoryStore,
  type CoachNoteLockSettings,
  type CoachNoteMarkdownInline,
  type CoachNoteRepeat,
  type CoachNotesStore,
  type CoachNoteSort,
  type CoachNoteTable,
} from '../../../engines/coach/coach-notes.engine';
import {
  NOTE_AUDIO_MAX_MS,
  NOTE_PDF_MIME,
  attachmentSummary,
  attachmentsBytes,
  compressPhotoDataUrl,
  dataUrlMime,
  dataUrlToBytes,
  ensurePersistentStorage,
  extensionForMime,
  formatBytes,
  formatDuration,
  hasRoomForBytes,
  isSupportedNoteAttachment,
  isVoiceRecordingSupported,
  probeAudioDurationMs,
  recordingMime,
} from '../../../engines/note-media.engine';
import {
  openMicrophoneSettings,
  speakTextBest,
  speechSupport,
  speechSupportSync,
  startDictation,
  stopAllSpeech,
  stopSpeakingBest,
} from '../../../engines/note-speech';
import {
  cleanupNoteMedia,
  deleteAllNoteMedia,
  deleteNoteMedia,
  deleteNoteMediaForNote,
  getNoteMedia,
  noteMediaPayload,
  noteMediaTotalBytes,
  saveNoteMediaMany,
  type NoteMediaRecord,
} from '../../../engines/note-media-store';
import { copyOrShareText, saveBlobApk, saveTextFileApk } from '../../../core/apk-share';
import { isDesktopApp } from '../../../core/app-platform';
import { desktopOpenExternal } from '../../../core/desktop-bridge';
import {
  clearNotifySnooze,
  emptyFeatureNotifyPrefs,
  isMasterNotificationsEnabled,
  loadFeatureNotifyPrefs,
  noteEffectiveReminderHm,
  noteSnoozeKey,
  queueDueNotificationSync,
  quietShiftNoResurrect,
  readNotifySnooze,
  readNotifySnoozeRaw,
  setNotifySnooze,
  shiftTimeOutOfQuietHours,
} from '../../../core/notifications';
import { toastStore } from '../../../core/toast';
import { formatProfileDate, pick, shareOutcomeText, tr, useLocale, type Locale } from './profile-i18n';
import { getLocale } from '../../../data/interactions-labels';

const AMBER = '#f59e0b';

/** Безопасные цвета папок из палитры движка — для бейджей и точек в UI. */
const FOLDER_COLOR_HEX: Record<string, string> = {
  gray: '#94a3b8',
  red: '#f87171',
  orange: '#fb923c',
  yellow: '#facc15',
  green: '#4ade80',
  teal: '#2dd4bf',
  blue: '#60a5fa',
  purple: '#a78bfa',
  pink: '#f472b6',
};

const folderColorHex = (color?: string | null): string | null => {
  if (!color) return null;
  const raw = color.trim().toLowerCase();
  if (FOLDER_COLOR_HEX[raw]) return FOLDER_COLOR_HEX[raw];
  const long = /^#([0-9a-f]{6})$/.exec(raw);
  if (long) return raw;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(raw);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return null;
};

const FOLDER_ERROR_TEXT: Record<string, string> = {
  name: 'Введите название папки.',
  duplicate: 'Папка с таким названием уже есть.',
  limit: `Лимит ${COACH_NOTE_FOLDERS_MAX} папок — удалите ненужную, чтобы создать новую.`,
  not_found: 'Папка не найдена — возможно, её уже удалили.',
};

const FOLDER_ERROR_TEXT_EN: Record<string, string> = {
  name: 'Enter a folder name.',
  duplicate: 'A folder with this name already exists.',
  limit: `Limit of ${COACH_NOTE_FOLDERS_MAX} folders — delete an unneeded one to create a new one.`,
  not_found: 'Folder not found — it may have already been deleted.',
};

/**
 * Сколько ждём подтверждения «микрофон запущен». Нативное разрешение может
 * висеть (диалог не показался, мост не ответил) — без предела кнопка навсегда
 * оставалась бы «запускается» и не давала нажать себя снова.
 */
const DICTATION_START_TIMEOUT_MS = 30_000;

/**
 * Отказы, которые лечатся не повтором, а разрешением в настройках Android.
 * Для них показываем кнопку «Настройки микрофона» — иначе человек читает
 * «попробуйте снова» и упирается в то же самое.
 */
const MIC_PERMISSION_CODES = new Set([
  'no-permission',
  'permission-blocked',
  'permission-timeout',
  'permission-request-failed',
  'no-activity',
]);

const ls = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

/**
 * Файлы, на которые ссылается резервная копия повреждённого стора. Их нельзя
 * считать сиротами: иначе «копию можно спасти» означало бы текст без вложений.
 */
const damagedBackupAttachmentIds = (): string[] => {
  try {
    const raw = ls()?.getItem(COACH_NOTES_DAMAGED_KEY);
    if (!raw) return [];
    return parseCoachNotes(raw).items.flatMap((n) => noteAttachmentIds(n));
  } catch {
    return [];
  }
};

/** Вложение в редакторе: метаданные + предпросмотр и «ещё не сохранено». */
interface DraftAttachment extends CoachNoteAttachment {
  /** dataUrl фото или blob:-URL аудио — только для предпросмотра. */
  previewUrl: string;
  /** Новый файл: в IndexedDB его ещё нет (пишем при сохранении заметки). */
  pending?: boolean;
  /** Аудио: байты до сохранения. */
  blob?: Blob;
  /** Фото: байты сжатого JPEG до сохранения (не base64-строка). */
  bytes?: ArrayBuffer;
}

interface EditorState {
  id: string | null;
  title: string;
  body: string;
  athleteId: string;
  /** Папка заметки: id из реестра либо '' — без папки. */
  folderId: string;
  pinned: boolean;
  /** Срок (`YYYY-MM-DD`), либо null — заметка без дедлайна. */
  dueAt: string | null;
  /**
   * Времена напоминаний `HH:MM` (0–3 слота; пустая строка — добавленный, но
   * ещё не заполненный слот). Только при заданном сроке; первое время после
   * сохранения становится основным `remindTime`.
   */
  remindTimes: string[];
  /** Повтор заметки (только при заданном сроке). */
  repeat: CoachNoteRepeat | null;
  /** Приоритет заметки — для сортировки и отображения. */
  priority: CoachNotePriority;
  /** createdAt заметки — только для уже существующих (показ в редакторе). */
  createdAt?: string;
  tagsText: string;
  checklist: CoachNoteChecklistItem[];
  attachments: DraftAttachment[];
  /** Таблицы-блоки черновика (ячейки редактируются до нормализации при сохранении). */
  tables: CoachNoteTable[];
  /** PIN-замок заметки (после сохранения список/поиск не показывают текст). */
  locked: boolean;
}

const EMPTY_EDITOR: EditorState = {
  id: null,
  title: '',
  body: '',
  athleteId: '',
  folderId: '',
  pinned: false,
  dueAt: null,
  remindTimes: [],
  repeat: null,
  priority: 'normal',
  tagsText: '',
  checklist: [],
  attachments: [],
  tables: [],
  locked: false,
};

/**
 * Снимок сохраняемых полей заметки на момент открытия редактора. `commitSave`
 * сравнивает с ним черновик и отдаёт в движок только локально изменённые поля:
 * чужие правки (другая вкладка/синк) — текст, закрепление и т.п. — не затираются.
 */
interface EditorBase {
  title: string;
  body: string;
  athleteId: string | null;
  folderId: string | null;
  pinned: boolean;
  dueAt: string | null;
  remindTime: string | null;
  remindTimes: string[];
  repeat: CoachNoteRepeat | null;
  priority: CoachNotePriority;
  checklist: CoachNoteChecklistItem[];
  attachments: CoachNoteAttachment[];
  tags: string[];
  tables: CoachNoteTable[];
  locked: boolean;
}

const cloneTables = (tables: CoachNoteTable[]): CoachNoteTable[] =>
  tables.map((t) => ({ id: t.id, header: [...t.header], rows: t.rows.map((r) => [...r]) }));

const editorBaseOf = (n: CoachNote): EditorBase => ({
  title: n.title,
  body: n.body,
  athleteId: n.athleteId ?? null,
  folderId: n.folderId ?? null,
  pinned: n.pinned === true,
  dueAt: n.dueAt ?? null,
  remindTime: n.remindTime ?? null,
  remindTimes: coachNoteReminders(n),
  repeat: n.repeat ?? null,
  priority: n.priority ?? 'normal',
  checklist: (n.checklist ?? []).map((c) => ({ ...c })),
  attachments: noteAttachments(n),
  tags: noteTags(n),
  tables: cloneTables(normalizeNoteTables(n.tables)),
  locked: n.locked === true,
});

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 48,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  padding: '10px 12px',
  fontSize: 16,
  color: 'var(--text, #f8fafc)',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  outline: 'none',
  boxSizing: 'border-box',
};

const cardStyle: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
  boxShadow: 'var(--ath-shadow-card)',
  padding: 14,
};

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
      ? 'var(--accent-contrast, #2a1a02)'
      : tone === 'danger'
        ? '#fca5a5'
        : 'var(--text-secondary, rgba(248,250,252,0.82))',
  background:
    tone === 'primary'
      ? 'var(--accent-gradient, linear-gradient(135deg, #f59e0b, #f97316))'
      : tone === 'danger'
        ? 'rgba(239,68,68,0.14)'
        : 'var(--surface-2, #181d26)',
});

const fmtDate = (iso: string, locale: Locale): string =>
  formatProfileDate(iso, locale, { day: '2-digit', month: '2-digit', year: '2-digit' });

/** Дата и локальное время версии истории (`ДД.ММ.ГГГГ ЧЧ:ММ`). */
const fmtDateTime = (iso: string, locale: Locale): string => {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return fmtDate(iso, locale);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${fmtDate(iso, locale)} ${hh}:${mm}`;
};

/** Подпись состава вложений в локали интерфейса: RU-путь — движковый, EN — локальный. */
const attachmentSummaryLocalized = (items: CoachNoteAttachment[], locale: Locale): string => {
  if (locale !== 'en') return attachmentSummary(items);
  const photos = items.filter((i) => i.kind === 'photo').length;
  const scans = items.filter((i) => i.kind === 'scan').length;
  const pdfs = items.filter((i) => i.kind === 'pdf').length;
  const audios = items.filter((i) => i.kind === 'audio');
  const parts: string[] = [];
  if (photos) parts.push(`${photos} photo${photos === 1 ? '' : 's'}`);
  if (scans) parts.push(`${scans} scan${scans === 1 ? '' : 's'}`);
  if (pdfs) parts.push(`${pdfs} PDF`);
  if (audios.length) {
    const total = audios.reduce(
      (sum, a) => sum + (Number.isFinite(a.durationMs) ? Math.max(0, a.durationMs ?? 0) : 0),
      0,
    );
    parts.push(total > 0 ? `${audios.length} audio ${formatDuration(total)}` : `${audios.length} audio`);
  }
  return parts.join(' · ');
};

/**
 * Локальный календарный день со сдвигом — для «Сегодня»/«На неделю».
 * `toISOString()` здесь нельзя: западнее UTC он отдал бы вчерашний день.
 */
const localDayISO = (offsetDays = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

/** Ближайшее локальное 09:00 (сегодня, если ещё не наступило, иначе завтра) — для «До утра». */
const nextMorningMs = (nowMs: number): number => {
  const now = new Date(nowMs);
  const morning = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  if (morning.getTime() <= now.getTime()) morning.setDate(morning.getDate() + 1);
  return morning.getTime();
};

/** Настройки уведомлений без риска исключения: тихие часы не теряются. */
const readNotifyPrefsSafe = (): ReturnType<typeof loadFeatureNotifyPrefs> => {
  try {
    return loadFeatureNotifyPrefs();
  } catch {
    return emptyFeatureNotifyPrefs();
  }
};

const noteDueDay = (dueAt: string | null | undefined): string => (typeof dueAt === 'string' ? dueAt.slice(0, 10) : '');

/** Эффективные времена напоминания заметки (`HH:MM`, отсортированы): свои → глобальное → 09:00. */
const noteEffectiveHmsOf = (
  note: Pick<CoachNote, 'dueAt' | 'remindTime' | 'remindTimes'>,
  noteTime?: string | null,
): string[] => {
  const globalTime = noteTime === undefined ? readNotifyPrefsSafe().noteTime : noteTime;
  const own = coachNoteReminders(note);
  const list = (own.length > 0 ? own : [null]).map((hm) => noteEffectiveReminderHm(hm, globalTime));
  return Array.from(new Set(list)).sort();
};

/** Эффективное время напоминания заметки (`HH:MM`, первое): своё → глобальное → 09:00. */
const noteEffectiveHmOf = (note: Pick<CoachNote, 'dueAt' | 'remindTime' | 'remindTimes'>): string =>
  noteEffectiveHmsOf(note)[0] ?? noteEffectiveReminderHm(null, readNotifyPrefsSafe().noteTime);

/**
 * Календарный день срока для показа/снуза: у повторяющейся заметки с якорем
 * в прошлом — ближайшее будущее срабатывание, у обычной — её срок как есть.
 */
const noteEffectiveDueDay = (note: Pick<CoachNote, 'dueAt' | 'repeat'>, today: string = localDayISO()): string => {
  const raw = noteDueDay(note.dueAt);
  if (!raw) return '';
  const next = noteNextOccurrenceDate({ dueAt: raw, repeat: note.repeat }, today);
  return next ?? raw;
};

const isNoteRecurring = (note: Pick<CoachNote, 'repeat'>): boolean =>
  note.repeat === 'daily' || note.repeat === 'weekly' || note.repeat === 'monthly';

/**
 * Ключи snooze заметки: time-keyed по каждому эффективному времени и
 * legacy-совместимый `note:<id>:<due>` (без времени).
 */
const noteSnoozeInfo = (
  note: Pick<CoachNote, 'id' | 'dueAt' | 'remindTime' | 'remindTimes' | 'repeat'>,
): { due: string; hm: string; hms: string[]; timeKey: string; timeKeys: string[]; legacyKey: string } | null => {
  const due = noteEffectiveDueDay(note);
  if (!due) return null;
  const hms = noteEffectiveHmsOf(note);
  const timeKeys = hms.map((hm) => noteSnoozeKey(note.id, due, hm));
  return {
    due,
    hm: hms[0] ?? noteEffectiveHmOf(note),
    hms,
    timeKey: timeKeys[0] ?? noteSnoozeKey(note.id, due),
    timeKeys,
    legacyKey: noteSnoozeKey(note.id, due),
  };
};

/** Есть ли у заметки активная запись snooze: time-keyed любого времени или старая legacy. */
const noteHasActiveSnooze = (
  note: Pick<CoachNote, 'id' | 'dueAt' | 'remindTime' | 'remindTimes' | 'repeat'>,
  snoozeMap: Record<string, number>,
): boolean => {
  const info = noteSnoozeInfo(note);
  if (!info) return false;
  return (
    info.timeKeys.some((key) => typeof snoozeMap[key] === 'number') || typeof snoozeMap[info.legacyKey] === 'number'
  );
};

/**
 * База для snooze заметки: ближайшее фактическое срабатывание среди её
 * эффективных времён (своё `remindTime`/`remindTimes` → глобальное `noteTime`
 * → 09:00), сдвинутое из тихих часов, если сырой момент ещё впереди и попадает
 * в них; но не раньше «сейчас». Так «+1 час» и «До утра» всегда позже исходного
 * напоминания (иначе ядро справедливо проигнорировало бы отложку как более
 * раннюю, чем сам срок) и считаются от реального времени, а не от сырого,
 * которое ядро всё равно перенесло бы.
 */
const noteReminderBaseMs = (note: CoachNote, nowMs: number = Date.now()): number => {
  const due = noteEffectiveDueDay(note);
  if (!due) return nowMs;
  const prefs = readNotifyPrefsSafe();
  const hms = noteEffectiveHmsOf(note, prefs.noteTime);
  const [y, mo, d] = due.split('-').map(Number);
  const candidates: number[] = [];
  for (const hm of hms) {
    const [hour, minute] = hm.split(':').map(Number);
    const raw = new Date(y, (mo || 1) - 1, d || 1, hour, minute, 0, 0).getTime();
    if (!Number.isFinite(raw)) continue;
    // Как и ядро (quietShiftNoResurrect): сырой момент в тихих часах переносится
    // на естественный конец этих тихих часов, если он ещё впереди; вчерашний
    // срок не «воскрешается». Это же лечит 07:00 при тихих 22–08 в 07:50 → 08:00.
    const effectiveRaw = quietShiftNoResurrect(raw, prefs, nowMs);
    candidates.push(Math.max(nowMs, effectiveRaw));
  }
  return candidates.length > 0 ? Math.min(...candidates) : nowMs;
};

/** Срок сегодня или раньше: только для таких заметок snooze имеет смысл. */
const isSnoozableDue = (dueAt: string | null | undefined): boolean => {
  const due = typeof dueAt === 'string' ? dueAt.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(due) && due <= localDayISO();
};

/**
 * Активные time-keyed ключи snooze для живой заметки: по каждому эффективному
 * времени и каждой дате срабатывания (у повторяющейся — в пределах горизонта,
 * у обычной — её срок). Legacy-ключ без времени считается отдельно.
 */
const noteActiveSnoozeTimeKeys = (
  note: Pick<CoachNote, 'id' | 'dueAt' | 'remindTime' | 'remindTimes' | 'repeat'>,
  prefs: { noteTime?: string | null },
  today: string = localDayISO(),
): string[] => {
  const rawDue = noteDueDay(note.dueAt);
  if (!rawDue) return [];
  const hms = noteEffectiveHmsOf(note, prefs.noteTime);
  const dates = isNoteRecurring(note) ? noteOccurrenceDates(note, today) : [rawDue];
  const keys: string[] = [];
  for (const date of dates) for (const hm of hms) keys.push(noteSnoozeKey(note.id, date, hm));
  return keys;
};

/**
 * Снимает snooze-ключи заметок, переставшие соответствовать активному сроку и
 * времени: смена dueAt/remindTime/remindTimes/repeat, перенос в корзину/очистка/
 * восстановление, удаление. Активный набор строится по эффективным временам
 * (своё → глобальное). Старый time-keyed ключ при смене времени не совпадает с
 * новым и удаляется; legacy-ключ `note:<id>:<due>` остаётся только пока срок и
 * набор времён не менялись. Возвращает `ok: false`, если хотя бы один ключ не
 * удалось снять (квота/сбой хранилища) — вызывающий обязан сказать об этом.
 */
const clearStaleNoteSnoozes = (prev: CoachNotesStore, next: CoachNotesStore): { ok: boolean; cleared: boolean } => {
  const storage = ls();
  if (!storage) return { ok: false, cleared: false };
  const prefs = readNotifyPrefsSafe();
  const prevById = new Map(prev.items.map((n) => [n.id, n]));
  const active = new Set<string>();
  for (const note of next.items) {
    if (isCoachNoteDeleted(note)) continue;
    for (const key of noteActiveSnoozeTimeKeys(note, prefs)) active.add(key);
  }
  for (const note of next.items) {
    if (isCoachNoteDeleted(note)) continue;
    const due = noteEffectiveDueDay(note);
    if (!due) continue;
    const hms = noteEffectiveHmsOf(note, prefs.noteTime).join(',');
    const prevNote = prevById.get(note.id);
    // Legacy-ключ без времени совместим, только пока срок и времена не менялись:
    // иначе старая отложка перекрыла бы новое время/дату.
    if (prevNote && !isCoachNoteDeleted(prevNote)) {
      const prevDue = noteEffectiveDueDay(prevNote);
      const prevHms = noteEffectiveHmsOf(prevNote, prefs.noteTime).join(',');
      if (prevDue === due && prevHms === hms) active.add(noteSnoozeKey(note.id, due));
    }
  }
  const stored = readNotifySnoozeRaw(storage);
  const stale = new Set<string>();
  // Восстановленная из корзины заметка стартует с чистого листа — оставшиеся
  // ключи для неё снимаем, даже если срок/время совпали.
  for (const note of prev.items) {
    if (!isCoachNoteDeleted(note)) continue;
    const due = noteDueDay(note.dueAt);
    if (!due) continue;
    for (const key of noteActiveSnoozeTimeKeys(note, prefs)) stale.add(key);
    for (const hm of noteEffectiveHmsOf(note, prefs.noteTime)) stale.add(noteSnoozeKey(note.id, due, hm));
    stale.add(noteSnoozeKey(note.id, due));
  }
  // Любой сохранённый note:-ключ, которого нет в активном наборе (старое время,
  // прежний срок, удалённая/чужая заметка), — устаревший.
  for (const key of Object.keys(stored)) {
    if (!key.startsWith('note:')) continue;
    if (!active.has(key)) stale.add(key);
  }
  // Плюс ключи, вычисленные по прежнему стору: даже если запись уже исчезла,
  // набор stale остаётся прежним для совместимости с ранними вызовами.
  for (const note of prev.items) {
    for (const key of noteActiveSnoozeTimeKeys(note, prefs)) {
      if (isCoachNoteDeleted(note) || !active.has(key)) stale.add(key);
    }
    const due = noteDueDay(note.dueAt);
    if (!due) continue;
    for (const hm of noteEffectiveHmsOf(note, prefs.noteTime)) {
      const key = noteSnoozeKey(note.id, due, hm);
      if (isCoachNoteDeleted(note) || !active.has(key)) stale.add(key);
    }
    const legacy = noteSnoozeKey(note.id, due);
    if (isCoachNoteDeleted(note) || !active.has(legacy)) stale.add(legacy);
  }
  let cleared = false;
  let ok = true;
  for (const key of stale) {
    if (!(key in stored)) continue;
    if (clearNotifySnooze(key, storage)) cleared = true;
    else ok = false;
  }
  return { ok, cleared };
};

/**
 * Убирает осиротевшие note:-ключи snooze (старое время после смены глобального
 * noteTime, чужой/удалённый id): активными считаются time-keyed и legacy-ключ
 * для текущих живых заметок с валидным сроком. Используется на mount/focus/refresh,
 * когда сам стор заметок не менялся.
 */
const pruneStaleNoteSnoozes = (notes: CoachNotesStore): { ok: boolean; cleared: boolean } => {
  const storage = ls();
  if (!storage) return { ok: false, cleared: false };
  const prefs = readNotifyPrefsSafe();
  const active = new Set<string>();
  for (const note of notes.items) {
    if (isCoachNoteDeleted(note)) continue;
    for (const key of noteActiveSnoozeTimeKeys(note, prefs)) active.add(key);
    const due = noteDueDay(note.dueAt);
    if (due) active.add(noteSnoozeKey(note.id, due));
  }
  const stored = readNotifySnoozeRaw(storage);
  let cleared = false;
  let ok = true;
  for (const key of Object.keys(stored)) {
    if (!key.startsWith('note:') || active.has(key)) continue;
    if (clearNotifySnooze(key, storage)) cleared = true;
    else ok = false;
  }
  return { ok, cleared };
};

/**
 * Находит заметку, которую локальное действие только что добавило. Rebase
 * ставит локальные добавления в начало списка и может выдать новой заметке
 * свободный id при коллизии с внешней; внешние добавления тоже имеют новые id,
 * поэтому сначала сверяем вложения (их id сохраняются), затем берём первую
 * добавленную запись — она и есть локальная.
 */
const findAddedNote = (
  items: CoachNote[],
  beforeIds: ReadonlySet<string>,
  attachments: readonly CoachNoteAttachment[] = [],
): CoachNote | undefined => {
  const added = items.filter((n) => !beforeIds.has(n.id));
  if (attachments.length > 0) {
    const attIds = attachments.map((a) => a.id);
    const byAttachments = added.find((n) => {
      const ids = noteAttachmentIds(n);
      return attIds.every((id) => ids.includes(id));
    });
    if (byAttachments) return byAttachments;
  }
  return added[0];
};

/**
 * Длинный текст в списке не разворачиваем целиком: заметка до 8000 символов
 * иначе занимает несколько экранов и прячет остальные. Превью — 6 строк.
 */
const BODY_PREVIEW_CHARS = 320;

/** Длинный чек-лист в списке показываем первыми пунктами, остальное — по кнопке. */
const CHECKLIST_PREVIEW_COUNT = 6;

/** Быстрые фильтры списка заметок (срок/приоритет/закрепление). */
type QuickFilter = 'all' | 'overdue' | 'today' | 'week' | 'high' | 'pinned';

const QUICK_FILTERS: ReadonlyArray<readonly [QuickFilter, string]> = [
  ['all', 'Все'],
  ['overdue', 'Просрочено'],
  ['today', 'Сегодня'],
  ['week', 'Неделя'],
  ['high', 'Высокий приоритет'],
  ['pinned', 'Закреплённые'],
];

/** Шаблоны новой заметки: заполняют пустые поля, пользователь дописывает своё. */
interface NoteTemplate {
  key: string;
  label: string;
  title: string;
  tags: string;
  checklist: string[];
  priority: CoachNotePriority;
}

const NOTE_TEMPLATES: readonly NoteTemplate[] = [
  {
    key: 'workout',
    label: 'Тренировка',
    title: 'Тренировка',
    tags: 'тренировка',
    checklist: ['Разминка 10 минут', 'Основная работа', 'Заминка и растяжка'],
    priority: 'normal',
  },
  {
    key: 'nutrition',
    label: 'Питание',
    title: 'Питание',
    tags: 'питание',
    checklist: ['План на день', 'Вода', 'Витамины и БАДы'],
    priority: 'normal',
  },
  {
    key: 'labs',
    label: 'Анализы/врач',
    title: 'Анализы и врач',
    tags: 'здоровье',
    checklist: ['Сдать анализы', 'Записаться к врачу', 'Обсудить результаты'],
    priority: 'high',
  },
  {
    key: 'idea',
    label: 'Идея',
    title: 'Идея',
    tags: 'идея',
    checklist: [],
    priority: 'normal',
  },
];

const templateChecklist = (lines: readonly string[]): CoachNoteChecklistItem[] =>
  lines.map((text, i) => ({ id: `c_${i + 1}`, text, done: false }));

/** Выбранная сортировка запоминается на устройстве — как в списках TickTick. */
const COACH_NOTES_SORT_KEY = 'he_coach_notes_sort';

const readStoredSort = (): CoachNoteSort => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(COACH_NOTES_SORT_KEY) : null;
    return raw === 'created' || raw === 'title' || raw === 'due' || raw === 'priority' || raw === 'manual'
      ? raw
      : 'updated';
  } catch {
    return 'updated';
  }
};

const writeStoredSort = (sort: CoachNoteSort): void => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(COACH_NOTES_SORT_KEY, sort);
  } catch {
    /* ignore */
  }
};

/**
 * Разбор строки тегов: запятая, опциональный `#`, без пустых. Дубликаты без
 * учёта регистра схлопываются, лишние сверх лимита отбрасываются. Движок
 * делает то же самое, но UI обязан показать, что именно сохранится.
 */
const parseTagsText = (raw: string): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const tag = part.trim().replace(/^#+/, '').trim().slice(0, COACH_NOTE_TAG_MAX);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= COACH_NOTE_TAGS_MAX) break;
  }
  return out;
};

const newAttachmentId = (): string => `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/** В поле PIN пускаем только цифры, не длиннее заданной длины. */
const sanitizePinInput = (raw: string): string => raw.replace(/\D/g, '').slice(0, COACH_NOTE_PIN_LENGTH);

const isBlobUrl = (url: string): boolean => typeof url === 'string' && url.startsWith('blob:');

const revokeBlobUrl = (url: string): void => {
  if (!isBlobUrl(url)) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* ignore */
  }
};

const createObjectUrl = (blob: Blob): string => {
  try {
    return typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '';
  } catch {
    return '';
  }
};

/** Файл → dataUrl (скан/фото): FileReader терпимо, null — прочитать не удалось. */
const readFileAsDataUrl = (file: File): Promise<string | null> => {
  if (typeof FileReader === 'undefined') return Promise.resolve(null);
  return new Promise<string | null>((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.onabort = () => resolve(null);
      reader.readAsDataURL(file);
    } catch {
      resolve(null);
    }
  });
};

/** Файл → сырые байты (PDF): arrayBuffer с откатом на FileReader. */
const readBlobArrayBuffer = async (blob: Blob): Promise<ArrayBuffer | null> => {
  try {
    if (typeof blob.arrayBuffer === 'function') {
      const buf = await blob.arrayBuffer();
      if (buf && buf.byteLength > 0) return buf;
    }
  } catch {
    /* ниже FileReader */
  }
  if (typeof FileReader === 'undefined') return null;
  return new Promise<ArrayBuffer | null>((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        const res = reader.result;
        resolve(res instanceof ArrayBuffer && res.byteLength > 0 ? res : null);
      };
      reader.onerror = () => resolve(null);
      reader.onabort = () => resolve(null);
      reader.readAsArrayBuffer(blob);
    } catch {
      resolve(null);
    }
  });
};

/** Загруженный файл: blob:-URL (фото или аудио) либо «в хранилище нет». */
type MediaView = { src?: string; missing?: boolean };

type ViewerState = { attachmentId: string; url: string; kind: CoachNoteAttachmentKind };

type DictationState = 'idle' | 'starting' | 'listening' | 'error';

/** Текст о повреждённых данных: нужен и для показа, и чтобы снять его после записи. */
const DAMAGED_NOTICE =
  'Сохранённые заметки не читаются (повреждённые данные). Файлы вложений не тронуты, исходный текст отложен в резервную копию. Пока копия на месте, автоматическая уборка файлов выключена.';

/** Отказ записи в localStorage — одно и то же объяснение для списка и редактора. */
const QUOTA_FAIL =
  'Не хватило места в хранилище телефона — изменение не сохранено. Освободите место (удалите лишние вложения) и повторите.';

const DAMAGED_NOTICE_EN =
  'Saved notes cannot be read (corrupted data). Attachment files are untouched and the original text is kept in a backup. While the backup is present, automatic file cleanup is disabled.';
const QUOTA_FAIL_EN =
  'Not enough phone storage — the change was not saved. Free up space (delete extra attachments) and try again.';
/** Сбой очистки устаревших snooze-ключей: то же объяснение для статуса/ошибки/тоста. */
const STALE_SNOOZE_CLEANUP_FAIL = 'Не удалось снять устаревшее отложенное напоминание — проверьте хранилище.';
const STALE_SNOOZE_CLEANUP_FAIL_EN = 'Could not clear the stale snoozed reminder — check storage.';

/**
 * Волна 27: локальный RU→EN словарь вкладки заметок. Ключ — точная русская
 * строка; RU-строки остаются байт-в-байт, шаблонные фразы переводятся на месте
 * через pick(locale, ...).
 */
const LOCAL_EN: Record<string, string> = {
  // ── Общие действия/подписи ──
  Отмена: 'Cancel',
  Сохранить: 'Save',
  Удалить: 'Delete',
  Добавить: 'Add',
  Создать: 'Create',
  Открыть: 'Open',
  Закрыть: 'Close',
  Оставить: 'Keep',
  Изменить: 'Edit',
  Переименовать: 'Rename',
  Дублировать: 'Duplicate',
  Восстановить: 'Restore',
  Выбрать: 'Select',
  'Отменить выбор': 'Cancel selection',
  Закрепить: 'Pin',
  Открепить: 'Unpin',
  'Закрепить сверху': 'Pin to top',
  'Удалить навсегда': 'Delete permanently',
  'В корзину': 'Move to trash',
  Озвучить: 'Speak',
  'Стоп озвучку': 'Stop speaking',
  Свернуть: 'Collapse',
  'Сбросить фильтры': 'Reset filters',
  'Срок снят': 'Due date cleared',
  'Снять срок': 'Clear due date',
  Все: 'All',
  Заметки: 'Notes',
  Заметка: 'Note',
  Тег: 'Tag',
  Теги: 'Tags',
  'Теги:': 'Tags:',
  Заголовок: 'Title',
  Текст: 'Text',
  'Чек-лист': 'Checklist',
  Таблицы: 'Tables',
  Приоритет: 'Priority',
  Повтор: 'Repeat',
  'Повтор заметки': 'Note repeat',
  'Время напоминания': 'Reminder time',
  'Без папки': 'No folder',
  'Без цвета': 'No color',
  'Без атлета': 'No athlete',
  'Все атлеты': 'All athletes',
  'Без атлета (общая)': 'No athlete (shared)',
  'атлет удалён': 'athlete deleted',
  Фото: 'Photo',
  Скан: 'Scan',
  Аудио: 'Audio',
  Запись: 'Recording',
  Документ: 'Document',
  'Заметка с таблицей': 'Note with table',
  'Заметка с вложением': 'Note with attachment',
  Заблокировано: 'Locked',
  закреплена: 'pinned',
  '↓ низкий': '↓ low',
  'Высокий приоритет': 'High priority',
  'Низкий приоритет': 'Low priority',
  'Обычный приоритет': 'Normal priority',
  Сегодня: 'Today',
  'На неделю': 'Next week',
  Неделя: 'Week',
  Просрочено: 'Overdue',
  Закреплённые: 'Pinned',

  // ── Шапка, список, сортировка, фильтры ──
  '+ Новая заметка': '+ New note',
  'Экспорт JSON': 'Export JSON',
  'Экспорт Markdown': 'Export Markdown',
  'Импорт JSON': 'Import JSON',
  'Удалить все вложения': 'Delete all attachments',
  'Точно удалить все файлы?': 'Really delete all files?',
  'Заметки и текст останутся, файлы удалятся навсегда.': 'Notes and text stay; files are deleted permanently.',
  'Сортировка заметок': 'Note sorting',
  Изменённые: 'Modified',
  'Сначала изменённые': 'Modified first',
  Новые: 'New',
  'Сначала новые': 'Newest first',
  'А–Я': 'A–Z',
  'По заголовку (А–Я)': 'By title (A–Z)',
  'По сроку': 'By due',
  'Сначала по сроку': 'Due first',
  'Сначала по приоритету': 'Priority first',
  'Фильтр по атлету': 'Filter by athlete',
  'Фильтр по папкам': 'Filter by folders',
  'Быстрые фильтры заметок': 'Quick note filters',
  'Папки:': 'Folders:',
  'Точно очистить корзину?': 'Really empty trash?',
  'Все заметки из корзины и их файлы удалятся навсегда.':
    'All notes in trash and their files will be deleted permanently.',
  'Добавить заметки': 'Add notes',

  // ── Пустые состояния ──
  'В корзине нет заметок без папки.': 'No notes without a folder in trash.',
  'Корзина пуста. Удалённые заметки попадают сюда и хранятся, пока вы не очистите корзину.':
    'Trash is empty. Deleted notes land here and stay until you empty the trash.',
  'Заметок без папки нет.': 'No notes without a folder.',
  'Просроченных заметок нет.': 'No overdue notes.',
  'Заметок со сроком на сегодня нет.': 'No notes due today.',
  'Заметок со сроком на ближайшую неделю нет.': 'No notes due in the next week.',
  'Заметок с высоким приоритетом нет.': 'No high-priority notes.',
  'Закреплённых заметок нет.': 'No pinned notes.',
  'Все заметки сейчас в корзине — откройте «Корзина» и восстановите нужные.':
    'All notes are in trash — open “Trash” and restore the ones you need.',
  'Общих заметок без атлета пока нет.': 'No shared notes without an athlete yet.',
  'У выбранного атлета заметок пока нет.': 'The selected athlete has no notes yet.',
  'Заметок пока нет. Добавьте первую — она останется на этом устройстве.':
    'No notes yet. Add the first one — it stays on this device.',
  'Заметок пока нет. Сюда удобно писать то, что не влезает в дневники: травмы, ограничения, договорённости с атлетом.':
    'No notes yet. A handy place for what does not fit in diaries: injuries, restrictions, agreements with an athlete.',

  // ── Папки ──
  'Папки заметок': 'Note folders',
  '+ Папка': '+ Folder',
  '+ Умная папка': '+ Smart folder',
  'Новая папка': 'New folder',
  'Переименовать папку': 'Rename folder',
  'Новая умная папка': 'New smart folder',
  'Изменить умную папку': 'Edit smart folder',
  'Название папки': 'Folder name',
  'Цвет папки': 'Folder color',
  'Есть напоминание': 'Has reminder',
  'Есть вложения': 'Has attachments',
  'Текст в заметке': 'Text in note',
  Любой: 'Any',
  Высокий: 'High',
  Средний: 'Medium',
  Низкий: 'Low',
  'Умная папка: живое представление по правилам': 'Smart folder: live view by rules',
  умная: 'smart',
  'Точно удалить папку?': 'Really delete folder?',
  'Заметки не изменятся — умная папка просто скроется.':
    'Notes will not change — the smart folder will simply be hidden.',
  'Заметки останутся и перейдут в «Без папки».': 'Notes will stay and move to “No folder”.',
  'Папок пока нет. Создайте папку, чтобы раскладывать заметки по темам.':
    'No folders yet. Create a folder to organize notes by topic.',
  'Не удалось сохранить папку.': 'Could not save the folder.',
  'Задайте хотя бы одно условие умной папки: тег, напоминание, вложения, приоритет или текст.':
    'Set at least one smart folder condition: tag, reminder, attachments, priority or text.',
  'Умная папка обновлена.': 'Smart folder updated.',
  'Папка переименована.': 'Folder renamed.',

  // ── PIN ──
  'PIN-блокировка заметок': 'Note PIN lock',
  'Новый PIN': 'New PIN',
  'Текущий PIN': 'Current PIN',
  'Текущий PIN заметок': 'Current note PIN',
  'PIN заметок': 'Note PIN',
  'Сменить PIN': 'Change PIN',
  'Установить PIN': 'Set PIN',
  'Убрать PIN': 'Remove PIN',
  'PIN заметки': 'Note PIN',
  'PIN для открытия заметки': 'PIN to open the note',
  'Настроить PIN заметок': 'Set up note PIN',
  'Снять блокировку PIN': 'Remove PIN lock',
  'Заблокировать PIN': 'Lock with PIN',
  'Заметка заблокирована': 'Note is locked',
  'Проверяю…': 'Checking…',
  'Сохраняю…': 'Saving…',
  'PIN заметок не задан. Установите PIN, чтобы блокировать заметки от чужих глаз на этом устройстве.':
    'No note PIN set. Set a PIN to lock notes from prying eyes on this device.',
  'PIN заметок не задан.': 'No note PIN set.',
  'PIN заметок изменён.': 'Note PIN changed.',
  'PIN заметок установлен.': 'Note PIN set.',
  'PIN заметок установлен — заметка будет заблокирована после сохранения.':
    'Note PIN set — the note will be locked after saving.',
  'PIN заметок удалён — блокировка снята со всех заметок.': 'Note PIN removed — all notes are unlocked.',
  'PIN хранится только как соль и хэш в отдельном ключе устройства — сам PIN не сохраняется. Удаление PIN снимает блокировку со всех заметок.':
    'The PIN is stored only as a salt and hash in a separate device key — the PIN itself is not saved. Removing the PIN unlocks all notes.',
  'Не удалось сохранить PIN — проверьте хранилище устройства.': 'Could not save the PIN — check device storage.',
  'Не удалось удалить PIN — проверьте хранилище устройства.': 'Could not delete the PIN — check device storage.',
  'Введите текущий PIN из 4 цифр.': 'Enter the current 4-digit PIN.',
  'Неверный текущий PIN.': 'Incorrect current PIN.',
  'PIN не сохранён — попробуйте ещё раз.': 'PIN was not saved — try again.',
  'Не удалось снять блокировку с заметок — PIN не удалён.': 'Could not unlock notes — the PIN was not removed.',
  'PIN заметок не задан — установите его в настройках блокировки.': 'No note PIN set — set it in the lock settings.',
  'Неверный PIN — заметка остаётся заблокированной.': 'Incorrect PIN — the note stays locked.',
  'Блокировка снята — сохраните заметку, чтобы применить.': 'Lock removed — save the note to apply.',
  'Сначала задайте PIN заметок — после установки заметка будет заблокирована.':
    'Set a note PIN first — after setup the note will be locked.',
  'Заметка будет заблокирована после сохранения.': 'The note will be locked after saving.',
  'PIN заметок ещё не задан: при включении блокировки откроется настройка PIN (4 цифры).':
    'No note PIN set yet: turning on the lock opens PIN setup (4 digits).',

  // ── Редактор, шаблоны, вложения ──
  'Новая заметка': 'New note',
  'Правка заметки': 'Edit note',
  'Шаблоны заметки': 'Note templates',
  'Шаблон:': 'Template:',
  Тренировка: 'Workout',
  Питание: 'Nutrition',
  'Анализы/врач': 'Labs/doctor',
  'Анализы и врач': 'Labs and doctor',
  Идея: 'Idea',
  'Разминка 10 минут': 'Warm-up 10 minutes',
  'Основная работа': 'Main work',
  'Заминка и растяжка': 'Cool-down and stretching',
  'План на день': 'Plan for the day',
  Вода: 'Water',
  'Витамины и БАДы': 'Vitamins and supplements',
  'Сдать анализы': 'Get labs done',
  'Записаться к врачу': 'Book a doctor appointment',
  'Обсудить результаты': 'Discuss the results',
  тренировка: 'workout',
  питание: 'nutrition',
  здоровье: 'health',
  идея: 'idea',
  'Коротко: о чём заметка': 'Briefly: what the note is about',
  'Контекст, ограничения, договорённости': 'Context, restrictions, agreements',
  'Через запятую: колено, ферритин': 'Comma-separated: knee, ferritin',
  'Теги заметки через запятую': 'Note tags, comma-separated',
  'Дата завершения срока (если есть)': 'Due date (if any)',
  Всегда: 'Once',
  Ежедневно: 'Daily',
  Еженедельно: 'Weekly',
  Ежемесячно: 'Monthly',
  '+ Таблица': '+ Table',
  '+ Строка': '+ Row',
  '+ Колонка': '+ Column',
  'Удалить таблицу': 'Delete table',
  'Таблица — для анализов, замеров и сравнений: заголовок и строки ячеек.':
    'A table is for labs, measurements and comparisons: a header and rows of cells.',
  '+ Пункт чек-листа': '+ Checklist item',
  'Удалить пункт': 'Remove item',
  '+ Добавить время': '+ Add time',
  'Сбросить время': 'Reset time',
  'Настройки микрофона': 'Microphone settings',
  Аудиофайл: 'Audio file',
  'Записать голос': 'Record voice',
  'Запускаю микрофон…': 'Starting microphone…',
  'Стоп диктовку': 'Stop dictation',
  'Голос в текст': 'Voice to text',
  'Запрашиваю доступ к микрофону…': 'Requesting microphone access…',
  'системный движок телефона': 'phone system engine',
  'сервис браузера': 'browser service',
  'распознаватель речи Windows': 'Windows speech recognizer',
  'локальный движок tinyasr (офлайн)': 'local tinyasr engine (offline)',
  'Открыть параметры речи Windows': 'Open Windows speech settings',
  'В Windows не установлен распознаватель речи. Добавьте язык в Параметры → Время и язык → Речь (или установите языковой пакет распознавания речи). Голос можно записать и приложить к заметке — расшифровка останется за вами.':
    'No Windows speech recognizer is installed. Add a language in Settings → Time & Language → Speech (or install a speech recognition language pack). You can record voice and attach it to the note — transcription is up to you.',
  'Аудиофайл к заметке': 'Audio file for note',
  'Записать голос диктофоном': 'Record voice with voice recorder',
  'PDF-файл к заметке': 'PDF file for note',
  'Скан документа к заметке': 'Document scan for note',
  'Речь в текст здесь недоступна. Голос можно записать и приложить к заметке — расшифровка останется за вами.':
    'Speech-to-text is unavailable here. You can record voice and attach it to the note — transcription is up to you.',
  'Расшифровать готовую запись нельзя: текст надиктовывается только вживую кнопкой «Голос в текст».':
    'A finished recording cannot be transcribed: text is dictated live only via the “Voice to text” button.',
  'Скан заметки': 'Note scan',
  'Фото заметки': 'Note photo',
  'Скан загружается…': 'Scan loading…',
  'Фото загружается…': 'Photo loading…',
  'Скан не найден в хранилище': 'Scan not found in storage',
  'Фото не найдено в хранилище': 'Photo not found in storage',
  'Аудио вложение заметки': 'Note audio attachment',
  'Аудио не найдено в хранилище (файл удалён)': 'Audio not found in storage (file deleted)',
  'Аудио загружается…': 'Audio loading…',
  'PDF не найден в хранилище (файл удалён)': 'PDF not found in storage (file deleted)',
  'Выше вложения': 'Move attachment up',
  'Ниже вложения': 'Move attachment down',
  'Убрать вложение': 'Remove attachment',
  'Атлет заметки': 'Note athlete',
  'Папка заметки': 'Note folder',

  // ── Карточка заметки, меню, просмотр ──
  'Поделиться заметкой и её файлами': 'Share note and its files',
  'Отложить напоминание': 'Snooze reminder',
  '+1 час': '+1 hour',
  '+3 часа': '+3 hours',
  'До утра (09:00)': 'Until morning (09:00)',
  'Сбросить отложенное': 'Clear snooze',
  'Поделиться сканом': 'Share scan',
  'Поделиться фото': 'Share photo',
  'Поделиться аудио': 'Share audio',
  'Поделиться PDF': 'Share PDF',
  'Поделиться вложением': 'Share attachment',
  '⤓ Сохранить': '⤓ Save',
  '⤓ Сохранить / Поделиться': '⤓ Save / Share',
  'Вложение заметки': 'Note attachment',
  'Просмотр вложения': 'Attachment preview',
  'Закрыть просмотр': 'Close preview',
  'Скрыть сообщение': 'Dismiss message',
  'Скрыть статус сохранения': 'Dismiss save status',

  // ── Статусы/ошибки/тосты ──
  'Не удалось снять устаревшее отложенное напоминание — проверьте хранилище.':
    'Could not clear the stale snoozed reminder — check storage.',
  'Отложенное напоминание снято': 'Snooze cleared',
  'Напоминания заметок выключены — отложить нельзя': 'Note reminders are off — cannot snooze',
  'Не удалось обновить отложенное напоминание — проверьте хранилище.':
    'Could not update the snoozed reminder — check storage.',
  'Корзина заполнена: очистите её, чтобы удалять заметки.': 'Trash is full: empty it to delete notes.',
  'Нечего переносить в корзину.': 'Nothing to move to trash.',
  'В корзине этих заметок уже нет.': 'These notes are no longer in trash.',
  'Создана копия заметки.': 'Note copy created.',
  'Копия создана без файлов: исходные файлы не найдены в хранилище.':
    'Copy created without files: source files not found in storage.',
  'Копия создана без файлов: в хранилище нет места.': 'Copy created without files: no storage space.',
  'Создана копия заметки, но часть файлов не нашлась в хранилище.':
    'Note copy created, but some files were not found in storage.',
  'Заметка не найдена — возможно, удалена.': 'Note not found — it may have been deleted.',
  'Заметка в корзине — её можно вернуть.': 'Note moved to trash — you can restore it.',
  'Заметка восстановлена.': 'Note restored.',
  'Заметка удалена навсегда.': 'Note deleted permanently.',
  'Корзина очищена.': 'Trash emptied.',
  'Готовлю файл…': 'Preparing file…',
  'Готовлю…': 'Preparing…',
  'Файл не найден в хранилище — поделиться нечем.': 'File not found in storage — nothing to share.',
  'Заблокированную заметку нельзя отправить — сначала снимите блокировку в редакторе.':
    'A locked note cannot be shared — remove the lock in the editor first.',
  'Заблокированная заметка не озвучивается — сначала снимите блокировку в редакторе.':
    'A locked note cannot be spoken — remove the lock in the editor first.',
  'Не удалось': 'Failed',
  'Не удалось сохранить файл заметок — попробуйте ещё раз.': 'Could not save the notes file — try again.',
  'Не удалось прочитать файл заметок.': 'Could not read the notes file.',
  'Такие заметки уже есть — добавлять нечего.': 'These notes already exist — nothing to add.',
  'Сохранение импорта не подтвердилось чтением из хранилища — обновите экран и проверьте заметки.':
    'Import save was not confirmed by reading from storage — refresh the screen and check the notes.',
  'Сохранение папок импорта не подтвердилось чтением из хранилища — обновите экран и проверьте папки.':
    'Import folders save was not confirmed by reading from storage — refresh the screen and check the folders.',
  'Пустая заметка не сохраняется — заполните заголовок, текст или приложите фото/аудио.':
    'An empty note is not saved — fill in a title, text or attach a photo/audio.',
  'Не хватило места в хранилище — вложение не сохранено. Удалите лишние фото/аудио и попробуйте снова.':
    'Not enough storage — the attachment was not saved. Delete extra photos/audio and try again.',
  'Вложение сохранено, но не удалось привязать его к заметке — удалите и добавьте файл заново.':
    'Attachment saved, but could not be linked to the note — delete it and add the file again.',
  'Микрофон приложению здесь недоступен. Приложите аудиофайл (кнопка «Аудиофайл») — запись диктофона тоже подойдёт.':
    'Microphone is unavailable here. Attach an audio file (the “Audio file” button) — a voice recorder recording works too.',
  'Микрофон не открылся: система не дала доступ. Можно приложить аудиофайл системного диктофона — кнопка «Аудиофайл».':
    'Microphone did not open: the system denied access. You can attach an audio file from the system voice recorder — the “Audio file” button.',
  'Фото не удалось прочитать — попробуйте другое.': 'Could not read the photo — try another one.',
  'Можно приложить только PDF-файл (application/pdf).': 'Only a PDF file (application/pdf) can be attached.',
  'PDF не удалось прочитать — попробуйте другой файл.': 'Could not read the PDF — try another file.',
  'Скан не удалось прочитать — выберите изображение.': 'Could not read the scan — choose an image.',
  'Скан не удалось прочитать — попробуйте другое изображение.': 'Could not read the scan — try another image.',
  'Распознавание не запустилось за 30 секунд: микрофон не подтвердил запуск. Проверьте разрешение и нажмите ещё раз.':
    'Recognition did not start within 30 seconds: the microphone did not confirm startup. Check permission and tap again.',
  'Речь в текст здесь недоступна: распознавание речи не подключено — нет ни системного движка, ни поддержки в браузере. Голос можно записать и приложить к заметке.':
    'Speech-to-text is unavailable here: speech recognition is not connected — neither a system engine nor browser support. You can record voice and attach it to the note.',
  'Озвучка недоступна в этом приложении — голосового движка нет.':
    'Speech output is unavailable in this app — no voice engine.',
  'В хранилище телефона не хватает места под это аудио. Удалите лишние фото/записи и попробуйте снова.':
    'Not enough phone storage for this audio. Delete extra photos/notes and try again.',
  'В хранилище телефона не хватает места под это фото. Удалите лишние вложения и попробуйте снова.':
    'Not enough phone storage for this photo. Delete extra attachments and try again.',
  'В хранилище телефона не хватает места под этот PDF. Удалите лишние вложения и попробуйте снова.':
    'Not enough phone storage for this PDF. Delete extra attachments and try again.',
  'В хранилище телефона не хватает места под этот скан. Удалите лишние вложения и попробуйте снова.':
    'Not enough phone storage for this scan. Delete extra attachments and try again.',

  // ── Тексты ошибок парсера импорта (движок) ──
  'Это не JSON-файл заметок — проверьте, что выбран экспорт заметок.':
    'This is not a notes JSON file — make sure a notes export was selected.',
  'Файл не похож на экспорт заметок профиля.': 'The file does not look like a profile notes export.',
  'В файле нет версии формата — это не экспорт заметок.':
    'The file has no format version — this is not a notes export.',
  'В файле нет списка заметок.': 'The file has no notes list.',
  'В файле нет заметок для импорта.': 'The file has no notes to import.',
  'В файле нет корректных заметок: проверьте поля id, заголовка и текста.':
    'The file has no valid notes: check id, title and text fields.',

  // ── Волна 31: Markdown-предпросмотр, вики-ссылки, история, ручной порядок ──
  Предпросмотр: 'Preview',
  Редактировать: 'Edit',
  'Предпросмотр Markdown': 'Markdown preview',
  'Обычный текст': 'Plain text',
  'Текста пока нет — напишите в поле «Текст».': 'No text yet — type in the “Text” field.',
  'Упоминается в': 'Backlinks',
  Вручную: 'Manual',
  'Порядок вручную (кнопками)': 'Manual order (with buttons)',
  'Переместить выше': 'Move up',
  'Переместить ниже': 'Move down',
  Остальные: 'Others',
  'История версий': 'Version history',
  'История версий заметки': 'Note version history',
  'Версий пока нет — они появляются после сохранений.': 'No versions yet — they appear after saves.',
  'Восстановить версию': 'Restore version',
  'Точно восстановить?': 'Really restore?',
  'Очистить историю': 'Clear history',
  'Точно очистить историю?': 'Really clear history?',
  'Версия восстановлена.': 'Version restored.',
  'История версий очищена.': 'Version history cleared.',
  'Не удалось восстановить версию — заметка изменилась или заблокирована.':
    'Could not restore the version — the note changed or is locked.',
  'Не удалось сохранить историю версий — проверьте хранилище.': 'Could not save version history — check storage.',
  'Без заголовка': 'Untitled',
  'Без текста': 'No text',

  [DAMAGED_NOTICE]: DAMAGED_NOTICE_EN,
  [QUOTA_FAIL]: QUOTA_FAIL_EN,
};

/** Ошибки разбора импорта из движка: статический словарь + шаблон версии формата. */
const localizeImportError = (raw: string, locale: Locale): string => {
  if (locale !== 'en') return raw;
  const prefix = 'Неподдерживаемая версия файла заметок: ';
  if (raw.startsWith(prefix)) return `Unsupported notes file version: ${raw.slice(prefix.length)}`;
  return LOCAL_EN[raw] ?? raw;
};

interface ListboxNav {
  activeIndex: number;
  optionRefs: React.MutableRefObject<Array<HTMLButtonElement | null>>;
  setActive: (index: number) => void;
  select: (index: number) => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
}

/**
 * Клавиатура для кастомного listbox (нативный select в APK-WebView неудобен):
 * стрелки/Home/End двигают активный пункт, Enter/Space выбирают его, Escape и
 * клик/тап снаружи закрывают список, а фокус возвращается на триггер.
 */
function useListboxNav({
  open,
  setOpen,
  optionCount,
  selectedIndex,
  onSelect,
  wrapRef,
  triggerRef,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  optionCount: number;
  selectedIndex: number;
  onSelect: (index: number) => void;
  wrapRef: React.RefObject<HTMLDivElement | null>;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}): ListboxNav {
  const [activeIndex, setActiveIndex] = useState(0);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(selectedIndex >= 0 && selectedIndex < optionCount ? selectedIndex : 0);
  }, [open, selectedIndex, optionCount]);

  useEffect(() => {
    if (!open) return;
    const closeAndFocus = () => {
      setOpen(false);
      triggerRef.current?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeAndFocus();
    };
    const onOutside = (event: Event) => {
      const wrap = wrapRef.current;
      const target = event.target as Node | null;
      if (wrap && target && wrap.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('click', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('click', onOutside);
    };
  }, [open, setOpen, triggerRef, wrapRef]);

  // Аппаратная «назад» (APK) закрывает сначала открытый список, а не экран/редактор.
  useAndroidBackHandler(open, () => {
    setOpen(false);
    triggerRef.current?.focus();
  });

  const moveActive = (next: number) => {
    if (optionCount <= 0) return;
    const clamped = Math.max(0, Math.min(optionCount - 1, next));
    setActiveIndex(clamped);
    const el = optionRefs.current[clamped];
    if (el && typeof el.focus === 'function') el.focus();
  };

  const select = (index: number) => {
    if (index < 0 || index >= optionCount) return;
    onSelect(index);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (optionCount <= 0) return;
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(activeIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveActive(optionCount - 1);
    } else if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      const idx = activeIndex >= 0 && activeIndex < optionCount ? activeIndex : selectedIndex >= 0 ? selectedIndex : 0;
      select(idx);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  return { activeIndex, optionRefs, setActive: setActiveIndex, select, onKeyDown };
}

export const ProfileNotesTab: React.FC<{ initialAthleteId?: string; initialNoteId?: string | null }> = ({
  initialAthleteId,
  initialNoteId,
}) => {
  const locale = useLocale();
  const L = (ru: string, en?: string) => pick(locale, ru, en ?? LOCAL_EN[ru] ?? tr(locale, ru));
  const staleCleanupMsg = (): string =>
    pick(getLocale(), STALE_SNOOZE_CLEANUP_FAIL, LOCAL_EN[STALE_SNOOZE_CLEANUP_FAIL] ?? STALE_SNOOZE_CLEANUP_FAIL_EN);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [athletes, setAthletes] = useState(() => readCoachState(ls()).athletes);
  /** Повреждённое значение в хранилище: пустой стор не доказывает, что файлов нет. */
  const damagedOnLoadRef = useRef(false);
  /**
   * Повреждённый стор: уборка файлов-сирот в этой сессии запрещена. Флаг НЕ
   * снимается после удачной записи — резервная копия повреждённого значения
   * ссылается на те же файлы, и они должны остаться на месте.
   */
  const attachmentsUnsafeRef = useRef(false);
  const [store, setStore] = useState<CoachNotesStore>(() => {
    const read = readCoachNotesResult(ls());
    damagedOnLoadRef.current = read.damaged;
    attachmentsUnsafeRef.current = read.damaged;
    return read.store;
  });
  /** Актуальный стор для async-путей: state внутри await уже устарел. */
  const storeRef = useRef<CoachNotesStore>(store);
  /** Реестр папок заметок — отдельный устройственный ключ (`he_coach_notes_folders`). */
  const [folders, setFolders] = useState<CoachNoteFolderStore>(() => readCoachNoteFolders(ls()));
  const foldersRef = useRef<CoachNoteFolderStore>(folders);
  /** Выбранная папка фильтра: 'all' — все, 'none' — без папки (включая неизвестные id). */
  const [folderFilter, setFolderFilter] = useState<string>('all');
  /** Drag-and-drop заметки на чип папки (перенос без открытия редактора). */
  const [dragNoteId, setDragNoteId] = useState<string | null>(null);
  /** Панель управления папками (создать/переименовать/удалить). */
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [folderForm, setFolderForm] = useState<
    { mode: 'create'; smart: boolean } | { mode: 'rename'; id: string; smart: boolean } | null
  >(null);
  const [folderNameDraft, setFolderNameDraft] = useState('');
  const [folderColorDraft, setFolderColorDraft] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  /** Черновик правил умной папки (живое представление, а не место хранения). */
  const [folderSmartTagDraft, setFolderSmartTagDraft] = useState('');
  const [folderSmartReminderDraft, setFolderSmartReminderDraft] = useState(false);
  const [folderSmartAttachmentsDraft, setFolderSmartAttachmentsDraft] = useState(false);
  const [folderSmartPriorityDraft, setFolderSmartPriorityDraft] = useState<'' | 'high' | 'medium' | 'low'>('');
  const [folderSmartQueryDraft, setFolderSmartQueryDraft] = useState('');
  const [confirmFolderDeleteId, setConfirmFolderDeleteId] = useState<string | null>(null);
  /** PIN-настройки заметок (отдельный ключ хранилища: соль + хэш, не PIN). */
  const [lockSettings, setLockSettings] = useState<CoachNoteLockSettings>(() => readCoachNoteLockSettings(ls()));
  const lockSettingsRef = useRef<CoachNoteLockSettings>(lockSettings);
  const [lockSettingsOpen, setLockSettingsOpen] = useState(false);
  const [lockSetupCurrentPin, setLockSetupCurrentPin] = useState('');
  const [lockSetupPin, setLockSetupPin] = useState('');
  const [lockSetupError, setLockSetupError] = useState<string | null>(null);
  const [lockSetupBusy, setLockSetupBusy] = useState(false);
  /** Сброс черновиков PIN: панель закрыли/свернули/размонтировали — поля пустые. */
  const resetLockSetupDrafts = (): void => {
    setLockSetupCurrentPin('');
    setLockSetupPin('');
    setLockSetupError(null);
  };
  // Панель настроек PIN закрыта/свёрнута — введённые цифры и ошибки не храним:
  // при повторном открытии поля всегда пустые (никаких старых точек PIN).
  useEffect(() => {
    if (!lockSettingsOpen) resetLockSetupDrafts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockSettingsOpen]);
  useEffect(
    () => () => {
      // Размонтирование вкладки — черновики PIN тоже очищаем.
      setLockSetupCurrentPin('');
      setLockSetupPin('');
      setLockSetupError(null);
    },
    [],
  );
  /** Сначала задали PIN, затем включили замок заметки в редакторе. */
  const pendingLockEnableRef = useRef(false);
  const [query, setQuery] = useState('');
  /** Развёрнутые длинные тексты — по id заметки, чтобы не трогать соседние. */
  const [expandedBodies, setExpandedBodies] = useState<Record<string, boolean>>({});
  /** Развёрнутые длинные чек-листы — тоже по id заметки. */
  const [expandedChecklists, setExpandedChecklists] = useState<Record<string, boolean>>({});
  // Фильтр по атлету, к которому пришли из режима тренера. Если карточку уже
  // удалили — не показываем пустой список «по несуществующему атлету».
  const [athleteFilter, setAthleteFilter] = useState<string>(() => {
    if (!initialAthleteId) return 'all';
    return athletes.some((a) => a.id === initialAthleteId) ? initialAthleteId : 'all';
  });
  // Список атлетов и заметки могли измениться, пока экран заметок открыт/в фоне
  // (другая вкладка, синхронизация). Перечитываем стор без затирания черновика
  // редактора: он живёт отдельно, а при сохранении rebase-логика сольёт правки.
  useEffect(() => {
    const refresh = () => {
      const next = readCoachState(ls()).athletes;
      setAthletes(next);
      setAthleteFilter((cur) => {
        if (cur === 'all' || cur === 'none') return cur;
        return next.some((a) => a.id === cur) ? cur : 'all';
      });
      try {
        const read = readCoachNotesResult(ls());
        if (read.damaged) return;
        if (JSON.stringify(read.store.items) !== JSON.stringify(storeRef.current.items)) {
          const cleanup = clearStaleNoteSnoozes(storeRef.current, read.store);
          storeRef.current = read.store;
          setStore(read.store);
          if (!cleanup.ok) {
            const msg = staleCleanupMsg();
            setError(msg);
            setNotice(msg);
            toastStore.error(msg);
          } else {
            const msg = staleCleanupMsg();
            setError((prev) => (prev === msg ? null : prev));
            setNotice((prev) => (prev === msg ? null : prev));
          }
          queueDueNotificationSync();
        } else {
          // Стор не менялся, но общий noteTime/чужие ключи могли оставить
          // осиротевшие time-keyed/legacy snooze — чистим и на focus/storage.
          const prune = pruneStaleNoteSnoozes(read.store);
          if (!prune.ok) {
            const msg = staleCleanupMsg();
            setError(msg);
            setNotice(msg);
            toastStore.error(msg);
          } else {
            const msg = staleCleanupMsg();
            setError((prev) => (prev === msg ? null : prev));
            setNotice((prev) => (prev === msg ? null : prev));
            if (prune.cleared) queueDueNotificationSync();
          }
        }
      } catch {
        /* хранилище недоступно — оставляем текущее состояние */
      }
      try {
        const nextFolders = readCoachNoteFolders(ls());
        if (JSON.stringify(nextFolders.items) !== JSON.stringify(foldersRef.current.items)) {
          foldersRef.current = nextFolders;
          setFolders(nextFolders);
          setFolderFilter((cur) =>
            cur === 'all' || cur === 'none' || nextFolders.items.some((f) => f.id === cur) ? cur : 'all',
          );
        }
      } catch {
        /* реестр папок недоступен — оставляем текущее состояние */
      }
      try {
        const nextLock = readCoachNoteLockSettings(ls());
        if (JSON.stringify(nextLock) !== JSON.stringify(lockSettingsRef.current)) {
          lockSettingsRef.current = nextLock;
          setLockSettings(nextLock);
        }
      } catch {
        /* настройки PIN недоступны — оставляем текущее состояние */
      }
    };
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  const [editor, setEditor] = useState<EditorState | null>(null);
  /** Поля заметки на момент открытия редактора — база для частичного патча. */
  const editorBaseRef = useRef<EditorBase | null>(null);
  /** Последний `apply` записал заметки, но не смог снять устаревшие snooze. */
  const staleCleanupFailedRef = useRef(false);
  /** Markdown-предпросмотр в редакторе (текст заметки при этом не меняется). */
  const [mdPreview, setMdPreview] = useState(false);
  /** Markdown-предпросмотр в карточках (по id, чтобы не трогать соседние). */
  const [cardPreview, setCardPreview] = useState<Record<string, boolean>>({});
  /** История версий заметок (`he_coach_notes_history_v1`). */
  const [historyStore, setHistoryStore] = useState<CoachNoteHistoryStore>(() =>
    readNoteHistory(ls(), storeRef.current),
  );
  const historyRef = useRef<CoachNoteHistoryStore>(historyStore);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySelectedId, setHistorySelectedId] = useState<string | null>(null);
  /** Подтверждение восстановления/очистки истории (два тапа, как у удаления). */
  const [historyConfirm, setHistoryConfirm] = useState<'restore' | 'clear' | null>(null);
  // Приватность: при монтировании вычищаем из хранилища истории записи
  // удалённых/заблокированных/отсутствующих заметок (например, после «Забыть всех»).
  useEffect(() => {
    try {
      const raw = readNoteHistory(ls());
      const visible = readNoteHistory(ls(), storeRef.current);
      if (visible.items.length !== raw.items.length && writeNoteHistoryChecked(ls(), visible)) {
        historyRef.current = visible;
        setHistoryStore(visible);
      }
    } catch {
      /* хранилище недоступно — оставляем пустую/текущую историю */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Заблокированная заметка открыта в редакторе, но PIN ещё не подтверждён. */
  const [editorUnlocked, setEditorUnlocked] = useState(true);
  const [editorPin, setEditorPin] = useState('');
  const [editorLockError, setEditorLockError] = useState<string | null>(null);
  const [editorUnlockBusy, setEditorUnlockBusy] = useState(false);
  /** Активные заметки или корзина — как два списка TickTick. */
  const [viewMode, setViewMode] = useState<'active' | 'trash'>('active');
  /** Выбранный тег; 'all' — без фильтра. */
  const [tagFilter, setTagFilter] = useState<string>('all');
  /** Быстрый фильтр по сроку/приоритету/закреплению (только для активных заметок). */
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [sortBy, setSortBy] = useState<CoachNoteSort>(readStoredSort);
  const [error, setError] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  /** Подтверждение окончательного удаления — отдельно от «в корзину». */
  const [confirmPurgeId, setConfirmPurgeId] = useState<string | null>(null);
  const [confirmPurgeTrash, setConfirmPurgeTrash] = useState(false);
  /** Короткое подтверждение действия («в корзине», «восстановлено»). */
  const [notice, setNotice] = useState<string | null>(null);
  /** Режим «выделить → групповое действие» (как в TickTick). */
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  /** Подтверждать «удалить навсегда» — как у одиночного удаления. */
  const [batchPurge, setBatchPurge] = useState(false);
  // Подтверждение необратимого удаления не должно пережить смену набора:
  // иначе следующий тап по «Удалить навсегда» снесёт уже другую заметку.
  useEffect(() => {
    setBatchPurge(false);
  }, [selected]);
  /** Статус «поделиться/сохранить» для последнего вложения. */
  const [shareNote, setShareNote] = useState<string | null>(null);
  /** Заметка, у которой открыт быстрый срок: «Сегодня» / «На неделю». */
  const [dueMenuFor, setDueMenuFor] = useState<string | null>(null);
  /** Заметка, у которой открыто меню «Отложить напоминание» (snooze). */
  const [snoozeMenuFor, setSnoozeMenuFor] = useState<string | null>(null);
  /** Раскрытые списки выбора (нативный select в APK-WebView неудобен). */
  const [filterOpen, setFilterOpen] = useState(false);
  const [editorAthleteOpen, setEditorAthleteOpen] = useState(false);
  const [editorFolderOpen, setEditorFolderOpen] = useState(false);
  /** Пока файлы уходят, второй тап не должен запускать второй шаринг. */
  const [sharingNote, setSharingNote] = useState(false);
  /** Шаг 1 импорта: разобранный файл ждёт подтверждения (до него ничего не пишем). */
  const [importPending, setImportPending] = useState<{
    items: CoachNote[];
    folders: CoachNoteFolder[];
    skipped: number;
    attachmentsDropped: number;
    fileName: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  // Меню срока принадлежит одному списку: при смене «Заметки/Корзина»,
  // включении выбора, поиска/фильтров или сортировки оно закрывается, иначе
  // висело бы над чужой (или уже скрытой) строкой.
  useEffect(() => {
    setDueMenuFor(null);
    setSnoozeMenuFor(null);
  }, [viewMode, selectMode, query, athleteFilter, tagFilter, quickFilter, folderFilter, sortBy]);
  /** Активные отложенные напоминания — нужны меню, чтобы честно показать «Сбросить». */
  const snoozeMap = useMemo<Record<string, number>>(
    () => (snoozeMenuFor ? readNotifySnooze(ls()) : {}),
    [snoozeMenuFor],
  );
  /** Сколько занимают файлы заметок — по нему видно, что квота не бесконечна. */
  const [mediaTotal, setMediaTotal] = useState(0);
  /** Второй тап по «удалить все вложения» — подтверждение (как у заметки). */
  const [confirmClearMedia, setConfirmClearMedia] = useState(false);

  /* ── Медиа, загруженное из IndexedDB (для списка) ─────────────────── */
  const [media, setMedia] = useState<Record<string, MediaView>>({});
  /** Тик перезагрузки медиа после копирования байтов (кэш уже сброшен). */
  const [mediaReload, setMediaReload] = useState(0);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  /** Элемент, с которого открыли просмотр: после закрытия возвращаем фокус. */
  const viewerTriggerRef = useRef<HTMLElement | null>(null);
  const viewerDialogRef = useRef<HTMLDivElement | null>(null);
  const viewerCloseRef = useRef<HTMLButtonElement | null>(null);
  const openViewer = (next: ViewerState) => {
    const active = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    viewerTriggerRef.current = active && active !== document.body ? active : null;
    setViewer(next);
  };

  /* ── Запись голоса ───────────────────────────────────────────────── */
  const [recording, setRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const recStartedRef = useRef(0);
  /** Запись брошена (закрыли редактор/сохранили): её результат не прикладываем. */
  const discardRecordingRef = useRef(false);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recAutoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const voiceInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  /* ── Диктовка (речь → текст) и озвучка (текст → речь) ────────────── */
  const [dictation, setDictation] = useState<DictationState>('idle');
  /** Промежуточная гипотеза распознавания — показываем, что нас слышат. */
  const [interim, setInterim] = useState('');
  /** Отказ из-за разрешения: показываем кнопку «Настройки микрофона». */
  const [micSettingsNeeded, setMicSettingsNeeded] = useState(false);
  const dictationRef = useRef<{ stop: () => void } | null>(null);
  /** Старт диктовки асинхронный: двойной тап не должен поднять второй микрофон. */
  const dictationStartingRef = useRef(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  /** Номер текущей озвучки: поздний onEnd прошлой не должен гасить новую. */
  const speakSeqRef = useRef(0);

  // Первый рендер — по web-API, затем уточняем нативным мостом APK: в WebView
  // распознавания нет, но системный SpeechRecognizer есть. Так кнопка не
  // «мигает» и не обещает того, чего нет.
  const [speech, setSpeech] = useState(() => speechSupportSync());
  const dictationSupported = speech.dictation !== 'none';
  const speechOutputSupported = speech.speak !== 'none';
  const desktopCultures =
    speech.dictation === 'desktop' && speech.cultures && speech.cultures.length > 1 ? speech.cultures : null;

  const nameOf = (id: string | null): string =>
    id ? (athletes.find((a) => a.id === id)?.name ?? L('атлет удалён')) : '';

  /* ── Кастомные listbox: клавиатура, клик снаружи, возврат фокуса ───── */
  const filterWrapRef = useRef<HTMLDivElement | null>(null);
  const filterTriggerRef = useRef<HTMLButtonElement | null>(null);
  const filterOptions = useMemo(
    () => [
      { value: 'all', label: L('Все атлеты') },
      { value: 'none', label: L('Без атлета') },
      ...athletes.map((a) => ({ value: a.id, label: a.name })),
    ],
    [athletes, locale],
  );
  const filterListbox = useListboxNav({
    open: filterOpen,
    setOpen: setFilterOpen,
    optionCount: filterOptions.length,
    selectedIndex: filterOptions.findIndex((o) => o.value === athleteFilter),
    onSelect: (index) => {
      const option = filterOptions[index];
      if (option) setAthleteFilter(option.value);
    },
    wrapRef: filterWrapRef,
    triggerRef: filterTriggerRef,
  });

  const athleteWrapRef = useRef<HTMLDivElement | null>(null);
  const athleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const editorAthleteOptions = useMemo(() => {
    if (!editor) return [] as Array<{ value: string; label: string }>;
    return [
      { value: '', label: L('Без атлета (общая)') },
      /* Удалённого атлета показываем честно, чтобы привязку можно было снять. */
      ...(editor.athleteId && !athletes.some((a) => a.id === editor.athleteId)
        ? [{ value: editor.athleteId, label: nameOf(editor.athleteId) }]
        : []),
      ...athletes.map((a) => ({ value: a.id, label: a.name })),
    ];
  }, [editor, athletes, locale]);
  const editorAthleteListbox = useListboxNav({
    open: editorAthleteOpen,
    setOpen: setEditorAthleteOpen,
    optionCount: editorAthleteOptions.length,
    selectedIndex: editorAthleteOptions.findIndex((o) => o.value === (editor?.athleteId ?? '')),
    onSelect: (index) => {
      const option = editorAthleteOptions[index];
      if (!option) return;
      setEditor((s) => (s ? { ...s, athleteId: option.value } : s));
    },
    wrapRef: athleteWrapRef,
    triggerRef: athleteTriggerRef,
  });

  const folderWrapRef = useRef<HTMLDivElement | null>(null);
  const folderTriggerRef = useRef<HTMLButtonElement | null>(null);
  const editorFolderId =
    editor && editor.folderId && folders.items.some((f) => f.id === editor.folderId && !f.smart) ? editor.folderId : '';
  const editorFolderOptions = useMemo(() => {
    if (!editor) return [] as Array<{ value: string; label: string; color?: string }>;
    return [
      { value: '', label: L('Без папки') },
      // Умные папки — представления по правилам, а не контейнеры для заметок.
      ...folders.items.filter((f) => !f.smart).map((f) => ({ value: f.id, label: f.name, color: f.color })),
    ];
  }, [editor, folders, locale]);
  const editorFolderListbox = useListboxNav({
    open: editorFolderOpen,
    setOpen: setEditorFolderOpen,
    optionCount: editorFolderOptions.length,
    selectedIndex: editorFolderOptions.findIndex((o) => o.value === editorFolderId),
    onSelect: (index) => {
      const option = editorFolderOptions[index];
      if (!option) return;
      setEditor((s) => (s ? { ...s, folderId: option.value } : s));
    },
    wrapRef: folderWrapRef,
    triggerRef: folderTriggerRef,
  });

  /* ── Быстрый срок: Esc и клик снаружи закрывают меню ──────────────── */
  const dueTriggerRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  useEffect(() => {
    if (!dueMenuFor) return;
    const id = dueMenuFor;
    const closeMenu = (returnFocus: boolean) => {
      setDueMenuFor((cur) => (cur === id ? null : cur));
      if (returnFocus) dueTriggerRefs.current.get(id)?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeMenu(true);
    };
    const onOutside = (event: Event) => {
      const target = event.target as Element | null;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('[data-notes="due-quick"], [data-notes="due-menu"]')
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
  }, [dueMenuFor]);

  // Аппаратная «назад» (APK) закрывает меню срока, не выбрасывая с экрана.
  useAndroidBackHandler(!!dueMenuFor, () => {
    if (!dueMenuFor) return;
    const id = dueMenuFor;
    setDueMenuFor((cur) => (cur === id ? null : cur));
    dueTriggerRefs.current.get(id)?.focus();
  });

  /* ── Snooze: компактное меню «Отложить напоминание» ───────────────── */
  const snoozeTriggerRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const snoozeMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!snoozeMenuFor) return;
    const id = snoozeMenuFor;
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
        target.closest('[data-notes="snooze"], [data-notes="snooze-menu"]')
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

  /**
   * Предпросмотр вложения в редакторе: для нового файла — свой dataUrl/blob:,
   * для уже сохранённого — из кэша (он мог догрузиться уже после открытия).
   */
  const draftPreview = (a: DraftAttachment): string => a.previewUrl || (a.pending ? '' : (media[a.id]?.src ?? ''));

  /**
   * Успешный статус действия после `apply`: если очистка устаревших snooze не
   * удалась, оставляем честное предупреждение, а не «всё сохранено».
   */
  const setNoticeAfterApply = (msg: string): void => {
    const warn = L(STALE_SNOOZE_CLEANUP_FAIL);
    setNotice((prev) => (prev === warn ? prev : msg));
  };

  const apply = (next: CoachNotesStore): boolean => {
    // Другая вкладка/синк могли изменить стор, пока мы не смотрели: перед
    // записью накатываем локальное действие на актуальные данные, чтобы не
    // потерять чужие добавления/правки (rebase не мутирует входы).
    const base = storeRef.current;
    let toWrite = next;
    try {
      const latest = readCoachNotesResult(ls());
      if (!latest.damaged && JSON.stringify(latest.store.items) !== JSON.stringify(base.items)) {
        toWrite = rebaseCoachNotes(base, next, latest.store);
      }
    } catch {
      /* не удалось перечитать — пишем как есть */
    }
    // Копию повреждённого значения движок откладывает сам — при любой записи.
    if (!writeCoachNotesChecked(ls(), toWrite)) {
      setError(L(QUOTA_FAIL));
      // Действия из списка (закрепить/в корзину) не показывают блок ошибки редактора —
      // поэтому то же сообщение уходит в общий статус.
      setNotice(L(QUOTA_FAIL));
      return false;
    }
    // Смена срока/корзина/удаление/восстановление делают старый snooze-ключ
    // неактуальным — снимаем его до пересборки расписания уведомлений.
    // Сбой очистки не глотаем: иначе действие выглядело бы успешным, а старый
    // ключ остался бы в хранилище и сработал позже.
    const cleanup = clearStaleNoteSnoozes(base, toWrite);
    staleCleanupFailedRef.current = !cleanup.ok;
    storeRef.current = toWrite;
    setStore(toWrite);
    if (!cleanup.ok) {
      const msg = L(STALE_SNOOZE_CLEANUP_FAIL);
      setError(msg);
      setNotice(msg);
      toastStore.error(msg);
    } else {
      const staleMsg = L(STALE_SNOOZE_CLEANUP_FAIL);
      // Прошлые отказы больше не актуальны: запись состоялась.
      setError((prev) => (prev === QUOTA_FAIL || prev === QUOTA_FAIL_EN || prev === staleMsg ? null : prev));
      setNotice((prev) =>
        prev === QUOTA_FAIL ||
        prev === QUOTA_FAIL_EN ||
        prev === DAMAGED_NOTICE ||
        prev === DAMAGED_NOTICE_EN ||
        prev === staleMsg
          ? null
          : prev,
      );
    }
    // Сроки заметок поменялись — пересобираем расписание напоминаний отложенно
    // (серия правок схлопывается в один пересчёт; гейты прав/мастера — внутри).
    queueDueNotificationSync();
    return true;
  };

  /**
   * Запись истории версий: сбой хранилища не должен валить сохранение заметки —
   * честно сообщаем в статусе и оставляем прежнюю историю в памяти.
   */
  const writeHistory = (next: CoachNoteHistoryStore): boolean => {
    let ok = false;
    try {
      ok = writeNoteHistoryChecked(ls(), next);
    } catch {
      ok = false;
    }
    if (!ok) {
      setNotice(L('Не удалось сохранить историю версий — проверьте хранилище.'));
      return false;
    }
    historyRef.current = next;
    setHistoryStore(next);
    return true;
  };

  /** Очистить историю версий для одной/нескольких заметок (лок + удаление). */
  const clearHistoryFor = (ids: string | readonly string[]): void => {
    const list = typeof ids === 'string' ? [ids] : ids;
    const wanted = new Set(list);
    if (!historyRef.current.items.some((r) => wanted.has(r.noteId))) return;
    let next = historyRef.current;
    for (const id of list) next = clearNoteHistory(next, id);
    writeHistory(next);
  };

  /** Запись реестра папок с проверкой обратного чтения и честным отказом. */
  const writeFoldersChecked = (next: CoachNoteFolderStore): boolean => {
    if (!writeCoachNoteFoldersChecked(ls(), next)) {
      setError(L(QUOTA_FAIL));
      setNotice(L(QUOTA_FAIL));
      return false;
    }
    foldersRef.current = next;
    setFolders(next);
    return true;
  };

  /** Запись настроек PIN-замка (в ключ идут только соль/хэш, не сам PIN). */
  const applyLockSettings = (next: CoachNoteLockSettings): boolean => {
    if (!writeCoachNoteLockSettings(ls(), next)) {
      setLockSetupError(L('Не удалось сохранить PIN — проверьте хранилище устройства.'));
      return false;
    }
    lockSettingsRef.current = next;
    setLockSettings(next);
    return true;
  };

  /** Установка или смена PIN заметок (смена требует текущий PIN). */
  const saveLockSetup = async () => {
    if (lockSetupBusy) return;
    setLockSetupError(null);
    if (normalizeNotePin(lockSetupPin) === null) {
      setLockSetupError(
        pick(
          locale,
          `PIN — ровно ${COACH_NOTE_PIN_LENGTH} цифры.`,
          `PIN must be exactly ${COACH_NOTE_PIN_LENGTH} digits.`,
        ),
      );
      return;
    }
    const current = lockSettingsRef.current;
    const configured = hasCoachNotePin(current);
    setLockSetupBusy(true);
    try {
      if (configured) {
        if (normalizeNotePin(lockSetupCurrentPin) === null) {
          setLockSetupError(L('Введите текущий PIN из 4 цифр.'));
          return;
        }
        const ok = await verifyCoachNotePin(current, lockSetupCurrentPin);
        if (!ok) {
          setLockSetupError(L('Неверный текущий PIN.'));
          return;
        }
      }
      const res = await createCoachNoteLock(lockSetupPin);
      if (res.error || !res.settings) {
        setLockSetupError(L('PIN не сохранён — попробуйте ещё раз.'));
        return;
      }
      if (!applyLockSettings(res.settings)) return;
      setLockSetupCurrentPin('');
      setLockSetupPin('');
      setLockSetupError(null);
      if (configured) {
        setNotice(L('PIN заметок изменён.'));
      } else if (pendingLockEnableRef.current && editor) {
        pendingLockEnableRef.current = false;
        setEditor((s) => (s ? { ...s, locked: true } : s));
        setNotice(L('PIN заметок установлен — заметка будет заблокирована после сохранения.'));
      } else {
        setNotice(L('PIN заметок установлен.'));
      }
    } finally {
      setLockSetupBusy(false);
    }
  };

  /** Удаление PIN: требует текущий PIN и снимает замок со всех заметок. */
  const clearNotePin = async () => {
    if (lockSetupBusy) return;
    setLockSetupError(null);
    const current = lockSettingsRef.current;
    if (!hasCoachNotePin(current)) {
      setLockSetupError(L('PIN заметок не задан.'));
      return;
    }
    if (normalizeNotePin(lockSetupCurrentPin) === null) {
      setLockSetupError(L('Введите текущий PIN из 4 цифр.'));
      return;
    }
    setLockSetupBusy(true);
    try {
      const ok = await verifyCoachNotePin(current, lockSetupCurrentPin);
      if (!ok) {
        setLockSetupError(L('Неверный текущий PIN.'));
        return;
      }
      const prevNotes = storeRef.current;
      const unlockedNotes = unlockAllCoachNotes(prevNotes);
      if (unlockedNotes !== prevNotes && !apply(unlockedNotes)) {
        setLockSetupError(L('Не удалось снять блокировку с заметок — PIN не удалён.'));
        return;
      }
      const next = disableCoachNoteLock(current);
      if (!writeCoachNoteLockSettings(ls(), next)) {
        if (unlockedNotes !== prevNotes) apply(prevNotes);
        setLockSetupError(L('Не удалось удалить PIN — проверьте хранилище устройства.'));
        return;
      }
      lockSettingsRef.current = next;
      setLockSettings(next);
      setLockSetupCurrentPin('');
      setLockSetupPin('');
      setLockSetupError(null);
      setEditorUnlocked(true);
      setEditorLockError(null);
      setNoticeAfterApply(L('PIN заметок удалён — блокировка снята со всех заметок.'));
    } finally {
      setLockSetupBusy(false);
    }
  };

  const folderErrorText = (code: string | null): string =>
    (code && FOLDER_ERROR_TEXT[code]
      ? pick(locale, FOLDER_ERROR_TEXT[code], FOLDER_ERROR_TEXT_EN[code] ?? FOLDER_ERROR_TEXT[code])
      : null) || L('Не удалось сохранить папку.');

  const resetSmartDrafts = () => {
    setFolderSmartTagDraft('');
    setFolderSmartReminderDraft(false);
    setFolderSmartAttachmentsDraft(false);
    setFolderSmartPriorityDraft('');
    setFolderSmartQueryDraft('');
  };

  const openFolderCreate = () => {
    setFoldersOpen(true);
    setFolderForm({ mode: 'create', smart: false });
    setFolderNameDraft('');
    setFolderColorDraft(null);
    resetSmartDrafts();
    setFolderError(null);
    setConfirmFolderDeleteId(null);
  };

  const openSmartFolderCreate = () => {
    setFoldersOpen(true);
    setFolderForm({ mode: 'create', smart: true });
    setFolderNameDraft('');
    setFolderColorDraft(null);
    resetSmartDrafts();
    setFolderError(null);
    setConfirmFolderDeleteId(null);
  };

  const openFolderRename = (folder: CoachNoteFolder) => {
    setFoldersOpen(true);
    setFolderForm({ mode: 'rename', id: folder.id, smart: !!folder.smart });
    setFolderNameDraft(folder.name);
    setFolderColorDraft(folder.color ?? null);
    const smart = folder.smart;
    setFolderSmartTagDraft(smart?.tag ?? '');
    setFolderSmartReminderDraft(smart?.hasReminder === true);
    setFolderSmartAttachmentsDraft(smart?.hasAttachments === true);
    setFolderSmartPriorityDraft(smart?.priority ?? '');
    setFolderSmartQueryDraft(smart?.query ?? '');
    setFolderError(null);
    setConfirmFolderDeleteId(null);
  };

  const closeFolderForm = () => {
    setFolderForm(null);
    setFolderNameDraft('');
    setFolderColorDraft(null);
    resetSmartDrafts();
    setFolderError(null);
  };

  const submitFolderForm = () => {
    if (!folderForm) return;
    const smartOn = folderForm.smart;
    let smart: CoachNoteFolderSmart | undefined;
    if (smartOn) {
      smart = normalizeNoteFolderSmart({
        tag: folderSmartTagDraft,
        ...(folderSmartReminderDraft ? { hasReminder: true } : {}),
        ...(folderSmartAttachmentsDraft ? { hasAttachments: true } : {}),
        ...(folderSmartPriorityDraft ? { priority: folderSmartPriorityDraft } : {}),
        query: folderSmartQueryDraft,
      });
      if (!smart) {
        setFolderError(L('Задайте хотя бы одно условие умной папки: тег, напоминание, вложения, приоритет или текст.'));
        return;
      }
    }
    const input = smartOn
      ? { name: folderNameDraft, color: folderColorDraft, smart }
      : { name: folderNameDraft, color: folderColorDraft };
    const res =
      folderForm.mode === 'create'
        ? addCoachNoteFolder(foldersRef.current, input)
        : updateCoachNoteFolder(foldersRef.current, folderForm.id, input);
    if (res.error) {
      setFolderError(folderErrorText(res.error));
      return;
    }
    if (folderForm.mode === 'rename' && res.store === foldersRef.current) {
      setFolderError(null);
      setFolderForm(null);
      return;
    }
    if (!writeFoldersChecked(res.store)) {
      setFolderError(L(QUOTA_FAIL));
      return;
    }
    setFolderError(null);
    setFolderForm(null);
    setFolderNameDraft('');
    setFolderColorDraft(null);
    resetSmartDrafts();
    setNotice(
      folderForm.mode === 'create'
        ? smartOn
          ? pick(
              locale,
              `Умная папка «${res.folder?.name ?? folderNameDraft.trim()}» создана.`,
              `Smart folder “${res.folder?.name ?? folderNameDraft.trim()}” created.`,
            )
          : pick(
              locale,
              `Папка «${res.folder?.name ?? folderNameDraft.trim()}» создана.`,
              `Folder “${res.folder?.name ?? folderNameDraft.trim()}” created.`,
            )
        : smartOn
          ? L('Умная папка обновлена.')
          : L('Папка переименована.'),
    );
  };

  /**
   * Удаление папки (два шага): реестр чистится, заметки из папки остаются и
   * переносятся в «Без папки». Обе записи проверяются; при отказе заметок
   * папка не удаляется, при отказе реестра снятие папки с заметок откатывается.
   */
  const deleteFolder = (id: string) => {
    if (confirmFolderDeleteId !== id) {
      setConfirmFolderDeleteId(id);
      setFolderError(null);
      return;
    }
    setConfirmFolderDeleteId(null);
    const prevFolders = foldersRef.current;
    const prevStore = storeRef.current;
    const nextFolders = removeCoachNoteFolder(prevFolders, id);
    if (nextFolders === prevFolders) {
      setFolderError(folderErrorText('not_found'));
      return;
    }
    const folder = prevFolders.items.find((f) => f.id === id);
    const affected = prevStore.items.filter(
      (n) => (typeof n.folderId === 'string' ? n.folderId.trim() : '') === id,
    ).length;
    const nextStore = clearCoachNoteFolder(prevStore, id);
    const notesChanged = nextStore !== prevStore;
    if (notesChanged && !apply(nextStore)) {
      setFolderError(L(QUOTA_FAIL));
      return;
    }
    const storage = ls();
    if (!writeCoachNoteFoldersChecked(storage, nextFolders)) {
      // Папка не удалилась — откатываем снятие папки с заметок, чтобы не
      // оставить «полуудалённое» состояние и не соврать, что всё сохранилось.
      if (notesChanged && writeCoachNotesChecked(storage, prevStore)) {
        storeRef.current = prevStore;
        setStore(prevStore);
      }
      setError(L(QUOTA_FAIL));
      setNotice(L(QUOTA_FAIL));
      setFolderError(L(QUOTA_FAIL));
      return;
    }
    foldersRef.current = nextFolders;
    setFolders(nextFolders);
    setFolderFilter((cur) => (cur === id ? 'all' : cur));
    if (editor && editor.folderId === id) {
      setEditor((s) => (s ? { ...s, folderId: '' } : s));
    }
    setFolderError(null);
    setNoticeAfterApply(
      affected > 0
        ? pick(
            locale,
            `Папка «${folder?.name ?? ''}» удалена — заметки перенесены в «Без папки».`,
            `Folder “${folder?.name ?? ''}” deleted — notes moved to “No folder”.`,
          )
        : pick(locale, `Папка «${folder?.name ?? ''}» удалена.`, `Folder “${folder?.name ?? ''}” deleted.`),
    );
  };

  /* ── Drag-and-drop заметки на чип папки ───────────────────────────── */

  const readDraggedNoteId = (e: React.DragEvent): string => {
    const dt = e.dataTransfer as DataTransfer | null | undefined;
    let fromDt = '';
    try {
      fromDt = dt && typeof dt.getData === 'function' ? dt.getData('text/plain') : '';
    } catch {
      fromDt = '';
    }
    return dragNoteId || fromDt || '';
  };

  const startNoteDrag = (e: React.DragEvent, noteId: string) => {
    setDragNoteId(noteId);
    try {
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', noteId);
      }
    } catch {
      /* WebView без dataTransfer — id уже в state */
    }
  };

  const moveNoteToFolder = (noteId: string, folderId: string | null, folderLabel: string) => {
    const prev = storeRef.current;
    const note = prev.items.find((n) => n.id === noteId);
    if (!note || isCoachNoteDeleted(note)) return;
    const currentFolder = typeof note.folderId === 'string' && note.folderId.trim() ? note.folderId.trim() : null;
    if (currentFolder === folderId) return;
    const next = updateCoachNote(prev, noteId, { folderId });
    if (next === prev) return;
    if (!apply(next)) return;
    setError((e) => (e === QUOTA_FAIL || e === QUOTA_FAIL_EN ? null : e));
    setNoticeAfterApply(
      folderId
        ? pick(locale, `Заметка перенесена в папку «${folderLabel}».`, `Note moved to folder “${folderLabel}”.`)
        : pick(locale, 'Заметка перенесена в «Без папки».', 'Note moved to “No folder”.'),
    );
  };

  const dropNoteOnFolder = (e: React.DragEvent, folder: string) => {
    e.preventDefault();
    const id = readDraggedNoteId(e);
    setDragNoteId(null);
    if (!id || folder === 'all') return;
    if (folder === 'none') {
      moveNoteToFolder(id, null, '');
      return;
    }
    const target = foldersRef.current.items.find((f) => f.id === folder);
    // Умная папка — представление по правилам, а не контейнер: переносить в неё нечего.
    if (!target || target.smart) return;
    moveNoteToFolder(id, folder, target.name);
  };

  /**
   * Быстрый срок из списка: перенос заметки в «Сегодня»/«На неделю» без открытия
   * редактора (как быстрая дата в TickTick). null — снять срок.
   */
  const setDueQuick = (note: CoachNote, dueAt: string | null) => {
    setDueMenuFor(null);
    const next = updateCoachNote(storeRef.current, note.id, { dueAt });
    if (next === storeRef.current) return;
    if (!apply(next)) return;
    dueTriggerRefs.current.get(note.id)?.focus();
    setNoticeAfterApply(
      dueAt
        ? pick(
            locale,
            `Срок: ${dueAt === localDayISO() ? 'сегодня' : `до ${fmtDate(dueAt, locale)}`}`,
            `Due: ${dueAt === localDayISO() ? 'today' : `by ${fmtDate(dueAt, locale)}`}`,
          )
        : L('Срок снят'),
    );
  };

  /**
   * Snooze разового напоминания заметки: срок и сама заметка не меняются,
   * откладывается только ближайшее срабатывание (`he_notify_snooze_v1`).
   * null — снять отложенное. Запись честная: при отказе хранилища — QUOTA_FAIL.
   */
  const applyNoteSnooze = (note: CoachNote, untilMs: number | null) => {
    setSnoozeMenuFor(null);
    const info = noteSnoozeInfo(note);
    if (!info) {
      snoozeTriggerRefs.current.get(note.id)?.focus();
      return;
    }
    const { timeKeys, legacyKey } = info;
    const keys = timeKeys.length > 0 ? timeKeys : [info.timeKey];
    const storage = ls();
    if (untilMs == null) {
      // Снятие отложенного — чистка хранилища, а не постановка напоминания:
      // мастер/notes здесь не гейты, иначе после выключения напоминаний
      // запись осталась бы навсегда и сработала позже при повторном включении.
      const rawBefore = readNotifySnoozeRaw(storage);
      const toClear: string[] = [];
      for (const key of keys) {
        if (typeof rawBefore[key] === 'number' && !toClear.includes(key)) toClear.push(key);
      }
      if (!keys.includes(legacyKey) && typeof rawBefore[legacyKey] === 'number' && !toClear.includes(legacyKey)) {
        toClear.push(legacyKey);
      }
      const cleared: string[] = [];
      let ok = true;
      for (const key of toClear) {
        if (clearNotifySnooze(key, storage)) cleared.push(key);
        else {
          ok = false;
          break;
        }
      }
      snoozeTriggerRefs.current.get(note.id)?.focus();
      if (!ok) {
        // Откат уже снятых ключей: частично снятая отложка не должна выглядеть
        // как «снято» или тихо исчезнуть.
        let rolledBack = true;
        for (const key of cleared) {
          if (!setNotifySnooze(key, rawBefore[key], storage)) rolledBack = false;
        }
        const msg = rolledBack
          ? L(QUOTA_FAIL)
          : pick(
              locale,
              'Не хватило места в хранилище: отложенное напоминание снято не полностью — проверьте хранилище.',
              'Not enough storage: the snoozed reminder was not fully cleared — check storage.',
            );
        setError(msg);
        setNotice(msg);
        toastStore.error(msg);
        return;
      }
      setError((prev) => (prev === QUOTA_FAIL || prev === QUOTA_FAIL_EN ? null : prev));
      setNotice(L('Отложенное напоминание снято'));
      queueDueNotificationSync();
      return;
    }
    const prefs = readNotifyPrefsSafe();
    if (!isMasterNotificationsEnabled() || prefs.notes !== true) {
      snoozeTriggerRefs.current.get(note.id)?.focus();
      setNotice(L('Напоминания заметок выключены — отложить нельзя'));
      return;
    }
    const written: string[] = [];
    let writeFailed = false;
    for (const key of keys) {
      if (!setNotifySnooze(key, untilMs, storage)) {
        writeFailed = true;
        break;
      }
      written.push(key);
    }
    if (writeFailed) {
      // Не оставляем частично записанные времена: откат уже поставленных.
      let rolledBack = true;
      for (const done of written) {
        if (!clearNotifySnooze(done, storage)) rolledBack = false;
      }
      snoozeTriggerRefs.current.get(note.id)?.focus();
      const msg = rolledBack
        ? L(QUOTA_FAIL)
        : pick(
            locale,
            'Не хватило места в хранилище: отложенное напоминание не сохранено и не откатилось — проверьте хранилище.',
            'Not enough storage: the snoozed reminder was not saved and could not be rolled back — check storage.',
          );
      setError(msg);
      setNotice(msg);
      toastStore.error(msg);
      return;
    }
    snoozeTriggerRefs.current.get(note.id)?.focus();
    // Старый legacy-ключ без времени не должен перекрыть новое время заметки
    // после того, как time-keyed запись истечёт/будет снята.
    if (!keys.includes(legacyKey)) {
      const rawAfter = readNotifySnoozeRaw(storage);
      if (typeof rawAfter[legacyKey] === 'number' && !clearNotifySnooze(legacyKey, storage)) {
        // Старый legacy-ключ перекрыл бы новое время — откатываем новые записи
        // и проверяем сам откат, чтобы не соврать «изменение не сохранено».
        let rolledBack = true;
        for (const done of written) {
          if (!clearNotifySnooze(done, storage)) rolledBack = false;
        }
        const msg = rolledBack
          ? L('Не удалось обновить отложенное напоминание — проверьте хранилище.')
          : pick(
              locale,
              'Не удалось обновить отложенное напоминание, и новая запись не откатилась — проверьте хранилище.',
              'Could not update the snoozed reminder, and the new entry could not be rolled back — check storage.',
            );
        setError(msg);
        setNotice(msg);
        toastStore.error(msg);
        return;
      }
    }
    setError((prev) => (prev === QUOTA_FAIL || prev === QUOTA_FAIL_EN ? null : prev));
    // Показываем реальное время: если отложенное время попадёт в тихие часы,
    // ядро перенесёт его на конец интервала — notice не должен врать «00:30»,
    // когда напоминание придёт в 08:00.
    const effectiveMs = shiftTimeOutOfQuietHours(untilMs, prefs, Date.now());
    const d = new Date(effectiveMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const sameDay = d.toDateString() === new Date().toDateString();
    setNotice(
      sameDay
        ? pick(locale, `Напоминание отложено до ${hh}:${mm}`, `Reminder snoozed until ${hh}:${mm}`)
        : pick(
            locale,
            `Напоминание отложено до ${hh}:${mm} (${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')})`,
            `Reminder snoozed until ${hh}:${mm} (${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')})`,
          ),
    );
    queueDueNotificationSync();
  };

  /** Переключить выделение строки в списке; пустой выбор снимает и подтверждение удаления. */
  const toggleSelected = (id: string) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    if (next.length === 0) setBatchPurge(false);
  };

  /** «В корзину» по выделенным — то же, что одиночное действие. */
  const batchTrash = () => {
    if (selected.length === 0) return;
    const prev = storeRef.current;
    // Stale id (уже удалённые/чужие списку) не считаем: иначе врали бы счётчики.
    const candidates = selected.filter((id) => {
      const n = prev.items.find((x) => x.id === id);
      return Boolean(n) && !isCoachNoteDeleted(n!);
    });
    const before = countLiveCoachNotes(prev);
    const next = trashCoachNotes(prev, candidates);
    const moved = next === prev ? 0 : before - countLiveCoachNotes(next);
    const full = moved < candidates.length;
    setSelected([]);
    setSelectMode(false);
    if (moved === 0) {
      setNotice(full ? L('Корзина заполнена: очистите её, чтобы удалять заметки.') : L('Нечего переносить в корзину.'));
      return;
    }
    if (!apply(next)) return;
    // В корзину — история версий реально перенесённых заметок больше не нужна.
    const movedIds = candidates.filter((id) => {
      const moved = storeRef.current.items.find((x) => x.id === id);
      return !!moved && isCoachNoteDeleted(moved);
    });
    clearHistoryFor(movedIds);
    // Открытый редактор удалённой заметки писал бы в корзину (правка отклоняется).
    if (editor && selected.includes(editor.id ?? '')) closeEditor();
    const left = candidates.length - moved;
    setNoticeAfterApply(
      left > 0
        ? pick(
            locale,
            `В корзину: ${moved}. Корзина заполнена — остались: ${left}.`,
            `Moved to trash: ${moved}. Trash full — remaining: ${left}.`,
          )
        : pick(locale, `В корзину: ${moved}`, `Moved to trash: ${moved}`),
    );
  };

  /** «Восстановить» по выделенным из корзины (лимит живых держит движок). */
  const batchRestore = () => {
    if (selected.length === 0) return;
    const prev = storeRef.current;
    const candidates = selected.filter((id) => {
      const n = prev.items.find((x) => x.id === id);
      return Boolean(n) && isCoachNoteDeleted(n!);
    });
    const before = countLiveCoachNotes(prev);
    const next = restoreCoachNotes(prev, candidates);
    const restored = next === prev ? 0 : countLiveCoachNotes(next) - before;
    setSelected([]);
    setSelectMode(false);
    setBatchPurge(false);
    if (restored === 0) {
      setNotice(
        candidates.length === 0
          ? L('В корзине этих заметок уже нет.')
          : pick(
              locale,
              `Лимит ${COACH_NOTES_MAX} живых заметок: освободите место, чтобы вернуть.`,
              `Limit of ${COACH_NOTES_MAX} live notes: free up space to restore.`,
            ),
      );
      return;
    }
    if (!apply(next)) return;
    const left = candidates.length - restored;
    setNoticeAfterApply(
      left > 0
        ? pick(
            locale,
            `Восстановлено: ${restored}. Не поместились в лимит: ${left}.`,
            `Restored: ${restored}. Over the limit: ${left}.`,
          )
        : pick(locale, `Восстановлено: ${restored}`, `Restored: ${restored}`),
    );
  };

  /** «Удалить навсегда» по выделенным — подтверждение отдельно. */
  const batchPurgeNow = () => {
    if (selected.length === 0) return;
    const ids = [...selected];
    const before = storeRef.current.items.length;
    let s = storeRef.current;
    for (const id of ids) s = purgeCoachNote(s, id);
    const purged = before - s.items.length;
    setSelected([]);
    setSelectMode(false);
    setBatchPurge(false);
    if (purged === 0) return;
    if (!apply(s)) return;
    clearHistoryFor(ids);
    if (editor && ids.includes(editor.id ?? '')) closeEditor();
    // Окончательное удаление — единственное место, где стираются байты файлов.
    void Promise.all(ids.map((id) => deleteNoteMediaForNote(id))).then(refreshMediaTotal);
    setNoticeAfterApply(pick(locale, `Удалено навсегда: ${purged}`, `Deleted permanently: ${purged}`));
  };

  /**
   * Копия заметки: движок копирует поля и метаданные вложений, а байты файлов
   * живут в IndexedDB и без явного копирования остались бы под id оригинала —
   * в копии было бы «файл не найден». Новый id и метаданные применяются сразу
   * (чтобы список не мигал), затем байты переезжают под новые id, а кэш медиа
   * для них сбрасывается и перечитывается. Если исходных байтов нет — ссылки
   * в пустоту из копии убираем и говорим об этом.
   */
  const duplicateNote = (id: string) => {
    const prev = storeRef.current;
    const beforeIds = new Set(prev.items.map((n) => n.id));
    const next = duplicateCoachNote(prev, id);
    if (next === prev) {
      setNotice(
        pick(
          locale,
          `Лимит ${COACH_NOTES_MAX} живых заметок: копию не создать.`,
          `Limit of ${COACH_NOTES_MAX} live notes: cannot create a copy.`,
        ),
      );
      return;
    }
    const src = prev.items.find((n) => n.id === id);
    const copy = next.items[0];
    if (!apply(next)) return;
    // Rebase мог переименовать копию при коллизии id с внешней заметкой:
    // дальше все записи медиа и правки должны адресоваться реальному id.
    const actualCopy = findAddedNote(storeRef.current.items, beforeIds, noteAttachments(copy)) ?? copy;
    const copyId = actualCopy.id;
    setNoticeAfterApply(L('Создана копия заметки.'));
    const sources = src ? noteAttachments(src) : [];
    const pairs = noteAttachments(copy)
      .map((to, i) => ({ from: sources[i], to }))
      .filter((p): p is { from: CoachNoteAttachment; to: CoachNoteAttachment } => Boolean(p.from));
    if (pairs.length === 0) return;
    void (async () => {
      const records: NoteMediaRecord[] = [];
      for (const { from, to } of pairs) {
        const payload = await noteMediaPayload(await getNoteMedia(from.id));
        if (!payload) continue;
        records.push({
          id: to.id,
          noteId: copyId,
          kind: to.kind,
          mime: to.mime,
          size: payload.size,
          ...(to.durationMs ? { durationMs: to.durationMs } : {}),
          ...(to.name ? { name: to.name } : {}),
          createdAt: Date.now(),
          blob: payload,
        });
      }
      if (records.length === 0) {
        // Исходных байтов нет — не оставляем в копии битые ссылки на файлы.
        const cleared = updateCoachNote(storeRef.current, copyId, { attachments: [] });
        if (cleared !== storeRef.current && !apply(cleared)) return;
        setNoticeAfterApply(L('Копия создана без файлов: исходные файлы не найдены в хранилище.'));
        return;
      }
      if (!(await saveNoteMediaMany(records))) {
        // Копия без файлов честнее ссылок на байты, которых нет.
        const cleared = updateCoachNote(storeRef.current, copyId, { attachments: [] });
        if (cleared !== storeRef.current) apply(cleared);
        setNoticeAfterApply(L('Копия создана без файлов: в хранилище нет места.'));
        return;
      }
      if (records.length < pairs.length) {
        // Часть исходников отсутствовала — оставляем только реально скопированное.
        const copiedIds = new Set(records.map((r) => r.id));
        const kept = noteAttachments(copy).filter((a) => copiedIds.has(a.id));
        const trimmed = updateCoachNote(storeRef.current, copyId, { attachments: kept });
        if (trimmed !== storeRef.current) apply(trimmed);
        setNoticeAfterApply(L('Создана копия заметки, но часть файлов не нашлась в хранилище.'));
      }
      invalidateMedia(records.map((r) => r.id));
      refreshMediaTotal();
    })();
  };

  /** «Сколько занимают файлы» — считаем после каждой записи/удаления. */
  const refreshMediaTotal = () => {
    void noteMediaTotalBytes().then((n) => setMediaTotal(n));
  };

  /** Живые заметки — лимит и счётчик не должны включать корзину. */
  const liveCount = useMemo(() => countLiveCoachNotes(store), [store]);
  const trashCount = store.items.length - liveCount;
  /** Все теги живых заметок — для чипов фильтра. */
  const tagSummary = useMemo(() => collectCoachNoteTags(store), [store]);
  const knownFolderIds = useMemo(() => new Set(folders.items.map((f) => f.id)), [folders]);
  const folderById = useMemo(() => new Map(folders.items.map((f) => [f.id, f])), [folders]);
  /** Папки со счётчиками заметок текущего списка (живые или только корзина). */
  const folderSummary = useMemo(() => {
    const scoped: CoachNotesStore =
      viewMode === 'trash' ? { version: 1, items: store.items.filter((n) => isCoachNoteDeleted(n)) } : store;
    return collectCoachNoteFolders(folders, scoped, { includeDeleted: viewMode === 'trash' });
  }, [folders, store, viewMode]);
  /** «Без папки»: нет папки или id, которого нет в реестре (показываем как без папки). */
  const noFolderCount = useMemo(
    () =>
      store.items.filter((n) => {
        if (isCoachNoteDeleted(n) !== (viewMode === 'trash')) return false;
        const fid = typeof n.folderId === 'string' ? n.folderId.trim() : '';
        return !fid || !knownFolderIds.has(fid);
      }).length,
    [store, viewMode, knownFolderIds],
  );

  const visible = useMemo(() => {
    // Неизвестный реестру id папки показываем как «Без папки» и включаем в тот же
    // фильтр: иначе заметка выпадала бы из обоих списков без объяснения.
    const source: CoachNotesStore =
      folderFilter === 'none'
        ? {
            version: 1,
            items: store.items.map((n) => {
              const fid = typeof n.folderId === 'string' ? n.folderId.trim() : '';
              return fid && !knownFolderIds.has(fid) ? { ...n, folderId: null } : n;
            }),
          }
        : store;
    // Умная папка — живое представление поверх всех заметок (не по folderId).
    const activeSmart = folderById.get(folderFilter)?.smart;
    return filterCoachNotes(source, {
      query,
      athleteId: athleteFilter === 'all' ? null : athleteFilter,
      tag: tagFilter === 'all' ? null : tagFilter,
      folderId: activeSmart ? undefined : folderFilter === 'all' ? undefined : folderFilter,
      ...(activeSmart ? { smart: activeSmart } : {}),
      deleted: viewMode === 'trash',
      sort: sortBy,
      ...(quickFilter === 'overdue'
        ? { due: 'overdue' as const }
        : quickFilter === 'today'
          ? { due: 'today' as const }
          : quickFilter === 'week'
            ? { due: 'week' as const }
            : quickFilter === 'high'
              ? { priority: 'high' as const }
              : quickFilter === 'pinned'
                ? { pinned: true }
                : {}),
    });
  }, [store, query, athleteFilter, tagFilter, folderFilter, knownFolderIds, folderById, viewMode, sortBy, quickFilter]);
  const folderOfNote = (n: CoachNote): CoachNoteFolder | null => {
    const fid = typeof n.folderId === 'string' ? n.folderId.trim() : '';
    return fid ? (folderById.get(fid) ?? null) : null;
  };
  /** Обратные ссылки по id заметки: [[Заголовок]] в теле/чек-листе/таблицах.
   *  Считаем один раз на стор: заблокированные и удалённые источники/цели скрыты. */
  const backlinksMap = useMemo(() => {
    const out = new Map<string, CoachNote[]>();
    const liveUnlocked = store.items.filter((n) => !isCoachNoteDeleted(n) && n.locked !== true);
    const sourcesByKey = new Map<string, CoachNote[]>();
    for (const src of liveUnlocked) {
      for (const title of extractNoteWikiLinks(src)) {
        const key = normalizeNoteTitleKey(title);
        if (!key) continue;
        const list = sourcesByKey.get(key) ?? [];
        if (!list.some((x) => x.id === src.id)) list.push(src);
        sourcesByKey.set(key, list);
      }
    }
    for (const target of liveUnlocked) {
      const key = normalizeNoteTitleKey(target.title);
      if (!key) continue;
      const sources = (sourcesByKey.get(key) ?? []).filter(
        (s) => s.id !== target.id && normalizeNoteTitleKey(s.title) !== key,
      );
      if (sources.length > 0) out.set(target.id, sortCoachNotes(sources, 'updated'));
    }
    return out;
  }, [store]);
  /** Версии истории для открытой в редакторе заметки (закрытая — пусто). */
  const editorHistoryVersions = useMemo(() => {
    const id = editor?.id;
    if (!id || editor?.locked || !editorUnlocked) return [];
    const rec = historyStore.items.find((r) => r.noteId === id);
    return rec?.versions ?? [];
  }, [historyStore, editor?.id, editor?.locked, editorUnlocked]);
  const selectedHistoryVersion = editorHistoryVersions.find((v) => v.id === historySelectedId) ?? null;
  /** Сколько заметок в текущем списке (живые или корзина) — база для «показано X из Y». */
  const viewTotal = viewMode === 'trash' ? trashCount : liveCount;

  /** Сколько заметок держат файлы: «занято X» — сумма именно по ним. */
  const notesWithMedia = useMemo(
    () => store.items.filter((n) => !n.deletedAt && noteAttachments(n).length > 0).length,
    [store],
  );

  /* ── Медиа из IndexedDB: кэш по id ───────────────────────────────── */
  // Кэш, а не «перечитать всё при каждом изменении заметок»: иначе сохранение
  // любой заметки пересоздавало бы blob-URL всех вложений и обрывало звук,
  // который сейчас играет.
  const mediaCacheRef = useRef<Map<string, MediaView>>(new Map());

  /**
   * Сбросить кэш и перечитать файлы по id (после копирования байтов):
   * иначе в кэше останется «не найдено», прочитанное до записи.
   */
  const invalidateMedia = (ids: string[]): void => {
    const cache = mediaCacheRef.current;
    const gone = new Set(ids);
    for (const id of ids) {
      const view = cache.get(id);
      if (!view) continue;
      revokeBlobUrl(view.src ?? '');
      cache.delete(id);
    }
    setMedia((prev) => {
      let changed = false;
      const next: Record<string, MediaView> = { ...prev };
      for (const id of gone) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setMediaReload((n) => n + 1);
  };

  useEffect(() => {
    let alive = true;
    const ids = store.items.flatMap((n) => noteAttachmentIds(n));
    const wanted = new Set(ids);
    const cache = mediaCacheRef.current;

    // Вложений больше нет в заметках — снимаем с кэша и освобождаем URL.
    for (const [id, view] of [...cache]) {
      if (wanted.has(id)) continue;
      revokeBlobUrl(view.src ?? '');
      cache.delete(id);
    }

    const missing = ids.filter((id) => !cache.has(id));
    if (!missing.length) {
      setMedia(Object.fromEntries(cache));
      return () => {
        alive = false;
      };
    }

    void (async () => {
      const loaded = await Promise.all(missing.map(async (id) => ({ id, rec: await getNoteMedia(id) })));
      const fresh = new Map<string, MediaView>();
      for (const { id, rec } of loaded) {
        const blob = await noteMediaPayload(rec);
        if (!blob) {
          fresh.set(id, { missing: true });
          continue;
        }
        const src = createObjectUrl(blob);
        fresh.set(id, src ? { src } : { missing: true });
      }
      if (!alive) {
        // Список сменился, пока грузили: созданные URL никто не увидит.
        for (const view of fresh.values()) revokeBlobUrl(view.src ?? '');
        return;
      }
      for (const [id, view] of fresh) cache.set(id, view);
      setMedia(Object.fromEntries(cache));
    })();

    return () => {
      alive = false;
    };
  }, [store, mediaReload]);

  /* ── Освобождение blob-URL при размонтировании ───────────────────── */
  useEffect(
    () => () => {
      for (const view of mediaCacheRef.current.values()) revokeBlobUrl(view.src ?? '');
      mediaCacheRef.current.clear();
    },
    [],
  );

  /* ── «Удалить все файлы» подтверждается только в списке ──────────── */
  // В редакторе кнопки нет; но если подтверждение было «взведено» и открыть
  // заметку, оно не должно ждать там одним случайным тапом.
  useEffect(() => {
    if (editor) setConfirmClearMedia(false);
  }, [editor]);

  /* ── Смена фильтра снимает «взведённое» удаление ──────────────────── */
  // Иначе скрытая фильтром заметка остаётся с подтверждением, и после
  // сброса первый же тап по «Удалить» стирает её без второго шага.
  useEffect(() => {
    setConfirmDeleteId(null);
    setConfirmPurgeId(null);
    setConfirmPurgeTrash(false);
    setConfirmClearMedia(false);
  }, [query, athleteFilter, tagFilter, quickFilter, folderFilter, viewMode]);

  /* ── Просмотр вложения: dialog-семантика, focus trap, scroll-lock ── */
  useEffect(() => {
    if (!viewer) return;
    const dialog = viewerDialogRef.current;
    const focusables = (): HTMLElement[] => {
      if (!dialog) return [];
      return Array.from(dialog.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')).filter(
        (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
      );
    };
    try {
      viewerCloseRef.current?.focus();
    } catch {
      /* ignore */
    }
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setViewer(null);
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = Boolean(active && dialog && dialog.contains(active));
      if (e.shiftKey) {
        if (!inside || active === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (typeof document !== 'undefined') document.body.style.overflow = prevOverflow;
      const trigger = viewerTriggerRef.current;
      viewerTriggerRef.current = null;
      if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) {
        try {
          trigger.focus();
        } catch {
          /* ignore */
        }
      }
    };
  }, [viewer]);

  /* ── Уборка сирот, постоянное хранилище, нативные возможности ─────── */
  useEffect(() => {
    if (damagedOnLoadRef.current) {
      // Пустой стор из-за повреждения не должен стирать живые фото/аудио.
      setNotice(L(DAMAGED_NOTICE));
    } else {
      // Копия повреждённого значения (если она есть) ссылается на свои файлы —
      // их уборка тоже не должна трогать.
      const keep = new Set([...store.items.flatMap((n) => noteAttachmentIds(n)), ...damagedBackupAttachmentIds()]);
      void cleanupNoteMedia(keep);
      // Уборка осиротевших snooze-ключей на маунте: удалённые/чужие заметки и
      // старые time-keyed после смены общего noteTime не должны пережить
      // перезапуск вкладки (валидные ключи текущих заметок остаются).
      const prune = pruneStaleNoteSnoozes(storeRef.current);
      if (!prune.ok) {
        const msg = staleCleanupMsg();
        setError(msg);
        setNotice(msg);
        toastStore.error(msg);
      } else if (prune.cleared) {
        queueDueNotificationSync();
      }
    }
    // Без persist ОС вправе вычистить IndexedDB под давлением квоты — тогда
    // фото и голос исчезли бы «сами».
    void ensurePersistentStorage();
    void noteMediaTotalBytes().then((n) => setMediaTotal(n));
    let alive = true;
    void speechSupport().then((next) => {
      if (!alive) return;
      setSpeech((prev) => {
        const prevCultures = prev.cultures ?? [];
        const nextCultures = next.cultures ?? [];
        const sameCultures =
          prevCultures.length === nextCultures.length && prevCultures.every((c, i) => c === nextCultures[i]);
        return prev.dictation === next.dictation && prev.speak === next.speak && sameCultures ? prev : next;
      });
    });
    return () => {
      alive = false;
    };
    // Только на маунте: дальше чистим точечно после сохранения/удаления.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Остановка записи/диктовки/озвучки при уходе с вкладки ───────── */
  useEffect(
    () => () => {
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      if (recAutoStopRef.current) clearTimeout(recAutoStopRef.current);
      discardRecordingRef.current = true;
      try {
        recorderRef.current?.stop();
      } catch {
        /* ignore */
      }
      try {
        dictationRef.current?.stop();
      } catch {
        /* ignore */
      }
      // Нативная диктовка/озвучка живут в системе — их тоже гасим, иначе
      // телефон продолжит слушать или говорить после закрытия вкладки.
      stopAllSpeech();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    },
    [],
  );

  const openNew = () => {
    editorBaseRef.current = null;
    setEditor({ ...EMPTY_EDITOR, attachments: [] });
    setEditorUnlocked(true);
    setEditorPin('');
    setEditorLockError(null);
    pendingLockEnableRef.current = false;
    setEditorAthleteOpen(false);
    setEditorFolderOpen(false);
    setMdPreview(false);
    setHistoryOpen(false);
    setHistorySelectedId(null);
    setHistoryConfirm(null);
    // Подтверждение удаления, «взведённое» на другой заметке, не должно
    // переехать на новую форму и ждать там случайного тапа.
    setConfirmDeleteId(null);
    setError(null);
    setVoiceError(null);
  };

  /** Пустая новая заметка: только для неё показываем шаблоны. */
  const editorIsBlank = (s: EditorState): boolean =>
    !s.id &&
    !s.title.trim() &&
    !s.body.trim() &&
    s.checklist.length === 0 &&
    s.attachments.length === 0 &&
    s.tables.length === 0;

  /** Шаблон заполняет только пустые поля: уже набранное не затирается. */
  const applyTemplate = (tpl: NoteTemplate) => {
    setEditor((s) => {
      if (!s || s.id) return s;
      return {
        ...s,
        title: s.title.trim() ? s.title : L(tpl.title),
        tagsText: s.tagsText.trim() ? s.tagsText : L(tpl.tags),
        checklist: s.checklist.length > 0 ? s.checklist : templateChecklist(tpl.checklist.map((line) => L(line))),
        priority: tpl.priority === 'high' ? 'high' : s.priority,
      };
    });
  };

  /** Собрать состояние редактора из заметки (открытие/восстановление версии). */
  const editorStateFromNote = (n: CoachNote): EditorState => {
    const attachments: DraftAttachment[] = noteAttachments(n).map((a) => {
      const view = media[a.id];
      return {
        ...a,
        previewUrl: view?.src ?? '',
        pending: false,
      };
    });
    return {
      id: n.id,
      title: n.title,
      body: n.body,
      athleteId: n.athleteId ?? '',
      folderId: foldersRef.current.items.some((f) => f.id === n.folderId && !f.smart) ? (n.folderId ?? '') : '',
      pinned: n.pinned,
      dueAt: n.dueAt ?? null,
      remindTimes: n.dueAt ? coachNoteReminders(n) : [],
      repeat: n.dueAt ? (n.repeat ?? null) : null,
      priority: n.priority ?? 'normal',
      createdAt: n.createdAt,
      tagsText: noteTags(n).join(', '),
      checklist: (n.checklist ?? []).map((c) => ({ ...c })),
      attachments,
      tables: cloneTables(normalizeNoteTables(n.tables)),
      locked: n.locked === true,
    };
  };

  const openEdit = (n: CoachNote) => {
    setEditor(editorStateFromNote(n));
    editorBaseRef.current = editorBaseOf(n);
    // Заблокированная заметка открывается только после подтверждения PIN:
    // поля редактора не рендерятся, пока замок не снят на сессию.
    setEditorUnlocked(n.locked !== true);
    setEditorPin('');
    setEditorLockError(null);
    pendingLockEnableRef.current = false;
    setEditorAthleteOpen(false);
    setEditorFolderOpen(false);
    setMdPreview(false);
    setHistoryOpen(false);
    setHistorySelectedId(null);
    setHistoryConfirm(null);
    // История читается заново с фильтром по текущему стору: записи удалённых
    // и заблокированных заметок не показываются.
    const freshHistory = readNoteHistory(ls(), storeRef.current);
    historyRef.current = freshHistory;
    setHistoryStore(freshHistory);
    setError(null);
    setVoiceError(null);
    setConfirmDeleteId(null);
  };

  /** Перейти по вики-ссылке `[[Заголовок]]`: только к существующей открытой заметке. */
  const goToWikiTitle = (rawTitle: string) => {
    const title = rawTitle.replace(/\s+/g, ' ').trim();
    const target = findNoteByTitle(storeRef.current, title);
    if (!target) {
      setNotice(
        pick(
          locale,
          `Заметка «${title}» не найдена — ссылка остаётся текстом.`,
          `Note “${title}” not found — the link stays plain text.`,
        ),
      );
      return;
    }
    openEdit(target);
    setNotice(pick(locale, `Открыта заметка «${target.title || title}».`, `Opened note “${target.title || title}”.`));
  };

  /** Восстановить выбранную версию из истории (после подтверждения). */
  const restoreHistoryVersion = () => {
    if (!editor?.id || !historySelectedId) return;
    const noteId = editor.id;
    const currentNote = storeRef.current.items.find((n) => n.id === noteId);
    const before = storeRef.current;
    const restoredStore = restoreNoteFromHistory(before, historyRef.current, noteId, historySelectedId);
    if (restoredStore === before) {
      setHistoryConfirm(null);
      setNotice(L('Не удалось восстановить версию — заметка изменилась или заблокирована.'));
      return;
    }
    let hist = historyRef.current;
    if (currentNote && currentNote.locked !== true) {
      hist = pushNoteHistory(hist, currentNote, { now: currentNote.updatedAt });
    }
    if (!apply(restoredStore)) return;
    const restored = storeRef.current.items.find((n) => n.id === noteId);
    if (restored) hist = pushNoteHistory(hist, restored, { now: restored.updatedAt });
    writeHistory(hist);
    if (restored) {
      setEditor(editorStateFromNote(restored));
      editorBaseRef.current = editorBaseOf(restored);
    }
    setHistoryConfirm(null);
    setHistorySelectedId(null);
    setMdPreview(false);
    setNoticeAfterApply(L('Версия восстановлена.'));
  };

  /** Инлайн-разметка Markdown → React-узлы (экранирование даёт сам React; HTML не исполняется). */
  const renderInlineTokens = (inlines: CoachNoteMarkdownInline[], keyBase: string): React.ReactNode =>
    inlines.map((tok, ti) => {
      const key = `${keyBase}-${ti}`;
      if (tok.type === 'bold') return <strong key={key}>{tok.text}</strong>;
      if (tok.type === 'italic') return <em key={key}>{tok.text}</em>;
      if (tok.type === 'code') {
        return (
          <code
            key={key}
            style={{
              padding: '1px 5px',
              borderRadius: 5,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              fontSize: 11.5,
              wordBreak: 'break-word',
            }}
          >
            {tok.text}
          </code>
        );
      }
      if (tok.type === 'link') {
        return (
          <a
            key={key}
            href={tok.href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: AMBER, textDecoration: 'underline', wordBreak: 'break-all' }}
          >
            {tok.text}
          </a>
        );
      }
      if (tok.type === 'wiki') {
        return (
          <button
            key={key}
            type="button"
            data-notes="wiki-link"
            data-wiki-title={tok.title}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              goToWikiTitle(tok.title);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: 44,
              padding: '2px 2px',
              border: 'none',
              background: 'transparent',
              color: AMBER,
              fontWeight: 700,
              textDecoration: 'underline',
              cursor: 'pointer',
              font: 'inherit',
              textAlign: 'left',
              wordBreak: 'break-word',
            }}
          >
            {tok.raw}
          </button>
        );
      }
      return <React.Fragment key={key}>{tok.text}</React.Fragment>;
    });

  /** Безопасный Markdown-предпросмотр: заголовки, абзацы, списки/чекбоксы, код, цитаты, ссылки. */
  const renderNoteMarkdown = (source: string, keyPrefix: string): React.ReactNode => {
    const blocks = parseNoteMarkdown(source);
    if (blocks.length === 0) {
      return (
        <div data-notes="md-empty" style={{ fontSize: 12, color: colors.textSubtle, lineHeight: 1.5 }}>
          {L('Текста пока нет — напишите в поле «Текст».')}
        </div>
      );
    }
    return blocks.map((block, bi) => {
      const key = `${keyPrefix}-${bi}`;
      if (block.type === 'heading') {
        const size = block.level === 1 ? 18 : block.level === 2 ? 16 : block.level === 3 ? 14.5 : 13.5;
        return (
          <div
            key={key}
            data-md={`h${block.level}`}
            style={{
              fontSize: size,
              fontWeight: 800,
              color: 'var(--text, #f8fafc)',
              margin: bi ? '10px 0 4px' : '0 0 4px',
              lineHeight: 1.35,
              wordBreak: 'break-word',
              whiteSpace: 'pre-wrap',
            }}
          >
            {renderInlineTokens(block.inlines, key)}
          </div>
        );
      }
      if (block.type === 'paragraph') {
        return (
          <div
            key={key}
            data-md="p"
            style={{
              fontSize: 12.5,
              color: 'var(--text-secondary, rgba(248,250,252,0.82))',
              lineHeight: 1.55,
              margin: bi ? '8px 0 0' : 0,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {renderInlineTokens(block.inlines, key)}
          </div>
        );
      }
      if (block.type === 'list') {
        const listStyle: React.CSSProperties = {
          margin: bi ? '8px 0 0' : 0,
          paddingLeft: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          fontSize: 12.5,
          lineHeight: 1.5,
        };
        const items = block.items.map((item, ii) => (
          <li key={`${key}-${ii}`} style={{ wordBreak: 'break-word' }}>
            {item.checked !== undefined && (
              <span
                role="checkbox"
                aria-checked={item.checked === true}
                aria-readonly="true"
                data-notes="md-checkbox"
                data-checked={item.checked === true ? 'true' : 'false'}
                style={{
                  display: 'inline-block',
                  width: 16,
                  marginRight: 6,
                  color: item.checked ? AMBER : colors.textSubtle,
                  fontSize: 12,
                }}
              >
                {item.checked ? '✓' : '□'}
              </span>
            )}
            <span
              style={{
                whiteSpace: 'pre-wrap',
                color: item.checked ? colors.textSubtle : 'var(--text-secondary, rgba(248,250,252,0.82))',
                textDecoration: item.checked ? 'line-through' : undefined,
              }}
            >
              {renderInlineTokens(item.inlines, `${key}-${ii}`)}
            </span>
          </li>
        ));
        return block.ordered ? (
          <ol key={key} style={listStyle}>
            {items}
          </ol>
        ) : (
          <ul key={key} style={listStyle}>
            {items}
          </ul>
        );
      }
      if (block.type === 'code') {
        return (
          <pre
            key={key}
            data-notes="md-code"
            style={{
              margin: bi ? '8px 0 0' : 0,
              padding: '8px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
              fontSize: 12,
              lineHeight: 1.5,
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            <code>{block.text}</code>
          </pre>
        );
      }
      if (block.type === 'quote') {
        return (
          <blockquote
            key={key}
            data-md="quote"
            style={{
              margin: bi ? '8px 0 0' : 0,
              padding: '4px 10px',
              borderLeft: `3px solid ${withAlpha(AMBER, '88')}`,
              color: colors.textMuted,
              fontSize: 12.5,
              lineHeight: 1.5,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {renderInlineTokens(block.inlines, key)}
          </blockquote>
        );
      }
      if (block.type === 'hr') {
        return (
          <hr
            key={key}
            data-md="hr"
            style={{
              border: 'none',
              borderTop: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              margin: '10px 0',
            }}
          />
        );
      }
      return null;
    });
  };

  const closeEditor = () => {
    editorBaseRef.current = null;
    if (editor) {
      for (const a of editor.attachments) {
        if (a.pending) revokeBlobUrl(a.previewUrl);
      }
    }
    stopVoiceCapture();
    // Незавершённый старт диктовки не должен блокировать следующий редактор.
    dictationStartingRef.current = false;
    pendingLockEnableRef.current = false;
    setEditor(null);
    setEditorUnlocked(true);
    setEditorPin('');
    setEditorLockError(null);
    setEditorUnlockBusy(false);
    setEditorAthleteOpen(false);
    setEditorFolderOpen(false);
    setMdPreview(false);
    setHistoryOpen(false);
    setHistorySelectedId(null);
    setHistoryConfirm(null);
    setError(null);
    setVoiceError(null);
  };

  /** Подтвердить PIN и открыть заблокированную заметку в редакторе. */
  const unlockEditorWithPin = async () => {
    if (!editor || editorUnlockBusy) return;
    const pin = sanitizePinInput(editorPin);
    if (normalizeNotePin(pin) === null) {
      setEditorLockError(
        pick(locale, `Введите PIN из ${COACH_NOTE_PIN_LENGTH} цифр.`, `Enter the ${COACH_NOTE_PIN_LENGTH}-digit PIN.`),
      );
      return;
    }
    const settings = lockSettingsRef.current;
    if (!hasCoachNotePin(settings)) {
      setEditorLockError(L('PIN заметок не задан — установите его в настройках блокировки.'));
      return;
    }
    setEditorUnlockBusy(true);
    try {
      const ok = await verifyCoachNotePin(settings, pin);
      if (!ok) {
        setEditorLockError(L('Неверный PIN — заметка остаётся заблокированной.'));
        setEditorPin('');
        return;
      }
      setEditorUnlocked(true);
      setEditorPin('');
      setEditorLockError(null);
    } finally {
      setEditorUnlockBusy(false);
    }
  };

  /** Переключатель PIN-замка в редакторе (без PIN сначала открываем его настройку). */
  const handleLockToggle = () => {
    if (!editor) return;
    if (editor.locked) {
      setEditor((s) => (s ? { ...s, locked: false } : s));
      setNotice(L('Блокировка снята — сохраните заметку, чтобы применить.'));
      return;
    }
    if (!hasCoachNotePin(lockSettingsRef.current)) {
      pendingLockEnableRef.current = true;
      setLockSettingsOpen(true);
      resetLockSetupDrafts();
      setNotice(L('Сначала задайте PIN заметок — после установки заметка будет заблокирована.'));
      return;
    }
    setEditor((s) => (s ? { ...s, locked: true } : s));
    setNotice(L('Заметка будет заблокирована после сохранения.'));
  };

  /* ── Запись голоса ────────────────────────────────────────────────── */

  const stopVoiceCapture = () => {
    discardRecordingRef.current = true;
    try {
      recorderRef.current?.stop();
    } catch {
      /* ignore */
    }
    try {
      dictationRef.current?.stop();
    } catch {
      /* ignore */
    }
    dictationRef.current = null;
    setInterim('');
    setDictation('idle');
  };

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  // Аппаратная «назад» (APK) закрывает верхний слой заметок: просмотр фото →
  // запись/диктовку → редактор, а не выбрасывает с экрана.
  useAndroidBackHandler(!!viewer || !!editor, () => {
    if (viewer) {
      setViewer(null);
      return;
    }
    if (dictation === 'listening' || dictation === 'starting' || recording) {
      stopVoiceCapture();
      return;
    }
    closeEditor();
  });

  /**
   * Deep-link на заметку (`initialNoteId`): один раз на цель. Для живой
   * заметки снимает конфликтующие фильтры, открывает редактор (аппаратная
   * «назад» закроет его штатно); для корзины — переключает список и фокусирует
   * строку без редактирования; отсутствующий id честно сообщает об этом.
   * Повторный рендер/правка/закрытие редактора цель не переоткрывают.
   */
  const handledInitialNoteRef = useRef<string | null>(null);
  const pendingRowFocusRef = useRef<string | null>(null);
  const [rowFocusTick, setRowFocusTick] = useState(0);

  useEffect(() => {
    const target = typeof initialNoteId === 'string' && initialNoteId.trim() ? initialNoteId.trim() : null;
    if (!target) {
      handledInitialNoteRef.current = null;
      return;
    }
    if (handledInitialNoteRef.current === target) return;
    handledInitialNoteRef.current = target;
    const note = storeRef.current.items.find((n) => n.id === target);
    if (!note) {
      setNotice(L('Заметка не найдена — возможно, удалена.'));
      return;
    }
    const inTrash = isCoachNoteDeleted(note);
    setQuery('');
    setTagFilter('all');
    setQuickFilter('all');
    setFolderFilter('all');
    setViewMode(inTrash ? 'trash' : 'active');
    setAthleteFilter(note.athleteId && athletes.some((a) => a.id === note.athleteId) ? note.athleteId : 'all');
    setConfirmDeleteId(null);
    setConfirmPurgeId(null);
    setConfirmPurgeTrash(false);
    setConfirmClearMedia(false);
    setSelectMode(false);
    setSelected([]);
    setBatchPurge(false);
    if (inTrash) {
      closeEditor();
    } else {
      openEdit(note);
    }
    pendingRowFocusRef.current = target;
    setRowFocusTick((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialNoteId, store, athletes]);

  /** Прокрутка/фокус строки deep-link после того, как фильтры уже применены. */
  useEffect(() => {
    const target = pendingRowFocusRef.current;
    if (!target) return;
    const root = rootRef.current;
    if (!root) return;
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-notes="item"]'));
    const row = rows.find((el) => el.getAttribute('data-note-id') === target);
    if (!row) return;
    pendingRowFocusRef.current = null;
    try {
      if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'center' });
    } catch {
      /* jsdom/старый WebView без scrollIntoView */
    }
    try {
      row.focus({ preventScroll: true });
    } catch {
      try {
        row.focus();
      } catch {
        /* ignore */
      }
    }
  }, [rowFocusTick, visible, viewMode]);

  const clearRecTimers = () => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recAutoStopRef.current) {
      clearTimeout(recAutoStopRef.current);
      recAutoStopRef.current = null;
    }
  };

  const addDraftAttachment = (draft: DraftAttachment, limitMessage: string) => {
    if (!editor) {
      revokeBlobUrl(draft.previewUrl);
      return;
    }
    if (editor.attachments.length >= COACH_NOTE_ATTACHMENTS_MAX) {
      revokeBlobUrl(draft.previewUrl);
      setVoiceError(limitMessage);
      return;
    }
    setEditor((s) => (s ? { ...s, attachments: [...s.attachments, draft] } : s));
  };

  /** Поменять вложение местами в редакторе (reorder): порядок сохранится на общем update. */
  const moveAttachment = (index: number, delta: -1 | 1) => {
    setEditor((s) => {
      if (!s) return s;
      const next = [...s.attachments];
      const target = index + delta;
      if (target < 0 || target >= next.length) return s;
      const tmp = next[index];
      next[index] = next[target];
      next[target] = tmp;
      return { ...s, attachments: next };
    });
  };

  const addAudioBlob = async (blob: Blob, durationMs: number, name?: string) => {
    if (!blob || blob.size === 0) return;
    if (blob.size > COACH_NOTE_ATTACHMENT_BYTES_MAX) {
      setVoiceError(
        pick(
          locale,
          `Аудио больше ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} — такое вложение не сохраняю.`,
          `Audio is larger than ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} — this attachment will not be saved.`,
        ),
      );
      return;
    }
    // Место проверяем ДО записи: иначе файл молча не сохранится, а человек
    // узнает об этом только при следующем открытии заметки.
    if (!(await hasRoomForBytes(blob.size))) {
      setVoiceError(
        L('В хранилище телефона не хватает места под это аудио. Удалите лишние фото/записи и попробуйте снова.'),
      );
      return;
    }
    const mime = blob.type && blob.type.startsWith('audio/') ? blob.type : 'audio/webm';
    const previewUrl = createObjectUrl(blob);
    addDraftAttachment(
      {
        id: newAttachmentId(),
        kind: 'audio',
        mime,
        size: blob.size,
        ...(durationMs > 0 ? { durationMs: Math.min(Math.round(durationMs), NOTE_AUDIO_MAX_MS) } : {}),
        ...(name ? { name: name.slice(0, 120) } : {}),
        createdAt: new Date().toISOString(),
        previewUrl,
        pending: true,
        blob,
      },
      pick(
        locale,
        `К заметке можно приложить не больше ${COACH_NOTE_ATTACHMENTS_MAX} файлов.`,
        `You can attach no more than ${COACH_NOTE_ATTACHMENTS_MAX} files to a note.`,
      ),
    );
  };

  const startRecording = async () => {
    setVoiceError(null);
    if (!editor) return;
    if (!isVoiceRecordingSupported()) {
      setVoiceError(
        L(
          'Микрофон приложению здесь недоступен. Приложите аудиофайл (кнопка «Аудиофайл») — запись диктофона тоже подойдёт.',
        ),
      );
      voiceInputRef.current?.click();
      return;
    }
    setVoiceBusy(true);
    discardRecordingRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = recordingMime();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        clearRecTimers();
        stopTracks();
        recorderRef.current = null;
        const discarded = discardRecordingRef.current;
        discardRecordingRef.current = false;
        const durationMs = Math.min(Date.now() - recStartedRef.current, NOTE_AUDIO_MAX_MS);
        const type = recorder.mimeType || recordingMime() || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        setRecording(false);
        setRecordingMs(0);
        // Редактор закрыли/сохранили, пока шла запись — голос уже не к чему крепить.
        if (discarded) return;
        void addAudioBlob(blob, durationMs);
      };
      recStartedRef.current = Date.now();
      recorder.start(1000);
      setRecording(true);
      setRecordingMs(0);
      recTimerRef.current = setInterval(() => {
        setRecordingMs(Date.now() - recStartedRef.current);
      }, 500);
      recAutoStopRef.current = setTimeout(() => {
        try {
          recorder.stop();
        } catch {
          /* ignore */
        }
      }, NOTE_AUDIO_MAX_MS);
      setVoiceBusy(false);
    } catch {
      setVoiceBusy(false);
      stopTracks();
      setVoiceError(
        L(
          'Микрофон не открылся: система не дала доступ. Можно приложить аудиофайл системного диктофона — кнопка «Аудиофайл».',
        ),
      );
      voiceInputRef.current?.click();
    }
  };

  const stopRecording = () => {
    try {
      recorderRef.current?.stop();
    } catch {
      /* ignore */
    }
  };

  const toggleVoice = () => {
    if (recording) {
      stopRecording();
      return;
    }
    void startRecording();
  };

  /* ── Аудиофайл / фото ─────────────────────────────────────────────── */

  const handleAudioFile = async (file: File | null) => {
    if (!file) return;
    setVoiceError(null);
    if (file.size > COACH_NOTE_ATTACHMENT_BYTES_MAX) {
      setVoiceError(
        pick(
          locale,
          `Файл больше ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} — не сохраняю.`,
          `File is larger than ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} — will not be saved.`,
        ),
      );
      return;
    }
    const durationMs = await probeAudioDurationMs(file);
    await addAudioBlob(file, durationMs, file.name);
  };

  const handleVoiceInput = (input: HTMLInputElement) => {
    const file = input.files?.[0] ?? null;
    if (file) void handleAudioFile(file);
    input.value = '';
  };

  const addPhoto = async () => {
    if (!editor) return;
    setVoiceError(null);
    setVoiceBusy(true);
    try {
      const picked = await pickPhoto();
      if (!picked || !picked.uri) {
        setVoiceBusy(false);
        return;
      }
      const compressed = await compressPhotoDataUrl(picked.uri);
      const dataUrl = compressed ?? picked.uri;
      if (!dataUrl.startsWith('data:image/')) {
        setVoiceError(L('Фото не удалось прочитать — попробуйте другое.'));
        setVoiceBusy(false);
        return;
      }
      // Храним байты, а не base64-строку: строка в IndexedDB — это +33 %
      // объёма и лишняя мегабайтная копия в памяти WebView.
      const decoded = dataUrlToBytes(dataUrl);
      if (!decoded || decoded.length === 0) {
        setVoiceError(L('Фото не удалось прочитать — попробуйте другое.'));
        setVoiceBusy(false);
        return;
      }
      const size = decoded.byteLength;
      if (size > COACH_NOTE_ATTACHMENT_BYTES_MAX) {
        setVoiceError(
          pick(
            locale,
            `Фото больше ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} даже после сжатия — не сохраняю.`,
            `Photo is larger than ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} even after compression — will not be saved.`,
          ),
        );
        setVoiceBusy(false);
        return;
      }
      if (!(await hasRoomForBytes(size))) {
        setVoiceError(
          L('В хранилище телефона не хватает места под это фото. Удалите лишние вложения и попробуйте снова.'),
        );
        setVoiceBusy(false);
        return;
      }
      addDraftAttachment(
        {
          id: newAttachmentId(),
          kind: 'photo',
          mime: dataUrlMime(dataUrl),
          size,
          createdAt: new Date().toISOString(),
          previewUrl: dataUrl,
          pending: true,
          bytes: decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength) as ArrayBuffer,
        },
        pick(
          locale,
          `К заметке можно приложить не больше ${COACH_NOTE_ATTACHMENTS_MAX} файлов.`,
          `You can attach no more than ${COACH_NOTE_ATTACHMENTS_MAX} files to a note.`,
        ),
      );
    } finally {
      setVoiceBusy(false);
    }
  };

  /** PDF-вложение: только application/pdf, байты читаются до сохранения. */
  const handlePdfFile = async (file: File | null) => {
    if (!file) return;
    setVoiceError(null);
    const rawType = (file.type || '').toLowerCase();
    const looksPdf = rawType === NOTE_PDF_MIME || (!rawType && /\.pdf$/i.test(file.name || ''));
    if (!looksPdf || !isSupportedNoteAttachment('pdf', NOTE_PDF_MIME)) {
      setVoiceError(L('Можно приложить только PDF-файл (application/pdf).'));
      return;
    }
    if (file.size > COACH_NOTE_ATTACHMENT_BYTES_MAX) {
      setVoiceError(
        pick(
          locale,
          `PDF больше ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} — не сохраняю.`,
          `PDF is larger than ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} — will not be saved.`,
        ),
      );
      return;
    }
    setVoiceBusy(true);
    try {
      if (!(await hasRoomForBytes(file.size))) {
        setVoiceError(
          L('В хранилище телефона не хватает места под этот PDF. Удалите лишние вложения и попробуйте снова.'),
        );
        return;
      }
      const bytes = await readBlobArrayBuffer(file);
      if (!bytes || bytes.byteLength === 0) {
        setVoiceError(L('PDF не удалось прочитать — попробуйте другой файл.'));
        return;
      }
      if (bytes.byteLength > COACH_NOTE_ATTACHMENT_BYTES_MAX) {
        setVoiceError(
          pick(
            locale,
            `PDF больше ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} — не сохраняю.`,
            `PDF is larger than ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} — will not be saved.`,
          ),
        );
        return;
      }
      addDraftAttachment(
        {
          id: newAttachmentId(),
          kind: 'pdf',
          mime: NOTE_PDF_MIME,
          size: bytes.byteLength,
          ...(file.name ? { name: file.name.slice(0, 120) } : {}),
          createdAt: new Date().toISOString(),
          previewUrl: '',
          pending: true,
          bytes,
        },
        pick(
          locale,
          `К заметке можно приложить не больше ${COACH_NOTE_ATTACHMENTS_MAX} файлов.`,
          `You can attach no more than ${COACH_NOTE_ATTACHMENTS_MAX} files to a note.`,
        ),
      );
    } finally {
      setVoiceBusy(false);
    }
  };

  /** Скан: снимок документа (image/*), хранится байтами как фото, но со своим kind. */
  const handleScanFile = async (file: File | null) => {
    if (!file) return;
    setVoiceError(null);
    const rawType = (file.type || '').toLowerCase();
    if (rawType && !rawType.startsWith('image/')) {
      setVoiceError(L('Скан не удалось прочитать — выберите изображение.'));
      return;
    }
    setVoiceBusy(true);
    try {
      const rawDataUrl = await readFileAsDataUrl(file);
      if (!rawDataUrl || !rawDataUrl.startsWith('data:image/')) {
        setVoiceError(L('Скан не удалось прочитать — попробуйте другое изображение.'));
        return;
      }
      const compressed = await compressPhotoDataUrl(rawDataUrl);
      const dataUrl = compressed ?? rawDataUrl;
      const mime = dataUrlMime(dataUrl);
      if (!isSupportedNoteAttachment('scan', mime)) {
        setVoiceError(L('Скан не удалось прочитать — попробуйте другое изображение.'));
        return;
      }
      const decoded = dataUrlToBytes(dataUrl);
      if (!decoded || decoded.length === 0) {
        setVoiceError(L('Скан не удалось прочитать — попробуйте другое изображение.'));
        return;
      }
      const size = decoded.byteLength;
      if (size > COACH_NOTE_ATTACHMENT_BYTES_MAX) {
        setVoiceError(
          pick(
            locale,
            `Скан больше ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} даже после сжатия — не сохраняю.`,
            `Scan is larger than ${formatBytes(COACH_NOTE_ATTACHMENT_BYTES_MAX)} even after compression — will not be saved.`,
          ),
        );
        return;
      }
      if (!(await hasRoomForBytes(size))) {
        setVoiceError(
          L('В хранилище телефона не хватает места под этот скан. Удалите лишние вложения и попробуйте снова.'),
        );
        return;
      }
      addDraftAttachment(
        {
          id: newAttachmentId(),
          kind: 'scan',
          mime,
          size,
          ...(file.name ? { name: file.name.slice(0, 120) } : {}),
          createdAt: new Date().toISOString(),
          previewUrl: dataUrl,
          pending: true,
          bytes: decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength) as ArrayBuffer,
        },
        pick(
          locale,
          `К заметке можно приложить не больше ${COACH_NOTE_ATTACHMENTS_MAX} файлов.`,
          `You can attach no more than ${COACH_NOTE_ATTACHMENTS_MAX} files to a note.`,
        ),
      );
    } finally {
      setVoiceBusy(false);
    }
  };

  const handlePdfInput = (input: HTMLInputElement) => {
    const file = input.files?.[0] ?? null;
    if (file) void handlePdfFile(file);
    input.value = '';
  };

  const handleScanInput = (input: HTMLInputElement) => {
    const file = input.files?.[0] ?? null;
    if (file) void handleScanFile(file);
    input.value = '';
  };

  const removeDraftAttachment = (id: string) => {
    setEditor((s) => {
      if (!s) return s;
      const target = s.attachments.find((a) => a.id === id);
      if (target?.pending) revokeBlobUrl(target.previewUrl);
      return { ...s, attachments: s.attachments.filter((a) => a.id !== id) };
    });
  };

  /* ── Речь в текст ─────────────────────────────────────────────────── */

  const toggleDictation = () => {
    setVoiceError(null);
    setMicSettingsNeeded(false);
    if (dictation === 'listening') {
      // Гасим состояние сразу, а не ждём recognitionEnd: нативная остановка
      // может не прислать событие (мы снимаем подписки) — и «Слушаю» залипло бы.
      dictationRef.current?.stop();
      dictationRef.current = null;
      setInterim('');
      setDictation('idle');
      return;
    }
    if (dictationStartingRef.current) return;
    dictationStartingRef.current = true;
    // Видимая реакция на тап: раньше кнопка молчала, пока шёл асинхронный старт
    // (разрешение микрофона, запрос к движку), и «ничего не происходит» было
    // буквально правдой.
    setDictation('starting');

    let settled = false;
    const watchdog = setTimeout(() => {
      if (settled) return;
      settled = true;
      dictationStartingRef.current = false;
      setDictation('error');
      setMicSettingsNeeded(true);
      setVoiceError(
        L(
          'Распознавание не запустилось за 30 секунд: микрофон не подтвердил запуск. Проверьте разрешение и нажмите ещё раз.',
        ),
      );
    }, DICTATION_START_TIMEOUT_MS);

    void (async () => {
      // Причина отказа может прийти из движка ДО возврата null — тогда не
      // затираем её общим «не подключено».
      let reported = false;
      const session = await startDictation({
        lang: locale === 'en' ? 'en-US' : 'ru-RU',
        locale,
        onText: (text, final) => {
          // Промежуточную гипотезу показываем отдельной строкой: писать её в
          // текст заметки нельзя — она меняется на лету и дублировалась бы.
          if (!final) {
            setInterim(text);
            return;
          }
          setInterim('');
          setEditor((s) => {
            if (!s) return s;
            const base = s.body.trimEnd();
            const body = base ? `${base} ${text}` : text;
            return { ...s, body: body.slice(0, COACH_NOTE_BODY_MAX) };
          });
        },
        onError: (message) => {
          reported = true;
          setDictation('error');
          setVoiceError(message);
        },
        onErrorCode: (code) => {
          // Разрешение выдаётся только в настройках Android — предлагаем путь.
          if (MIC_PERMISSION_CODES.has(code)) setMicSettingsNeeded(true);
        },
        onEnd: () => {
          dictationRef.current = null;
          setInterim('');
          setDictation('idle');
        },
      });
      clearTimeout(watchdog);
      dictationStartingRef.current = false;
      if (settled) {
        // Старт опоздал: watchdog уже сказал «не вышло» — микрофон не оставляем.
        session?.stop();
        return;
      }
      settled = true;
      if (!session) {
        if (!reported) {
          setDictation('error');
          setVoiceError(
            L(
              'Речь в текст здесь недоступна: распознавание речи не подключено — нет ни системного движка, ни поддержки в браузере. Голос можно записать и приложить к заметке.',
            ),
          );
        }
        return;
      }
      dictationRef.current = session;
      setDictation('listening');
    })();
  };

  /* ── Текст в речь ─────────────────────────────────────────────────── */

  const toggleSpeak = (note: CoachNote) => {
    if (note.locked === true) {
      setNotice(L('Заблокированная заметка не озвучивается — сначала снимите блокировку в редакторе.'));
      return;
    }
    if (speakingId === note.id) {
      // Номер меняем ДО остановки: поздний onEnd уже не должен ничего гасить.
      speakSeqRef.current += 1;
      stopSpeakingBest();
      setSpeakingId(null);
      return;
    }
    const text = [note.title, note.body].filter(Boolean).join('. ');
    const seq = (speakSeqRef.current += 1);
    // Ставим сразу, а не после ответа движка: иначе короткая фраза успевает
    // закончиться раньше, чем кнопка станет «Стоп», и залипает навсегда.
    setSpeakingId(note.id);
    void speakTextBest(text, {
      onEnd: () => {
        if (speakSeqRef.current === seq) setSpeakingId(null);
      },
    }).then((ok) => {
      if (ok || speakSeqRef.current !== seq) return;
      setSpeakingId(null);
      setVoiceError(L('Озвучка недоступна в этом приложении — голосового движка нет.'));
    });
  };

  /* ── Таблицы черновика (редактор) ────────────────────────────────── */

  const newDraftTableId = (tables: CoachNoteTable[]): string => {
    const base = `t_${Date.now().toString(36)}`;
    let id = `${base}_${tables.length + 1}`;
    let n = 2;
    while (tables.some((t) => t.id === id)) id = `${base}_${tables.length + n++}`;
    return id;
  };

  const updateTablesDraft = (updater: (tables: CoachNoteTable[]) => CoachNoteTable[]): void => {
    setEditor((s) => (s ? { ...s, tables: updater(s.tables) } : s));
  };

  const addTableDraft = (): void => {
    updateTablesDraft((tables) => {
      if (tables.length >= COACH_NOTE_TABLES_MAX) return tables;
      return [...tables, { id: newDraftTableId(tables), header: ['', ''], rows: [['', '']] }];
    });
  };

  const removeTableDraft = (ti: number): void => {
    updateTablesDraft((tables) => (ti >= 0 && ti < tables.length ? tables.filter((_, i) => i !== ti) : tables));
  };

  const updateTableCellDraft = (ti: number, ri: number, ci: number, value: string): void => {
    const nextValue = value.slice(0, COACH_NOTE_TABLE_CELL_MAX);
    updateTablesDraft((tables) =>
      tables.map((t, i) => {
        if (i !== ti) return t;
        if (ri < 0) {
          return { ...t, header: t.header.map((c, j) => (j === ci ? nextValue : c)) };
        }
        return {
          ...t,
          rows: t.rows.map((r, j) => (j === ri ? r.map((c, k) => (k === ci ? nextValue : c)) : r)),
        };
      }),
    );
  };

  const addTableRowDraft = (ti: number): void => {
    updateTablesDraft((tables) =>
      tables.map((t, i) => {
        if (i !== ti || t.rows.length >= COACH_NOTE_TABLE_ROWS_MAX) return t;
        return { ...t, rows: [...t.rows, t.header.map(() => '')] };
      }),
    );
  };

  const removeTableRowDraft = (ti: number, ri: number): void => {
    updateTablesDraft((tables) =>
      tables.map((t, i) => (i === ti ? { ...t, rows: t.rows.filter((_, j) => j !== ri) } : t)),
    );
  };

  const addTableColDraft = (ti: number): void => {
    updateTablesDraft((tables) =>
      tables.map((t, i) => {
        if (i !== ti || t.header.length >= COACH_NOTE_TABLE_COLS_MAX) return t;
        return { ...t, header: [...t.header, ''], rows: t.rows.map((r) => [...r, '']) };
      }),
    );
  };

  const removeTableColDraft = (ti: number, ci: number): void => {
    updateTablesDraft((tables) =>
      tables.map((t, i) => {
        if (i !== ti || t.header.length <= 1) return t;
        return {
          ...t,
          header: t.header.filter((_, j) => j !== ci),
          rows: t.rows.map((r) => r.filter((_, j) => j !== ci)),
        };
      }),
    );
  };

  /* ── Сохранение ───────────────────────────────────────────────────── */

  const trimmedChecklist = (draft: EditorState): CoachNoteChecklistItem[] =>
    draft.checklist.map((c) => ({ ...c, text: c.text.trim() })).filter((c) => c.text.length > 0);

  const strippedAttachments = (draft: EditorState): CoachNoteAttachment[] =>
    draft.attachments.map((a) => ({
      id: a.id,
      kind: a.kind,
      mime: a.mime,
      size: a.size,
      ...(a.durationMs ? { durationMs: a.durationMs } : {}),
      ...(a.name ? { name: a.name } : {}),
      createdAt: a.createdAt,
    }));

  /** Сохраняет заметку и возвращает её итоговый id (null — сохранение не удалось). */
  const commitSave = (draft: EditorState, noteId: string, attachments: CoachNoteAttachment[]): string | null => {
    const folderId =
      draft.folderId && foldersRef.current.items.some((f) => f.id === draft.folderId && !f.smart)
        ? draft.folderId
        : null;
    const reminders = draft.dueAt ? normalizeNoteRemindTimes(draft.remindTimes) : [];
    const tables = normalizeNoteTables(draft.tables);
    // Новую заметку в ручном порядке ставим сверху её группы (закреплённые/обычные).
    const newOrder = !draft.id && sortBy === 'manual' ? nextCoachNoteOrder(storeRef.current, draft.pinned) : undefined;
    const payload = {
      title: draft.title,
      body: draft.body,
      athleteId: draft.athleteId || null,
      folderId,
      pinned: draft.pinned,
      dueAt: draft.dueAt,
      remindTime: reminders[0] ?? null,
      remindTimes: reminders,
      repeat: draft.dueAt ? (draft.repeat ?? null) : null,
      priority: draft.priority,
      checklist: trimmedChecklist(draft),
      attachments,
      tables,
      // Теги разбираются тем же правилом, что и движок: `#`, дубли и хвосты
      // сверх лимита не должны доезжать до сохранения незаметно.
      tags: parseTagsText(draft.tagsText),
      locked: draft.locked === true,
      ...(newOrder !== undefined ? { order: newOrder } : {}),
    };
    const current = storeRef.current;
    let finalId = draft.id ?? noteId;
    let savedNow = false;
    staleCleanupFailedRef.current = false;
    if (draft.id) {
      // Только локально изменённые поля: если пока редактор открыт, другая
      // вкладка/синк поменяли текст, срок, папку или закрепление, они сохранятся.
      // Без снимка базы (легаси-путь) — прежний полный payload; при базе без
      // локальных изменений не пишем ничего и просто закрываем редактор.
      const base = editorBaseRef.current;
      let patch: Parameters<typeof updateCoachNote>[2] | null = null;
      if (base) {
        const changed: Parameters<typeof updateCoachNote>[2] = {};
        const differs = (a: unknown, b: unknown): boolean => JSON.stringify(a) !== JSON.stringify(b);
        if (payload.title !== base.title) changed.title = payload.title;
        if (payload.body !== base.body) changed.body = payload.body;
        if (payload.athleteId !== base.athleteId) changed.athleteId = payload.athleteId;
        if (payload.folderId !== base.folderId) changed.folderId = payload.folderId;
        if (payload.pinned !== base.pinned) changed.pinned = payload.pinned;
        if (payload.dueAt !== base.dueAt) changed.dueAt = payload.dueAt;
        if (payload.remindTime !== base.remindTime || differs(payload.remindTimes, base.remindTimes)) {
          changed.remindTime = payload.remindTime;
          changed.remindTimes = payload.remindTimes;
        }
        if (payload.repeat !== base.repeat) changed.repeat = payload.repeat;
        if (payload.priority !== base.priority) changed.priority = payload.priority;
        if (differs(payload.checklist, base.checklist)) changed.checklist = payload.checklist;
        if (differs(payload.attachments, base.attachments)) changed.attachments = payload.attachments;
        if (differs(payload.tags, base.tags)) changed.tags = payload.tags;
        if (differs(payload.tables, base.tables)) changed.tables = payload.tables;
        if (payload.locked !== base.locked) changed.locked = payload.locked;
        if (Object.keys(changed).length > 0) patch = changed;
      }
      if (base && patch === null) {
        // Нет локальных правок — не перезаписываем чужие изменения полным payload.
        finalId = draft.id;
      } else {
        const next = updateCoachNote(
          current,
          draft.id,
          base ? (patch as Parameters<typeof updateCoachNote>[2]) : payload,
        );
        if (next === current) {
          setError(L('Пустая заметка не сохраняется — заполните заголовок, текст или приложите фото/аудио.'));
          return null;
        }
        if (!apply(next)) return null;
        finalId = draft.id;
        savedNow = true;
      }
    } else {
      const beforeIds = new Set(current.items.map((n) => n.id));
      const res = addCoachNote(current, payload, { id: noteId });
      if (res.error === 'empty') {
        setError(L('Пустая заметка не сохраняется — заполните заголовок, текст или приложите фото/аудио.'));
        return null;
      }
      if (res.error === 'limit') {
        setError(
          pick(
            locale,
            `Лимит ${COACH_NOTES_MAX} заметок. Удалите неактуальные — движок не стирает ваши заметки автоматически.`,
            `Limit of ${COACH_NOTES_MAX} notes. Delete outdated ones — the engine does not erase your notes automatically.`,
          ),
        );
        return null;
      }
      if (!apply(res.store)) return null;
      savedNow = true;
      // Rebase мог выдать заметке новый id (коллизия с внешней правкой) —
      // берём именно добавленную нами запись, а не внешнюю с тем же id, иначе
      // уборка файлов после сохранения сочтёт вложения чужой заметки сиротами.
      const own = findAddedNote(storeRef.current.items, beforeIds, attachments);
      finalId = own?.id ?? res.note?.id ?? noteId;
    }
    // История версий: снимок сохранённой открытой заметки; заблокированная
    // заметка истории не имеет и не сохраняет (приватность).
    if (savedNow) {
      const saved = storeRef.current.items.find((n) => n.id === finalId);
      if (saved) {
        if (saved.locked === true) {
          clearHistoryFor(saved.id);
        } else if (!isCoachNoteDeleted(saved)) {
          const hist = pushNoteHistory(historyRef.current, saved, { now: saved.updatedAt });
          writeHistory(hist);
        }
      }
    }
    editorBaseRef.current = null;
    pendingLockEnableRef.current = false;
    setEditor(null);
    setEditorUnlocked(true);
    setEditorPin('');
    setEditorLockError(null);
    setEditorUnlockBusy(false);
    setEditorAthleteOpen(false);
    setEditorFolderOpen(false);
    if (!staleCleanupFailedRef.current) setError(null);
    setVoiceError(null);
    stopVoiceCapture();
    return finalId;
  };

  /**
   * Что оставить в IndexedDB после сохранения: вложения остальных заметок плюс
   * актуальный набор сохраняемой. Убранные файлы уходят и при синхронном
   * сохранении, а не только когда дописывались новые.
   */
  const keepAfterSave = (items: CoachNote[], noteId: string, attachments: CoachNoteAttachment[]): Set<string> => {
    const keep = new Set(items.filter((n) => n.id !== noteId).flatMap((n) => noteAttachmentIds(n)));
    for (const a of attachments) keep.add(a.id);
    return keep;
  };

  /** Пока файлы пишутся, второй тап не должен запускать второе сохранение. */
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const save = () => {
    if (!editor || savingRef.current) return;
    const draft = editor;
    // id выдаёт движок: он учитывает занятые id, поэтому совпадение (после
    // удаления заметки или правки из другой вкладки) не повредит стор.
    const noteId = draft.id ?? nextCoachNoteId(storeRef.current);
    const attachments = strippedAttachments(draft);
    const pending = draft.attachments.filter((a) => a.pending && (a.blob || a.bytes));

    const writeMedia = async (targetNoteId: string): Promise<boolean> => {
      const records: NoteMediaRecord[] = pending.map((a) => ({
        id: a.id,
        noteId: targetNoteId,
        kind: a.kind,
        mime: a.mime,
        size: a.size,
        ...(a.durationMs ? { durationMs: a.durationMs } : {}),
        ...(a.name ? { name: a.name } : {}),
        createdAt: Date.now(),
        ...(a.bytes ? { bytes: a.bytes } : { blob: a.blob as Blob }),
      }));
      const ok = records.length ? await saveNoteMediaMany(records) : true;
      if (!ok) {
        setError(
          L('Не хватило места в хранилище — вложение не сохранено. Удалите лишние фото/аудио и попробуйте снова.'),
        );
        return false;
      }
      return true;
    };

    if (pending.length === 0) {
      const savedId = commitSave(draft, noteId, attachments);
      if (savedId) {
        // Пока стор был повреждён, «лишних» файлов не существует: их id просто
        // неизвестны, поэтому уборку не запускаем.
        if (!attachmentsUnsafeRef.current) {
          void cleanupNoteMedia(keepAfterSave(storeRef.current.items, savedId, attachments));
        }
        refreshMediaTotal();
      }
      return;
    }
    savingRef.current = true;
    setSaving(true);
    void (async () => {
      try {
        // Место под всю пачку — до записи, а не «по факту не сохранилось».
        const need = pending.reduce((sum, a) => sum + (Number.isFinite(a.size) ? a.size : 0), 0);
        if (!(await hasRoomForBytes(need))) {
          setError(
            pick(
              locale,
              `В хранилище телефона не хватает места: нужно ${formatBytes(need)}. Удалите лишние вложения и попробуйте снова.`,
              `Not enough phone storage: ${formatBytes(need)} needed. Delete extra attachments and try again.`,
            ),
          );
          return;
        }
        const ok = await writeMedia(noteId);
        if (!ok) return;
        const savedId = commitSave(draft, noteId, attachments);
        if (!savedId) {
          // Заметка не сохранилась (стала пустой) — только что записанные файлы
          // не должны остаться сиротами в квоте.
          void deleteNoteMedia(pending.map((a) => a.id));
          refreshMediaTotal();
          return;
        }
        if (savedId !== noteId) {
          // Внешняя правка заняла наш id — движок выдал заметке новый. Файлы
          // переписываем под итоговый id (та же запись, put перезаписывает),
          // иначе deleteNoteMediaForNote(finalId) их не найдёт.
          const relinked = await writeMedia(savedId);
          if (!relinked) {
            setNotice(L('Вложение сохранено, но не удалось привязать его к заметке — удалите и добавьте файл заново.'));
          }
        }
        for (const a of draft.attachments) {
          if (a.pending) revokeBlobUrl(a.previewUrl);
        }
        // Заметку, которую только что сохранили, считаем по новому набору:
        // убранные вложения не должны попасть в «нужное» (иначе файл повиснет).
        if (!attachmentsUnsafeRef.current) {
          void cleanupNoteMedia(keepAfterSave(storeRef.current.items, savedId, attachments));
        }
        refreshMediaTotal();
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    })();
  };

  /**
   * Удаление — в корзину, а не навсегда: файлы и текст остаются, пока заметку
   * не удалят окончательно из корзины. Первый тап — подтверждение.
   */
  const askDelete = (id: string) => {
    if (confirmDeleteId === id) {
      setConfirmDeleteId(null);
      const next = trashCoachNote(storeRef.current, id);
      if (next === storeRef.current) {
        setNotice(L('Корзина заполнена: очистите её, чтобы удалять заметки.'));
        return;
      }
      if (!apply(next)) return;
      clearHistoryFor(id);
      setNoticeAfterApply(L('Заметка в корзине — её можно вернуть.'));
      if (editor?.id === id) closeEditor();
      return;
    }
    setConfirmDeleteId(id);
  };

  /** Вернуть заметку из корзины — текст, теги и файлы на месте. */
  const restoreFromTrash = (id: string) => {
    const next = restoreCoachNote(storeRef.current, id);
    if (next === storeRef.current) {
      // Движок не даст превысить лимит живых заметок — говорим об этом прямо.
      setNotice(
        pick(
          locale,
          `Лимит ${COACH_NOTES_MAX} живых заметок: освободите место и попробуйте снова.`,
          `Limit of ${COACH_NOTES_MAX} live notes: free up space and try again.`,
        ),
      );
      return;
    }
    setConfirmPurgeId(null);
    if (!apply(next)) return;
    setNoticeAfterApply(L('Заметка восстановлена.'));
  };

  /** Окончательное удаление одной заметки — здесь и только здесь файлы стираются. */
  const purgeOne = (id: string) => {
    if (confirmPurgeId !== id) {
      setConfirmPurgeId(id);
      return;
    }
    setConfirmPurgeId(null);
    if (!apply(purgeCoachNote(storeRef.current, id))) return;
    clearHistoryFor(id);
    void deleteNoteMediaForNote(id).then(refreshMediaTotal);
    setNoticeAfterApply(L('Заметка удалена навсегда.'));
  };

  /** Очистить корзину: удаляются все её заметки и их файлы. */
  const purgeTrash = () => {
    if (!confirmPurgeTrash) {
      setConfirmPurgeTrash(true);
      return;
    }
    const ids = storeRef.current.items.filter((n) => isCoachNoteDeleted(n)).map((n) => n.id);
    setConfirmPurgeTrash(false);
    setConfirmPurgeId(null);
    if (!apply(purgeCoachTrash(storeRef.current))) return;
    clearHistoryFor(ids);
    setNoticeAfterApply(L('Корзина очищена.'));
    void Promise.all(ids.map((id) => deleteNoteMediaForNote(id))).then(refreshMediaTotal);
  };

  /**
   * Стереть файлы ВСЕХ заметок: текст и сами заметки остаются. Действие необратимое
   * (корзины нет), поэтому подтверждение двумя шагами — как у удаления заметки.
   */
  const askClearMedia = () => {
    if (!confirmClearMedia) {
      setConfirmClearMedia(true);
      return;
    }
    setConfirmClearMedia(false);
    const current = storeRef.current;
    const cleaned = current.items.map((n) => (noteAttachments(n).length > 0 ? { ...n, attachments: [] } : n));
    if (!apply({ ...current, items: cleaned })) return;
    void (async () => {
      await deleteAllNoteMedia();
      // Кэш держал файлы в памяти и в blob-URL — отпускаем сразу, а не ждём mount.
      for (const view of mediaCacheRef.current.values()) revokeBlobUrl(view.src ?? '');
      mediaCacheRef.current.clear();
      setMedia({});
      setViewer(null);
      setShareNote(null);
      setMediaTotal(0);
      refreshMediaTotal();
    })();
  };

  /** Поделиться/сохранить вложение: сохраняется в «Документы» и в шаринг. */
  const shareAttachment = (att: CoachNoteAttachment) => {
    if (sharingNote) return;
    setVoiceError(null);
    setShareNote(L('Готовлю файл…'));
    void (async () => {
      const rec = await getNoteMedia(att.id);
      const blob = await noteMediaPayload(rec);
      if (!blob) {
        setShareNote(null);
        setVoiceError(L('Файл не найден в хранилище — поделиться нечем.'));
        return;
      }
      const base = (att.name ?? `note-${att.id}`).replace(/\.[^.]+$/, '').slice(0, 60) || 'note-file';
      const outcome = await saveBlobApk(`${base}.${extensionForMime(att.mime)}`, blob);
      setShareNote(shareOutcomeText(outcome, locale));
    })();
  };

  /**
   * Поделиться заметкой целиком, одной кнопкой: текст (заголовок, текст, теги,
   * срок, чек-лист), затем каждый файл вложения. Раньше кнопка отдавала только
   * текст, и файлы приходилось сохранять по одному. Статус честный: сколько
   * файлов реально ушло и сколько не нашлось в хранилище.
   */
  const shareNoteText = async (n: CoachNote) => {
    if (sharingNote) return;
    if (n.locked === true) {
      setNotice(L('Заблокированную заметку нельзя отправить — сначала снимите блокировку в редакторе.'));
      return;
    }
    setSharingNote(true);
    setShareNote(L('Готовлю…'));
    try {
      const parts = [n.title, n.body].filter(Boolean) as string[];
      if (n.tags && n.tags.length) {
        parts.push(
          pick(locale, `Теги: ${n.tags.map((t) => `#${t}`).join()}`, `Tags: ${n.tags.map((t) => `#${t}`).join()}`),
        );
      }
      if (n.dueAt) parts.push(pick(locale, `Срок: ${fmtDate(n.dueAt, locale)}`, `Due: ${fmtDate(n.dueAt, locale)}`));
      if (n.checklist && n.checklist.length) {
        const done = n.checklist.filter((c) => c.done).map((c) => c.text);
        const todo = n.checklist.filter((c) => !c.done).map((c) => c.text);
        parts.push(
          pick(
            locale,
            `Чек-лист (${done.length}/${n.checklist.length}): ${[...done, ...todo].join('; ') || '∅'}`,
            `Checklist (${done.length}/${n.checklist.length}): ${[...done, ...todo].join('; ') || '∅'}`,
          ),
        );
      }
      const outcome = await copyOrShareText(
        parts.join('\n').trim() || pick(locale, '(заметка пуста)', '(empty note)'),
        n.title || L('Заметка'),
      );
      const atts = noteAttachments(n);
      let saved = 0;
      let failed = 0;
      for (const att of atts) {
        const blob = await noteMediaPayload(await getNoteMedia(att.id));
        if (!blob) {
          failed += 1;
          continue;
        }
        const base = (att.name ?? `note-${att.id}`).replace(/\.[^.]+$/, '').slice(0, 60) || 'note-file';
        const fileOutcome = await saveBlobApk(`${base}.${extensionForMime(att.mime)}`, blob);
        if (fileOutcome === 'failed') failed += 1;
        else saved += 1;
      }
      const textLabel = shareOutcomeText(outcome, locale);
      setShareNote(
        atts.length === 0
          ? textLabel
          : pick(
              locale,
              `Текст: ${textLabel} · файлы ${saved}/${atts.length}${failed === 0 ? '' : ` (не удалось: ${failed})`}`,
              `Text: ${textLabel} · files ${saved}/${atts.length}${failed === 0 ? '' : ` (failed: ${failed})`}`,
            ),
      );
    } catch {
      // Движки глушат свои ошибки, но новый мост может бросить: статус не
      // должен навсегда застрять на «Готовлю…».
      setShareNote(L('Не удалось'));
    } finally {
      setSharingNote(false);
    }
  };

  /** Экспорт заметок: JSON для переноса/бэкапа, Markdown для чтения. */
  const exportNotes = async (format: 'json' | 'md') => {
    setError(null);
    // Экспорт не обходит PIN-замок: сначала снимите блокировку с заметок.
    const lockedCount = storeRef.current.items.filter((n) => !isCoachNoteDeleted(n) && n.locked === true).length;
    if (lockedCount > 0) {
      toastStore.error(
        pick(
          locale,
          `В заметках есть заблокированные (${lockedCount}) — снимите PIN-замок с них, затем экспортируйте.`,
          `There are locked notes (${lockedCount}) — remove their PIN lock, then export.`,
        ),
      );
      return;
    }
    try {
      const filename = `notes-${localDayISO()}.${format}`;
      const text =
        format === 'json'
          ? buildNotesExportJson(storeRef.current, new Date(), foldersRef.current)
          : buildNotesMarkdown(storeRef.current, {
              athleteName: (id) => nameOf(id),
              folders: foldersRef.current,
              locale,
            });
      const mime = format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8';
      const res = await saveTextFileApk(filename, text, mime);
      if (res === 'failed') {
        toastStore.error(L('Не удалось сохранить файл заметок — попробуйте ещё раз.'));
        return;
      }
      const count = countLiveCoachNotes(storeRef.current);
      toastStore.success(
        pick(
          locale,
          `Заметки экспортированы (${format === 'json' ? 'JSON' : 'Markdown'}, ${count} шт.): ${shareOutcomeText(res, locale)}`,
          `Notes exported (${format === 'json' ? 'JSON' : 'Markdown'}, ${count}): ${shareOutcomeText(res, locale)}`,
        ),
      );
    } catch {
      toastStore.error(L('Не удалось сохранить файл заметок — попробуйте ещё раз.'));
    }
  };

  /** Шаг 1 импорта: прочитать файл и показать подтверждение (ничего не пишем). */
  const readImportFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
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
      const parsed = parseNotesImport(text);
      if (!parsed.ok) {
        setImportPending(null);
        toastStore.error(localizeImportError(parsed.error, locale));
        return;
      }
      setImportPending({
        items: parsed.items,
        folders: parsed.folders,
        skipped: parsed.skipped,
        attachmentsDropped: parsed.attachmentsDropped,
        fileName: file.name || pick(locale, 'файл', 'file'),
      });
      toastStore.info(
        pick(
          locale,
          `Файл заметок прочитан: ${parsed.items.length}. Проверьте и подтвердите импорт — существующие заметки не заменяются.`,
          `Notes file read: ${parsed.items.length}. Review and confirm the import — existing notes are not replaced.`,
        ),
      );
    } catch {
      setImportPending(null);
      toastStore.error(L('Не удалось прочитать файл заметок.'));
    }
  };

  /** Шаг 2 импорта: слияние с текущими заметками и папками через проверенную запись и read-back. */
  const confirmImport = () => {
    if (!importPending) return;
    const prevStore = storeRef.current;
    const prevFolders = foldersRef.current;
    const merged = mergeCoachNotesImport(prevStore, importPending.items, {
      currentFolders: prevFolders,
      incomingFolders: importPending.folders,
    });
    const notesChanged = merged.store !== prevStore;
    const foldersChanged = merged.folders !== prevFolders;
    if (!notesChanged && !foldersChanged) {
      toastStore.warning(
        merged.dropped > 0
          ? pick(
              locale,
              `Лимит ${COACH_NOTES_MAX} заметок — новым заметкам из файла нет места.`,
              `Limit of ${COACH_NOTES_MAX} notes — no room for new notes from the file.`,
            )
          : merged.foldersDropped > 0
            ? pick(
                locale,
                `Лимит ${COACH_NOTE_FOLDERS_MAX} папок — новым папкам из файла нет места.`,
                `Limit of ${COACH_NOTE_FOLDERS_MAX} folders — no room for new folders from the file.`,
              )
            : L('Такие заметки уже есть — добавлять нечего.'),
      );
      return;
    }
    const storage = ls();
    if (notesChanged && !writeCoachNotesChecked(storage, merged.store)) {
      setError(L(QUOTA_FAIL));
      setNotice(L(QUOTA_FAIL));
      toastStore.error(
        pick(locale, `Импорт заметок не сохранён: ${QUOTA_FAIL}`, `Note import was not saved: ${L(QUOTA_FAIL)}`),
      );
      return;
    }
    if (foldersChanged && !writeCoachNoteFoldersChecked(storage, merged.folders)) {
      // Папки не записались — откатываем уже записанные заметки, чтобы импорт
      // не оставил «половинчатое» состояние с висячими папками.
      if (notesChanged) writeCoachNotesChecked(storage, prevStore);
      setError(L(QUOTA_FAIL));
      setNotice(L(QUOTA_FAIL));
      toastStore.error(
        pick(locale, `Импорт заметок не сохранён: ${QUOTA_FAIL}`, `Note import was not saved: ${L(QUOTA_FAIL)}`),
      );
      return;
    }
    // Read-back: убеждаемся, что хранилище реально отдаёт сохранённые заметки и папки.
    const backNotes = storage ? readCoachNotesResult(storage).store : null;
    const notesBackOk = !notesChanged || (backNotes !== null && backNotes.items.length === merged.store.items.length);
    const backFolders = storage ? readCoachNoteFolders(storage) : null;
    const foldersBackOk =
      !foldersChanged || (backFolders !== null && backFolders.items.length === merged.folders.items.length);
    if (!notesBackOk || !foldersBackOk) {
      if (notesChanged) writeCoachNotesChecked(storage, prevStore);
      if (foldersChanged) writeCoachNoteFoldersChecked(storage, prevFolders);
      setError(L(QUOTA_FAIL));
      setNotice(L(QUOTA_FAIL));
      toastStore.error(
        !notesBackOk
          ? L('Сохранение импорта не подтвердилось чтением из хранилища — обновите экран и проверьте заметки.')
          : L('Сохранение папок импорта не подтвердилось чтением из хранилища — обновите экран и проверьте папки.'),
      );
      return;
    }
    const importCleanup = clearStaleNoteSnoozes(prevStore, merged.store);
    if (!importCleanup.ok) {
      // Импорт не должен выглядеть успешным, пока старые snooze-ключи не сняты.
      // Откатываем записанные заметки/папки (где запись прошла) и честно
      // сообщаем; превью импорта остаётся для повтора.
      let notesRolledBack = true;
      let foldersRolledBack = true;
      if (notesChanged && !writeCoachNotesChecked(storage, prevStore)) notesRolledBack = false;
      if (foldersChanged && !writeCoachNoteFoldersChecked(storage, prevFolders)) foldersRolledBack = false;
      const msg = L(STALE_SNOOZE_CLEANUP_FAIL);
      setError(msg);
      setNotice(msg);
      if (notesRolledBack && foldersRolledBack) {
        toastStore.error(
          pick(
            locale,
            `Импорт заметок не сохранён: ${STALE_SNOOZE_CLEANUP_FAIL}`,
            `Note import was not saved: ${LOCAL_EN[STALE_SNOOZE_CLEANUP_FAIL] ?? STALE_SNOOZE_CLEANUP_FAIL_EN}`,
          ),
        );
        return;
      }
      // Откат не удался: показываем то, что реально лежит в хранилище, и не
      // притворяемся, что импорт/напоминания в чистом состоянии.
      storeRef.current = notesRolledBack ? prevStore : merged.store;
      setStore(storeRef.current);
      if (foldersChanged) {
        foldersRef.current = foldersRolledBack ? prevFolders : merged.folders;
        setFolders(foldersRef.current);
        setFolderFilter((cur) =>
          cur === 'all' || cur === 'none' || foldersRef.current.items.some((f) => f.id === cur) ? cur : 'all',
        );
      }
      const partial = pick(
        locale,
        'Импорт заметок сохранён не полностью — не удалось снять устаревшие отложенные напоминания. Проверьте заметки и повторите.',
        'Note import was only partially saved — could not clear stale snoozed reminders. Check the notes and try again.',
      );
      setError(partial);
      setNotice(partial);
      toastStore.error(partial);
      setImportPending(null);
      queueDueNotificationSync();
      return;
    }
    storeRef.current = merged.store;
    setStore(merged.store);
    if (foldersChanged) {
      foldersRef.current = merged.folders;
      setFolders(merged.folders);
      setFolderFilter((cur) =>
        cur === 'all' || cur === 'none' || merged.folders.items.some((f) => f.id === cur) ? cur : 'all',
      );
    }
    const staleMsg = L(STALE_SNOOZE_CLEANUP_FAIL);
    setError((prev) => (prev === QUOTA_FAIL || prev === QUOTA_FAIL_EN || prev === staleMsg ? null : prev));
    setNotice((prev) =>
      prev === QUOTA_FAIL ||
      prev === QUOTA_FAIL_EN ||
      prev === DAMAGED_NOTICE ||
      prev === DAMAGED_NOTICE_EN ||
      prev === staleMsg
        ? null
        : prev,
    );
    setImportPending(null);
    queueDueNotificationSync();
    const parts: string[] = [];
    if (merged.added > 0) {
      parts.push(pick(locale, `Добавлено заметок: ${merged.added}`, `Notes added: ${merged.added}`));
    }
    if (merged.renamed > 0)
      parts.push(pick(locale, `с новыми id: ${merged.renamed}`, `with new ids: ${merged.renamed}`));
    if (merged.duplicates > 0) {
      parts.push(pick(locale, `уже были: ${merged.duplicates}`, `already existed: ${merged.duplicates}`));
    }
    if (merged.dropped > 0) {
      parts.push(pick(locale, `не влезло по лимиту: ${merged.dropped}`, `over the limit: ${merged.dropped}`));
    }
    if (merged.foldersAdded > 0) {
      parts.push(pick(locale, `Добавлено папок: ${merged.foldersAdded}`, `Folders added: ${merged.foldersAdded}`));
    }
    if (merged.foldersRenamed > 0) {
      parts.push(
        pick(locale, `папок с новыми id: ${merged.foldersRenamed}`, `folders with new ids: ${merged.foldersRenamed}`),
      );
    }
    if (merged.foldersDuplicates > 0 && merged.foldersAdded === 0 && merged.foldersRenamed === 0) {
      parts.push(
        pick(
          locale,
          `папок уже были: ${merged.foldersDuplicates}`,
          `folders already existed: ${merged.foldersDuplicates}`,
        ),
      );
    }
    if (merged.foldersDropped > 0) {
      parts.push(
        pick(
          locale,
          `папок не влезло по лимиту: ${merged.foldersDropped}`,
          `folders over the limit: ${merged.foldersDropped}`,
        ),
      );
    }
    if (importPending.skipped > 0) {
      parts.push(
        pick(locale, `некорректных строк: ${importPending.skipped}`, `invalid rows: ${importPending.skipped}`),
      );
    }
    if (importPending.attachmentsDropped > 0) {
      parts.push(
        pick(
          locale,
          `без вложений: ${importPending.attachmentsDropped}`,
          `without attachments: ${importPending.attachmentsDropped}`,
        ),
      );
    }
    toastStore.success(pick(locale, `Импорт заметок: ${parts.join(' · ')}.`, `Notes import: ${parts.join(' · ')}.`));
  };

  const importPreview = useMemo(
    () =>
      importPending
        ? mergeCoachNotesImport(store, importPending.items, {
            currentFolders: folders,
            incomingFolders: importPending.folders,
          })
        : null,
    [store, folders, importPending],
  );
  const importHasChanges =
    !!importPreview && (importPreview.added > 0 || importPreview.foldersAdded > 0 || importPreview.foldersRenamed > 0);

  // Поиск/фильтр — «честные»: видно, сколько скрыто, и есть чем вернуть всё.
  const queryText = query.trim();
  const filtersActive =
    queryText.length > 0 ||
    athleteFilter !== 'all' ||
    tagFilter !== 'all' ||
    quickFilter !== 'all' ||
    folderFilter !== 'all';
  // Пустые строки чек-листа не сохраняются, поэтому лимит считаем по заполненным:
  // иначе кнопка «+ Пункт» запрещала бы добавление из-за черновиков.
  const checklistUsed = editor ? editor.checklist.filter((c) => c.text.trim().length > 0).length : 0;
  const checklistFull = checklistUsed >= COACH_NOTE_CHECKLIST_MAX;
  const tablesFull = editor ? editor.tables.length >= COACH_NOTE_TABLES_MAX : false;
  const attachmentsFull = editor ? editor.attachments.length >= COACH_NOTE_ATTACHMENTS_MAX : false;
  const editorTags = editor ? parseTagsText(editor.tagsText) : [];
  const tagsFull = editorTags.length >= COACH_NOTE_TAGS_MAX;
  const notesAtLimit = liveCount >= COACH_NOTES_MAX;
  const hasNotePin = hasCoachNotePin(lockSettings);
  /** Замок заметки в редакторе ещё не подтверждён PIN — поля не показываем. */
  const editorLockedGate = !!editor && editor.locked && !editorUnlocked;
  const resetFilters = () => {
    setQuery('');
    setAthleteFilter('all');
    setTagFilter('all');
    setQuickFilter('all');
    setFolderFilter('all');
    setFilterOpen(false);
  };
  const athleteFilterLabel =
    athleteFilter === 'all' ? L('Все атлеты') : athleteFilter === 'none' ? L('Без атлета') : nameOf(athleteFilter);
  const folderFilterChipStyle = (active: boolean): React.CSSProperties => ({
    minHeight: 44,
    padding: '4px 12px',
    borderRadius: 'var(--ath-radius-sm, 10px)',
    fontSize: 11.5,
    fontWeight: 700,
    cursor: 'pointer',
    border: `1px solid ${active ? withAlpha(AMBER, '88') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
    background: active ? withAlpha(AMBER, '26') : 'var(--surface-2, #181d26)',
    color: active ? AMBER : 'var(--text-secondary, rgba(248,250,252,0.82))',
    fontVariantNumeric: 'tabular-nums',
  });
  const emptyHint = (): string => {
    if (viewMode === 'trash') {
      if (queryText)
        return pick(
          locale,
          `В корзине ничего не найдено по запросу «${queryText}».`,
          `Nothing in trash matches “${queryText}”.`,
        );
      if (tagFilter !== 'all')
        return pick(
          locale,
          `В корзине нет заметок с тегом «${tagFilter}».`,
          `No notes in trash with tag “${tagFilter}”.`,
        );
      if (folderFilter === 'none') return L('В корзине нет заметок без папки.');
      if (folderFilter !== 'all') {
        const folder = folderById.get(folderFilter);
        if (folder?.smart) {
          return pick(
            locale,
            `В корзине нет заметок, подходящих под умную папку «${folder.name}».`,
            `No notes in trash match smart folder “${folder.name}”.`,
          );
        }
        return folder
          ? pick(
              locale,
              `В корзине нет заметок в папке «${folder.name}».`,
              `No notes in trash in folder “${folder.name}”.`,
            )
          : pick(locale, 'В корзине нет заметок в выбранной папке.', 'No notes in trash in the selected folder.');
      }
      return L('Корзина пуста. Удалённые заметки попадают сюда и хранятся, пока вы не очистите корзину.');
    }
    if (queryText && athleteFilter !== 'all') {
      return pick(
        locale,
        `Ничего не найдено по запросу «${queryText}» среди заметок выбранного фильтра.`,
        `Nothing found for “${queryText}” among notes in the selected filter.`,
      );
    }
    if (queryText) {
      return pick(
        locale,
        `Ничего не найдено по запросу «${queryText}». Поиск идёт по заголовку, тексту, пунктам чек-листа и тегам.`,
        `Nothing found for “${queryText}”. Search covers title, text, checklist items and tags.`,
      );
    }
    if (tagFilter !== 'all')
      return pick(locale, `Заметок с тегом «${tagFilter}» нет.`, `No notes with tag “${tagFilter}”.`);
    if (folderFilter === 'none') return L('Заметок без папки нет.');
    if (folderFilter !== 'all') {
      const folder = folderById.get(folderFilter);
      if (folder?.smart) {
        return pick(
          locale,
          `Под умную папку «${folder.name}» заметок нет.`,
          `No notes match smart folder “${folder.name}”.`,
        );
      }
      return folder
        ? pick(locale, `В папке «${folder.name}» заметок нет.`, `No notes in folder “${folder.name}”.`)
        : pick(locale, 'Заметок в выбранной папке нет.', 'No notes in the selected folder.');
    }
    if (quickFilter === 'overdue') return L('Просроченных заметок нет.');
    if (quickFilter === 'today') return L('Заметок со сроком на сегодня нет.');
    if (quickFilter === 'week') return L('Заметок со сроком на ближайшую неделю нет.');
    if (quickFilter === 'high') return L('Заметок с высоким приоритетом нет.');
    if (quickFilter === 'pinned') return L('Закреплённых заметок нет.');
    if (liveCount === 0 && trashCount > 0) {
      return L('Все заметки сейчас в корзине — откройте «Корзина» и восстановите нужные.');
    }
    if (athleteFilter === 'none') return L('Общих заметок без атлета пока нет.');
    if (athleteFilter !== 'all') return L('У выбранного атлета заметок пока нет.');
    return L('Заметок пока нет. Добавьте первую — она останется на этом устройстве.');
  };

  return (
    <div
      ref={rootRef}
      className="pf-notes"
      data-notes="root"
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 120, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span aria-hidden="true" style={{ display: 'inline-flex', color: AMBER }}>
              <NativeIcon name="file" size={16} />
            </span>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{L('Заметки')}</div>
              <div style={{ fontSize: 11.5, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
                {pick(locale, `${liveCount} из ${COACH_NOTES_MAX}`, `${liveCount} of ${COACH_NOTES_MAX}`)}
                {trashCount > 0 ? pick(locale, ` · в корзине ${trashCount}`, ` · in trash ${trashCount}`) : ''}
                {mediaTotal > 0
                  ? pick(locale, ` · файлы ${formatBytes(mediaTotal)}`, ` · files ${formatBytes(mediaTotal)}`)
                  : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={openNew}
            data-notes="new"
            disabled={notesAtLimit}
            aria-disabled={notesAtLimit}
            style={{
              ...btn('primary'),
              opacity: notesAtLimit ? 0.5 : 1,
              cursor: notesAtLimit ? 'not-allowed' : 'pointer',
            }}
          >
            {L('+ Новая заметка')}
          </button>
        </div>
        {notesAtLimit && (
          <div
            data-notes="limit-hint"
            role="status"
            style={{ marginTop: 8, fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.5 }}
          >
            {pick(
              locale,
              `Достигнут лимит ${COACH_NOTES_MAX} заметок: новые не сохранятся, пока не освободите место. Удалённые заметки лежат в корзине и место не освобождают — очистите корзину, если они больше не нужны.`,
              `Limit of ${COACH_NOTES_MAX} notes reached: new ones will not be saved until you free up space. Deleted notes stay in trash and do not free up space — empty the trash if you no longer need them.`,
            )}
          </div>
        )}

        {mediaTotal > 0 && (
          <div
            data-notes="media-total"
            style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10 }}
          >
            <span style={{ fontSize: 11.5, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
              {pick(
                locale,
                `Файлы занимают ${formatBytes(mediaTotal)} (заметок с файлами, кроме корзины: ${notesWithMedia}).`,
                `Files take ${formatBytes(mediaTotal)} (notes with files, excluding trash: ${notesWithMedia}).`,
              )}
            </span>
            {/* В редакторе файлы «в работе» — уборку там не предлагаем, чтобы не
                оставить в заметке ссылки на уже удалённое. */}
            {!editor && (
              <button
                type="button"
                onClick={askClearMedia}
                data-notes="clear-media"
                style={{ ...btn(confirmClearMedia ? 'danger' : 'ghost'), fontSize: 11.5 }}
              >
                {confirmClearMedia ? L('Точно удалить все файлы?') : L('Удалить все вложения')}
              </button>
            )}
            {!editor && confirmClearMedia && (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmClearMedia(false)}
                  data-notes="clear-media-cancel"
                  style={{ ...btn('ghost'), fontSize: 11.5 }}
                >
                  {L('Отмена')}
                </button>
                <span data-notes="clear-media-hint" style={{ fontSize: 11, color: colors.textSubtle }}>
                  {L('Заметки и текст останутся, файлы удалятся навсегда.')}
                </span>
              </>
            )}
          </div>
        )}

        {/* Групповые операции — «выделить → групповое действие», как в TickTick. */}
        <button
          type="button"
          data-notes="select-mode"
          aria-pressed={selectMode}
          onClick={() => {
            setSelectMode(!selectMode);
            setSelected([]);
            setBatchPurge(false);
          }}
          style={{ ...btn('ghost'), marginTop: 8, padding: '2px 10px', fontSize: 12 }}
        >
          {selectMode ? L('Отменить выбор') : L('Выбрать')}
        </button>

        {/* Экспорт/импорт заметок: JSON для переноса, Markdown для чтения. */}
        <div
          data-notes="transfer-bar"
          style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <button
            type="button"
            data-notes="export-json"
            onClick={() => void exportNotes('json')}
            title={pick(
              locale,
              'Скачать живые заметки файлом JSON (для переноса или резервной копии; без файлов вложений)',
              'Download live notes as a JSON file (for transfer or backup; without attachment files)',
            )}
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {L('Экспорт JSON')}
          </button>
          <button
            type="button"
            data-notes="export-md"
            onClick={() => void exportNotes('md')}
            title={pick(
              locale,
              'Скачать заметки в Markdown (.md) для чтения или печати',
              'Download notes as Markdown (.md) for reading or printing',
            )}
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {L('Экспорт Markdown')}
          </button>
          <button
            type="button"
            data-notes="import-trigger"
            onClick={() => importInputRef.current?.click()}
            title={pick(
              locale,
              'Импортировать заметки из JSON-файла экспорта',
              'Import notes from an exported JSON file',
            )}
            style={{ ...btn('ghost'), fontSize: 12 }}
          >
            {L('Импорт JSON')}
          </button>
          <button
            type="button"
            data-notes="folders-manage"
            aria-expanded={foldersOpen}
            onClick={() => {
              const next = !foldersOpen;
              setFoldersOpen(next);
              setFolderForm(null);
              setFolderError(null);
              setConfirmFolderDeleteId(null);
            }}
            title={pick(
              locale,
              'Создать, переименовать или удалить папки заметок',
              'Create, rename or delete note folders',
            )}
            style={{ ...btn(foldersOpen ? 'primary' : 'ghost'), fontSize: 12 }}
          >
            {pick(locale, `Папки · ${folders.items.length}`, `Folders · ${folders.items.length}`)}
          </button>
          <button
            type="button"
            data-notes="lock-setup"
            aria-expanded={lockSettingsOpen}
            onClick={() => {
              const next = !lockSettingsOpen;
              setLockSettingsOpen(next);
              resetLockSetupDrafts();
            }}
            title={pick(
              locale,
              'PIN-блокировка заметок: установить, сменить или удалить PIN',
              'Note PIN lock: set, change or remove the PIN',
            )}
            style={{ ...btn(lockSettingsOpen ? 'primary' : 'ghost'), fontSize: 12 }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <NativeIcon name="shield" size={13} />
              PIN · {hasNotePin ? pick(locale, 'вкл', 'on') : pick(locale, 'выкл', 'off')}
            </span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            aria-hidden="true"
            tabIndex={-1}
            data-notes="import-file"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = '';
              void readImportFile(file);
            }}
            style={{ display: 'none' }}
          />
        </div>
        {lockSettingsOpen && (
          <div
            data-notes="lock-settings"
            role="group"
            aria-label={L('PIN-блокировка заметок')}
            style={{
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.45 }}>
              {hasNotePin
                ? pick(
                    locale,
                    `PIN заметок установлен. Заблокированные заметки просят ${COACH_NOTE_PIN_LENGTH}-значный PIN.`,
                    `Note PIN is set. Locked notes ask for a ${COACH_NOTE_PIN_LENGTH}-digit PIN.`,
                  )
                : L(
                    'PIN заметок не задан. Установите PIN, чтобы блокировать заметки от чужих глаз на этом устройстве.',
                  )}
            </div>
            {hasNotePin && (
              <>
                <label htmlFor="note-lock-current" style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}>
                  {L('Текущий PIN')}
                </label>
                <input
                  id="note-lock-current"
                  data-notes="lock-setup-current"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  maxLength={COACH_NOTE_PIN_LENGTH}
                  value={lockSetupCurrentPin}
                  onChange={(e) => {
                    setLockSetupCurrentPin(sanitizePinInput(e.target.value));
                    if (lockSetupError) setLockSetupError(null);
                  }}
                  placeholder={pick(locale, `${COACH_NOTE_PIN_LENGTH} цифры`, `${COACH_NOTE_PIN_LENGTH} digits`)}
                  aria-label={L('Текущий PIN заметок')}
                  style={inputStyle}
                />
              </>
            )}
            <label htmlFor="note-lock-new" style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}>
              {hasNotePin ? L('Новый PIN') : L('PIN')}
            </label>
            <input
              id="note-lock-new"
              data-notes="lock-setup-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              maxLength={COACH_NOTE_PIN_LENGTH}
              value={lockSetupPin}
              onChange={(e) => {
                setLockSetupPin(sanitizePinInput(e.target.value));
                if (lockSetupError) setLockSetupError(null);
              }}
              placeholder={pick(locale, `${COACH_NOTE_PIN_LENGTH} цифры`, `${COACH_NOTE_PIN_LENGTH} digits`)}
              aria-label={L('PIN заметок')}
              style={inputStyle}
            />
            {lockSetupError && (
              <div
                role="alert"
                data-notes="lock-setup-error"
                style={{ fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
              >
                {lockSetupError}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-notes="lock-setup-save"
                disabled={lockSetupBusy}
                onClick={() => void saveLockSetup()}
                style={{ ...btn('primary'), fontSize: 12, opacity: lockSetupBusy ? 0.6 : 1 }}
              >
                {lockSetupBusy ? L('Сохраняю…') : hasNotePin ? L('Сменить PIN') : L('Установить PIN')}
              </button>
              {hasNotePin && (
                <button
                  type="button"
                  data-notes="lock-setup-clear"
                  disabled={lockSetupBusy}
                  onClick={() => void clearNotePin()}
                  style={{ ...btn('danger'), fontSize: 12, opacity: lockSetupBusy ? 0.6 : 1 }}
                >
                  {L('Убрать PIN')}
                </button>
              )}
            </div>
            <div style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
              {L(
                'PIN хранится только как соль и хэш в отдельном ключе устройства — сам PIN не сохраняется. Удаление PIN снимает блокировку со всех заметок.',
              )}
            </div>
          </div>
        )}
        {foldersOpen && (
          <div
            data-notes="folders-panel"
            role="group"
            aria-label={L('Папки заметок')}
            style={{
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span
                data-notes="folders-count"
                style={{
                  flex: 1,
                  minWidth: 120,
                  fontSize: 11.5,
                  color: colors.textMuted,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {pick(
                  locale,
                  `Папки: ${folders.items.length} из ${COACH_NOTE_FOLDERS_MAX}`,
                  `Folders: ${folders.items.length} of ${COACH_NOTE_FOLDERS_MAX}`,
                )}
              </span>
              {!folderForm && (
                <>
                  <button
                    type="button"
                    data-notes="folder-add"
                    onClick={openFolderCreate}
                    style={{ ...btn('ghost'), fontSize: 11.5 }}
                  >
                    {L('+ Папка')}
                  </button>
                  <button
                    type="button"
                    data-notes="folder-add-smart"
                    onClick={openSmartFolderCreate}
                    style={{ ...btn('ghost'), fontSize: 11.5 }}
                  >
                    {L('+ Умная папка')}
                  </button>
                </>
              )}
            </div>
            {folderForm && folderForm.smart && (
              <div data-notes="folder-smart-form" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label
                  htmlFor="note-folder-smart-name"
                  style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}
                >
                  {folderForm.mode === 'create' ? L('Новая умная папка') : L('Изменить умную папку')}
                </label>
                <input
                  id="note-folder-smart-name"
                  data-notes="folder-name"
                  value={folderNameDraft}
                  maxLength={COACH_NOTE_FOLDER_NAME_MAX}
                  onChange={(e) => setFolderNameDraft(e.target.value)}
                  placeholder={L('Название папки')}
                  aria-label={L('Название папки')}
                  style={inputStyle}
                />
                <label
                  htmlFor="note-folder-smart-tag"
                  style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}
                >
                  {L('Тег')}
                </label>
                <input
                  id="note-folder-smart-tag"
                  data-notes="folder-smart-tag"
                  value={folderSmartTagDraft}
                  maxLength={COACH_NOTE_TAG_MAX}
                  onChange={(e) => setFolderSmartTagDraft(e.target.value)}
                  placeholder={pick(locale, 'Например, колено', 'e.g. knee')}
                  aria-label={pick(locale, 'Тег умной папки', 'Smart folder tag')}
                  style={inputStyle}
                />
                <div
                  role="group"
                  aria-label={pick(locale, 'Дополнительные условия умной папки', 'Additional smart folder conditions')}
                  style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={folderSmartReminderDraft}
                    data-notes="folder-smart-reminder"
                    data-checked={folderSmartReminderDraft}
                    onClick={() => setFolderSmartReminderDraft((v) => !v)}
                    style={{ ...btn(folderSmartReminderDraft ? 'primary' : 'ghost'), fontSize: 12 }}
                  >
                    <span aria-hidden="true">{folderSmartReminderDraft ? '✓' : '□'}</span> {L('Есть напоминание')}
                  </button>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={folderSmartAttachmentsDraft}
                    data-notes="folder-smart-attachments"
                    data-checked={folderSmartAttachmentsDraft}
                    onClick={() => setFolderSmartAttachmentsDraft((v) => !v)}
                    style={{ ...btn(folderSmartAttachmentsDraft ? 'primary' : 'ghost'), fontSize: 12 }}
                  >
                    <span aria-hidden="true">{folderSmartAttachmentsDraft ? '✓' : '□'}</span> {L('Есть вложения')}
                  </button>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted, marginBottom: 5 }}>
                    {L('Приоритет')}
                  </div>
                  <div
                    role="group"
                    aria-label={pick(locale, 'Приоритет умной папки', 'Smart folder priority')}
                    style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                  >
                    {(
                      [
                        ['', 'Любой'],
                        ['high', 'Высокий'],
                        ['medium', 'Средний'],
                        ['low', 'Низкий'],
                      ] as const
                    ).map(([value, label]) => {
                      const active = folderSmartPriorityDraft === value;
                      return (
                        <button
                          key={value || 'any'}
                          type="button"
                          data-notes="folder-smart-priority"
                          data-priority={value || 'any'}
                          data-value={value}
                          aria-pressed={active}
                          onClick={() => setFolderSmartPriorityDraft(value)}
                          style={{ ...btn(active ? 'primary' : 'ghost'), minHeight: 44, fontSize: 11.5 }}
                        >
                          {L(label)}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <label
                  htmlFor="note-folder-smart-query"
                  style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}
                >
                  {L('Текст в заметке')}
                </label>
                <input
                  id="note-folder-smart-query"
                  data-notes="folder-smart-query"
                  value={folderSmartQueryDraft}
                  maxLength={COACH_NOTE_SMART_QUERY_MAX}
                  onChange={(e) => setFolderSmartQueryDraft(e.target.value)}
                  placeholder={pick(locale, 'Слово или фраза для поиска', 'Word or phrase to search')}
                  aria-label={pick(locale, 'Текст для поиска в умной папке', 'Search text in smart folder')}
                  style={inputStyle}
                />
                {folderError && (
                  <div
                    role="alert"
                    data-notes="folder-error"
                    style={{ fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
                  >
                    {folderError}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-notes="folder-smart-save"
                    onClick={submitFolderForm}
                    style={{ ...btn('primary'), fontSize: 12 }}
                  >
                    {folderForm.mode === 'create' ? L('Создать') : L('Сохранить')}
                  </button>
                  <button
                    type="button"
                    data-notes="folder-cancel"
                    onClick={closeFolderForm}
                    style={{ ...btn('ghost'), fontSize: 12 }}
                  >
                    {L('Отмена')}
                  </button>
                </div>
              </div>
            )}
            {folderForm && !folderForm.smart && (
              <div data-notes="folder-form" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label htmlFor="note-folder-name" style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}>
                  {folderForm.mode === 'create' ? L('Новая папка') : L('Переименовать папку')}
                </label>
                <input
                  id="note-folder-name"
                  data-notes="folder-name"
                  value={folderNameDraft}
                  maxLength={COACH_NOTE_FOLDER_NAME_MAX}
                  onChange={(e) => setFolderNameDraft(e.target.value)}
                  placeholder={L('Название папки')}
                  aria-label={L('Название папки')}
                  style={inputStyle}
                />
                <div
                  role="group"
                  aria-label={L('Цвет папки')}
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
                >
                  <button
                    type="button"
                    data-notes="folder-color"
                    data-color=""
                    aria-pressed={folderColorDraft == null}
                    onClick={() => setFolderColorDraft(null)}
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      padding: '4px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: `1px solid ${folderColorDraft == null ? withAlpha(AMBER, '88') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                      background: folderColorDraft == null ? withAlpha(AMBER, '26') : 'var(--surface-2, #181d26)',
                      color: folderColorDraft == null ? AMBER : 'var(--text-secondary, rgba(248,250,252,0.82))',
                    }}
                  >
                    {L('Без цвета')}
                  </button>
                  {COACH_NOTE_FOLDER_COLORS.map((color) => {
                    const hex = FOLDER_COLOR_HEX[color] ?? AMBER;
                    const active = folderColorDraft === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        data-notes="folder-color"
                        data-color={color}
                        aria-label={pick(locale, `Цвет папки: ${color}`, `Folder color: ${color}`)}
                        aria-pressed={active}
                        onClick={() => setFolderColorDraft(color)}
                        style={{
                          minWidth: 44,
                          minHeight: 44,
                          padding: 0,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: `1px solid ${active ? hex : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                          background: withAlpha(hex, active ? '44' : '1f'),
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: 'var(--ath-radius-sm, 10px)',
                            background: hex,
                            display: 'inline-block',
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
                {folderError && (
                  <div
                    role="alert"
                    data-notes="folder-error"
                    style={{ fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
                  >
                    {folderError}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-notes="folder-save"
                    onClick={submitFolderForm}
                    style={{ ...btn('primary'), fontSize: 12 }}
                  >
                    {folderForm.mode === 'create' ? L('Создать') : L('Сохранить')}
                  </button>
                  <button
                    type="button"
                    data-notes="folder-cancel"
                    onClick={closeFolderForm}
                    style={{ ...btn('ghost'), fontSize: 12 }}
                  >
                    {L('Отмена')}
                  </button>
                </div>
              </div>
            )}
            {folderError && !folderForm && (
              <div
                role="alert"
                data-notes="folder-error"
                style={{ fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
              >
                {folderError}
              </div>
            )}
            {folders.items.length === 0 && !folderForm ? (
              <div data-notes="folders-empty" style={{ fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.45 }}>
                {L('Папок пока нет. Создайте папку, чтобы раскладывать заметки по темам.')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {folders.items.map((f) => {
                  const count = folderSummary.find((x) => x.id === f.id)?.count ?? 0;
                  const confirming = confirmFolderDeleteId === f.id;
                  const hex = folderColorHex(f.color) ?? colors.textSubtle;
                  return (
                    <div
                      key={f.id}
                      data-notes="folder-item"
                      data-folder-id={f.id}
                      style={{
                        display: 'flex',
                        gap: 8,
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        padding: '6px 8px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        background: 'var(--surface-2, #181d26)',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          background: hex,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        data-notes="folder-item-name"
                        style={{
                          flex: 1,
                          minWidth: 80,
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: 'var(--text, #f8fafc)',
                          wordBreak: 'break-word',
                        }}
                      >
                        {f.name}
                      </span>
                      {f.smart && (
                        <span
                          data-notes="folder-smart-badge"
                          title={L('Умная папка: живое представление по правилам')}
                          style={{
                            fontSize: 10.5,
                            padding: '2px 7px',
                            borderRadius: 'var(--ath-radius-sm, 10px)',
                            border: `1px solid ${withAlpha(AMBER, '59')}`,
                            background: withAlpha(AMBER, '1f'),
                            color: AMBER,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {L('умная')}
                        </span>
                      )}
                      <span
                        data-notes="folder-item-count"
                        style={{
                          fontSize: 10.5,
                          color: colors.textSubtle,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {pick(locale, `заметок: ${count}`, `notes: ${count}`)}
                      </span>
                      <button
                        type="button"
                        data-notes="folder-rename"
                        onClick={() => openFolderRename(f)}
                        style={{ ...btn('ghost'), fontSize: 11.5 }}
                      >
                        {f.smart ? L('Изменить') : L('Переименовать')}
                      </button>
                      {confirming ? (
                        <>
                          <button
                            type="button"
                            data-notes="folder-delete"
                            data-confirm="true"
                            onClick={() => deleteFolder(f.id)}
                            style={{ ...btn('danger'), fontSize: 11.5 }}
                          >
                            {L('Точно удалить папку?')}
                          </button>
                          <button
                            type="button"
                            data-notes="folder-delete-cancel"
                            onClick={() => setConfirmFolderDeleteId(null)}
                            style={{ ...btn('ghost'), fontSize: 11.5 }}
                          >
                            {L('Оставить')}
                          </button>
                          <span
                            data-notes="folder-delete-hint"
                            style={{
                              flexBasis: '100%',
                              fontSize: 11,
                              color: colors.textSubtle,
                              lineHeight: 1.45,
                            }}
                          >
                            {f.smart
                              ? L('Заметки не изменятся — умная папка просто скроется.')
                              : L('Заметки останутся и перейдут в «Без папки».')}
                          </span>
                        </>
                      ) : (
                        <button
                          type="button"
                          data-notes="folder-delete"
                          onClick={() => {
                            setFolderForm(null);
                            setFolderError(null);
                            deleteFolder(f.id);
                          }}
                          style={{ ...btn('ghost'), fontSize: 11.5 }}
                        >
                          {L('Удалить')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {importPending && importPreview && (
          <div
            data-notes="import-preview"
            role="group"
            aria-label={pick(locale, 'Подтверждение импорта заметок', 'Confirm note import')}
            style={{
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: `1px solid ${withAlpha(AMBER, '55')}`,
              background: withAlpha(AMBER, '12'),
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.45 }}>
              {pick(
                locale,
                `Файл «${importPending.fileName}»: заметок ${importPending.items.length}${importPending.folders.length > 0 ? `, папок ${importPending.folders.length}` : ''}${importPending.skipped > 0 ? `, пропущено строк: ${importPending.skipped}` : ''}${importPending.attachmentsDropped > 0 ? `, без вложений (байты файлов не входят в JSON): ${importPending.attachmentsDropped}` : ''}. Существующие заметки не заменяются: совпадающие дубликаты пропускаются, а заметки с занятым id и другим содержимым получают новый id.`,
                `File “${importPending.fileName}”: notes ${importPending.items.length}${importPending.folders.length > 0 ? `, folders ${importPending.folders.length}` : ''}${importPending.skipped > 0 ? `, skipped rows: ${importPending.skipped}` : ''}${importPending.attachmentsDropped > 0 ? `, without attachments (file bytes are not included in JSON): ${importPending.attachmentsDropped}` : ''}. Existing notes are not replaced: identical duplicates are skipped, and notes with a taken id and different content get a new id.`,
              )}
            </div>
            <div data-notes="import-counts" style={{ fontSize: 11.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
              {pick(
                locale,
                `Будет добавлено: ${importPreview.added}${importPreview.renamed > 0 ? ` · с новыми id: ${importPreview.renamed}` : ''}${importPreview.duplicates > 0 ? ` · уже были: ${importPreview.duplicates}` : ''}${importPreview.dropped > 0 ? ` · не влезет по лимиту: ${importPreview.dropped}` : ''}`,
                `Will be added: ${importPreview.added}${importPreview.renamed > 0 ? ` · with new ids: ${importPreview.renamed}` : ''}${importPreview.duplicates > 0 ? ` · already existed: ${importPreview.duplicates}` : ''}${importPreview.dropped > 0 ? ` · over the limit: ${importPreview.dropped}` : ''}`,
              )}
            </div>
            {(importPending.folders.length > 0 ||
              importPreview.foldersAdded > 0 ||
              importPreview.foldersRenamed > 0 ||
              importPreview.foldersDuplicates > 0 ||
              importPreview.foldersDropped > 0) && (
              <div
                data-notes="import-folders-count"
                style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.45 }}
              >
                {pick(
                  locale,
                  `Папки из файла: ${importPending.folders.length}${importPreview.foldersAdded > 0 ? ` · новых: ${importPreview.foldersAdded}` : ''}${importPreview.foldersRenamed > 0 ? ` · с новыми id: ${importPreview.foldersRenamed}` : ''}${importPreview.foldersDuplicates > 0 ? ` · уже были: ${importPreview.foldersDuplicates}` : ''}${importPreview.foldersDropped > 0 ? ` · не влезет по лимиту: ${importPreview.foldersDropped}` : ''}`,
                  `Folders from file: ${importPending.folders.length}${importPreview.foldersAdded > 0 ? ` · new: ${importPreview.foldersAdded}` : ''}${importPreview.foldersRenamed > 0 ? ` · with new ids: ${importPreview.foldersRenamed}` : ''}${importPreview.foldersDuplicates > 0 ? ` · already existed: ${importPreview.foldersDuplicates}` : ''}${importPreview.foldersDropped > 0 ? ` · over the limit: ${importPreview.foldersDropped}` : ''}`,
                )}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={confirmImport}
                disabled={!importHasChanges}
                data-notes="import-confirm"
                style={{ ...btn('primary'), opacity: importHasChanges ? 1 : 0.55 }}
              >
                {L('Добавить заметки')}
              </button>
              <button
                type="button"
                onClick={() => setImportPending(null)}
                data-notes="import-cancel"
                style={btn('ghost')}
              >
                {L('Отмена')}
              </button>
            </div>
          </div>
        )}

        {/* Два списка, как в TickTick: живые заметки и корзина. */}
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => {
              // Выделение живёт в пределах своего списка: иначе «в корзину»
              // прилетело бы заметкам из другого режима.
              setViewMode('active');
              setSelected([]);
              setBatchPurge(false);
            }}
            data-notes="view"
            data-view="active"
            aria-pressed={viewMode === 'active'}
            style={{ ...btn(viewMode === 'active' ? 'primary' : 'ghost'), fontSize: 12 }}
          >
            {pick(locale, `Заметки · ${liveCount}`, `Notes · ${liveCount}`)}
          </button>
          <button
            type="button"
            onClick={() => {
              // Теги и быстрые фильтры живых заметок в корзине не фильтруют —
              // иначе список выглядел бы пустым без видимой причины.
              setTagFilter('all');
              setQuickFilter('all');
              setViewMode('trash');
              setSelected([]);
              setBatchPurge(false);
            }}
            data-notes="view"
            data-view="trash"
            aria-pressed={viewMode === 'trash'}
            style={{ ...btn(viewMode === 'trash' ? 'primary' : 'ghost'), fontSize: 12 }}
          >
            {pick(locale, `Корзина · ${trashCount}`, `Trash · ${trashCount}`)}
          </button>
          <div
            role="group"
            aria-label={L('Сортировка заметок')}
            data-notes="sort"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}
          >
            {(
              [
                ['updated', 'Изменённые', 'Сначала изменённые'],
                ['created', 'Новые', 'Сначала новые'],
                ['title', 'А–Я', 'По заголовку (А–Я)'],
                ['due', 'По сроку', 'Сначала по сроку'],
                ['priority', 'Приоритет', 'Сначала по приоритету'],
              ] as const
            ).map(([value, short, full]) => {
              const active = sortBy === value;
              return (
                <button
                  key={value}
                  type="button"
                  data-notes="sort-option"
                  data-sort={value}
                  aria-pressed={active}
                  aria-label={L(full)}
                  title={L(full)}
                  onClick={() => {
                    setSortBy(value);
                    writeStoredSort(value);
                  }}
                  style={{ ...btn(active ? 'primary' : 'ghost'), minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                >
                  {L(short)}
                </button>
              );
            })}
            {/* Ручной порядок — отдельный переключатель (кнопки ↑/↓ в карточках):
                не растворяется в списке обычных сортировок и доступен в обоих языках. */}
            <button
              type="button"
              data-notes="sort-manual"
              data-sort="manual"
              aria-pressed={sortBy === 'manual'}
              aria-label={L('Порядок вручную (кнопками)')}
              title={L('Порядок вручную (кнопками)')}
              onClick={() => {
                setSortBy('manual');
                writeStoredSort('manual');
              }}
              style={{
                ...btn(sortBy === 'manual' ? 'primary' : 'ghost'),
                minHeight: 44,
                padding: '2px 10px',
                fontSize: 11.5,
              }}
            >
              {L('Вручную')}
            </button>
          </div>
        </div>

        {/* Групповой бар: «В корзину» / «Восстановить» / «Удалить навсегда». */}
        {selected.length > 0 && (
          <div
            data-notes="batch-bar"
            style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}
          >
            {viewMode === 'trash' ? (
              <>
                <button
                  type="button"
                  data-notes="batch-restore"
                  onClick={batchRestore}
                  style={{ ...btn('primary'), padding: '2px 14px', fontSize: 12.5 }}
                >
                  {pick(locale, `Восстановить (${selected.length})`, `Restore (${selected.length})`)}
                </button>
                {batchPurge ? (
                  <>
                    <button
                      type="button"
                      data-notes="batch-purge-confirm"
                      onClick={batchPurgeNow}
                      style={{ ...btn('danger'), padding: '2px 14px', fontSize: 12.5 }}
                    >
                      {pick(locale, `Удалить навсегда (${selected.length})`, `Delete permanently (${selected.length})`)}
                    </button>
                    <button
                      type="button"
                      data-notes="batch-purge-cancel"
                      onClick={() => setBatchPurge(false)}
                      style={{ ...btn('ghost'), padding: '2px 10px', fontSize: 12.5 }}
                    >
                      {L('Отмена')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-notes="batch-purge"
                    onClick={() => setBatchPurge(true)}
                    style={{ ...btn('ghost'), padding: '2px 10px', fontSize: 12.5 }}
                  >
                    {L('Удалить навсегда')}
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                data-notes="batch-delete"
                onClick={batchTrash}
                style={{
                  ...btn('ghost'),
                  color: AMBER,
                  borderColor: withAlpha(AMBER, '45'),
                  padding: '2px 14px',
                  fontSize: 12.5,
                }}
              >
                {pick(locale, `В корзину (${selected.length})`, `Move to trash (${selected.length})`)}
              </button>
            )}
            <button
              type="button"
              data-notes="select-cancel"
              onClick={() => {
                setSelected([]);
                setSelectMode(false);
                setBatchPurge(false);
              }}
              style={{ ...btn('ghost'), padding: '2px 10px', fontSize: 12.5 }}
            >
              {L('Отменить выбор')}
            </button>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              viewMode === 'trash'
                ? pick(locale, 'Поиск по корзине', 'Search trash')
                : pick(locale, 'Поиск по заметкам', 'Search notes')
            }
            aria-label={pick(locale, 'Поиск по заметкам', 'Search notes')}
            data-notes="search"
            style={{ ...inputStyle, flex: '1 1 170px', width: 'auto' }}
          />
          {athletes.length > 0 && (
            <div
              ref={filterWrapRef}
              data-notes="filter-wrap"
              style={{ display: 'flex', flexDirection: 'column', flex: '0 1 190px', minWidth: 140 }}
              onKeyDown={filterListbox.onKeyDown}
            >
              <button
                ref={filterTriggerRef}
                type="button"
                value={athleteFilter}
                aria-label={L('Фильтр по атлету')}
                aria-haspopup="listbox"
                aria-expanded={filterOpen}
                aria-controls={filterOpen ? 'notes-athlete-filter-list' : undefined}
                data-notes="filter"
                onClick={() => setFilterOpen((o) => !o)}
                style={{
                  ...inputStyle,
                  width: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {athleteFilterLabel}
                </span>
                <span aria-hidden="true" style={{ fontSize: 10, color: colors.textSubtle }}>
                  {filterOpen ? '▴' : '▾'}
                </span>
              </button>
              {filterOpen && (
                <div
                  id="notes-athlete-filter-list"
                  role="listbox"
                  aria-label={L('Фильтр по атлету')}
                  style={{
                    marginTop: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    maxHeight: 240,
                    overflowY: 'auto',
                    padding: 4,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: colors.bgSolid,
                  }}
                >
                  {filterOptions.map((o, index) => {
                    const active = athleteFilter === o.value;
                    const highlighted = index === filterListbox.activeIndex;
                    return (
                      <button
                        key={o.value}
                        ref={(el) => {
                          filterListbox.optionRefs.current[index] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={active}
                        tabIndex={highlighted ? 0 : -1}
                        data-notes="filter-option"
                        data-value={o.value}
                        data-active={highlighted ? 'true' : undefined}
                        onFocus={() => filterListbox.setActive(index)}
                        onClick={() => filterListbox.select(index)}
                        style={{
                          minHeight: 44,
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: `1px solid ${active ? withAlpha(AMBER, '66') : 'transparent'}`,
                          background: active ? withAlpha(AMBER, '20') : 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                          fontSize: 12.5,
                          fontWeight: active ? 800 : 600,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
        {(folders.items.length > 0 || folderFilter !== 'all') && (
          <div
            role="group"
            aria-label={L('Фильтр по папкам')}
            data-notes="folder-filters"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}
          >
            <span style={{ fontSize: 10.5, color: colors.textSubtle }}>{L('Папки:')}</span>
            <button
              type="button"
              data-notes="folder-filter"
              data-folder="all"
              aria-pressed={folderFilter === 'all'}
              onClick={() => setFolderFilter('all')}
              style={folderFilterChipStyle(folderFilter === 'all')}
            >
              {pick(locale, `Все папки · ${viewTotal}`, `All folders · ${viewTotal}`)}
            </button>
            <button
              type="button"
              data-notes="folder-filter"
              data-folder="none"
              aria-pressed={folderFilter === 'none'}
              onClick={() => setFolderFilter((cur) => (cur === 'none' ? 'all' : 'none'))}
              onDragOver={(e) => {
                if (dragNoteId) e.preventDefault();
              }}
              onDrop={(e) => dropNoteOnFolder(e, 'none')}
              style={folderFilterChipStyle(folderFilter === 'none')}
            >
              {pick(locale, `Без папки · ${noFolderCount}`, `No folder · ${noFolderCount}`)}
            </button>
            {folderSummary.map((f) => {
              const active = folderFilter === f.id;
              const hex = folderColorHex(f.color);
              return (
                <button
                  key={f.id}
                  type="button"
                  data-notes="folder-filter"
                  data-folder={f.id}
                  data-smart={f.smart ? 'true' : undefined}
                  aria-pressed={active}
                  title={f.smart ? L('Умная папка: живое представление по правилам') : undefined}
                  onClick={() => setFolderFilter(active ? 'all' : f.id)}
                  onDragOver={(e) => {
                    if (dragNoteId && !f.smart) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    if (!f.smart) dropNoteOnFolder(e, f.id);
                  }}
                  style={{ ...folderFilterChipStyle(active), display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  {hex && (
                    <span
                      aria-hidden="true"
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        background: hex,
                        display: 'inline-block',
                      }}
                    />
                  )}
                  {f.name} · {f.count}
                </button>
              );
            })}
          </div>
        )}
        {viewMode === 'active' && (
          <div
            role="group"
            aria-label={L('Быстрые фильтры заметок')}
            data-notes="quick-filters"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}
          >
            {QUICK_FILTERS.map(([value, label]) => {
              const active = quickFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  data-notes="quick-filter"
                  data-filter={value}
                  aria-pressed={active}
                  onClick={() => setQuickFilter(active && value !== 'all' ? 'all' : value)}
                  style={{
                    minHeight: 44,
                    padding: '4px 12px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: `1px solid ${active ? withAlpha(AMBER, '88') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                    background: active ? withAlpha(AMBER, '26') : 'var(--surface-2, #181d26)',
                    color: active ? AMBER : 'var(--text-secondary, rgba(248,250,252,0.82))',
                  }}
                >
                  {L(label)}
                </button>
              );
            })}
          </div>
        )}
        {tagSummary.length > 0 && viewMode === 'active' && (
          <div
            data-notes="tag-list"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}
          >
            <span style={{ fontSize: 10.5, color: colors.textSubtle }}>{L('Теги:')}</span>
            <button
              type="button"
              onClick={() => setTagFilter('all')}
              data-notes="tag-chip"
              data-tag="all"
              aria-pressed={tagFilter === 'all'}
              style={{
                minHeight: 44,
                padding: '4px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
                border: `1px solid ${tagFilter === 'all' ? withAlpha(AMBER, '88') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                background: tagFilter === 'all' ? withAlpha(AMBER, '26') : 'var(--surface-2, #181d26)',
                color: tagFilter === 'all' ? AMBER : 'var(--text-secondary, rgba(248,250,252,0.82))',
              }}
            >
              {L('Все')}
            </button>
            {tagSummary.map(({ tag, count }) => {
              const active = tagFilter.toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setTagFilter(active ? 'all' : tag)}
                  data-notes="tag-chip"
                  data-tag={tag}
                  aria-pressed={active}
                  style={{
                    minHeight: 44,
                    padding: '4px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: `1px solid ${active ? withAlpha(AMBER, '88') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                    background: active ? withAlpha(AMBER, '26') : 'var(--surface-2, #181d26)',
                    color: active ? AMBER : 'var(--text-secondary, rgba(248,250,252,0.82))',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  #{tag}
                  {count > 1 ? ` · ${count}` : ''}
                </button>
              );
            })}
          </div>
        )}
        {filtersActive && (
          <div
            data-notes="filter-status"
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              alignItems: 'center',
              marginTop: 8,
              fontSize: 11.5,
              color: colors.textSubtle,
            }}
          >
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              {pick(locale, `Показано ${visible.length} из ${viewTotal}`, `Showing ${visible.length} of ${viewTotal}`)}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              data-notes="filter-reset"
              style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11.5 }}
            >
              {L('Сбросить фильтры')}
            </button>
          </div>
        )}
        {viewMode === 'trash' && trashCount > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
            <button
              type="button"
              onClick={purgeTrash}
              data-notes="purge-trash"
              style={{ ...btn(confirmPurgeTrash ? 'danger' : 'ghost'), fontSize: 11.5 }}
            >
              {confirmPurgeTrash
                ? L('Точно очистить корзину?')
                : pick(locale, `Очистить корзину (${trashCount})`, `Empty trash (${trashCount})`)}
            </button>
            {confirmPurgeTrash && (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmPurgeTrash(false)}
                  data-notes="purge-cancel"
                  style={{ ...btn('ghost'), fontSize: 11.5 }}
                >
                  {L('Отмена')}
                </button>
                <span data-notes="purge-hint" style={{ fontSize: 11, color: colors.textSubtle }}>
                  {L('Все заметки из корзины и их файлы удалятся навсегда.')}
                </span>
              </>
            )}
          </div>
        )}
        {!filtersActive && (
          <div
            data-notes="search-scope"
            style={{ marginTop: 8, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
          >
            {viewMode === 'trash'
              ? pick(
                  locale,
                  'Здесь лежат удалённые заметки: их можно вернуть, текст и файлы сохраняются до окончательного удаления.',
                  'Deleted notes are kept here: you can restore them; text and files stay until permanent deletion.',
                )
              : pick(
                  locale,
                  'Поиск идёт по заголовку, тексту, пунктам чек-листа и тегам; имена файлов не ищутся.',
                  'Search covers title, text, checklist items and tags; file names are not searched.',
                )}
          </div>
        )}
      </div>

      {editor && (
        <div style={cardStyle} data-notes="editor">
          <div style={{ fontSize: 12, fontWeight: 800, color: colors.textMuted, marginBottom: 10 }}>
            {editor.id ? L('Правка заметки') : L('Новая заметка')}
          </div>
          {editorLockedGate ? (
            <div data-notes="lock-gate" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                {L('Заметка заблокирована')}
              </div>
              <div style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.5 }}>
                {pick(
                  locale,
                  `Введите PIN из ${COACH_NOTE_PIN_LENGTH} цифр, чтобы открыть и изменить заметку.${!hasNotePin ? ' PIN заметок ещё не задан — установите его в настройках блокировки.' : ''}`,
                  `Enter the ${COACH_NOTE_PIN_LENGTH}-digit PIN to open and edit the note.${!hasNotePin ? ' No note PIN is set yet — set it in the lock settings.' : ''}`,
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void unlockEditorWithPin();
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <label htmlFor="note-unlock-pin" style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}>
                  {L('PIN заметки')}
                </label>
                <input
                  id="note-unlock-pin"
                  data-notes="lock-pin-input"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  maxLength={COACH_NOTE_PIN_LENGTH}
                  value={editorPin}
                  onChange={(e) => {
                    setEditorPin(sanitizePinInput(e.target.value));
                    if (editorLockError) setEditorLockError(null);
                  }}
                  placeholder={pick(locale, `${COACH_NOTE_PIN_LENGTH} цифры`, `${COACH_NOTE_PIN_LENGTH} digits`)}
                  aria-label={L('PIN для открытия заметки')}
                  style={inputStyle}
                />
                {editorLockError && (
                  <div
                    role="alert"
                    data-notes="lock-error"
                    style={{ fontSize: 12, color: colors.danger, lineHeight: 1.45 }}
                  >
                    {editorLockError}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="submit"
                    data-notes="lock-unlock-btn"
                    disabled={editorUnlockBusy}
                    style={{ ...btn('primary'), opacity: editorUnlockBusy ? 0.6 : 1 }}
                  >
                    {editorUnlockBusy ? L('Проверяю…') : L('Открыть')}
                  </button>
                  <button type="button" onClick={closeEditor} data-notes="cancel" style={btn('ghost')}>
                    {L('Отмена')}
                  </button>
                </div>
              </form>
              {!hasNotePin && (
                <button
                  type="button"
                  data-notes="lock-setup-link"
                  onClick={() => {
                    setLockSettingsOpen(true);
                    resetLockSetupDrafts();
                  }}
                  style={{ ...btn('ghost'), fontSize: 12 }}
                >
                  {L('Настроить PIN заметок')}
                </button>
              )}
            </div>
          ) : (
            <>
              {editorIsBlank(editor) && (
                <div
                  data-notes="templates"
                  role="group"
                  aria-label={L('Шаблоны заметки')}
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}
                >
                  <span style={{ fontSize: 11, color: colors.textSubtle }}>{L('Шаблон:')}</span>
                  {NOTE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.key}
                      type="button"
                      data-notes="template"
                      data-template={tpl.key}
                      onClick={() => applyTemplate(tpl)}
                      style={{ ...btn('ghost'), minHeight: 44, padding: '4px 12px', fontSize: 11.5 }}
                    >
                      {L(tpl.label)}
                    </button>
                  ))}
                </div>
              )}
              <label
                style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: colors.textMuted, marginBottom: 5 }}
                htmlFor="note-title"
              >
                {L('Заголовок')}
              </label>
              <input
                id="note-title"
                value={editor.title}
                maxLength={COACH_NOTE_TITLE_MAX}
                onChange={(e) => setEditor((s) => (s ? { ...s, title: e.target.value } : s))}
                placeholder={L('Коротко: о чём заметка')}
                style={inputStyle}
                data-notes="title"
              />
              <div
                data-notes="title-count"
                style={{
                  marginTop: 4,
                  textAlign: 'right',
                  fontSize: 10.5,
                  color: editor.title.length >= COACH_NOTE_TITLE_MAX ? colors.danger : colors.textSubtle,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {editor.title.length}/{COACH_NOTE_TITLE_MAX}
              </div>
              {/* Срок/приоритет — отдельная строка, как «звёздка/дата» в TickTick. */}
              <div
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}
                data-notes="editor-due"
              >
                <input
                  id="note-due"
                  type="date"
                  data-notes="due"
                  aria-label={L('Дата завершения срока (если есть)')}
                  value={editor.dueAt ?? ''}
                  onChange={(e) => {
                    const nextDue = e.target.value || null;
                    setEditor((s) =>
                      s
                        ? {
                            ...s,
                            dueAt: nextDue,
                            remindTimes: nextDue ? s.remindTimes : [],
                            repeat: nextDue ? s.repeat : null,
                          }
                        : s,
                    );
                  }}
                  style={inputStyle}
                />
                <div style={{ display: 'flex', gap: 4 }} data-notes="priority-row">
                  {(['low', 'normal', 'high'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      data-notes="priority"
                      data-priority={v}
                      aria-pressed={editor.priority === v}
                      title={
                        v === 'low'
                          ? L('Низкий приоритет')
                          : v === 'normal'
                            ? L('Обычный приоритет')
                            : L('Высокий приоритет')
                      }
                      onClick={() => setEditor((s) => (s ? { ...s, priority: v } : s))}
                      style={{
                        ...btn('ghost'),
                        minWidth: 44,
                        padding: '2px 10px',
                        fontSize: 13,
                        fontWeight: 800,
                        opacity: editor.priority === v ? 1 : 0.35,
                        color: v === 'high' ? colors.danger : undefined,
                      }}
                    >
                      {v === 'low' ? '◇' : v === 'normal' ? '■' : '◆'}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 4 }} data-notes="editor-due-presets">
                  {(
                    [
                      ['today', 'Сегодня', 0],
                      ['week', 'На неделю', 7],
                    ] as const
                  ).map(([key, label, offset]) => (
                    <button
                      key={key}
                      type="button"
                      data-notes={`editor-due-${key}`}
                      onClick={() => setEditor((s) => (s ? { ...s, dueAt: localDayISO(offset) } : s))}
                      style={{ ...btn('ghost'), minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
                    >
                      {L(label)}
                    </button>
                  ))}
                  {editor.dueAt && (
                    <button
                      type="button"
                      data-notes="editor-due-clear"
                      aria-label={L('Снять срок')}
                      onClick={() => setEditor((s) => (s ? { ...s, dueAt: null, remindTimes: [], repeat: null } : s))}
                      style={{ ...btn('ghost'), minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
              {editor.dueAt && (
                <>
                  <div
                    data-notes="repeat-row"
                    style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}
                  >
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}>{L('Повтор')}</span>
                    <div
                      role="group"
                      aria-label={L('Повтор заметки')}
                      style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}
                    >
                      {(
                        [
                          [null, 'Всегда'],
                          ['daily', 'Ежедневно'],
                          ['weekly', 'Еженедельно'],
                          ['monthly', 'Ежемесячно'],
                        ] as const
                      ).map(([value, label]) => {
                        const active = (editor.repeat ?? null) === value;
                        return (
                          <button
                            key={value ?? 'none'}
                            type="button"
                            data-notes="repeat"
                            data-repeat={value ?? 'none'}
                            aria-pressed={active}
                            onClick={() => setEditor((s) => (s ? { ...s, repeat: value } : s))}
                            style={{
                              ...btn(active ? 'primary' : 'ghost'),
                              minHeight: 44,
                              minWidth: 44,
                              padding: '2px 10px',
                              fontSize: 11.5,
                              opacity: active ? 1 : 0.75,
                            }}
                          >
                            {L(label)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {(() => {
                    const prefs = readNotifyPrefsSafe();
                    const defaultHm = noteEffectiveReminderHm(null, prefs.noteTime);
                    const slots = editor.remindTimes.length > 0 ? editor.remindTimes : [''];
                    const ownHms = normalizeNoteRemindTimes(editor.remindTimes);
                    const effectiveHms =
                      ownHms.length > 0
                        ? ownHms.map((hm) => noteEffectiveReminderHm(hm, prefs.noteTime))
                        : [noteEffectiveReminderHm(null, prefs.noteTime)];
                    const effectiveHm = effectiveHms[0] ?? defaultHm;
                    const dueToday = editor.dueAt === localDayISO();
                    const displayDue = editor.repeat
                      ? (noteNextOccurrenceDate({ dueAt: editor.dueAt, repeat: editor.repeat }, localDayISO()) ??
                        editor.dueAt)
                      : editor.dueAt;
                    const [dy, dmo, dd] = displayDue.split('-').map(Number);
                    const now = new Date();
                    // Тихие часы могут перенести прошедший «сегодня» raw на будущий конец
                    // тихого окна — тогда напоминание ещё сработает, и подсказка молчит.
                    const pastTimes: string[] = [];
                    for (const hm of effectiveHms) {
                      const [eh, em] = hm.split(':').map(Number);
                      const rawRemindMs = new Date(dy, (dmo || 1) - 1, dd || 1, eh, em, 0, 0).getTime();
                      const effectiveRemindMs = Number.isFinite(rawRemindMs)
                        ? quietShiftNoResurrect(rawRemindMs, prefs, now.getTime())
                        : rawRemindMs;
                      if (
                        displayDue === localDayISO() &&
                        Number.isFinite(effectiveRemindMs) &&
                        effectiveRemindMs <= now.getTime()
                      ) {
                        pastTimes.push(hm);
                      }
                    }
                    const pastToday = pastTimes.length > 0 && pastTimes.length === effectiveHms.length;
                    return (
                      <div data-notes="remind-time-row" style={{ marginTop: 8 }}>
                        <label
                          htmlFor="note-remind-time"
                          style={{
                            display: 'block',
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: colors.textMuted,
                            marginBottom: 5,
                          }}
                        >
                          {L('Время напоминания')}
                        </label>
                        <div
                          data-notes="remind-times"
                          style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}
                        >
                          {slots.map((slotValue, index) => (
                            <div
                              key={index}
                              style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
                            >
                              <input
                                id={index === 0 ? 'note-remind-time' : `note-remind-time-${index + 1}`}
                                type="time"
                                data-notes="remind-time"
                                data-remind-index={index}
                                aria-label={
                                  index === 0
                                    ? L('Время напоминания')
                                    : pick(locale, `Время напоминания ${index + 1}`, `Reminder time ${index + 1}`)
                                }
                                aria-describedby={index === 0 ? 'note-remind-time-hint' : undefined}
                                value={slotValue ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw === '') {
                                    setEditor((s) => {
                                      if (!s) return s;
                                      const currentSlots = s.remindTimes.length > 0 ? [...s.remindTimes] : [''];
                                      currentSlots[index] = '';
                                      return { ...s, remindTimes: currentSlots };
                                    });
                                    return;
                                  }
                                  const normalized = normalizeRemindTime(raw);
                                  // Битое время (например, 25:99) игнорируем — прежнее значение остаётся.
                                  if (!normalized) return;
                                  setEditor((s) => {
                                    if (!s) return s;
                                    const currentSlots = s.remindTimes.length > 0 ? [...s.remindTimes] : [''];
                                    while (currentSlots.length <= index) currentSlots.push('');
                                    for (let i = 0; i < currentSlots.length; i++) {
                                      if (i !== index && currentSlots[i] === normalized) currentSlots[i] = '';
                                    }
                                    currentSlots[index] = normalized;
                                    return { ...s, remindTimes: currentSlots };
                                  });
                                }}
                                style={{ ...inputStyle, width: 'auto', minWidth: 132 }}
                              />
                              <button
                                type="button"
                                data-notes="remind-time-remove"
                                aria-label={pick(
                                  locale,
                                  `Удалить время напоминания ${index + 1}`,
                                  `Remove reminder time ${index + 1}`,
                                )}
                                onClick={() =>
                                  setEditor((s) => {
                                    if (!s) return s;
                                    const currentSlots = s.remindTimes.length > 0 ? [...s.remindTimes] : [''];
                                    currentSlots.splice(index, 1);
                                    return { ...s, remindTimes: currentSlots };
                                  })
                                }
                                style={{
                                  ...btn('ghost'),
                                  minWidth: 44,
                                  minHeight: 44,
                                  padding: '4px 10px',
                                  fontSize: 12,
                                }}
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              data-notes="remind-time-add"
                              disabled={slots.length >= COACH_NOTE_REMINDERS_MAX}
                              aria-disabled={slots.length >= COACH_NOTE_REMINDERS_MAX}
                              onClick={() =>
                                setEditor((s) => {
                                  if (!s) return s;
                                  const currentSlots = s.remindTimes.length > 0 ? [...s.remindTimes] : [''];
                                  if (currentSlots.length >= COACH_NOTE_REMINDERS_MAX) return s;
                                  currentSlots.push('');
                                  return { ...s, remindTimes: currentSlots };
                                })
                              }
                              style={{
                                ...btn('ghost'),
                                minHeight: 44,
                                padding: '4px 10px',
                                fontSize: 11.5,
                                opacity: slots.length >= COACH_NOTE_REMINDERS_MAX ? 0.5 : 1,
                                cursor: slots.length >= COACH_NOTE_REMINDERS_MAX ? 'not-allowed' : 'pointer',
                              }}
                            >
                              {L('+ Добавить время')}
                            </button>
                            {editor.remindTimes.some((v) => v !== '') && (
                              <button
                                type="button"
                                data-notes="remind-time-clear"
                                onClick={() => setEditor((s) => (s ? { ...s, remindTimes: [] } : s))}
                                style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11.5 }}
                              >
                                {L('Сбросить время')}
                              </button>
                            )}
                          </div>
                          {slots.length >= COACH_NOTE_REMINDERS_MAX && (
                            <div
                              data-notes="remind-times-limit"
                              style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                            >
                              {pick(
                                locale,
                                `Достигнут лимит — ${COACH_NOTE_REMINDERS_MAX} времени напоминания.`,
                                `Limit reached — ${COACH_NOTE_REMINDERS_MAX} reminder times.`,
                              )}
                            </div>
                          )}
                        </div>
                        <div
                          id="note-remind-time-hint"
                          data-notes="remind-time-hint"
                          style={{ marginTop: 5, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                        >
                          {ownHms.length === 0
                            ? pick(
                                locale,
                                `Своё время не задано — используется общее время из настроек напоминаний (${defaultHm}).`,
                                `No custom time set — the shared time from reminder settings is used (${defaultHm}).`,
                              )
                            : ownHms.length === 1
                              ? pick(
                                  locale,
                                  `Своё время: ${ownHms[0]}${dueToday ? ' (сегодня)' : ''}. В тихие часы срабатывание переносится на их окончание.`,
                                  `Custom time: ${ownHms[0]}${dueToday ? ' (today)' : ''}. During quiet hours the reminder shifts to their end.`,
                                )
                              : pick(
                                  locale,
                                  `Свои времена: ${ownHms.join(', ')}${dueToday ? ' (сегодня)' : ''}. В тихие часы срабатывания перенесутся на их окончание.`,
                                  `Custom times: ${ownHms.join(', ')}${dueToday ? ' (today)' : ''}. During quiet hours reminders shift to their end.`,
                                )}
                        </div>
                        {pastToday && (
                          <div
                            data-notes="remind-time-past"
                            role="status"
                            style={{ marginTop: 5, fontSize: 11, color: AMBER, lineHeight: 1.45 }}
                          >
                            {pastTimes.length > 1
                              ? pick(
                                  locale,
                                  `Времена ${pastTimes.join(', ')} сегодня уже прошли — напоминания не сработают. Выберите более позднее время или другую дату.`,
                                  `Times ${pastTimes.join(', ')} have already passed today — reminders will not fire. Pick a later time or another date.`,
                                )
                              : pick(
                                  locale,
                                  `Время ${effectiveHm} сегодня уже прошло — напоминание не сработает. Выберите более позднее время или другую дату.`,
                                  `Time ${effectiveHm} has already passed today — the reminder will not fire. Pick a later time or another date.`,
                                )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}
              {editor.createdAt && (
                <div data-notes="editor-created" style={{ marginTop: 6, fontSize: 11, color: colors.textSubtle }}>
                  {pick(
                    locale,
                    `Создано ${fmtDate(editor.createdAt, locale)}`,
                    `Created ${fmtDate(editor.createdAt, locale)}`,
                  )}
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  margin: '10px 0 5px',
                  flexWrap: 'wrap',
                }}
              >
                <label
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: colors.textMuted,
                  }}
                  htmlFor="note-body"
                >
                  {L('Текст')}
                </label>
                <button
                  type="button"
                  data-notes="md-preview-toggle"
                  data-scope="editor"
                  aria-pressed={mdPreview}
                  aria-controls="note-body-preview"
                  onClick={() => setMdPreview((v) => !v)}
                  style={{
                    ...btn(mdPreview ? 'primary' : 'ghost'),
                    minHeight: 44,
                    padding: '4px 10px',
                    fontSize: 11.5,
                  }}
                >
                  {mdPreview ? L('Редактировать') : L('Предпросмотр')}
                </button>
              </div>
              {mdPreview ? (
                <div
                  id="note-body-preview"
                  data-notes="md-preview"
                  data-scope="editor"
                  role="region"
                  aria-label={L('Предпросмотр Markdown')}
                  style={{
                    ...inputStyle,
                    minHeight: 120,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    lineHeight: 1.5,
                  }}
                >
                  {renderNoteMarkdown(editor.body, 'editor-md')}
                </div>
              ) : (
                <textarea
                  id="note-body"
                  value={editor.body}
                  maxLength={COACH_NOTE_BODY_MAX}
                  onChange={(e) => setEditor((s) => (s ? { ...s, body: e.target.value } : s))}
                  rows={5}
                  placeholder={L('Контекст, ограничения, договорённости')}
                  style={{ ...inputStyle, minHeight: 120, resize: 'vertical' }}
                  data-notes="body"
                />
              )}
              <div
                data-notes="body-count"
                style={{
                  marginTop: 4,
                  textAlign: 'right',
                  fontSize: 10.5,
                  color: editor.body.length >= COACH_NOTE_BODY_MAX ? colors.danger : colors.textSubtle,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {editor.body.length}/{COACH_NOTE_BODY_MAX}
              </div>

              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: colors.textMuted,
                  margin: '10px 0 5px',
                }}
                htmlFor="note-tags"
              >
                {L('Теги')}{' '}
                <span
                  data-notes="tags-count"
                  style={{
                    fontWeight: 600,
                    color: tagsFull ? colors.danger : colors.textSubtle,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {editorTags.length}/{COACH_NOTE_TAGS_MAX}
                </span>
              </label>
              <input
                id="note-tags"
                value={editor.tagsText}
                onChange={(e) => setEditor((s) => (s ? { ...s, tagsText: e.target.value } : s))}
                placeholder={L('Через запятую: колено, ферритин')}
                aria-label={L('Теги заметки через запятую')}
                data-notes="editor-tags"
                style={inputStyle}
              />
              {editorTags.length > 0 && (
                <div
                  data-notes="editor-tag-list"
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}
                >
                  {editorTags.map((tag) => (
                    <span
                      key={tag}
                      data-notes="note-tag"
                      style={{
                        fontSize: 11,
                        padding: '2px 8px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: `1px solid ${withAlpha(AMBER, '59')}`,
                        background: withAlpha(AMBER, '1f'),
                        color: AMBER,
                      }}
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
              {tagsFull && (
                <div
                  data-notes="tags-limit"
                  style={{ marginTop: 6, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                >
                  {pick(
                    locale,
                    `Больше ${COACH_NOTE_TAGS_MAX} тегов не сохранится: лишние отбрасываются. Удалите ненужный тег, чтобы добавить новый.`,
                    `More than ${COACH_NOTE_TAGS_MAX} tags will not be saved: extras are dropped. Remove an unneeded tag to add a new one.`,
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => void addPhoto()}
                  disabled={voiceBusy || attachmentsFull}
                  aria-disabled={voiceBusy || attachmentsFull}
                  data-notes="add-photo"
                  style={{
                    ...btn('ghost'),
                    fontSize: 12,
                    opacity: voiceBusy || attachmentsFull ? 0.5 : 1,
                    cursor: voiceBusy || attachmentsFull ? 'not-allowed' : 'pointer',
                  }}
                >
                  {L('Фото')}
                </button>
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  disabled={voiceBusy || attachmentsFull}
                  aria-disabled={voiceBusy || attachmentsFull}
                  data-notes="add-pdf"
                  style={{
                    ...btn('ghost'),
                    fontSize: 12,
                    opacity: voiceBusy || attachmentsFull ? 0.5 : 1,
                    cursor: voiceBusy || attachmentsFull ? 'not-allowed' : 'pointer',
                  }}
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => scanInputRef.current?.click()}
                  disabled={voiceBusy || attachmentsFull}
                  aria-disabled={voiceBusy || attachmentsFull}
                  data-notes="add-scan"
                  style={{
                    ...btn('ghost'),
                    fontSize: 12,
                    opacity: voiceBusy || attachmentsFull ? 0.5 : 1,
                    cursor: voiceBusy || attachmentsFull ? 'not-allowed' : 'pointer',
                  }}
                >
                  {L('Скан')}
                </button>
                <button
                  type="button"
                  onClick={toggleVoice}
                  disabled={attachmentsFull && !recording}
                  aria-disabled={attachmentsFull && !recording}
                  data-notes="add-voice"
                  data-recording={recording}
                  style={{
                    ...btn('ghost'),
                    fontSize: 12,
                    opacity: attachmentsFull && !recording ? 0.5 : 1,
                    ...(recording
                      ? { borderColor: 'rgba(239,68,68,0.55)', color: '#fca5a5', background: 'rgba(239,68,68,0.14)' }
                      : {}),
                  }}
                >
                  {recording
                    ? pick(locale, `Стоп · ${formatDuration(recordingMs)}`, `Stop · ${formatDuration(recordingMs)}`)
                    : L('Записать голос')}
                </button>
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  disabled={attachmentsFull}
                  aria-disabled={attachmentsFull}
                  data-notes="add-audio-file"
                  style={{
                    ...btn('ghost'),
                    fontSize: 12,
                    opacity: attachmentsFull ? 0.5 : 1,
                    cursor: attachmentsFull ? 'not-allowed' : 'pointer',
                  }}
                >
                  {L('Аудиофайл')}
                </button>
                <button
                  type="button"
                  onClick={toggleDictation}
                  data-notes="dictate"
                  data-dictation={dictation}
                  style={{ ...btn('ghost'), fontSize: 12, opacity: dictationSupported ? 1 : 0.55 }}
                  aria-busy={dictation === 'starting'}
                >
                  {dictation === 'starting'
                    ? L('Запускаю микрофон…')
                    : dictation === 'listening'
                      ? L('Стоп диктовку')
                      : L('Голос в текст')}
                </button>
              </div>
              {attachmentsFull && (
                <div
                  data-notes="attach-limit"
                  style={{ marginTop: 8, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                >
                  {pick(
                    locale,
                    `Достигнут лимит — ${COACH_NOTE_ATTACHMENTS_MAX} файлов на заметку. Уберите один, чтобы добавить другой.`,
                    `Limit reached — ${COACH_NOTE_ATTACHMENTS_MAX} files per note. Remove one to add another.`,
                  )}
                </div>
              )}

              {/* Что именно услышит кнопка и слышит ли она сейчас — видно без логов.
              Нажатие сразу меняет эту строку: «ничего не происходит» больше
              невозможно, даже если ответ движка запаздывает. */}
              {dictationSupported && (
                <div
                  data-notes="speech-source"
                  style={{
                    marginTop: 8,
                    fontSize: 11.5,
                    color: dictation === 'starting' ? AMBER : colors.textSubtle,
                    lineHeight: 1.5,
                  }}
                >
                  {dictation === 'starting'
                    ? L('Запрашиваю доступ к микрофону…')
                    : pick(
                        locale,
                        `Распознавание: ${
                          speech.dictation === 'native'
                            ? 'системный движок телефона'
                            : speech.dictation === 'desktop'
                              ? speech.engine === 'tinyasr'
                                ? 'локальный движок tinyasr (офлайн)'
                                : 'распознаватель речи Windows'
                              : 'сервис браузера'
                        }${desktopCultures ? ` (${desktopCultures.join(', ')})` : ''}`,
                        `Recognition: ${
                          speech.dictation === 'native'
                            ? 'phone system engine'
                            : speech.dictation === 'desktop'
                              ? speech.engine === 'tinyasr'
                                ? 'local tinyasr engine (offline)'
                                : 'Windows speech recognizer'
                              : 'browser service'
                        }${desktopCultures ? ` (${desktopCultures.join(', ')})` : ''}`,
                      )}
                </div>
              )}

              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                aria-label={L('Аудиофайл к заметке')}
                data-notes="audio-input"
                style={{ display: 'none' }}
                onChange={(e) => {
                  void handleAudioFile(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              {/* APK: системный диктофон/Camera-UI. getUserMedia в WebView обычно
              заблокирован — это рабочий путь записи голоса. */}
              <input
                ref={voiceInputRef}
                type="file"
                accept="audio/*"
                capture
                aria-label={L('Записать голос диктофоном')}
                data-notes="voice-record-input"
                style={{ display: 'none' }}
                onChange={(e) => handleVoiceInput(e.currentTarget)}
              />
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                aria-label={L('PDF-файл к заметке')}
                data-notes="pdf-input"
                style={{ display: 'none' }}
                onChange={(e) => handlePdfInput(e.currentTarget)}
              />
              <input
                ref={scanInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                aria-label={L('Скан документа к заметке')}
                data-notes="scan-input"
                style={{ display: 'none' }}
                onChange={(e) => handleScanInput(e.currentTarget)}
              />

              {!dictationSupported && (
                <>
                  <div
                    data-notes="dictation-hint"
                    style={{ marginTop: 8, fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.5 }}
                  >
                    {isDesktopApp()
                      ? L(
                          'В Windows не установлен распознаватель речи. Добавьте язык в Параметры → Время и язык → Речь (или установите языковой пакет распознавания речи). Голос можно записать и приложить к заметке — расшифровка останется за вами.',
                        )
                      : L(
                          'Речь в текст здесь недоступна. Голос можно записать и приложить к заметке — расшифровка останется за вами.',
                        )}
                  </div>
                  {isDesktopApp() && (
                    <button
                      type="button"
                      data-notes="speech-settings"
                      onClick={() => {
                        void desktopOpenExternal('ms-settings:speech').catch(() => {});
                      }}
                      style={{ ...btn('ghost'), fontSize: 12, marginTop: 8 }}
                    >
                      {L('Открыть параметры речи Windows')}
                    </button>
                  )}
                </>
              )}

              {interim && (
                <div
                  data-notes="dictation-interim"
                  style={{ marginTop: 8, fontSize: 11.5, color: AMBER, lineHeight: 1.5 }}
                >
                  {pick(locale, `Слышу: ${interim}`, `Hearing: ${interim}`)}
                </div>
              )}

              {editor.attachments.length > 0 && (
                <div data-notes="attach-list" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  {editor.attachments.map((a, aIndex) => (
                    <div
                      key={a.id}
                      data-notes="attach-item"
                      data-kind={a.kind}
                      style={{
                        position: 'relative',
                        padding: 6,
                        paddingRight: 44,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        background: 'var(--surface-2, #181d26)',
                        maxWidth: 240,
                      }}
                    >
                      {a.kind === 'photo' || a.kind === 'scan' ? (
                        draftPreview(a) ? (
                          <div>
                            <img
                              src={draftPreview(a)}
                              alt={a.kind === 'scan' ? (a.name ?? L('Скан заметки')) : (a.name ?? L('Фото заметки'))}
                              style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8, display: 'block' }}
                            />
                            {a.kind === 'scan' && (
                              <div
                                data-notes="attach-kind-label"
                                style={{ marginTop: 4, fontSize: 10.5, color: colors.textSubtle }}
                              >
                                {L('Скан')}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div style={{ fontSize: 11.5, color: colors.textSubtle }}>
                            {a.kind === 'scan' ? L('Скан загружается…') : L('Фото загружается…')}
                          </div>
                        )
                      ) : a.kind === 'pdf' ? (
                        <div
                          data-notes="attach-kind-label"
                          style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text, #f8fafc)', padding: '8px 4px' }}
                        >
                          PDF
                        </div>
                      ) : draftPreview(a) ? (
                        <div>
                          <div style={{ fontSize: 11, color: colors.textSubtle, marginBottom: 4 }}>
                            {L('Аудио')} {a.durationMs ? formatDuration(a.durationMs) : ''}
                          </div>
                          <audio
                            src={draftPreview(a)}
                            controls
                            preload="metadata"
                            aria-label={L('Аудио вложение заметки')}
                            style={{ maxWidth: 190, height: 44 }}
                          />
                        </div>
                      ) : (
                        <div style={{ fontSize: 11.5, color: colors.textSubtle }}>
                          {L('Аудио')} {a.durationMs ? formatDuration(a.durationMs) : ''}
                        </div>
                      )}
                      <div
                        data-notes="attach-meta"
                        style={{
                          marginTop: 4,
                          fontSize: 10.5,
                          color: colors.textSubtle,
                          fontVariantNumeric: 'tabular-nums',
                          wordBreak: 'break-word',
                        }}
                      >
                        {a.kind === 'photo'
                          ? (a.name ?? L('Фото'))
                          : a.kind === 'scan'
                            ? a.name
                              ? `${L('Скан')} · ${a.name}`
                              : L('Скан')
                            : a.kind === 'pdf'
                              ? a.name
                                ? `PDF · ${a.name}`
                                : 'PDF'
                              : (a.name ?? L('Запись'))}{' '}
                        · {formatBytes(a.size)}
                      </div>
                      {aIndex > 0 && (
                        <button
                          type="button"
                          data-notes="attach-swap"
                          data-dir="up"
                          aria-label={L('Выше вложения')}
                          onClick={() => moveAttachment(aIndex, -1)}
                          style={{ ...btn('ghost'), minWidth: 44, minHeight: 44, padding: '2px 6px' }}
                        >
                          ↑
                        </button>
                      )}
                      {aIndex < editor.attachments.length - 1 && (
                        <button
                          type="button"
                          data-notes="attach-swap"
                          data-dir="down"
                          aria-label={L('Ниже вложения')}
                          onClick={() => moveAttachment(aIndex, 1)}
                          style={{ ...btn('ghost'), minWidth: 44, minHeight: 44, padding: '2px 6px' }}
                        >
                          ↓
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeDraftAttachment(a.id)}
                        aria-label={L('Убрать вложение')}
                        data-notes="attach-remove"
                        style={{
                          position: 'absolute',
                          top: 0,
                          right: 0,
                          width: 44,
                          height: 44,
                          padding: 0,
                          border: 'none',
                          background: 'transparent',
                          // Бейдж удаления всегда на тёмной подложке — светлый ink в обеих темах.
                          color: '#f8fafc',
                          cursor: 'pointer',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 8,
                            border: '1px solid rgba(255,255,255,0.24)',
                            background: 'rgba(0,0,0,0.45)',
                            fontSize: 12,
                            lineHeight: '22px',
                            textAlign: 'center',
                          }}
                        >
                          ✕
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Честная граница: расшифровки уже записанного звука нет — только живая диктовка. */}
              {editor.attachments.some((a) => a.kind === 'audio') && (
                <div
                  data-notes="audio-no-transcript"
                  style={{ marginTop: 8, fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.5 }}
                >
                  {L(
                    'Расшифровать готовую запись нельзя: текст надиктовывается только вживую кнопкой «Голос в текст».',
                  )}
                </div>
              )}

              {voiceError && (
                <div
                  role="alert"
                  data-notes="voice-error"
                  style={{ marginTop: 8, fontSize: 12, color: colors.textMuted, lineHeight: 1.5 }}
                >
                  {voiceError}
                </div>
              )}

              {/* Только APK: в браузере системных настроек приложения нет, и кнопка
              была бы пустышкой. */}
              {micSettingsNeeded && speech.dictation === 'native' && (
                <button
                  type="button"
                  data-notes="mic-settings"
                  onClick={() => {
                    void openMicrophoneSettings();
                  }}
                  style={{ ...btn('ghost'), fontSize: 12, marginTop: 8 }}
                >
                  {L('Настройки микрофона')}
                </button>
              )}

              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: colors.textMuted,
                  margin: '12px 0 5px',
                }}
              >
                {L('Чек-лист')}{' '}
                <span
                  data-notes="checklist-count"
                  style={{
                    fontWeight: 600,
                    color: checklistFull ? colors.danger : colors.textSubtle,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {checklistUsed}/{COACH_NOTE_CHECKLIST_MAX}
                </span>
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-notes="checklist-edit">
                {editor.checklist.map((c, i) => (
                  <div key={c.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      value={c.text}
                      maxLength={COACH_NOTE_CHECKLIST_TEXT_MAX}
                      onChange={(e) =>
                        setEditor((s) =>
                          s
                            ? {
                                ...s,
                                checklist: s.checklist.map((x, xi) => (xi === i ? { ...x, text: e.target.value } : x)),
                              }
                            : s,
                        )
                      }
                      placeholder={pick(locale, `Пункт ${i + 1}`, `Item ${i + 1}`)}
                      aria-label={pick(locale, `Пункт чек-листа ${i + 1}`, `Checklist item ${i + 1}`)}
                      data-notes="checklist-input"
                      style={{ ...inputStyle, flex: 1, minHeight: 48, padding: '7px 10px', fontSize: 16 }}
                    />
                    <button
                      type="button"
                      aria-label={L('Удалить пункт')}
                      data-notes="checklist-remove"
                      onClick={() =>
                        setEditor((s) => (s ? { ...s, checklist: s.checklist.filter((_, xi) => xi !== i) } : s))
                      }
                      style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '4px 10px', fontSize: 12 }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  data-notes="checklist-add"
                  disabled={checklistFull}
                  aria-disabled={checklistFull}
                  onClick={() =>
                    setEditor((s) =>
                      s
                        ? {
                            ...s,
                            checklist: [
                              ...s.checklist,
                              { id: `c_${Date.now().toString(36)}_${s.checklist.length + 1}`, text: '', done: false },
                            ],
                          }
                        : s,
                    )
                  }
                  style={{
                    ...btn('ghost'),
                    alignSelf: 'flex-start',
                    fontSize: 12,
                    opacity: checklistFull ? 0.5 : 1,
                    cursor: checklistFull ? 'not-allowed' : 'pointer',
                  }}
                >
                  {L('+ Пункт чек-листа')}
                </button>
                {checklistFull && (
                  <div
                    data-notes="checklist-limit"
                    style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                  >
                    {pick(
                      locale,
                      `Достигнут лимит — ${COACH_NOTE_CHECKLIST_MAX} пунктов. Сверх лимита пункты не сохранятся.`,
                      `Limit reached — ${COACH_NOTE_CHECKLIST_MAX} items. Items beyond the limit will not be saved.`,
                    )}
                  </div>
                )}
              </div>

              <div data-notes="tables-editor" style={{ marginTop: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    marginBottom: 6,
                  }}
                >
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: colors.textMuted }}>
                    {L('Таблицы')}{' '}
                    <span
                      data-notes="tables-count"
                      style={{
                        fontWeight: 600,
                        color: tablesFull ? colors.danger : colors.textSubtle,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {editor.tables.length}/{COACH_NOTE_TABLES_MAX}
                    </span>
                  </span>
                  <button
                    type="button"
                    data-notes="table-add"
                    disabled={tablesFull}
                    aria-disabled={tablesFull}
                    onClick={addTableDraft}
                    style={{
                      ...btn('ghost'),
                      fontSize: 12,
                      opacity: tablesFull ? 0.5 : 1,
                      cursor: tablesFull ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {L('+ Таблица')}
                  </button>
                </div>
                {editor.tables.length === 0 && (
                  <div style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
                    {L('Таблица — для анализов, замеров и сравнений: заголовок и строки ячеек.')}
                  </div>
                )}
                {editor.tables.map((table, ti) => {
                  const cols = table.header.length;
                  const rowsFull = table.rows.length >= COACH_NOTE_TABLE_ROWS_MAX;
                  const colsFull = cols >= COACH_NOTE_TABLE_COLS_MAX;
                  return (
                    <div
                      key={table.id}
                      data-notes="table-item"
                      data-table-id={table.id}
                      style={{
                        marginTop: ti === 0 ? 0 : 10,
                        padding: '8px 10px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        background: 'var(--surface-2, #181d26)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ overflowX: 'auto' }}>
                        <div
                          data-notes="table-row"
                          data-row="header"
                          style={{ display: 'flex', gap: 6, alignItems: 'center', minHeight: 44 }}
                        >
                          {table.header.map((cell, ci) => (
                            <div
                              key={ci}
                              style={{
                                display: 'flex',
                                gap: 4,
                                alignItems: 'center',
                                flex: '1 1 110px',
                                minWidth: 110,
                              }}
                            >
                              <input
                                value={cell}
                                maxLength={COACH_NOTE_TABLE_CELL_MAX}
                                onChange={(e) => updateTableCellDraft(ti, -1, ci, e.target.value)}
                                placeholder={pick(locale, `Колонка ${ci + 1}`, `Column ${ci + 1}`)}
                                aria-label={pick(
                                  locale,
                                  `Заголовок таблицы ${ti + 1}, колонка ${ci + 1}`,
                                  `Table ${ti + 1} header, column ${ci + 1}`,
                                )}
                                data-notes="table-cell"
                                data-table-index={ti}
                                data-row="header"
                                data-col-index={ci}
                                style={{
                                  ...inputStyle,
                                  minHeight: 48,
                                  padding: '7px 8px',
                                  fontSize: 16,
                                  fontWeight: 700,
                                }}
                              />
                              <button
                                type="button"
                                data-notes="table-col-remove"
                                data-table-index={ti}
                                data-col-index={ci}
                                aria-label={pick(locale, `Удалить колонку ${ci + 1}`, `Delete column ${ci + 1}`)}
                                disabled={cols <= 1}
                                onClick={() => removeTableColDraft(ti, ci)}
                                style={{
                                  ...btn('ghost'),
                                  minWidth: 44,
                                  minHeight: 44,
                                  padding: '4px 8px',
                                  fontSize: 12,
                                  opacity: cols <= 1 ? 0.4 : 1,
                                }}
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                        {table.rows.map((row, ri) => (
                          <div
                            key={ri}
                            data-notes="table-row"
                            data-row={ri}
                            style={{
                              display: 'flex',
                              gap: 6,
                              alignItems: 'center',
                              marginTop: 6,
                              minHeight: 44,
                            }}
                          >
                            {row.map((cell, ci) => (
                              <input
                                key={ci}
                                value={cell}
                                maxLength={COACH_NOTE_TABLE_CELL_MAX}
                                onChange={(e) => updateTableCellDraft(ti, ri, ci, e.target.value)}
                                placeholder={pick(locale, `Ячейка ${ri + 1}×${ci + 1}`, `Cell ${ri + 1}×${ci + 1}`)}
                                aria-label={pick(
                                  locale,
                                  `Таблица ${ti + 1}, строка ${ri + 1}, колонка ${ci + 1}`,
                                  `Table ${ti + 1}, row ${ri + 1}, column ${ci + 1}`,
                                )}
                                data-notes="table-cell"
                                data-table-index={ti}
                                data-row={ri}
                                data-col-index={ci}
                                style={{
                                  ...inputStyle,
                                  minHeight: 48,
                                  padding: '7px 8px',
                                  fontSize: 16,
                                  flex: '1 1 110px',
                                  minWidth: 0,
                                }}
                              />
                            ))}
                            <button
                              type="button"
                              data-notes="table-row-remove"
                              data-table-index={ti}
                              data-row={ri}
                              aria-label={pick(locale, `Удалить строку ${ri + 1}`, `Delete row ${ri + 1}`)}
                              onClick={() => removeTableRowDraft(ti, ri)}
                              style={{
                                ...btn('ghost'),
                                minWidth: 44,
                                minHeight: 44,
                                padding: '4px 8px',
                                fontSize: 12,
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                          type="button"
                          data-notes="table-row-add"
                          data-table-index={ti}
                          disabled={rowsFull}
                          aria-disabled={rowsFull}
                          onClick={() => addTableRowDraft(ti)}
                          style={{
                            ...btn('ghost'),
                            minHeight: 44,
                            fontSize: 11.5,
                            opacity: rowsFull ? 0.5 : 1,
                            cursor: rowsFull ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {L('+ Строка')}
                        </button>
                        <button
                          type="button"
                          data-notes="table-col-add"
                          data-table-index={ti}
                          disabled={colsFull}
                          aria-disabled={colsFull}
                          onClick={() => addTableColDraft(ti)}
                          style={{
                            ...btn('ghost'),
                            minHeight: 44,
                            fontSize: 11.5,
                            opacity: colsFull ? 0.5 : 1,
                            cursor: colsFull ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {L('+ Колонка')}
                        </button>
                        <button
                          type="button"
                          data-notes="table-remove"
                          data-table-index={ti}
                          onClick={() => removeTableDraft(ti)}
                          style={{ ...btn('danger'), minHeight: 44, fontSize: 11.5 }}
                        >
                          {L('Удалить таблицу')}
                        </button>
                      </div>
                      {(rowsFull || colsFull) && (
                        <div
                          data-notes="table-limit"
                          style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                        >
                          {rowsFull
                            ? pick(
                                locale,
                                `Достигнут лимит строк — ${COACH_NOTE_TABLE_ROWS_MAX}. `,
                                `Row limit reached — ${COACH_NOTE_TABLE_ROWS_MAX}. `,
                              )
                            : ''}
                          {colsFull
                            ? pick(
                                locale,
                                `Достигнут лимит колонок — ${COACH_NOTE_TABLE_COLS_MAX}.`,
                                `Column limit reached — ${COACH_NOTE_TABLE_COLS_MAX}.`,
                              )
                            : ''}
                        </div>
                      )}
                    </div>
                  );
                })}
                {tablesFull && (
                  <div
                    data-notes="tables-limit"
                    style={{ marginTop: 6, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                  >
                    {pick(
                      locale,
                      `Достигнут лимит — ${COACH_NOTE_TABLES_MAX} таблиц. Сверх лимита таблицы не сохранятся.`,
                      `Limit reached — ${COACH_NOTE_TABLES_MAX} tables. Tables beyond the limit will not be saved.`,
                    )}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                {(athletes.length > 0 || editor.athleteId) && (
                  <div
                    ref={athleteWrapRef}
                    data-notes="athlete-wrap"
                    style={{ display: 'flex', flexDirection: 'column', flex: '1 1 160px', minWidth: 150 }}
                    onKeyDown={editorAthleteListbox.onKeyDown}
                  >
                    <button
                      ref={athleteTriggerRef}
                      type="button"
                      value={editor.athleteId}
                      aria-label={L('Атлет заметки')}
                      aria-haspopup="listbox"
                      aria-expanded={editorAthleteOpen}
                      aria-controls={editorAthleteOpen ? 'note-athlete-list' : undefined}
                      data-notes="athlete"
                      onClick={() => setEditorAthleteOpen((o) => !o)}
                      style={{
                        ...inputStyle,
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {editor.athleteId ? nameOf(editor.athleteId) : L('Без атлета (общая)')}
                      </span>
                      <span aria-hidden="true" style={{ fontSize: 10, color: colors.textSubtle }}>
                        {editorAthleteOpen ? '▴' : '▾'}
                      </span>
                    </button>
                    {editorAthleteOpen && (
                      <div
                        id="note-athlete-list"
                        role="listbox"
                        aria-label={L('Атлет заметки')}
                        style={{
                          marginTop: 6,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                          maxHeight: 240,
                          overflowY: 'auto',
                          padding: 4,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: colors.bgSolid,
                        }}
                      >
                        {editorAthleteOptions.map((o, index) => {
                          const active = editor.athleteId === o.value;
                          const highlighted = index === editorAthleteListbox.activeIndex;
                          return (
                            <button
                              key={o.value || 'none'}
                              ref={(el) => {
                                editorAthleteListbox.optionRefs.current[index] = el;
                              }}
                              type="button"
                              role="option"
                              aria-selected={active}
                              tabIndex={highlighted ? 0 : -1}
                              data-notes="athlete-option"
                              data-value={o.value}
                              data-active={highlighted ? 'true' : undefined}
                              onFocus={() => editorAthleteListbox.setActive(index)}
                              onClick={() => editorAthleteListbox.select(index)}
                              style={{
                                minHeight: 44,
                                textAlign: 'left',
                                padding: '8px 10px',
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                border: `1px solid ${active ? withAlpha(AMBER, '66') : 'transparent'}`,
                                background: active ? withAlpha(AMBER, '20') : 'var(--surface-2, #181d26)',
                                color: 'var(--text, #f8fafc)',
                                fontSize: 12.5,
                                fontWeight: active ? 800 : 600,
                                cursor: 'pointer',
                                flexShrink: 0,
                              }}
                            >
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                {(folders.items.length > 0 || !!editor.folderId) && (
                  <div
                    ref={folderWrapRef}
                    data-notes="editor-folder-wrap"
                    style={{ display: 'flex', flexDirection: 'column', flex: '1 1 160px', minWidth: 150 }}
                    onKeyDown={editorFolderListbox.onKeyDown}
                  >
                    <button
                      ref={folderTriggerRef}
                      type="button"
                      value={editorFolderId}
                      aria-label={L('Папка заметки')}
                      aria-haspopup="listbox"
                      aria-expanded={editorFolderOpen}
                      aria-controls={editorFolderOpen ? 'note-folder-list' : undefined}
                      data-notes="editor-folder"
                      onClick={() => setEditorFolderOpen((o) => !o)}
                      style={{
                        ...inputStyle,
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {editorFolderId ? (folderById.get(editorFolderId)?.name ?? L('Без папки')) : L('Без папки')}
                      </span>
                      <span aria-hidden="true" style={{ fontSize: 10, color: colors.textSubtle }}>
                        {editorFolderOpen ? '▴' : '▾'}
                      </span>
                    </button>
                    {editorFolderOpen && (
                      <div
                        id="note-folder-list"
                        role="listbox"
                        aria-label={L('Папка заметки')}
                        style={{
                          marginTop: 6,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                          maxHeight: 240,
                          overflowY: 'auto',
                          padding: 4,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: colors.bgSolid,
                        }}
                      >
                        {editorFolderOptions.map((o, index) => {
                          const active = editorFolderId === o.value;
                          const highlighted = index === editorFolderListbox.activeIndex;
                          const hex = o.color ? folderColorHex(o.color) : null;
                          return (
                            <button
                              key={o.value || 'none'}
                              ref={(el) => {
                                editorFolderListbox.optionRefs.current[index] = el;
                              }}
                              type="button"
                              role="option"
                              aria-selected={active}
                              tabIndex={highlighted ? 0 : -1}
                              data-notes="folder-option"
                              data-value={o.value}
                              data-active={highlighted ? 'true' : undefined}
                              onFocus={() => editorFolderListbox.setActive(index)}
                              onClick={() => editorFolderListbox.select(index)}
                              style={{
                                minHeight: 44,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                textAlign: 'left',
                                padding: '8px 10px',
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                border: `1px solid ${active ? withAlpha(AMBER, '66') : 'transparent'}`,
                                background: active ? withAlpha(AMBER, '20') : 'var(--surface-2, #181d26)',
                                color: 'var(--text, #f8fafc)',
                                fontSize: 12.5,
                                fontWeight: active ? 800 : 600,
                                cursor: 'pointer',
                                flexShrink: 0,
                              }}
                            >
                              {hex && (
                                <span
                                  aria-hidden="true"
                                  style={{
                                    width: 10,
                                    height: 10,
                                    borderRadius: 'var(--ath-radius-sm, 10px)',
                                    background: hex,
                                    flexShrink: 0,
                                  }}
                                />
                              )}
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={editor.pinned}
                  data-notes="pinned"
                  onClick={() => setEditor((s) => (s ? { ...s, pinned: !s.pinned } : s))}
                  style={{
                    ...btn(editor.pinned ? 'primary' : 'ghost'),
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12.5,
                  }}
                >
                  <span aria-hidden="true">{editor.pinned ? '✓' : '○'}</span>
                  {L('Закрепить сверху')}
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={editor.locked}
                  data-notes="lock-toggle"
                  data-locked={editor.locked}
                  onClick={handleLockToggle}
                  style={{
                    ...btn(editor.locked ? 'primary' : 'ghost'),
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12.5,
                  }}
                >
                  <NativeIcon name={editor.locked ? 'shield' : 'eye'} size={14} />
                  {editor.locked ? L('Снять блокировку PIN') : L('Заблокировать PIN')}
                </button>
              </div>
              {!hasNotePin && !editor.locked && (
                <div
                  data-notes="lock-toggle-hint"
                  style={{ marginTop: 8, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                >
                  {L('PIN заметок ещё не задан: при включении блокировки откроется настройка PIN (4 цифры).')}
                </div>
              )}
              {editor.id && !editor.locked && (
                <div data-notes="history-section" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    data-notes="history-toggle"
                    aria-expanded={historyOpen}
                    aria-controls="note-history-panel"
                    onClick={() => {
                      const nextOpen = !historyOpen;
                      setHistoryOpen(nextOpen);
                      setHistorySelectedId(null);
                      setHistoryConfirm(null);
                      if (nextOpen) {
                        const fresh = readNoteHistory(ls(), storeRef.current);
                        historyRef.current = fresh;
                        setHistoryStore(fresh);
                      }
                    }}
                    style={{ ...btn(historyOpen ? 'primary' : 'ghost'), minHeight: 44, fontSize: 12 }}
                  >
                    {L('История версий')} · {editorHistoryVersions.length}
                  </button>
                  {historyOpen && (
                    <div
                      id="note-history-panel"
                      data-notes="history-panel"
                      role="group"
                      aria-label={L('История версий заметки')}
                      style={{
                        marginTop: 8,
                        padding: '10px 12px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        background: 'var(--surface-2, #181d26)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      {editorHistoryVersions.length === 0 ? (
                        <div
                          data-notes="history-empty"
                          style={{ fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.45 }}
                        >
                          {L('Версий пока нет — они появляются после сохранений.')}
                        </div>
                      ) : (
                        <>
                          <div
                            role="listbox"
                            aria-label={L('История версий заметки')}
                            data-notes="history-list"
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                              maxHeight: 220,
                              overflowY: 'auto',
                            }}
                          >
                            {editorHistoryVersions.map((version) => {
                              const active = historySelectedId === version.id;
                              return (
                                <button
                                  key={version.id}
                                  type="button"
                                  role="option"
                                  aria-selected={active}
                                  data-notes="history-item"
                                  data-version-id={version.id}
                                  onClick={() => {
                                    setHistorySelectedId(version.id);
                                    setHistoryConfirm(null);
                                  }}
                                  style={{
                                    minHeight: 44,
                                    textAlign: 'left',
                                    padding: '6px 10px',
                                    borderRadius: 'var(--ath-radius-sm, 10px)',
                                    border: `1px solid ${active ? withAlpha(AMBER, '66') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                                    background: active ? withAlpha(AMBER, '20') : 'var(--surface-2, #181d26)',
                                    color: 'var(--text, #f8fafc)',
                                    fontSize: 12,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 2,
                                  }}
                                >
                                  <span style={{ fontWeight: 700 }}>{fmtDateTime(version.savedAt, locale)}</span>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      color: colors.textSubtle,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {version.title || version.body.split('\n')[0].slice(0, 60) || L('Заметка')}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          {selectedHistoryVersion && (
                            <div
                              data-notes="history-preview"
                              style={{
                                padding: '8px 10px',
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                background: 'var(--surface-2, #181d26)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 4,
                              }}
                            >
                              <div
                                style={{
                                  fontSize: 12,
                                  fontWeight: 800,
                                  color: 'var(--text, #f8fafc)',
                                  wordBreak: 'break-word',
                                }}
                              >
                                {selectedHistoryVersion.title || L('Без заголовка')}
                              </div>
                              {selectedHistoryVersion.body ? (
                                <div
                                  style={{
                                    fontSize: 12,
                                    color: 'var(--text-secondary, rgba(248,250,252,0.82))',
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                    lineHeight: 1.5,
                                  }}
                                >
                                  {selectedHistoryVersion.body}
                                </div>
                              ) : (
                                <div style={{ fontSize: 11.5, color: colors.textSubtle }}>{L('Без текста')}</div>
                              )}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              data-notes="history-restore"
                              disabled={!selectedHistoryVersion}
                              aria-disabled={!selectedHistoryVersion}
                              onClick={() => {
                                if (!selectedHistoryVersion) return;
                                if (historyConfirm === 'restore') restoreHistoryVersion();
                                else setHistoryConfirm('restore');
                              }}
                              style={{
                                ...btn(historyConfirm === 'restore' ? 'primary' : 'ghost'),
                                minHeight: 44,
                                fontSize: 11.5,
                                opacity: selectedHistoryVersion ? 1 : 0.5,
                                cursor: selectedHistoryVersion ? 'pointer' : 'not-allowed',
                              }}
                            >
                              {historyConfirm === 'restore' ? L('Точно восстановить?') : L('Восстановить версию')}
                            </button>
                            <button
                              type="button"
                              data-notes="history-clear"
                              onClick={() => {
                                if (!editor.id) return;
                                if (historyConfirm === 'clear') {
                                  const next = clearNoteHistory(historyRef.current, editor.id);
                                  writeHistory(next);
                                  setHistoryConfirm(null);
                                  setHistorySelectedId(null);
                                  setNotice(L('История версий очищена.'));
                                } else {
                                  setHistoryConfirm('clear');
                                }
                              }}
                              style={{
                                ...btn(historyConfirm === 'clear' ? 'danger' : 'ghost'),
                                minHeight: 44,
                                fontSize: 11.5,
                              }}
                            >
                              {historyConfirm === 'clear' ? L('Точно очистить историю?') : L('Очистить историю')}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
              {error && (
                <div role="alert" data-notes="error" style={{ marginTop: 8, fontSize: 12, color: colors.danger }}>
                  {error}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={save}
                  data-notes="save"
                  disabled={saving}
                  style={{ ...btn('primary'), opacity: saving ? 0.6 : 1, cursor: saving ? 'wait' : 'pointer' }}
                >
                  {saving ? L('Сохраняю…') : editor.id ? L('Сохранить') : L('Добавить')}
                </button>
                <button
                  type="button"
                  onClick={closeEditor}
                  data-notes="cancel"
                  disabled={saving}
                  style={{ ...btn('ghost'), opacity: saving ? 0.6 : 1 }}
                >
                  {L('Отмена')}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Ошибки шаринга/озвучки случаются и без открытого редактора — раньше
          они молчали, потому что блок ошибок жил только внутри формы. */}
      {!editor && voiceError && (
        <div
          role="alert"
          data-notes="voice-error"
          style={{ ...cardStyle, fontSize: 12, color: colors.textMuted, lineHeight: 1.5 }}
        >
          {voiceError}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {visible.length === 0 && (
          <div data-notes="empty" style={{ ...cardStyle, fontSize: 12.5, color: colors.textMuted, lineHeight: 1.5 }}>
            {viewMode === 'trash' || store.items.length > 0
              ? emptyHint()
              : L(
                  'Заметок пока нет. Сюда удобно писать то, что не влезает в дневники: травмы, ограничения, договорённости с атлетом.',
                )}
            {store.items.length > 0 && filtersActive && (
              <button
                type="button"
                onClick={resetFilters}
                data-notes="empty-reset"
                style={{ ...btn('ghost'), minHeight: 44, marginTop: 10, fontSize: 11.5 }}
              >
                {L('Сбросить фильтры')}
              </button>
            )}
          </div>
        )}
        {visible.map((n, vi) => {
          const athleteName = nameOf(n.athleteId);
          const isDeleting = confirmDeleteId === n.id;
          const isPurging = confirmPurgeId === n.id;
          // Живых уже 500 — восстанавливать некуда: движок не даст превысить лимит.
          const restoreBlocked = notesAtLimit;
          const attachments = noteAttachments(n);
          const attachBytes = attachmentsBytes(attachments);
          const isLocked = n.locked === true;
          const images = attachments.filter((a) => a.kind === 'photo' || a.kind === 'scan');
          const pdfs = attachments.filter((a) => a.kind === 'pdf');
          const audios = attachments.filter((a) => a.kind === 'audio');
          const noteFolder = folderOfNote(n);
          const effectiveDue = noteEffectiveDueDay(n);
          const effectiveHms = noteEffectiveHmsOf(n);
          const effectiveHm = effectiveHms[0] ?? noteEffectiveHmOf(n);
          const effectiveHmText = effectiveHms.join(', ') || effectiveHm;
          const repeatLabel =
            n.repeat === 'daily'
              ? L('Ежедневно')
              : n.repeat === 'weekly'
                ? L('Еженедельно')
                : n.repeat === 'monthly'
                  ? L('Ежемесячно')
                  : '';
          const cardTables = isLocked ? [] : normalizeNoteTables(n.tables);
          const cardMd = cardPreview[n.id] === true;
          const cardBacklinks = isLocked ? [] : (backlinksMap.get(n.id) ?? []);
          const prevVisible = vi > 0 ? visible[vi - 1] : null;
          const nextVisible = vi + 1 < visible.length ? visible[vi + 1] : null;
          const sameGroup = (other: CoachNote | null): boolean =>
            !!other && (other.pinned === true) === (n.pinned === true);
          const hasPinnedVisible = visible.some((x) => x.pinned === true);
          const showReorder = viewMode === 'active' && (sortBy === 'manual' || hasPinnedVisible);
          const canMoveUp = showReorder && sameGroup(prevVisible);
          const canMoveDown = showReorder && sameGroup(nextVisible);
          const showPinnedHeader = viewMode === 'active' && n.pinned === true && vi === 0;
          const showOthersHeader = viewMode === 'active' && n.pinned !== true && prevVisible?.pinned === true;
          const card = (
            <div
              data-notes="item"
              data-note-id={n.id}
              data-pinned={n.pinned}
              data-locked={isLocked ? 'true' : undefined}
              data-draggable="true"
              data-dragging={dragNoteId === n.id}
              draggable
              onDragStart={(e) => startNoteDrag(e, n.id)}
              onDragEnd={() => setDragNoteId(null)}
              tabIndex={-1}
              style={{
                ...cardStyle,
                borderColor: n.pinned ? withAlpha(AMBER, '59') : 'var(--border-subtle, rgba(255,255,255,0.08))',
                background: n.pinned ? withAlpha(AMBER, '14') : cardStyle.background,
              }}
            >
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                {/* Чек выбора — ✓/□. */}
                {selectMode && (
                  <button
                    type="button"
                    data-notes="row-select"
                    aria-label={
                      isLocked
                        ? pick(locale, 'Выбрать заметку: Заблокировано', 'Select note: Locked')
                        : pick(
                            locale,
                            `Выбрать заметку: ${n.title || n.body.slice(0, 30) || 'Заметка'}`,
                            `Select note: ${n.title || n.body.slice(0, 30) || 'Note'}`,
                          )
                    }
                    aria-pressed={selected.includes(n.id)}
                    data-checked={selected.includes(n.id)}
                    onClick={() => toggleSelected(n.id)}
                    style={{
                      // Только minWidth: сканер тап-таргетов флагует width без height.
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      color: selected.includes(n.id) ? AMBER : colors.textSubtle,
                      fontSize: 20,
                      lineHeight: '44px',
                      textAlign: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    {selected.includes(n.id) ? '✓' : '□'}
                  </button>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: 'var(--text, #f8fafc)',
                        lineHeight: 1.35,
                        wordBreak: 'break-word',
                        minWidth: 0,
                      }}
                    >
                      {isLocked ? (
                        <span data-notes="locked-placeholder">{L('Заблокировано')}</span>
                      ) : (
                        n.title ||
                        n.body.split('\n')[0].slice(0, 80) ||
                        (cardTables.length > 0 ? L('Заметка с таблицей') : L('Заметка с вложением'))
                      )}
                    </div>
                    {!isLocked && attachments.length > 0 && (
                      <span
                        data-notes="attach-badge"
                        title={pick(
                          locale,
                          `Вложений: ${attachments.length}${attachBytes > 0 ? ` · ${formatBytes(attachBytes)}` : ''}`,
                          `Attachments: ${attachments.length}${attachBytes > 0 ? ` · ${formatBytes(attachBytes)}` : ''}`,
                        )}
                        style={{
                          fontSize: 10.5,
                          padding: '2px 7px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: `1px solid ${withAlpha(AMBER, '59')}`,
                          background: withAlpha(AMBER, '24'),
                          color: AMBER,
                          whiteSpace: 'nowrap',
                          fontVariantNumeric: 'tabular-nums',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <NativeIcon name="file" size={11} />
                        {attachments.length}
                        {attachBytes > 0 ? ` · ${formatBytes(attachBytes)}` : ''}
                      </span>
                    )}
                    {!isLocked && viewMode === 'active' && editor?.id !== n.id && (
                      <button
                        ref={(el) => {
                          if (el) dueTriggerRefs.current.set(n.id, el);
                          else dueTriggerRefs.current.delete(n.id);
                        }}
                        type="button"
                        data-notes="due-quick"
                        aria-label={pick(
                          locale,
                          `Срок: сегодня или на неделю · напоминание в ${effectiveHmText}`,
                          `Due: today or next week · reminder at ${effectiveHmText}`,
                        )}
                        aria-expanded={dueMenuFor === n.id}
                        aria-controls={dueMenuFor === n.id ? `note-due-menu-${n.id}` : undefined}
                        onClick={() => {
                          setSnoozeMenuFor(null);
                          setDueMenuFor((cur) => (cur === n.id ? null : n.id));
                        }}
                        style={{ ...btn('ghost'), minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
                      >
                        <NativeIcon name="calendar" size={14} />
                      </button>
                    )}
                    {!isLocked && viewMode === 'active' && editor?.id !== n.id && isSnoozableDue(effectiveDue) && (
                      <button
                        ref={(el) => {
                          if (el) snoozeTriggerRefs.current.set(n.id, el);
                          else snoozeTriggerRefs.current.delete(n.id);
                        }}
                        type="button"
                        data-notes="snooze"
                        aria-label={pick(
                          locale,
                          `Отложить напоминание (${effectiveHmText})`,
                          `Snooze reminder (${effectiveHmText})`,
                        )}
                        aria-haspopup="menu"
                        aria-expanded={snoozeMenuFor === n.id}
                        aria-controls={snoozeMenuFor === n.id ? `note-snooze-menu-${n.id}` : undefined}
                        onClick={() => {
                          setDueMenuFor(null);
                          setSnoozeMenuFor((cur) => (cur === n.id ? null : n.id));
                        }}
                        style={{ ...btn('ghost'), minWidth: 44, minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                      >
                        <NativeIcon name="clock" size={14} />
                      </button>
                    )}
                    {!isLocked && (
                      <button
                        type="button"
                        data-notes="share-note"
                        aria-label={L('Поделиться заметкой и её файлами')}
                        onClick={() => void shareNoteText(n)}
                        disabled={sharingNote}
                        style={{
                          ...btn('ghost'),
                          minWidth: 44,
                          padding: '2px 10px',
                          fontSize: 11.5,
                          opacity: sharingNote ? 0.5 : 1,
                        }}
                      >
                        ⤓
                      </button>
                    )}
                  </div>
                  {viewMode === 'active' && editor?.id !== n.id && dueMenuFor === n.id && (
                    <div
                      id={`note-due-menu-${n.id}`}
                      data-notes="due-menu"
                      style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
                    >
                      {(
                        [
                          ['today', 'Сегодня', 0],
                          ['week', 'На неделю', 7],
                        ] as const
                      ).map(([key, label, offset]) => (
                        <button
                          key={key}
                          type="button"
                          data-notes={`due-quick-${key}`}
                          onClick={() => setDueQuick(n, localDayISO(offset))}
                          style={{ ...btn('ghost'), minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
                        >
                          {L(label)}
                        </button>
                      ))}
                      {n.dueAt && (
                        <button
                          type="button"
                          data-notes="due-quick-clear"
                          onClick={() => setDueQuick(n, null)}
                          style={{ ...btn('ghost'), minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
                        >
                          {L('Снять срок')}
                        </button>
                      )}
                    </div>
                  )}
                  {viewMode === 'active' && editor?.id !== n.id && snoozeMenuFor === n.id && (
                    <div
                      ref={snoozeMenuRef}
                      id={`note-snooze-menu-${n.id}`}
                      data-notes="snooze-menu"
                      role="menu"
                      aria-label={L('Отложить напоминание')}
                      style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
                    >
                      {(
                        [
                          ['snooze-1h', '+1 час', 60 * 60 * 1000],
                          ['snooze-3h', '+3 часа', 3 * 60 * 60 * 1000],
                        ] as const
                      ).map(([tag, label, delta]) => (
                        <button
                          key={tag}
                          type="button"
                          role="menuitem"
                          data-notes={tag}
                          onClick={() => applyNoteSnooze(n, noteReminderBaseMs(n) + delta)}
                          style={{
                            ...btn('ghost'),
                            minWidth: 44,
                            minHeight: 44,
                            padding: '2px 10px',
                            fontSize: 11.5,
                          }}
                        >
                          {L(label)}
                        </button>
                      ))}
                      <button
                        type="button"
                        role="menuitem"
                        data-notes="snooze-morning"
                        onClick={() => applyNoteSnooze(n, nextMorningMs(noteReminderBaseMs(n)))}
                        style={{ ...btn('ghost'), minWidth: 44, minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                      >
                        {L('До утра (09:00)')}
                      </button>
                      {n.dueAt && noteHasActiveSnooze(n, snoozeMap) ? (
                        <button
                          type="button"
                          role="menuitem"
                          data-notes="snooze-clear"
                          onClick={() => applyNoteSnooze(n, null)}
                          style={{
                            ...btn('ghost'),
                            minWidth: 44,
                            minHeight: 44,
                            padding: '2px 10px',
                            fontSize: 11.5,
                          }}
                        >
                          {L('Сбросить отложенное')}
                        </button>
                      ) : null}
                    </div>
                  )}
                  {!isLocked &&
                    n.body &&
                    (cardMd || n.title || n.body.length > 80) &&
                    (() => {
                      const long = n.body.length > BODY_PREVIEW_CHARS;
                      const open = !long || expandedBodies[n.id] === true;
                      return (
                        <div data-notes="body-preview" data-expanded={open || cardMd}>
                          {cardMd ? (
                            <div
                              data-notes="md-preview"
                              data-scope="card"
                              data-note-id={n.id}
                              style={{
                                fontSize: 12.5,
                                color: 'var(--text-secondary, rgba(248,250,252,0.82))',
                                marginTop: 5,
                                lineHeight: 1.5,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 2,
                              }}
                            >
                              {renderNoteMarkdown(n.body, `card-md-${n.id}`)}
                            </div>
                          ) : (
                            <div
                              style={{
                                fontSize: 12.5,
                                color: 'var(--text-dim, rgba(248,250,252,0.68))',
                                marginTop: 5,
                                lineHeight: 1.5,
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}
                            >
                              {open ? n.body : `${n.body.slice(0, BODY_PREVIEW_CHARS).trimEnd()}…`}
                            </div>
                          )}
                          {long && !cardMd && (
                            <button
                              type="button"
                              data-notes="body-more"
                              aria-expanded={open}
                              onClick={() => setExpandedBodies((prev) => ({ ...prev, [n.id]: !open }))}
                              style={{
                                ...btn('ghost'),
                                minHeight: 44,
                                marginTop: 6,
                                padding: '4px 10px',
                                fontSize: 11.5,
                              }}
                            >
                              {open
                                ? L('Свернуть')
                                : pick(
                                    locale,
                                    `Показать полностью (${n.body.length} символов)`,
                                    `Show all (${n.body.length} characters)`,
                                  )}
                            </button>
                          )}
                        </div>
                      );
                    })()}

                  {!isLocked && cardBacklinks.length > 0 && (
                    <div
                      data-notes="backlinks"
                      style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}
                    >
                      <div style={{ fontSize: 10.5, color: colors.textSubtle }}>{L('Упоминается в')}:</div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {cardBacklinks.map((source) => (
                          <button
                            key={source.id}
                            type="button"
                            data-notes="backlink"
                            data-note-id={source.id}
                            onClick={() => openEdit(source)}
                            style={{
                              ...btn('ghost'),
                              minHeight: 44,
                              padding: '4px 10px',
                              fontSize: 11.5,
                            }}
                          >
                            {source.title || source.body.split('\n')[0].slice(0, 40) || L('Заметка')}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!isLocked && cardTables.length > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {cardTables.map((table) => (
                        <div
                          key={table.id}
                          data-notes="note-table"
                          data-table-id={table.id}
                          style={{ overflowX: 'auto' }}
                        >
                          <table
                            style={{
                              borderCollapse: 'collapse',
                              width: '100%',
                              fontSize: 12,
                              color: 'var(--text, #f8fafc)',
                            }}
                          >
                            <thead>
                              <tr>
                                {table.header.map((cell, ci) => (
                                  <th
                                    key={ci}
                                    style={{
                                      textAlign: 'left',
                                      padding: '4px 8px',
                                      border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                                      background: 'var(--surface-2, #181d26)',
                                      fontWeight: 800,
                                      wordBreak: 'break-word',
                                    }}
                                  >
                                    {cell}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {table.rows.map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((cell, ci) => (
                                    <td
                                      key={ci}
                                      style={{
                                        padding: '4px 8px',
                                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                        wordBreak: 'break-word',
                                      }}
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  )}

                  {!isLocked && attachments.length > 0 && (
                    <div
                      data-notes="attachments"
                      style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}
                    >
                      <div style={{ fontSize: 10.5, color: colors.textSubtle }}>
                        {attachmentSummaryLocalized(attachments, locale)}
                      </div>
                      {images.length > 0 && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {images.map((a) => {
                            const view = media[a.id];
                            const isScan = a.kind === 'scan';
                            if (view?.src) {
                              return (
                                <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, width: 88 }}>
                                  <button
                                    type="button"
                                    data-notes={isScan ? 'scan' : 'photo'}
                                    aria-label={
                                      isScan
                                        ? a.name
                                          ? pick(locale, `Открыть скан: ${a.name}`, `Open scan: ${a.name}`)
                                          : pick(locale, 'Открыть скан заметки', 'Open note scan')
                                        : a.name
                                          ? pick(locale, `Открыть фото: ${a.name}`, `Open photo: ${a.name}`)
                                          : pick(locale, 'Открыть фото заметки', 'Open note photo')
                                    }
                                    onClick={() =>
                                      openViewer({
                                        attachmentId: a.id,
                                        url: view.src as string,
                                        kind: isScan ? 'scan' : 'photo',
                                      })
                                    }
                                    style={{
                                      padding: 0,
                                      width: 88,
                                      height: 88,
                                      border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                                      borderRadius: 'var(--ath-radius-sm, 10px)',
                                      background: 'transparent',
                                      cursor: 'pointer',
                                      overflow: 'hidden',
                                    }}
                                  >
                                    <img
                                      src={view.src}
                                      alt={isScan ? (a.name ?? L('Скан заметки')) : (a.name ?? L('Фото заметки'))}
                                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                    />
                                  </button>
                                  {isScan && (
                                    <div
                                      data-notes="attach-kind-label"
                                      style={{ fontSize: 10.5, color: colors.textSubtle }}
                                    >
                                      {L('Скан')}
                                    </div>
                                  )}
                                  {/* ⤓ не оверлеем: 44px-хитбокс съедал четверть превью и уводил
                                    случайный тап «открыть фото» в системный шаринг. */}
                                  <button
                                    type="button"
                                    data-notes="share"
                                    aria-label={isScan ? L('Поделиться сканом') : L('Поделиться фото')}
                                    onClick={() => shareAttachment(a)}
                                    style={{ ...btn('ghost'), minHeight: 44, padding: '4px 6px', fontSize: 11 }}
                                  >
                                    {L('⤓ Сохранить')}
                                  </button>
                                </div>
                              );
                            }
                            return view?.missing ? (
                              <div
                                key={a.id}
                                data-notes="media-missing"
                                style={{
                                  fontSize: 11,
                                  color: colors.textSubtle,
                                  border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                                  borderRadius: 'var(--ath-radius-sm, 10px)',
                                  padding: '10px 12px',
                                }}
                              >
                                {isScan ? L('Скан не найден в хранилище') : L('Фото не найдено в хранилище')}
                              </div>
                            ) : (
                              <div
                                key={a.id}
                                data-notes="media-loading"
                                style={{
                                  fontSize: 11,
                                  color: colors.textSubtle,
                                  border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                                  borderRadius: 'var(--ath-radius-sm, 10px)',
                                  padding: '10px 12px',
                                }}
                              >
                                {isScan ? L('Скан загружается…') : L('Фото загружается…')}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {audios.map((a) => {
                        const view = media[a.id];
                        if (view?.src) {
                          return (
                            <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <audio
                                data-notes="audio-player"
                                src={view.src}
                                controls
                                preload="metadata"
                                aria-label={L('Аудио вложение заметки')}
                                style={{ flex: '1 1 220px', maxWidth: 320, height: 44 }}
                              />
                              <button
                                type="button"
                                data-notes="share"
                                aria-label={L('Поделиться аудио')}
                                onClick={() => shareAttachment(a)}
                                style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11.5 }}
                              >
                                {L('⤓ Сохранить')}
                              </button>
                            </div>
                          );
                        }
                        return view?.missing ? (
                          <div
                            key={a.id}
                            data-notes="media-missing"
                            style={{
                              fontSize: 11,
                              color: colors.textSubtle,
                              border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              padding: '8px 12px',
                            }}
                          >
                            {L('Аудио не найдено в хранилище (файл удалён)')}
                          </div>
                        ) : (
                          <div
                            key={a.id}
                            data-notes="media-loading"
                            style={{
                              fontSize: 11,
                              color: colors.textSubtle,
                              border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              padding: '8px 12px',
                            }}
                          >
                            {L('Аудио загружается…')}
                          </div>
                        );
                      })}
                      {pdfs.map((a) => {
                        const view = media[a.id];
                        if (view?.missing) {
                          return (
                            <div
                              key={a.id}
                              data-notes="media-missing"
                              style={{
                                fontSize: 11,
                                color: colors.textSubtle,
                                border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                padding: '8px 12px',
                              }}
                            >
                              {L('PDF не найден в хранилище (файл удалён)')}
                            </div>
                          );
                        }
                        return (
                          <div
                            key={a.id}
                            data-notes="attachment-pdf"
                            style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                          >
                            <span
                              data-notes="attach-kind-label"
                              style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}
                            >
                              PDF
                            </span>
                            <span
                              style={{
                                flex: '1 1 120px',
                                fontSize: 11,
                                color: colors.textSubtle,
                                wordBreak: 'break-word',
                              }}
                            >
                              {a.name ?? L('Документ')} · {formatBytes(a.size)}
                            </span>
                            <button
                              type="button"
                              data-notes="share"
                              aria-label={L('Поделиться PDF')}
                              onClick={() => shareAttachment(a)}
                              style={{ ...btn('ghost'), minHeight: 44, padding: '4px 10px', fontSize: 11.5 }}
                            >
                              {L('⤓ Сохранить')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!isLocked &&
                    (n.checklist?.length ?? 0) > 0 &&
                    (() => {
                      const all = n.checklist ?? [];
                      const prog = noteChecklistProgress(n);
                      const open = all.length <= CHECKLIST_PREVIEW_COUNT || expandedChecklists[n.id] === true;
                      const shown = open ? all : all.slice(0, CHECKLIST_PREVIEW_COUNT);
                      return (
                        <div data-notes="checklist" style={{ marginTop: 8 }}>
                          <div
                            style={{
                              fontSize: 10.5,
                              color: colors.textSubtle,
                              marginBottom: 5,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {L('Чек-лист')} · {prog.done}/{prog.total}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {shown.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                data-notes="checklist-toggle"
                                data-checked={c.done}
                                onClick={() => {
                                  if (viewMode === 'trash') return;
                                  apply(toggleNoteChecklistItem(storeRef.current, n.id, c.id));
                                }}
                                disabled={viewMode === 'trash'}
                                aria-pressed={c.done}
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 8,
                                  textAlign: 'left',
                                  minHeight: 44,
                                  padding: '4px 6px',
                                  borderRadius: 8,
                                  cursor: 'pointer',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  background: 'transparent',
                                  color: c.done ? colors.textSubtle : 'var(--text, #f8fafc)',
                                  fontSize: 12,
                                  textDecoration: c.done ? 'line-through' : undefined,
                                }}
                              >
                                <span
                                  aria-hidden="true"
                                  style={{
                                    flexShrink: 0,
                                    width: 16,
                                    height: 16,
                                    marginTop: 1,
                                    borderRadius: 5,
                                    border: `1px solid ${c.done ? withAlpha(AMBER, '99') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                                    background: c.done ? withAlpha(AMBER, '33') : 'transparent',
                                    color: AMBER,
                                    fontSize: 11,
                                    lineHeight: '14px',
                                    textAlign: 'center',
                                  }}
                                >
                                  {c.done ? '✓' : ''}
                                </span>
                                <span style={{ wordBreak: 'break-word' }}>{c.text}</span>
                              </button>
                            ))}
                          </div>
                          {all.length > CHECKLIST_PREVIEW_COUNT && (
                            <button
                              type="button"
                              data-notes="checklist-more"
                              aria-expanded={open}
                              onClick={() => setExpandedChecklists((prev) => ({ ...prev, [n.id]: !open }))}
                              style={{
                                ...btn('ghost'),
                                minHeight: 44,
                                marginTop: 6,
                                padding: '4px 10px',
                                fontSize: 11.5,
                              }}
                            >
                              {open
                                ? L('Свернуть')
                                : pick(locale, `Показать все (${all.length})`, `Show all (${all.length})`)}
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
                    {!isLocked &&
                      (() => {
                        if (!noteFolder) {
                          return (
                            <span
                              data-notes="folder-badge"
                              data-folder="none"
                              style={{
                                fontSize: 10.5,
                                padding: '3px 8px',
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                color: colors.textSubtle,
                                background: 'var(--surface-2, #181d26)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              }}
                            >
                              {L('Без папки')}
                            </span>
                          );
                        }
                        const hex = folderColorHex(noteFolder.color) ?? AMBER;
                        return (
                          <span
                            data-notes="folder-badge"
                            data-folder={noteFolder.id}
                            title={pick(locale, `Папка: ${noteFolder.name}`, `Folder: ${noteFolder.name}`)}
                            style={{
                              fontSize: 10.5,
                              padding: '3px 8px',
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              color: hex,
                              background: withAlpha(hex, '1f'),
                              border: `1px solid ${withAlpha(hex, '40')}`,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                background: hex,
                                display: 'inline-block',
                              }}
                            />
                            {noteFolder.name}
                          </span>
                        );
                      })()}
                    {!isLocked &&
                      noteTags(n).map((tag) => {
                        const active = tagFilter.toLowerCase() === tag.toLowerCase();
                        return (
                          <button
                            key={tag}
                            type="button"
                            data-notes="note-tag"
                            data-tag={tag}
                            aria-pressed={active}
                            onClick={() => {
                              setViewMode('active');
                              setTagFilter(active ? 'all' : tag);
                            }}
                            style={{
                              fontSize: 10.5,
                              minHeight: 44,
                              display: 'inline-flex',
                              alignItems: 'center',
                              padding: '3px 10px',
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              cursor: 'pointer',
                              color: AMBER,
                              background: withAlpha(AMBER, '1f'),
                              border: `1px solid ${withAlpha(AMBER, '40')}`,
                            }}
                          >
                            #{tag}
                          </button>
                        );
                      })}
                    {!isLocked && athleteName && (
                      <span
                        style={{
                          fontSize: 10.5,
                          padding: '3px 8px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          color: AMBER,
                          background: withAlpha(AMBER, '1f'),
                          border: `1px solid ${withAlpha(AMBER, '40')}`,
                        }}
                      >
                        {athleteName}
                      </span>
                    )}
                    {!isLocked &&
                      effectiveDue &&
                      (() => {
                        // Срок — календарный день, поэтому сравниваем с сегодняшним днём в той же
                        // локальной шкале (toISOString западнее UTC отдал бы вчера). У повтора
                        // effectiveDue — ближайшее срабатывание (якорь мог быть в прошлом).
                        const overdue = effectiveDue < localDayISO();
                        const dueLabel = fmtDate(effectiveDue, locale);
                        const ownReminder = coachNoteReminders(n).length > 0;
                        return (
                          <span
                            data-notes="due"
                            data-overdue={overdue ? 'true' : undefined}
                            data-remind-time={effectiveHmText}
                            data-own-remind-time={ownReminder ? 'true' : undefined}
                            aria-label={pick(
                              locale,
                              `Срок: до ${dueLabel}, напоминание в ${effectiveHmText}${overdue ? ', просрочено' : ''}`,
                              `Due: ${dueLabel}, reminder at ${effectiveHmText}${overdue ? ', overdue' : ''}`,
                            )}
                            style={{
                              fontSize: 10.5,
                              color: overdue ? colors.danger : colors.textSubtle,
                              fontWeight: overdue ? 800 : 400,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                            title={
                              overdue
                                ? pick(
                                    locale,
                                    `Срок прошёл · напоминание в ${effectiveHmText}`,
                                    `Overdue · reminder at ${effectiveHmText}`,
                                  )
                                : pick(locale, `Напоминание в ${effectiveHmText}`, `Reminder at ${effectiveHmText}`)
                            }
                          >
                            {pick(
                              locale,
                              `До ${dueLabel} · ${effectiveHmText}`,
                              `Due ${dueLabel} · ${effectiveHmText}`,
                            )}
                            {overdue ? pick(locale, ' · просрочено', ' · overdue') : ''}
                          </span>
                        );
                      })()}
                    {!isLocked && repeatLabel && (
                      <span
                        data-notes="repeat-badge"
                        data-repeat={n.repeat}
                        title={pick(
                          locale,
                          `Повтор: ${repeatLabel.toLowerCase()}`,
                          `Repeat: ${repeatLabel.toLowerCase()}`,
                        )}
                        style={{
                          fontSize: 10.5,
                          padding: '3px 8px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          color: AMBER,
                          background: withAlpha(AMBER, '1f'),
                          border: `1px solid ${withAlpha(AMBER, '40')}`,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {repeatLabel}
                      </span>
                    )}
                    {!isLocked && n.priority === 'high' && (
                      <span
                        data-notes="star"
                        style={{ fontSize: 13, color: colors.danger }}
                        title={L('Высокий приоритет')}
                      >
                        ★
                      </span>
                    )}
                    {!isLocked && n.priority === 'low' && (
                      <span
                        data-notes="priority-low"
                        title={L('Низкий приоритет')}
                        style={{ fontSize: 10.5, color: colors.textSubtle }}
                      >
                        {L('↓ низкий')}
                      </span>
                    )}
                    <span style={{ fontSize: 10.5, color: colors.textSubtle }}>{fmtDate(n.updatedAt, locale)}</span>
                    {n.pinned && (
                      <span style={{ fontSize: 10.5, color: AMBER, fontWeight: 800 }}>{L('закреплена')}</span>
                    )}
                    {n.deletedAt && (
                      <span data-notes="trash-date" style={{ fontSize: 10.5, color: colors.textSubtle }}>
                        {pick(
                          locale,
                          `в корзине с ${fmtDate(n.deletedAt, locale)}`,
                          `in trash since ${fmtDate(n.deletedAt, locale)}`,
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                {viewMode === 'trash' ? (
                  <>
                    <button
                      type="button"
                      data-notes="restore"
                      onClick={() => restoreFromTrash(n.id)}
                      disabled={restoreBlocked}
                      aria-disabled={restoreBlocked}
                      style={{
                        ...btn('primary'),
                        fontSize: 12,
                        opacity: restoreBlocked ? 0.5 : 1,
                        cursor: restoreBlocked ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {L('Восстановить')}
                    </button>
                    <button
                      type="button"
                      data-notes="purge"
                      onClick={() => purgeOne(n.id)}
                      style={{ ...btn('danger'), fontSize: 12 }}
                    >
                      {isPurging
                        ? pick(locale, 'Точно удалить навсегда?', 'Really delete permanently?')
                        : L('Удалить навсегда')}
                    </button>
                    {isPurging && (
                      <button
                        type="button"
                        data-notes="purge-cancel"
                        onClick={() => setConfirmPurgeId(null)}
                        style={{ ...btn('ghost'), fontSize: 12 }}
                      >
                        {L('Оставить')}
                      </button>
                    )}
                    {restoreBlocked && (
                      <div
                        data-notes="restore-limit"
                        style={{ flexBasis: '100%', fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
                      >
                        {pick(
                          locale,
                          `Лимит ${COACH_NOTES_MAX} живых заметок: сначала уберите одну живую заметку в корзину — место освободится, и эту можно будет вернуть.`,
                          `Limit of ${COACH_NOTES_MAX} live notes: move one live note to trash first — space frees up and this one can be restored.`,
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {showReorder && (
                      <>
                        <button
                          type="button"
                          data-notes="move-up"
                          data-note-id={n.id}
                          aria-label={L('Переместить выше')}
                          disabled={!canMoveUp}
                          aria-disabled={!canMoveUp}
                          onClick={() => {
                            if (!canMoveUp) return;
                            if (sortBy !== 'manual') {
                              setSortBy('manual');
                              writeStoredSort('manual');
                            }
                            apply(
                              moveCoachNote(storeRef.current, n.id, 'up', {
                                amongIds: visible.map((x) => x.id),
                              }),
                            );
                          }}
                          style={{
                            ...btn('ghost'),
                            minHeight: 44,
                            minWidth: 44,
                            padding: '4px 10px',
                            fontSize: 12,
                            opacity: canMoveUp ? 1 : 0.45,
                            cursor: canMoveUp ? 'pointer' : 'not-allowed',
                          }}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          data-notes="move-down"
                          data-note-id={n.id}
                          aria-label={L('Переместить ниже')}
                          disabled={!canMoveDown}
                          aria-disabled={!canMoveDown}
                          onClick={() => {
                            if (!canMoveDown) return;
                            if (sortBy !== 'manual') {
                              setSortBy('manual');
                              writeStoredSort('manual');
                            }
                            apply(
                              moveCoachNote(storeRef.current, n.id, 'down', {
                                amongIds: visible.map((x) => x.id),
                              }),
                            );
                          }}
                          style={{
                            ...btn('ghost'),
                            minHeight: 44,
                            minWidth: 44,
                            padding: '4px 10px',
                            fontSize: 12,
                            opacity: canMoveDown ? 1 : 0.45,
                            cursor: canMoveDown ? 'pointer' : 'not-allowed',
                          }}
                        >
                          ↓
                        </button>
                      </>
                    )}
                    {!isLocked && n.body && (
                      <button
                        type="button"
                        data-notes="md-preview-toggle"
                        data-scope="card"
                        data-note-id={n.id}
                        aria-pressed={cardMd}
                        onClick={() => setCardPreview((prev) => ({ ...prev, [n.id]: !cardMd }))}
                        style={{ ...btn(cardMd ? 'primary' : 'ghost'), minHeight: 44, fontSize: 12 }}
                      >
                        {cardMd ? L('Обычный текст') : L('Предпросмотр')}
                      </button>
                    )}
                    <button
                      type="button"
                      data-notes="pin"
                      onClick={() => apply(toggleCoachNotePin(storeRef.current, n.id))}
                      style={{ ...btn('ghost'), fontSize: 12 }}
                    >
                      {n.pinned ? L('Открепить') : L('Закрепить')}
                    </button>
                    <button
                      type="button"
                      data-notes="edit"
                      // Сохранение ещё пишет файл: открытый сейчас редактор оно
                      // закроет, и новый черновик пропадёт. Ждём завершения.
                      onClick={() => {
                        if (!savingRef.current) openEdit(n);
                      }}
                      style={{ ...btn('ghost'), fontSize: 12 }}
                    >
                      {L('Изменить')}
                    </button>
                    <button
                      type="button"
                      data-notes="note-duplicate"
                      aria-label={pick(locale, 'Дублировать заметку', 'Duplicate note')}
                      onClick={() => duplicateNote(n.id)}
                      style={{ ...btn('ghost'), fontSize: 12 }}
                    >
                      {L('Дублировать')}
                    </button>
                    {speechOutputSupported && !isLocked && (n.title || n.body) && (
                      <button
                        type="button"
                        data-notes="speak"
                        data-speaking={speakingId === n.id}
                        onClick={() => toggleSpeak(n)}
                        style={{ ...btn('ghost'), fontSize: 12 }}
                      >
                        {speakingId === n.id ? L('Стоп озвучку') : L('Озвучить')}
                      </button>
                    )}
                    <button
                      type="button"
                      data-notes="delete"
                      onClick={() => askDelete(n.id)}
                      style={{ ...btn('danger'), fontSize: 12 }}
                    >
                      {isDeleting ? pick(locale, 'Точно в корзину?', 'Really move to trash?') : L('В корзину')}
                    </button>
                    {isDeleting && (
                      <button
                        type="button"
                        data-notes="delete-cancel"
                        onClick={() => setConfirmDeleteId(null)}
                        style={{ ...btn('ghost'), fontSize: 12 }}
                      >
                        {L('Оставить')}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
          // Карточка в списке items.map всегда с key (иначе React ругается на key prop
          // у одиночных/подряд идущих незакреплённых заметок без заголовка секции).
          if (!showPinnedHeader && !showOthersHeader) return <React.Fragment key={n.id}>{card}</React.Fragment>;
          return (
            <React.Fragment key={n.id}>
              {showPinnedHeader && (
                <div
                  data-notes="pinned-section"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: AMBER,
                    padding: '2px 4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <NativeIcon name="pin" size={12} /> {L('Закреплённые')}
                </div>
              )}
              {showOthersHeader && (
                <div
                  data-notes="notes-section"
                  style={{ fontSize: 11.5, fontWeight: 800, color: colors.textSubtle, padding: '2px 4px' }}
                >
                  {L('Остальные')}
                </div>
              )}
              {card}
            </React.Fragment>
          );
        })}
      </div>

      {viewer && (
        <div
          ref={viewerDialogRef}
          data-notes="viewer"
          role="dialog"
          aria-modal="true"
          aria-label={L('Просмотр вложения')}
          onClick={() => setViewer(null)}
          style={{
            position: 'fixed',
            inset: 0,
            // Выше нижней навигации (100), FAB (1200) и оверлеев поиска (2400):
            // полноэкранный просмотр вложения — верхний слой вкладки.
            zIndex: 3000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            background: 'rgba(0,0,0,0.86)',
            cursor: 'zoom-out',
          }}
        >
          <img
            src={viewer.url}
            alt={L('Вложение заметки')}
            style={{
              maxWidth: '100%',
              maxHeight: '100%',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              objectFit: 'contain',
            }}
          />
          <button
            ref={viewerCloseRef}
            type="button"
            data-notes="viewer-close"
            aria-label={L('Закрыть просмотр')}
            onClick={(e) => {
              e.stopPropagation();
              setViewer(null);
            }}
            style={{
              position: 'absolute',
              top: 16,
              right: 16,
              minWidth: 44,
              minHeight: 44,
              padding: '10px 14px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid rgba(255,255,255,0.24)',
              background: 'rgba(0,0,0,0.6)',
              // Просмотр вложения — всегда тёмный оверлей; ink явно светлый (не var(--text)).
              color: '#f8fafc',
              fontSize: 14,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
          <button
            type="button"
            data-notes="viewer-share"
            aria-label={L('Поделиться вложением')}
            onClick={(e) => {
              e.stopPropagation();
              const att = store.items.flatMap((n) => noteAttachments(n)).find((a) => a.id === viewer.attachmentId);
              if (att) shareAttachment(att);
            }}
            style={{
              position: 'absolute',
              right: 20,
              bottom: 28,
              minHeight: 44,
              padding: '10px 16px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid rgba(255,255,255,0.24)',
              background: 'rgba(0,0,0,0.6)',
              color: '#f8fafc',
              fontSize: 12.5,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {L('⤓ Сохранить / Поделиться')}
          </button>
        </div>
      )}

      {notice && (
        <div
          data-notes="notice"
          role="status"
          style={{
            ...cardStyle,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12,
            color: colors.textMuted,
            lineHeight: 1.5,
          }}
        >
          <span style={{ flex: 1 }}>{notice}</span>
          <button
            type="button"
            data-notes="notice-dismiss"
            onClick={() => setNotice(null)}
            aria-label={L('Скрыть сообщение')}
            style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
          >
            ✕
          </button>
        </div>
      )}

      {shareNote && (
        <div
          data-notes="share-status"
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 11.5,
            color: colors.textMuted,
            padding: '0 4px',
          }}
        >
          <span style={{ flex: 1 }}>{shareNote}</span>
          <button
            type="button"
            data-notes="share-dismiss"
            onClick={() => setShareNote(null)}
            aria-label={L('Скрыть статус сохранения')}
            style={{ ...btn('ghost'), minHeight: 44, minWidth: 44, padding: '2px 10px', fontSize: 11.5 }}
          >
            ✕
          </button>
        </div>
      )}

      <div style={{ fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.55, padding: '0 4px' }}>
        {pick(
          locale,
          'Заметки — это контекст, а не дневник: они не меняют расчёты планов и не попадают в отчёты автоматически. Фото и аудио хранятся на этом устройстве (IndexedDB, шифруются ключом устройства) и входят в резервную копию, пока влезают в её лимит объёма.',
          'Notes are context, not a diary: they do not change plan calculations and are not added to reports automatically. Photos and audio are stored on this device (IndexedDB, encrypted with the device key) and are included in backups while they fit within the size limit.',
        )}
      </div>
    </div>
  );
};
