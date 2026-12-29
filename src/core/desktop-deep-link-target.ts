/**
 * desktop-deep-link-target.ts — безопасный разбор и дедупликация запусков
 * `healthengine://` в Windows-версии.
 *
 * Main-процесс уже нормализует URL (`desktop/deep-links.cjs`), но renderer
 * обязан сам проверить цель по белому списку виджетов Android (плюс desktop-
 * цели `settings`/`reminder`): мост может вернуть что угодно (старая сборка/
 * битый IPC), а неизвестная цель не должна уводить приложение в случайный экран.
 *
 * На холодном старте main отправляет событие `he:deep-link` на did-finish-load
 * и одновременно держит pending-запуск для `consumeDeepLink` — рендерер может
 * получить один и тот же запуск дважды. Дедупликатор гасит такой дубль по
 * ключу target+dayIndex+exercise+summaryPeriod+reminderId в пределах короткого окна.
 */
import type { DesktopDeepLink } from './desktop-bridge';
import type { WidgetTarget } from './widget-bridge';

export type DesktopSummaryPeriod = 'week' | 'month' | 'year' | 'all' | '';

/** Цели desktop deep-link: виджеты Android (WidgetTarget) + Windows-цели. */
export type DesktopDeepLinkTarget = WidgetTarget | 'settings' | 'reminder' | 'labs';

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
}

/** Нормализованный запуск Windows deep-link: reminderId всегда число или null. */
export interface DesktopDeepLinkLaunch extends WidgetLaunchInput {
  reminderId: number | null;
}

/** Максимальный id напоминания (как в desktop/deep-links.cjs: ≤ 1e9, до 10 цифр). */
export const MAX_DESKTOP_REMINDER_ID = 1_000_000_000;

/** Белый список целей — виджеты Android (WidgetTarget) + desktop-цели `settings`/`reminder`. */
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
];

const ALLOWED_TARGETS = new Set<string>(DESKTOP_DEEP_LINK_TARGETS);

export function isAllowedWidgetTarget(value: unknown): value is DesktopDeepLinkTarget {
  return typeof value === 'string' && ALLOWED_TARGETS.has(value);
}

/** id напоминания из bridge: целое 0…1e9 (число или строка до 10 цифр); иначе null. */
function normalizeReminderId(value: unknown): number | null {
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
 * `DesktopDeepLink` → `DesktopDeepLinkLaunch`. Неизвестная/пустая цель или не
 * объект → null (событие игнорируется). `dayIndex`/`exercise`/`summaryPeriod`
 * приходят уже нормализованными из bridge; здесь защитная доводка до тех же
 * границ, чтобы старый/битый IPC не протащил мусор. `reminderId` — число или
 * null (битый/отсутствующий id не ломает запуск).
 */
export function normalizeDesktopDeepLink(raw: unknown): DesktopDeepLinkLaunch | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Partial<Record<keyof DesktopDeepLink, unknown>> & { reminderId?: unknown };
  const target = source.target;
  if (!isAllowedWidgetTarget(target)) return null;
  const rawDay = Number(source.dayIndex);
  const dayIndex = Number.isFinite(rawDay) && rawDay >= 0 ? Math.min(366, Math.round(rawDay)) : -1;
  const exercise = typeof source.exercise === 'string' ? source.exercise.trim().slice(0, 120) : '';
  const period = source.summaryPeriod;
  const summaryPeriod: DesktopSummaryPeriod =
    period === 'week' || period === 'month' || period === 'year' || period === 'all' ? period : '';
  return { target, dayIndex, exercise, summaryPeriod, reminderId: normalizeReminderId(source.reminderId) };
}

/** Окно, в котором одинаковый запуск считается дублем (event + consume). */
export const DESKTOP_DEEP_LINK_DEDUPE_MS = 1500;

export function desktopDeepLinkKey(launch: WidgetLaunchInput): string {
  const reminderId =
    typeof launch.reminderId === 'number' && Number.isInteger(launch.reminderId) && launch.reminderId >= 0
      ? launch.reminderId
      : '';
  return `${launch.target}|${launch.dayIndex}|${launch.exercise}|${launch.summaryPeriod}|${reminderId}`;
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
