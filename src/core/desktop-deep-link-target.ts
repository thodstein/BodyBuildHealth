/**
 * desktop-deep-link-target.ts — безопасный разбор и дедупликация запусков
 * `healthengine://` в Windows-версии.
 *
 * Main-процесс уже нормализует URL (`desktop/deep-links.cjs`), но renderer
 * обязан сам проверить цель по белому списку виджетов Android: мост может
 * вернуть что угодно (старая сборка/битый IPC), а неизвестная цель не должна
 * уводить приложение в случайный экран.
 *
 * На холодном старте main отправляет событие `he:deep-link` на did-finish-load
 * и одновременно держит pending-запуск для `consumeDeepLink` — рендерер может
 * получить один и тот же запуск дважды. Дедупликатор гасит такой дубль по
 * ключу target+dayIndex+exercise+summaryPeriod в пределах короткого окна.
 */
import type { DesktopDeepLink } from './desktop-bridge';
import type { WidgetTarget } from './widget-bridge';

export type DesktopSummaryPeriod = 'week' | 'month' | 'year' | 'all' | '';

/** Запуск, который применяет App (общий формат виджетов APK и deep-link Windows). */
export interface WidgetLaunchInput {
  target: WidgetTarget;
  /** 0-based день плана; −1 — не передан. */
  dayIndex: number;
  /** Упражнение строки виджета; пусто — не передано. */
  exercise: string;
  /** Период «Итогов» дневника; пусто — не передан. */
  summaryPeriod: DesktopSummaryPeriod;
}

/** Белый список целей — тот же, что у виджетов Android (WidgetTarget). */
export const DESKTOP_DEEP_LINK_TARGETS: readonly WidgetTarget[] = [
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
];

const ALLOWED_TARGETS = new Set<string>(DESKTOP_DEEP_LINK_TARGETS);

export function isAllowedWidgetTarget(value: unknown): value is WidgetTarget {
  return typeof value === 'string' && ALLOWED_TARGETS.has(value);
}

/**
 * `DesktopDeepLink` → `WidgetLaunchInput`. Неизвестная/пустая цель или не
 * объект → null (событие игнорируется). `dayIndex`/`exercise`/`summaryPeriod`
 * приходят уже нормализованными из bridge; здесь защитная доводка до тех же
 * границ, чтобы старый/битый IPC не протащил мусор.
 */
export function normalizeDesktopDeepLink(raw: unknown): WidgetLaunchInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Partial<Record<keyof DesktopDeepLink, unknown>>;
  if (!isAllowedWidgetTarget(source.target)) return null;
  const rawDay = Number(source.dayIndex);
  const dayIndex = Number.isFinite(rawDay) && rawDay >= 0 ? Math.min(366, Math.round(rawDay)) : -1;
  const exercise = typeof source.exercise === 'string' ? source.exercise.trim().slice(0, 120) : '';
  const period = source.summaryPeriod;
  const summaryPeriod: DesktopSummaryPeriod =
    period === 'week' || period === 'month' || period === 'year' || period === 'all' ? period : '';
  return { target: source.target, dayIndex, exercise, summaryPeriod };
}

/** Окно, в котором одинаковый запуск считается дублем (event + consume). */
export const DESKTOP_DEEP_LINK_DEDUPE_MS = 1500;

export function desktopDeepLinkKey(launch: WidgetLaunchInput): string {
  return `${launch.target}|${launch.dayIndex}|${launch.exercise}|${launch.summaryPeriod}`;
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
