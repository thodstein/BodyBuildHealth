/**
 * desktop-deep-link-target.ts — безопасный разбор и дедупликация запусков
 * `healthengine://` в Windows-версии.
 *
 * Main-процесс уже нормализует URL (`desktop/deep-links.cjs`), но renderer
 * обязан сам проверить цель по белому списку виджетов Android (плюс desktop-
 * цели `settings`/`reminder` и цели Deep links 3.0 — все хабы/экраны,
 * `workspace`, `note`, `quick`): мост может вернуть что угодно (старая сборка/
 * битый IPC), а неизвестная цель не должна уводить приложение в случайный экран.
 *
 * На холодном старте main отправляет событие `he:deep-link` на did-finish-load
 * и одновременно держит pending-запуск для `consumeDeepLink` — рендерер может
 * получить один и тот же запуск дважды. Дедупликатор гасит такой дубль по
 * ключу target+dayIndex+exercise+summaryPeriod+reminderId+noteId+workspaceId+
 * quickText в пределах короткого окна.
 */
import type { DesktopDeepLink } from './desktop-bridge';
import type { WidgetTarget } from './widget-bridge';

export type DesktopSummaryPeriod = 'week' | 'month' | 'year' | 'all' | '';

/**
 * Цели desktop deep-link: виджеты Android (WidgetTarget) + Windows-цели
 * (`settings`, `reminder`, `labs`) + Deep links 3.0 (хабы/экраны, `workspace`,
 * `note`, `quick`).
 */
export type DesktopDeepLinkTarget =
  | WidgetTarget
  | 'settings'
  | 'reminder'
  | 'labs'
  | 'risks'
  | 'pharma'
  | 'profile'
  | 'journal'
  | 'coach'
  | 'articles'
  | 'marketplace'
  | 'health'
  | 'start'
  | 'workspace'
  | 'note'
  | 'quick';

/**
 * Id заметки: строковые id коучинговых заметок (`n_<stamp>_<n>`) или числовой
 * id ≤ 1e9 (совместимость с `id=<N>`). null — не передан/битый.
 */
export type DesktopNoteId = string | number;

/** Запуск, который применяет App (общий формат виджетов APK и deep-link Windows). */
export interface WidgetLaunchInput {
  target: DesktopDeepLinkTarget;
  /** 0-based день плана; −1 — не передан. */
  dayIndex: number;
  /** Упражнение строки виджета; пусто — не передано. */
  exercise: string;
  /** Период «Итогов» дневника; пусто — не передан. */
  summaryPeriod: DesktopSummaryPeriod;
  /** id напоминания из `healthengine://reminder?id=<n>`; null — не передан/битый. */
  reminderId?: number | null;
  /** id заметки из `healthengine://note?id=<id>`; null — не передан/битый. */
  noteId?: DesktopNoteId | null;
  /** Текст Quick Capture из `healthengine://quick?text=<строка>`; пусто — нет. */
  quickText?: string;
  /** id сохранённого рабочего пространства из `healthengine://workspace?id=<id>`. */
  workspaceId?: string | null;
}

/**
 * Нормализованный запуск Windows deep-link: reminderId всегда число или null,
 * noteId/workspaceId — значение или null, quickText — строка (возможно пустая).
 */
export interface DesktopDeepLinkLaunch extends WidgetLaunchInput {
  reminderId: number | null;
  noteId: DesktopNoteId | null;
  quickText: string;
  workspaceId: string | null;
}

/** Максимальный id напоминания/числовой id заметки (как в desktop/deep-links.cjs: ≤ 1e9, до 10 цифр). */
export const MAX_DESKTOP_REMINDER_ID = 1_000_000_000;
/** Максимальная длина строкового id заметки (как в desktop/deep-links.cjs). */
export const MAX_DESKTOP_NOTE_ID_LENGTH = 80;
/** Максимальная длина id рабочего пространства (как в desktop/deep-links.cjs). */
export const MAX_DESKTOP_WORKSPACE_ID_LENGTH = 64;
/** Максимальная длина текста Quick Capture (как в desktop/deep-links.cjs). */
export const MAX_DESKTOP_QUICK_TEXT_LENGTH = 500;

/** Белый список целей — виджеты Android (WidgetTarget) + desktop-цели + Deep links 3.0. */
export const DESKTOP_DEEP_LINK_TARGETS: readonly DesktopDeepLinkTarget[] = [
  'training',
  'training_run',
  'training_quick',
  'training_summary',
  'training_exercise',
  'nutrition',
  'nutrition_add',
  'nutrition_scan',
  'nutrition_photo',
  'nutrition_card_import',
  'support',
  'calendar',
  'notes',
  'home',
  'labs',
  'settings',
  'reminder',
  'risks',
  'pharma',
  'profile',
  'journal',
  'coach',
  'articles',
  'marketplace',
  'health',
  'start',
  'workspace',
  'note',
  'quick',
];

const ALLOWED_TARGETS = new Set<string>(DESKTOP_DEEP_LINK_TARGETS);

export function isAllowedWidgetTarget(value: unknown): value is DesktopDeepLinkTarget {
  return typeof value === 'string' && ALLOWED_TARGETS.has(value);
}

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g;

/** id напоминания из bridge: целое 0…1e9 (число или строка до 10 цифр); иначе null. */
export function normalizeDesktopReminderId(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value <= MAX_DESKTOP_REMINDER_ID ? value : null;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (!/^\d{1,10}$/.test(text)) return null;
    const n = Number(text);
    return Number.isSafeInteger(n) && n >= 0 && n <= MAX_DESKTOP_REMINDER_ID ? n : null;
  }
  return null;
}

/**
 * id заметки из bridge/IPC: число 0…1e9 → число; строка из цифр ≤ 1e9 → число;
 * прочая безопасная строка без управляющих символов (≤ 80) → строка; иначе null.
 */
export function normalizeDesktopNoteId(value: unknown): DesktopNoteId | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value <= MAX_DESKTOP_REMINDER_ID ? value : null;
  }
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(CONTROL_CHARS_RE, ' ').trim();
  if (!cleaned) return null;
  if (/^\d+$/.test(cleaned)) {
    if (!/^\d{1,10}$/.test(cleaned)) return null;
    const n = Number(cleaned);
    return Number.isSafeInteger(n) && n >= 0 && n <= MAX_DESKTOP_REMINDER_ID ? n : null;
  }
  const safe = cleaned.slice(0, MAX_DESKTOP_NOTE_ID_LENGTH).trim();
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(safe) ? safe : null;
}

/** Текст Quick Capture: без управляющих символов, одиночные пробелы, ≤ 500 символов. */
export function sanitizeDesktopQuickText(value: unknown): string {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, MAX_DESKTOP_QUICK_TEXT_LENGTH).trim();
}

/** id сохранённого рабочего пространства: буквы/цифры/._:-, ≤ 64; иначе null. */
export function normalizeDesktopWorkspaceId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(CONTROL_CHARS_RE, ' ').trim().slice(0, MAX_DESKTOP_WORKSPACE_ID_LENGTH).trim();
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(cleaned) ? cleaned : null;
}

/**
 * `DesktopDeepLink` → `DesktopDeepLinkLaunch`. Неизвестная/пустая цель или не
 * объект → null (событие игнорируется). `dayIndex`/`exercise`/`summaryPeriod`
 * приходят уже нормализованными из bridge; здесь защитная доводка до тех же
 * границ, чтобы старый/битый IPC не протащил мусор. `reminderId`, `noteId` —
 * число/строка или null (битый/отсутствующий id не ломает запуск); `quickText`
 * всегда строка, `workspaceId` — строка или null.
 */
export function normalizeDesktopDeepLink(raw: unknown): DesktopDeepLinkLaunch | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Partial<Record<keyof DesktopDeepLink, unknown>> & {
    reminderId?: unknown;
    noteId?: unknown;
    quickText?: unknown;
    workspaceId?: unknown;
  };
  const target = source.target;
  if (!isAllowedWidgetTarget(target)) return null;
  const rawDay = Number(source.dayIndex);
  const dayIndex = Number.isFinite(rawDay) && rawDay >= 0 ? Math.min(366, Math.round(rawDay)) : -1;
  const exercise = typeof source.exercise === 'string' ? source.exercise.trim().slice(0, 120) : '';
  const period = source.summaryPeriod;
  const summaryPeriod: DesktopSummaryPeriod =
    period === 'week' || period === 'month' || period === 'year' || period === 'all' ? period : '';
  return {
    target,
    dayIndex,
    exercise,
    summaryPeriod,
    reminderId: normalizeDesktopReminderId(source.reminderId),
    noteId: normalizeDesktopNoteId(source.noteId),
    quickText: sanitizeDesktopQuickText(source.quickText),
    workspaceId: normalizeDesktopWorkspaceId(source.workspaceId),
  };
}

/** Окно, в котором одинаковый запуск считается дублем (event + consume). */
export const DESKTOP_DEEP_LINK_DEDUPE_MS = 1500;

export function desktopDeepLinkKey(launch: WidgetLaunchInput): string {
  const reminderId =
    typeof launch.reminderId === 'number' && Number.isInteger(launch.reminderId) && launch.reminderId >= 0
      ? launch.reminderId
      : '';
  const noteId = typeof launch.noteId === 'string' || typeof launch.noteId === 'number' ? String(launch.noteId) : '';
  const workspaceId = typeof launch.workspaceId === 'string' ? launch.workspaceId : '';
  const quickText = typeof launch.quickText === 'string' ? launch.quickText : '';
  return `${launch.target}|${launch.dayIndex}|${launch.exercise}|${launch.summaryPeriod}|${reminderId}|${noteId}|${workspaceId}|${quickText}`;
}

/**
 * Создать дедупликатор запусков. Возвращает функцию `(launch, now?) => boolean`:
 * true — запуск новый и его нужно применить, false — это дубль в пределах окна.
 * После окна тот же ключ снова применяется (человек реально повторил ссылку).
 */
export function createDesktopDeepLinkDeduper(
  windowMs: number = DESKTOP_DEEP_LINK_DEDUPE_MS,
): (launch: WidgetLaunchInput, now?: number) => boolean {
  const window = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : DESKTOP_DEEP_LINK_DEDUPE_MS;
  let lastKey = '';
  let lastAt = 0;
  let hasLast = false;
  return (launch: WidgetLaunchInput, now: number = Date.now()): boolean => {
    const key = desktopDeepLinkKey(launch);
    const elapsed = now - lastAt;
    if (hasLast && key === lastKey && elapsed >= 0 && elapsed < window) return false;
    lastKey = key;
    lastAt = now;
    hasLast = true;
    return true;
  };
}
