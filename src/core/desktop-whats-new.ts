/**
 * desktop-whats-new.ts — одноразовая панель «Что нового» после обновления
 * Windows-версии (план Bioforge Atlas 3.0 §6.9, W5-28).
 *
 * `he_desktop_whats_new_seen_v1` хранит версию, для которой панель уже
 * показана. Список изменений — статический, только факты выпущенных фич
 * 3.0/3.1 (без обещаний и без выдуманных чисел).
 */

export const WHATS_NEW_STORAGE_KEY = 'he_desktop_whats_new_seen_v1';
export const WHATS_NEW_VERSION = '3.1';

export interface WhatsNewItem {
  id: string;
  textRu: string;
  textEn: string;
}

export const WHATS_NEW_ITEMS: readonly WhatsNewItem[] = [
  {
    id: 'ambient-domain',
    textRu:
      'Фон рабочего пространства следует за разделом: доменные акценты, атлас и три типографических регистра Bioforge.',
    textEn:
      'The workspace background now follows the section: domain accents, atlas art and three Bioforge typographic registers.',
  },
  {
    id: 'kit',
    textRu:
      'Единый набор компонентов (PageHeader, KPI, DataTable, Inspector, состояния) применяется на экранах и хабах.',
    textEn:
      'A unified component kit (PageHeader, KPI, DataTable, Inspector, states) is applied across screens and hubs.',
  },
  {
    id: 'command-center',
    textRu:
      'Command Center: режимы > @ # / ?, превью результата и действия Enter, Ctrl+Enter и Alt+Enter, поиск по данным по Ctrl+L.',
    textEn:
      'Command Center: > @ # / ? modes, result preview and Enter, Ctrl+Enter, Alt+Enter actions, data search on Ctrl+L.',
  },
  {
    id: 'quick-capture',
    textRu:
      'Quick Capture (Ctrl+Shift+N): вес, давление, сон, вода, приём пищи, заметка и напоминание одной строкой — с отменой.',
    textEn:
      'Quick Capture (Ctrl+Shift+N): weight, blood pressure, sleep, water, meal, note and reminder in one line — with undo.',
  },
  {
    id: 'workspaces',
    textRu: 'Рабочие пространства: сохраняйте раскладку вкладок и сплита и открывайте её из сайдбара и палитры.',
    textEn: 'Workspaces: save your tab and split layout and reopen it from the sidebar or the palette.',
  },
  {
    id: 'view-prefs',
    textRu: 'Масштаб интерфейса 100–150%, системная тема, превью вкладок и лента вкладок с прокруткой.',
    textEn: 'UI zoom 100–150%, system theme, tab previews and a scrollable tab rail.',
  },
  {
    id: 'windows',
    textRu:
      'Windows-интеграции: кнопки панели задач, Jump List, быстрый ввод из трея и переходы по ссылкам healthengine://.',
    textEn: 'Windows integrations: taskbar buttons, Jump List, quick capture from the tray and healthengine:// links.',
  },
];

export type WhatsNewStorage = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(storage?: WhatsNewStorage | null): WhatsNewStorage | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function normalizeVersion(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Прочитанная версия, для которой «Что нового» уже показано, либо null. */
export function loadWhatsNewSeen(storage?: WhatsNewStorage | null): string | null {
  const store = safeStorage(storage);
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(WHATS_NEW_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  // Основной формат — голая строка версии; JSON-строка/объект читаются для устойчивости.
  if (trimmed.startsWith('"') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (typeof parsed === 'string') return normalizeVersion(parsed) || null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const version = normalizeVersion((parsed as { version?: unknown }).version);
        return version || null;
      }
    } catch {
      return trimmed;
    }
  }
  return trimmed || null;
}

/** Показывать ли «Что нового»: да, если текущая версия ещё не отмечена просмотренной. */
export function shouldShowWhatsNew(seen: string | null | undefined, current: string = WHATS_NEW_VERSION): boolean {
  const target = normalizeVersion(current) || WHATS_NEW_VERSION;
  const seenVersion = normalizeVersion(seen);
  return seenVersion !== target;
}

/** Отмечает версию просмотренной; возвращает сохранённую версию. */
export function markWhatsNewSeen(storage?: WhatsNewStorage | null, version: string = WHATS_NEW_VERSION): string {
  const target = normalizeVersion(version) || WHATS_NEW_VERSION;
  const store = safeStorage(storage);
  if (store) {
    try {
      store.setItem(WHATS_NEW_STORAGE_KEY, target);
    } catch {
      /* приватный режим/квота: панель покажется ещё раз при следующем запуске */
    }
  }
  return target;
}
