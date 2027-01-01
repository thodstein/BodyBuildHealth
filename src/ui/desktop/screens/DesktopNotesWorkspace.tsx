/**
 * DesktopNotesWorkspace.tsx — нативная desktop-раскладка экрана «Заметки»
 * (W5-40): 3 панели (фильтры/папки — виртуализированный список — редактор
 * с превью Markdown), вкладка «Покупки», переключатель «Классический вид»
 * с legacy-экраном и deep-link на конкретную заметку (`subTab="note:<id>"`).
 *
 * Данные — те же, что у legacy-вкладки: `he_coach_notes` /
 * `he_coach_notes_folders` через `coach-notes.engine` (RU/EN, автосохранение
 * с debounce 550 мс, честная ошибка записи без потери введённого текста).
 * Стили — в `DesktopNotesWorkspace.css` (все селекторы от `html.app-desktop`).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pick, useLocale, type Locale } from '../../../data/interactions-labels';
import {
  COACH_NOTE_BODY_MAX,
  COACH_NOTE_TITLE_MAX,
  addCoachNote,
  coachNoteDueBucket,
  collectCoachNoteFolders,
  filterCoachNotes,
  isCoachNoteDeleted,
  normalizeNoteTags,
  noteMatchesSmart,
  noteTags,
  readCoachNoteFolders,
  readCoachNotes,
  removeCoachNote,
  restoreCoachNote,
  toggleCoachNotePin,
  updateCoachNote,
  writeCoachNotesChecked,
  type CoachNote,
  type CoachNoteFolderStore,
  type CoachNoteSort,
  type CoachNotesStore,
} from '../../../engines/coach/coach-notes.engine';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopIcon } from '../DesktopIcons';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';
import { useVirtualWindow } from '../virtual-window';
import { noteIdFromSubTab } from '../../screens/ProfileScreen_v2/ToolScreenShell';
import { ShoppingListPanel } from '../../screens/ShoppingListPanel';
import { renderMarkdown } from '../../screens/ArticlesScreen';
import './DesktopNotesWorkspace.css';

export type DesktopNotesWorkspaceProps = DesktopScreenWrapperProps;

type NotesTab = 'notes' | 'shopping';
type ViewMode = 'edit' | 'preview';
type SaveIssue = 'write' | 'empty' | null;
type ActionNotice = 'restore-limit' | 'create-limit' | null;
type NoteFilter = { kind: 'all' | 'pinned' | 'overdue' | 'today' | 'trash' } | { kind: 'folder'; id: string };
type NotePatch = Parameters<typeof updateCoachNote>[2];

/** Высота строки списка заметок (px) — фиксированная для виртуализации. */
const ROW_HEIGHT = 84;
/** Задержка автосохранения текста/тегов (мс). */
const AUTOSAVE_MS = 550;
const SNIPPET_MAX = 90;

const storage = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

/** Безопасные цвета папок из палитры движка (`COACH_NOTE_FOLDER_COLORS`). */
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

function folderColorHex(color?: string | null): string | null {
  if (!color) return null;
  const raw = color.trim().toLowerCase();
  if (FOLDER_COLOR_HEX[raw]) return FOLDER_COLOR_HEX[raw];
  const long = /^#([0-9a-f]{6})$/.exec(raw);
  if (long) return `#${long[1]}`;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(raw);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return null;
}

function parseTagsInput(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function dateLocale(locale: Locale): string {
  return locale === 'en' ? 'en-GB' : 'ru-RU';
}

function formatNoteDate(iso: string | undefined, locale: Locale): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  try {
    return date.toLocaleDateString(dateLocale(locale), { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return iso.slice(0, 10);
  }
}

function formatNoteDateTime(iso: string | undefined, locale: Locale): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16).replace('T', ' ');
  try {
    return date.toLocaleString(dateLocale(locale), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

function noteDisplayTitle(note: CoachNote, locale: Locale): string {
  if (note.title.trim()) return note.title.trim();
  const firstLine = note.body
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (firstLine) return firstLine.slice(0, 80);
  return pick(locale, 'Без названия', 'Untitled');
}

function noteSnippet(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  if (flat.length <= SNIPPET_MAX) return flat;
  return `${flat.slice(0, SNIPPET_MAX).trimEnd()}…`;
}

const PinGlyph: React.FC = () => (
  <svg
    viewBox="0 0 24 24"
    width={13}
    height={13}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z" />
    <path d="M12 14v7" />
  </svg>
);

export const DesktopNotesWorkspace: React.FC<DesktopScreenWrapperProps> = ({
  children,
  onBackHub,
  actions,
  subTab,
}) => {
  const locale = useLocale();
  const [notesStore, setNotesStore] = useState<CoachNotesStore>(() => readCoachNotes(storage()));
  const [foldersStore, setFoldersStore] = useState<CoachNoteFolderStore>(() => readCoachNoteFolders(storage()));
  const storeRef = useRef(notesStore);
  const [tab, setTab] = useState<NotesTab>('notes');
  const [classic, setClassic] = useState(false);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<CoachNoteSort>('updated');
  const [filter, setFilter] = useState<NoteFilter>(() => {
    const id = noteIdFromSubTab(subTab);
    const note = id ? notesStore.items.find((n) => n.id === id) : undefined;
    return note && isCoachNoteDeleted(note) ? { kind: 'trash' } : { kind: 'all' };
  });
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const id = noteIdFromSubTab(subTab);
    return id && notesStore.items.some((n) => n.id === id) ? id : null;
  });
  const [viewMode, setViewMode] = useState<ViewMode>('edit');
  const [draft, setDraft] = useState<{ title: string; body: string }>(() => {
    const note = selectedId ? notesStore.items.find((n) => n.id === selectedId) : undefined;
    return { title: note?.title ?? '', body: note?.body ?? '' };
  });
  const [tagsText, setTagsText] = useState<string>(() => {
    const note = selectedId ? notesStore.items.find((n) => n.id === selectedId) : undefined;
    return note ? noteTags(note).join(', ') : '';
  });
  const [saveIssue, setSaveIssue] = useState<SaveIssue>(null);
  const [actionNotice, setActionNotice] = useState<ActionNotice>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const draftRef = useRef(draft);
  const tagsRef = useRef(tagsText);
  const selectedIdRef = useRef(selectedId);
  const pendingTextRef = useRef<{ id: string; title: string; body: string } | null>(null);
  const textTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tagsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failedRetryRef = useRef<(() => boolean) | null>(null);
  const focusOptionRef = useRef(false);
  const focusTitleRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const persist = useCallback((next: CoachNotesStore): boolean => {
    const ok = writeCoachNotesChecked(storage(), next);
    if (!ok) {
      setSaveIssue('write');
      return false;
    }
    storeRef.current = next;
    setNotesStore(next);
    // Пока есть незавершённая структурная операция (create/delete/pin/…),
    // её retry должен остаться доступным: ошибку снимает только успех commit/retry.
    if (!failedRetryRef.current) setSaveIssue(null);
    return true;
  }, []);

  const commit = useCallback(
    (next: CoachNotesStore, retry?: () => boolean): boolean => {
      if (persist(next)) {
        failedRetryRef.current = null;
        setSaveIssue(null);
        return true;
      }
      failedRetryRef.current = retry ?? null;
      return false;
    },
    [persist],
  );

  /** Мутация уже неактуальна (заметки нет/уже применена): снимаем только ошибку записи. */
  const clearWriteIssue = useCallback(() => {
    failedRetryRef.current = null;
    setSaveIssue((issue) => (issue === 'write' ? null : issue));
  }, []);

  const saveText = useCallback(
    (noteId: string, title: string, body: string): boolean => {
      const cur = storeRef.current;
      const prev = cur.items.find((n) => n.id === noteId);
      if (!prev || isCoachNoteDeleted(prev)) return true;
      const nextTitle = title.slice(0, COACH_NOTE_TITLE_MAX).trim();
      const nextBody = body.slice(0, COACH_NOTE_BODY_MAX).trim();
      if (prev.title === nextTitle && prev.body === nextBody) {
        setSaveIssue((issue) => (issue === 'empty' ? null : issue));
        return true;
      }
      if (!nextTitle && !nextBody) {
        // Движок не сохраняет пустую заметку — честно говорим об этом, не теряя поле.
        setSaveIssue('empty');
        return true;
      }
      const next = updateCoachNote(cur, noteId, { title: nextTitle, body: nextBody });
      if (next === cur) return true;
      return persist(next);
    },
    [persist],
  );

  const flushPendingText = useCallback((): boolean => {
    if (textTimerRef.current !== null) {
      clearTimeout(textTimerRef.current);
      textTimerRef.current = null;
    }
    const pending = pendingTextRef.current;
    if (!pending) return true;
    pendingTextRef.current = null;
    const ok = saveText(pending.id, pending.title, pending.body);
    if (!ok) pendingTextRef.current = pending;
    return ok;
  }, [saveText]);

  const scheduleTextSave = useCallback(
    (id: string, title: string, body: string) => {
      pendingTextRef.current = { id, title, body };
      if (textTimerRef.current !== null) clearTimeout(textTimerRef.current);
      textTimerRef.current = setTimeout(() => {
        textTimerRef.current = null;
        flushPendingText();
      }, AUTOSAVE_MS);
    },
    [flushPendingText],
  );

  const saveTags = useCallback(
    (noteId: string, raw: string): boolean => {
      const cur = storeRef.current;
      const prev = cur.items.find((n) => n.id === noteId);
      if (!prev || isCoachNoteDeleted(prev)) return true;
      const normalized = normalizeNoteTags(parseTagsInput(raw));
      const existing = noteTags(prev);
      if (JSON.stringify(existing) === JSON.stringify(normalized)) return true;
      const next = updateCoachNote(cur, noteId, { tags: normalized });
      if (next === cur) return true;
      return persist(next);
    },
    [persist],
  );

  const flushTags = useCallback((): boolean => {
    if (tagsTimerRef.current !== null) {
      clearTimeout(tagsTimerRef.current);
      tagsTimerRef.current = null;
    }
    const id = selectedIdRef.current;
    if (!id) return true;
    return saveTags(id, tagsRef.current);
  }, [saveTags]);

  // Загрузка черновика при смене выбранной заметки (в т.ч. после создания/удаления).
  useEffect(() => {
    selectedIdRef.current = selectedId;
    if (textTimerRef.current !== null) {
      clearTimeout(textTimerRef.current);
      textTimerRef.current = null;
    }
    if (tagsTimerRef.current !== null) {
      clearTimeout(tagsTimerRef.current);
      tagsTimerRef.current = null;
    }
    pendingTextRef.current = null;
    const note = selectedId ? storeRef.current.items.find((n) => n.id === selectedId) : undefined;
    const nextDraft = { title: note?.title ?? '', body: note?.body ?? '' };
    const nextTags = note ? noteTags(note).join(', ') : '';
    draftRef.current = nextDraft;
    tagsRef.current = nextTags;
    setDraft(nextDraft);
    setTagsText(nextTags);
    failedRetryRef.current = null;
    setSaveIssue(null);
    setActionNotice(null);
    setConfirmDelete(false);
    setViewMode('edit');
  }, [selectedId]);

  // Сохранение несохранённого при размонтировании (без setState после unmount).
  useEffect(() => {
    return () => {
      if (textTimerRef.current !== null) {
        clearTimeout(textTimerRef.current);
        textTimerRef.current = null;
      }
      if (tagsTimerRef.current !== null) {
        clearTimeout(tagsTimerRef.current);
        tagsTimerRef.current = null;
      }
      let cur = storeRef.current;
      let changed = false;
      const pending = pendingTextRef.current;
      pendingTextRef.current = null;
      if (pending) {
        const prev = cur.items.find((n) => n.id === pending.id);
        if (prev && !isCoachNoteDeleted(prev)) {
          const next = updateCoachNote(cur, pending.id, { title: pending.title, body: pending.body });
          if (next !== cur) {
            cur = next;
            changed = true;
          }
        }
      }
      const tagNoteId = selectedIdRef.current;
      if (tagNoteId) {
        const prev = cur.items.find((n) => n.id === tagNoteId);
        if (prev && !isCoachNoteDeleted(prev)) {
          const normalized = normalizeNoteTags(parseTagsInput(tagsRef.current));
          if (JSON.stringify(noteTags(prev)) !== JSON.stringify(normalized)) {
            const next = updateCoachNote(cur, tagNoteId, { tags: normalized });
            if (next !== cur) {
              cur = next;
              changed = true;
            }
          }
        }
      }
      if (changed) writeCoachNotesChecked(storage(), cur);
    };
  }, []);

  // Deep-link на заметку при смене subTab (первичный выбор сделан в initialState).
  const prevSubTabRef = useRef(subTab);
  useEffect(() => {
    if (prevSubTabRef.current === subTab) return;
    prevSubTabRef.current = subTab;
    const id = noteIdFromSubTab(subTab);
    if (!id) return;
    const found = storeRef.current.items.find((n) => n.id === id);
    if (!found) return;
    if (!flushPendingText()) return;
    if (!flushTags()) return;
    setClassic(false);
    setTab('notes');
    setQuery('');
    setFilter(isCoachNoteDeleted(found) ? { kind: 'trash' } : { kind: 'all' });
    selectedIdRef.current = id;
    setSelectedId(id);
  }, [subTab, flushPendingText, flushTags]);

  const folders = useMemo(() => collectCoachNoteFolders(foldersStore, notesStore), [foldersStore, notesStore]);
  const liveCount = useMemo(() => notesStore.items.filter((n) => !isCoachNoteDeleted(n)).length, [notesStore]);
  const trashCount = notesStore.items.length - liveCount;
  const counts = useMemo(
    () => ({
      pinned: filterCoachNotes(notesStore, { pinned: true }).length,
      overdue: filterCoachNotes(notesStore, { due: 'overdue' }).length,
      today: filterCoachNotes(notesStore, { due: 'today' }).length,
    }),
    [notesStore],
  );

  const visibleNotes = useMemo(() => {
    if (filter.kind === 'trash') {
      return filterCoachNotes(notesStore, { deleted: true, query, sort: sortBy });
    }
    if (filter.kind === 'folder') {
      const folder = folders.find((f) => f.id === filter.id);
      if (!folder) return [];
      const smart = folder.smart;
      if (smart) {
        return filterCoachNotes(notesStore, { query, sort: sortBy }).filter((n) => noteMatchesSmart(n, smart));
      }
      return filterCoachNotes(notesStore, { folderId: filter.id, query, sort: sortBy });
    }
    if (filter.kind === 'pinned') {
      return filterCoachNotes(notesStore, { pinned: true, query, sort: sortBy });
    }
    if (filter.kind === 'overdue') {
      return filterCoachNotes(notesStore, { due: 'overdue', query, sort: sortBy });
    }
    if (filter.kind === 'today') {
      return filterCoachNotes(notesStore, { due: 'today', query, sort: sortBy });
    }
    return filterCoachNotes(notesStore, { query, sort: sortBy });
  }, [notesStore, folders, filter, query, sortBy]);

  const selectedNote = useMemo(
    () => (selectedId ? (notesStore.items.find((n) => n.id === selectedId) ?? null) : null),
    [notesStore, selectedId],
  );
  const selectedDeleted = selectedNote ? isCoachNoteDeleted(selectedNote) : false;

  const {
    scrollRef,
    onScroll,
    range,
    active: virtualActive,
  } = useVirtualWindow({
    count: visibleNotes.length,
    rowHeight: ROW_HEIGHT,
  });

  const hasSelectedInList = selectedId ? visibleNotes.some((n) => n.id === selectedId) : false;

  // При выборе заметки вне окна виртуализации — подкрутить список к ней.
  useEffect(() => {
    if (!selectedId || !virtualActive) return;
    const idx = visibleNotes.findIndex((n) => n.id === selectedId);
    if (idx < 0) return;
    if (idx >= range.start && idx < range.end) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = Math.max(0, idx * ROW_HEIGHT - ROW_HEIGHT * 4);
    onScroll({ currentTarget: el });
    // Эффект намеренно срабатывает только на смену выбранной заметки.
  }, [selectedId]);

  // Возврат фокуса на выбранную строку после клавиатурной навигации.
  useEffect(() => {
    if (!focusOptionRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    const options = Array.from(el.querySelectorAll<HTMLElement>('[role="option"]'));
    const target = options.find((opt) => opt.dataset.noteId === selectedId);
    if (target) {
      target.focus();
      focusOptionRef.current = false;
    }
  }, [selectedId, range.start, range.end, virtualActive, scrollRef]);

  // Enter в режиме «Просмотр» переключает на редактор и ставит фокус в заголовок.
  useEffect(() => {
    if (!focusTitleRef.current || viewMode !== 'edit') return;
    const input = titleInputRef.current;
    if (input) {
      input.focus();
      focusTitleRef.current = false;
    }
  }, [viewMode, selectedId]);

  const selectNote = useCallback(
    (id: string | null): boolean => {
      if (id === selectedIdRef.current) return true;
      if (!flushPendingText()) return false;
      if (!flushTags()) return false;
      selectedIdRef.current = id;
      setSelectedId(id);
      setConfirmDelete(false);
      setActionNotice(null);
      return true;
    },
    [flushPendingText, flushTags],
  );

  const createNote = () => {
    if (!flushPendingText()) return;
    if (!flushTags()) return;
    const titleNote = pick(locale, 'Новая заметка', 'New note');
    const res = addCoachNote(storeRef.current, { title: titleNote, body: '' });
    if (res.error || !res.note) {
      if (res.error === 'limit') setActionNotice('create-limit');
      return;
    }
    const nextId = res.note.id;
    const finishCreate = () => {
      setTab('notes');
      setFilter({ kind: 'all' });
      setQuery('');
      setActionNotice(null);
      selectedIdRef.current = nextId;
      setSelectedId(nextId);
    };
    const retryCreate = (): boolean => {
      const latest = storeRef.current;
      if (latest.items.some((n) => n.id === nextId)) {
        finishCreate();
        return true;
      }
      const again = addCoachNote(latest, { title: titleNote, body: '' }, { id: nextId });
      if (again.error || !again.note) return false;
      const ok = commit(again.store, retryCreate);
      if (ok) finishCreate();
      return ok;
    };
    if (!commit(res.store, retryCreate)) return;
    finishCreate();
  };

  const patchSelected = (patch: NotePatch, noteId?: string): boolean => {
    const id = noteId ?? selectedNote?.id;
    if (!id) return false;
    if (!flushPendingText()) return false;
    if (!flushTags()) return false;
    const cur = storeRef.current;
    const next = updateCoachNote(cur, id, patch);
    if (next === cur) return true;
    const retryPatch = (): boolean => {
      const latest = storeRef.current;
      const again = updateCoachNote(latest, id, patch);
      if (again === latest) {
        clearWriteIssue();
        return true;
      }
      return commit(again, retryPatch);
    };
    return commit(next, retryPatch);
  };

  const handleTitleChange = (value: string) => {
    if (!selectedNote || selectedDeleted) return;
    const next = { ...draftRef.current, title: value };
    draftRef.current = next;
    setDraft(next);
    scheduleTextSave(selectedNote.id, next.title, next.body);
  };

  const handleBodyChange = (value: string) => {
    if (!selectedNote || selectedDeleted) return;
    const next = { ...draftRef.current, body: value };
    draftRef.current = next;
    setDraft(next);
    scheduleTextSave(selectedNote.id, next.title, next.body);
  };

  const handleFolderChange = (value: string) => {
    if (!selectedNote || selectedDeleted) return;
    patchSelected({ folderId: value || null }, selectedNote.id);
  };

  const handleDueChange = (value: string) => {
    if (!selectedNote || selectedDeleted) return;
    patchSelected({ dueAt: value || null }, selectedNote.id);
  };

  const handleTagsChange = (value: string) => {
    if (!selectedNote || selectedDeleted) return;
    tagsRef.current = value;
    setTagsText(value);
    if (tagsTimerRef.current !== null) clearTimeout(tagsTimerRef.current);
    tagsTimerRef.current = setTimeout(() => {
      tagsTimerRef.current = null;
      flushTags();
    }, AUTOSAVE_MS);
  };

  const handleTogglePin = () => {
    if (!selectedNote || selectedDeleted) return;
    if (!flushPendingText()) return;
    if (!flushTags()) return;
    const id = selectedNote.id;
    const next = toggleCoachNotePin(storeRef.current, id);
    if (next === storeRef.current) return;
    const retryToggle = (): boolean => {
      const latest = storeRef.current;
      const again = toggleCoachNotePin(latest, id);
      if (again === latest) {
        clearWriteIssue();
        return true;
      }
      return commit(again, retryToggle);
    };
    commit(next, retryToggle);
  };

  const handleDelete = () => {
    if (!selectedNote) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    const id = selectedNote.id;
    const cur = storeRef.current;
    const next = removeCoachNote(cur, id);
    if (next === cur) return;
    const idx = visibleNotes.findIndex((n) => n.id === id);
    const nextId = idx >= 0 ? (visibleNotes[idx + 1]?.id ?? visibleNotes[idx - 1]?.id ?? null) : null;
    const finishDelete = () => {
      // Удалённая заметка больше не должна «всплывать» из pending-таймера.
      if (pendingTextRef.current?.id === id) {
        if (textTimerRef.current !== null) {
          clearTimeout(textTimerRef.current);
          textTimerRef.current = null;
        }
        pendingTextRef.current = null;
      }
      if (tagsTimerRef.current !== null) {
        clearTimeout(tagsTimerRef.current);
        tagsTimerRef.current = null;
      }
      if (selectedIdRef.current === id) {
        selectedIdRef.current = nextId;
        setSelectedId(nextId);
      }
    };
    const retryDelete = (): boolean => {
      const latest = storeRef.current;
      const again = removeCoachNote(latest, id);
      if (again === latest) {
        clearWriteIssue();
        finishDelete();
        return true;
      }
      const ok = commit(again, retryDelete);
      if (ok) finishDelete();
      return ok;
    };
    if (!commit(next, retryDelete)) return;
    finishDelete();
  };

  const handleRestore = () => {
    if (!selectedNote || !selectedDeleted) return;
    const id = selectedNote.id;
    const next = restoreCoachNote(storeRef.current, id);
    if (next === storeRef.current) {
      setActionNotice('restore-limit');
      return;
    }
    const idx = visibleNotes.findIndex((n) => n.id === id);
    const nextId =
      filter.kind === 'trash' && idx >= 0 ? (visibleNotes[idx + 1]?.id ?? visibleNotes[idx - 1]?.id ?? null) : id;
    const retryRestore = (): boolean => {
      const latest = storeRef.current;
      const again = restoreCoachNote(latest, id);
      if (again === latest) {
        clearWriteIssue();
        return true;
      }
      const ok = commit(again, retryRestore);
      if (ok && filter.kind === 'trash') {
        selectedIdRef.current = nextId;
        setSelectedId(nextId);
      }
      return ok;
    };
    if (!commit(next, retryRestore)) return;
    if (filter.kind === 'trash') {
      selectedIdRef.current = nextId;
      setSelectedId(nextId);
    }
  };

  const retrySave = () => {
    const retry = failedRetryRef.current;
    if (pendingTextRef.current && !flushPendingText()) {
      if (retry) failedRetryRef.current = retry;
      return;
    }
    if (selectedIdRef.current && !flushTags()) {
      if (retry) failedRetryRef.current = retry;
      return;
    }
    if (!retry) return;
    if (!retry()) {
      failedRetryRef.current = retry;
      return;
    }
    failedRetryRef.current = null;
  };

  const toggleClassic = () => {
    if (!classic) {
      if (!flushPendingText()) return;
      if (!flushTags()) return;
      // Незавершённая структурная операция (create/delete/pin/…) тоже не должна
      // потеряться при смене вида — ждём успешного «Повторить».
      if (failedRetryRef.current) return;
      // В классическом виде нативный черновик не показывается — не оставляем
      // «хвост» неподтверждённой записи, который потом перезапишет свежие данные.
      setSaveIssue(null);
      setClassic(true);
      return;
    }
    const fresh = readCoachNotes(storage());
    storeRef.current = fresh;
    setNotesStore(fresh);
    setFoldersStore(readCoachNoteFolders(storage()));
    pendingTextRef.current = null;
    failedRetryRef.current = null;
    setSaveIssue(null);
    const current = selectedIdRef.current ? fresh.items.find((n) => n.id === selectedIdRef.current) : undefined;
    if (current) {
      draftRef.current = { title: current.title, body: current.body };
      tagsRef.current = noteTags(current).join(', ');
      setDraft(draftRef.current);
      setTagsText(tagsRef.current);
    } else if (selectedIdRef.current) {
      selectedIdRef.current = null;
      setSelectedId(null);
    }
    setClassic(false);
  };

  const applyFilter = (next: NoteFilter) => {
    setFilter(next);
    setConfirmDelete(false);
    setActionNotice(null);
  };

  const isFilterActive = (kind: NoteFilter['kind'], id?: string): boolean => {
    if (filter.kind !== kind) return false;
    if (filter.kind === 'folder' && kind === 'folder') return filter.id === id;
    return true;
  };

  const handleListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (visibleNotes.length === 0) return;
    const currentIndex = selectedId ? visibleNotes.findIndex((n) => n.id === selectedId) : -1;
    if (event.key === 'Enter') {
      if (currentIndex >= 0) {
        const note = visibleNotes[currentIndex];
        if (!isCoachNoteDeleted(note)) {
          if (viewMode === 'edit') {
            titleInputRef.current?.focus();
          } else {
            focusTitleRef.current = true;
            setViewMode('edit');
          }
        }
      }
      event.preventDefault();
      return;
    }
    let nextIndex = currentIndex;
    if (event.key === 'ArrowDown') {
      nextIndex = currentIndex < 0 ? 0 : Math.min(visibleNotes.length - 1, currentIndex + 1);
    } else if (event.key === 'ArrowUp') {
      nextIndex = currentIndex < 0 ? 0 : Math.max(0, currentIndex - 1);
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = visibleNotes.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextNote = visibleNotes[nextIndex];
    if (!nextNote) return;
    if (nextNote.id !== selectedIdRef.current) {
      if (!selectNote(nextNote.id)) return;
    }
    focusOptionRef.current = true;
  };

  const renderFilterButton = (
    key: string,
    label: string,
    count: number,
    active: boolean,
    onClick: () => void,
    dotColor?: string | null,
  ) => (
    <button
      key={key}
      type="button"
      className={'d-notes-filter' + (active ? ' is-active' : '')}
      aria-pressed={active}
      data-notes-filter={key}
      onClick={onClick}
    >
      <span className="d-notes-filter-label">
        {dotColor ? <span className="d-notes-folder-dot" style={{ background: dotColor }} aria-hidden="true" /> : null}
        {label}
      </span>
      <span className="d-notes-filter-count">{count}</span>
    </button>
  );

  return (
    <DesktopScreenShell section="notes" titleRu="Заметки" titleEn="Notes" onBackHub={onBackHub} actions={actions}>
      <div
        className="d-notes"
        data-desktop-layout="notes"
        data-notes-tab={tab}
        data-notes-detail={selectedId ? 'open' : 'closed'}
      >
        {classic ? (
          <>
            <div className="d-notes-classic-bar">
              <button
                type="button"
                className="d-btn d-notes-classic-btn"
                data-desktop-classic-toggle
                aria-pressed={classic}
                onClick={toggleClassic}
              >
                {pick(locale, 'Классический вид', 'Classic view')}
              </button>
            </div>
            <div className="d-notes-legacy" data-notes-legacy>
              {children}
            </div>
          </>
        ) : (
          <>
            <div className="d-notes-toolbar">
              <div
                className="d-notes-tabs"
                role="tablist"
                aria-label={pick(locale, 'Разделы заметок', 'Notes sections')}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'notes'}
                  className={'d-notes-tab' + (tab === 'notes' ? ' is-active' : '')}
                  data-notes-tab-btn="notes"
                  onClick={() => setTab('notes')}
                >
                  {pick(locale, 'Заметки', 'Notes')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'shopping'}
                  className={'d-notes-tab' + (tab === 'shopping' ? ' is-active' : '')}
                  data-notes-tab-btn="shopping"
                  onClick={() => setTab('shopping')}
                >
                  {pick(locale, 'Покупки', 'Shopping')}
                </button>
              </div>

              {tab === 'notes' ? (
                <>
                  <div className="d-notes-search">
                    <DesktopIcon name="search" size={15} />
                    <input
                      type="search"
                      className="d-notes-search-input"
                      data-notes-search
                      aria-label={pick(locale, 'Поиск по заметкам', 'Search notes')}
                      placeholder={pick(locale, 'Поиск по заметкам', 'Search notes')}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                    {query ? (
                      <button
                        type="button"
                        className="d-notes-search-clear"
                        data-notes-search-clear
                        aria-label={pick(locale, 'Очистить поиск', 'Clear search')}
                        onClick={() => setQuery('')}
                      >
                        <DesktopIcon name="close" size={14} />
                      </button>
                    ) : null}
                  </div>

                  <select
                    className="d-notes-input d-notes-sort-select"
                    data-notes-sort
                    aria-label={pick(locale, 'Сортировка заметок', 'Sort notes')}
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value as CoachNoteSort)}
                  >
                    <option value="updated">{pick(locale, 'Изменённые', 'Recently updated')}</option>
                    <option value="created">{pick(locale, 'Новые', 'Newest')}</option>
                    <option value="title">{pick(locale, 'А-Я', 'A–Z')}</option>
                    <option value="due">{pick(locale, 'По сроку', 'By due date')}</option>
                    <option value="manual">{pick(locale, 'Вручную', 'Manual order')}</option>
                  </select>

                  <button type="button" className="d-btn d-btn-primary d-notes-new" data-notes-new onClick={createNote}>
                    <DesktopIcon name="plus" size={15} />
                    <span>{pick(locale, 'Новая заметка', 'New note')}</span>
                  </button>
                </>
              ) : null}

              <button
                type="button"
                className="d-btn d-notes-classic-btn"
                data-desktop-classic-toggle
                aria-pressed={classic}
                onClick={toggleClassic}
              >
                {pick(locale, 'Классический вид', 'Classic view')}
              </button>
            </div>

            {saveIssue === 'write' ||
            saveIssue === 'empty' ||
            actionNotice === 'restore-limit' ||
            actionNotice === 'create-limit' ? (
              <div
                className="d-notes-alerts"
                style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 12px 0' }}
              >
                {saveIssue === 'write' ? (
                  <div className="d-notes-alert" role="alert" data-notes-alert="write">
                    <span>
                      {pick(
                        locale,
                        'Не удалось сохранить заметку — хранилище недоступно. Введённый текст не потерян.',
                        'Could not save the note — storage is unavailable. Your text has not been lost.',
                      )}
                    </span>
                    <button type="button" className="d-btn d-notes-retry" data-notes-action="retry" onClick={retrySave}>
                      {pick(locale, 'Повторить', 'Retry')}
                    </button>
                  </div>
                ) : null}
                {saveIssue === 'empty' ? (
                  <div className="d-notes-alert" role="alert" data-notes-alert="empty">
                    {pick(
                      locale,
                      'Пустую заметку нельзя сохранить — введите заголовок или текст.',
                      'An empty note cannot be saved — enter a title or text.',
                    )}
                  </div>
                ) : null}
                {actionNotice === 'restore-limit' ? (
                  <div className="d-notes-alert" role="alert">
                    {pick(
                      locale,
                      'Лимит заметок заполнен — сначала удалите лишние.',
                      'Note limit reached — delete some notes first.',
                    )}
                  </div>
                ) : null}
                {actionNotice === 'create-limit' ? (
                  <div className="d-notes-alert" role="alert">
                    {pick(
                      locale,
                      'Достигнут лимит заметок (500) — удалите лишние.',
                      'Note limit reached (500) — delete some notes first.',
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === 'shopping' ? (
              <div className="d-notes-shopping" data-notes-shopping>
                <ShoppingListPanel />
              </div>
            ) : (
              <div className="d-notes-grid">
                <aside className="d-notes-filters" aria-label={pick(locale, 'Фильтры заметок', 'Note filters')}>
                  {renderFilterButton(
                    'all',
                    pick(locale, 'Все заметки', 'All notes'),
                    liveCount,
                    isFilterActive('all'),
                    () => applyFilter({ kind: 'all' }),
                  )}
                  {renderFilterButton(
                    'pinned',
                    pick(locale, 'Закреплённые', 'Pinned'),
                    counts.pinned,
                    isFilterActive('pinned'),
                    () => applyFilter({ kind: 'pinned' }),
                  )}
                  {renderFilterButton(
                    'overdue',
                    pick(locale, 'Просроченные', 'Overdue'),
                    counts.overdue,
                    isFilterActive('overdue'),
                    () => applyFilter({ kind: 'overdue' }),
                  )}
                  {renderFilterButton(
                    'today',
                    pick(locale, 'Сегодня', 'Today'),
                    counts.today,
                    isFilterActive('today'),
                    () => applyFilter({ kind: 'today' }),
                  )}
                  {renderFilterButton(
                    'trash',
                    pick(locale, 'Корзина', 'Trash'),
                    trashCount,
                    isFilterActive('trash'),
                    () => applyFilter({ kind: 'trash' }),
                  )}
                  {folders.length > 0 ? (
                    <div className="d-notes-filters-title">{pick(locale, 'Папки', 'Folders')}</div>
                  ) : null}
                  {folders.map((folder) =>
                    renderFilterButton(
                      `folder:${folder.id}`,
                      folder.name,
                      folder.count,
                      isFilterActive('folder', folder.id),
                      () => applyFilter({ kind: 'folder', id: folder.id }),
                      folderColorHex(folder.color),
                    ),
                  )}
                </aside>

                <div className="d-notes-listpane">
                  {visibleNotes.length === 0 ? (
                    <div className="d-notes-list-empty" data-notes-list-empty>
                      {query.trim()
                        ? pick(locale, 'Ничего не найдено — измените запрос.', 'Nothing found — try a different query.')
                        : filter.kind === 'trash'
                          ? pick(locale, 'Корзина пуста.', 'Trash is empty.')
                          : pick(locale, 'Заметок нет.', 'No notes here.')}
                    </div>
                  ) : (
                    <div
                      className="d-notes-list"
                      role="listbox"
                      aria-label={pick(locale, 'Список заметок', 'Notes list')}
                      ref={scrollRef}
                      onScroll={onScroll}
                      onKeyDown={handleListKeyDown}
                    >
                      {range.padTop > 0 ? (
                        <div
                          className="d-notes-spacer"
                          data-notes-spacer="top"
                          aria-hidden="true"
                          style={{ height: range.padTop }}
                        />
                      ) : null}
                      {visibleNotes.slice(range.start, range.end).map((note, offset) => {
                        const index = range.start + offset;
                        const selected = note.id === selectedId;
                        const deleted = isCoachNoteDeleted(note);
                        const tags = noteTags(note).slice(0, 2);
                        const snippet = noteSnippet(note.body);
                        const dueBucket = coachNoteDueBucket(note);
                        const tabbable = selected || (!hasSelectedInList && index === 0);
                        return (
                          <div
                            key={note.id}
                            role="option"
                            aria-selected={selected}
                            tabIndex={tabbable ? 0 : -1}
                            data-note-id={note.id}
                            className={
                              'd-notes-row' +
                              (selected ? ' is-selected' : '') +
                              (deleted ? ' is-deleted' : '') +
                              (note.pinned ? ' is-pinned' : '')
                            }
                            onClick={() => selectNote(note.id)}
                          >
                            <div className="d-notes-row-top">
                              <span className="d-notes-row-title">{noteDisplayTitle(note, locale)}</span>
                              <span className="d-notes-row-badges">
                                {note.pinned ? (
                                  <span
                                    className="d-notes-badge d-notes-badge-pin"
                                    role="img"
                                    aria-label={pick(locale, 'Закреплена', 'Pinned')}
                                  >
                                    <PinGlyph />
                                  </span>
                                ) : null}
                                {note.dueAt ? (
                                  <span
                                    className={
                                      'd-notes-badge d-notes-badge-due' + (dueBucket === 'overdue' ? ' is-overdue' : '')
                                    }
                                    role="img"
                                    aria-label={`${pick(locale, 'Срок', 'Due')}: ${note.dueAt}`}
                                    title={note.dueAt}
                                  >
                                    <DesktopIcon name="calendar" size={12} />
                                    <span>{note.dueAt.slice(5)}</span>
                                  </span>
                                ) : null}
                              </span>
                            </div>
                            <div className="d-notes-row-snippet">
                              {snippet || pick(locale, 'Без текста', 'No text')}
                            </div>
                            <div className="d-notes-row-bottom">
                              <span className="d-notes-row-date">{formatNoteDate(note.updatedAt, locale)}</span>
                              {tags.length > 0 ? (
                                <span className="d-notes-row-tags">
                                  {tags.map((tag) => (
                                    <span key={tag} className="d-notes-tag">
                                      #{tag}
                                    </span>
                                  ))}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                      {range.padBottom > 0 ? (
                        <div
                          className="d-notes-spacer"
                          data-notes-spacer="bottom"
                          aria-hidden="true"
                          style={{ height: range.padBottom }}
                        />
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="d-notes-editorpane" data-notes-pane="editor">
                  {!selectedNote ? (
                    <div className="d-notes-empty" data-notes-empty>
                      <DesktopEmptyState
                        icon={<DesktopIcon name="notes" size={24} />}
                        title={pick(locale, 'Выберите заметку', 'Select a note')}
                        description={
                          liveCount === 0 && filter.kind !== 'trash'
                            ? pick(
                                locale,
                                'Заметок пока нет. Создайте первую — она сохранится автоматически.',
                                'No notes yet. Create your first one — it saves automatically.',
                              )
                            : pick(
                                locale,
                                'Выберите заметку в списке или создайте новую.',
                                'Pick a note from the list or create a new one.',
                              )
                        }
                        action={
                          <button
                            type="button"
                            className="d-btn d-btn-primary"
                            data-notes-empty-new
                            onClick={createNote}
                          >
                            {pick(locale, 'Создать заметку', 'Create note')}
                          </button>
                        }
                      />
                    </div>
                  ) : (
                    <article className="d-notes-editor" data-notes-editor data-note-id={selectedNote.id}>
                      <div className="d-notes-editor-head">
                        <button
                          type="button"
                          className="d-btn d-btn-ghost d-notes-back"
                          data-notes-back
                          onClick={() => selectNote(null)}
                        >
                          ← {pick(locale, 'К списку', 'Back to list')}
                        </button>
                        <div
                          className="d-notes-viewtoggle"
                          role="group"
                          aria-label={pick(locale, 'Режим заметки', 'Note view mode')}
                        >
                          <button
                            type="button"
                            aria-pressed={viewMode === 'edit'}
                            data-notes-view="edit"
                            onClick={() => setViewMode('edit')}
                          >
                            {pick(locale, 'Редактор', 'Editor')}
                          </button>
                          <button
                            type="button"
                            aria-pressed={viewMode === 'preview'}
                            data-notes-view="preview"
                            onClick={() => setViewMode('preview')}
                          >
                            {pick(locale, 'Просмотр', 'Preview')}
                          </button>
                        </div>
                        <div className="d-notes-editor-actions">
                          {selectedDeleted ? (
                            <button
                              type="button"
                              className="d-btn d-btn-primary"
                              data-notes-action="restore"
                              onClick={handleRestore}
                            >
                              {pick(locale, 'Восстановить', 'Restore')}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className={'d-btn d-notes-pin-btn' + (selectedNote.pinned ? ' is-active' : '')}
                                data-notes-action="pin"
                                aria-pressed={selectedNote.pinned}
                                aria-label={
                                  selectedNote.pinned
                                    ? pick(locale, 'Снять закрепление', 'Unpin note')
                                    : pick(locale, 'Закрепить заметку', 'Pin note')
                                }
                                onClick={handleTogglePin}
                              >
                                <PinGlyph />
                                <span>
                                  {selectedNote.pinned
                                    ? pick(locale, 'Закреплена', 'Pinned')
                                    : pick(locale, 'Закрепить', 'Pin')}
                                </span>
                              </button>
                              <button
                                type="button"
                                className={'d-btn d-notes-delete-btn' + (confirmDelete ? ' d-btn-danger' : '')}
                                data-notes-action="delete"
                                onClick={handleDelete}
                              >
                                {confirmDelete
                                  ? pick(locale, 'Подтвердить удаление', 'Confirm delete')
                                  : pick(locale, 'Удалить', 'Delete')}
                              </button>
                              {confirmDelete ? (
                                <button
                                  type="button"
                                  className="d-btn d-btn-ghost"
                                  data-notes-action="delete-cancel"
                                  onClick={() => setConfirmDelete(false)}
                                >
                                  {pick(locale, 'Отмена', 'Cancel')}
                                </button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </div>

                      {selectedDeleted ? (
                        <div className="d-notes-banner" role="status">
                          {pick(
                            locale,
                            'Заметка в корзине. Восстановите её, чтобы редактировать.',
                            'This note is in the trash. Restore it to edit.',
                          )}
                        </div>
                      ) : null}

                      {viewMode === 'preview' ? (
                        <div className="d-notes-preview-pane">
                          <h3 className="d-notes-preview-title">
                            {draft.title.trim() || noteDisplayTitle(selectedNote, locale)}
                          </h3>
                          <div className="d-notes-preview" data-notes-preview>
                            {draft.body.trim() ? (
                              <div dangerouslySetInnerHTML={{ __html: renderMarkdown(escapeHtml(draft.body), 14) }} />
                            ) : (
                              <p className="d-notes-preview-empty">
                                {pick(locale, 'Текст заметки пуст.', 'The note body is empty.')}
                              </p>
                            )}
                          </div>
                          <div className="d-notes-meta">
                            <span>
                              {pick(locale, 'Создана', 'Created')}: {formatNoteDateTime(selectedNote.createdAt, locale)}
                            </span>
                            <span>
                              {pick(locale, 'Изменена', 'Updated')}:{' '}
                              {formatNoteDateTime(selectedNote.updatedAt, locale)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="d-notes-fields">
                          <label className="d-notes-field">
                            <span className="d-notes-label">{pick(locale, 'Заголовок', 'Title')}</span>
                            <input
                              ref={titleInputRef}
                              type="text"
                              className="d-notes-input d-notes-title-input"
                              data-notes-field="title"
                              aria-label={pick(locale, 'Заголовок заметки', 'Note title')}
                              value={draft.title}
                              maxLength={COACH_NOTE_TITLE_MAX}
                              disabled={selectedDeleted}
                              placeholder={pick(locale, 'Без названия', 'Untitled')}
                              onChange={(event) => handleTitleChange(event.target.value)}
                              onBlur={() => flushPendingText()}
                            />
                          </label>
                          <label className="d-notes-field">
                            <span className="d-notes-label">{pick(locale, 'Текст', 'Body')}</span>
                            <textarea
                              className="d-notes-input d-notes-body-input"
                              data-notes-field="body"
                              aria-label={pick(locale, 'Текст заметки', 'Note body')}
                              value={draft.body}
                              maxLength={COACH_NOTE_BODY_MAX}
                              disabled={selectedDeleted}
                              placeholder={pick(
                                locale,
                                'Текст заметки (поддерживается Markdown)',
                                'Note text (Markdown supported)',
                              )}
                              onChange={(event) => handleBodyChange(event.target.value)}
                              onBlur={() => flushPendingText()}
                            />
                          </label>
                          <div className="d-notes-meta-grid">
                            <label className="d-notes-field">
                              <span className="d-notes-label">{pick(locale, 'Папка', 'Folder')}</span>
                              <select
                                className="d-notes-input d-notes-select"
                                data-notes-field="folder"
                                aria-label={pick(locale, 'Папка заметки', 'Note folder')}
                                value={selectedNote.folderId ?? ''}
                                disabled={selectedDeleted}
                                onChange={(event) => handleFolderChange(event.target.value)}
                              >
                                <option value="">{pick(locale, 'Без папки', 'No folder')}</option>
                                {folders
                                  .filter((folder) => !folder.smart)
                                  .map((folder) => (
                                    <option key={folder.id} value={folder.id}>
                                      {folder.name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <label className="d-notes-field">
                              <span className="d-notes-label">{pick(locale, 'Срок', 'Due')}</span>
                              <input
                                type="date"
                                className="d-notes-input d-notes-date"
                                data-notes-field="due"
                                aria-label={pick(locale, 'Срок заметки', 'Note due date')}
                                value={selectedNote.dueAt ?? ''}
                                disabled={selectedDeleted}
                                onChange={(event) => handleDueChange(event.target.value)}
                              />
                            </label>
                            <label className="d-notes-field">
                              <span className="d-notes-label">{pick(locale, 'Теги', 'Tags')}</span>
                              <input
                                type="text"
                                className="d-notes-input d-notes-tags-input"
                                data-notes-field="tags"
                                aria-label={pick(locale, 'Теги через запятую', 'Tags separated by commas')}
                                value={tagsText}
                                disabled={selectedDeleted}
                                placeholder={pick(locale, 'через запятую', 'comma separated')}
                                onChange={(event) => handleTagsChange(event.target.value)}
                                onBlur={() => flushTags()}
                              />
                            </label>
                          </div>
                          <div className="d-notes-meta">
                            <span>
                              {pick(locale, 'Создана', 'Created')}: {formatNoteDateTime(selectedNote.createdAt, locale)}
                            </span>
                            <span>
                              {pick(locale, 'Изменена', 'Updated')}:{' '}
                              {formatNoteDateTime(selectedNote.updatedAt, locale)}
                            </span>
                          </div>
                        </div>
                      )}
                    </article>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </DesktopScreenShell>
  );
};

export default DesktopNotesWorkspace;
