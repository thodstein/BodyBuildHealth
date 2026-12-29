'use strict';

/**
 * deep-links.cjs — протокол `healthengine://` Windows-версии (desktop/main.cjs).
 *
 * Формат: `healthengine://open?target=<цель>&day=<n>&exercise=<имя>&period=<week|month|year|all>`
 * или короткая форма `healthengine://<цель>?...` (host — сама цель). Цели те же,
 * что у виджетов Android (WidgetTarget), поэтому один и тот же обработчик в
 * renderer'е открывает нужный экран. Всё остальное (чужие схемы, пути, учетные
 * данные, неизвестные цели) отклоняется: наружу отдаётся только нормализованный
 * объект запуска.
 *
 * Чистый CommonJS без внешних зависимостей.
 */

const DEEP_LINK_SCHEME = 'healthengine';
const MAX_URL_LENGTH = 2048;
const MAX_EXERCISE_LENGTH = 120;

const ALLOWED_TARGETS = [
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

const ALLOWED_TARGET_SET = new Set(ALLOWED_TARGETS);

const PERIOD_ALIASES = new Map([
  ['week', 'week'],
  ['7d', 'week'],
  ['month', 'month'],
  ['30d', 'month'],
  ['year', 'year'],
  ['all', 'all'],
  ['90d', 'all'],
]);

function isAllowedTarget(value) {
  return typeof value === 'string' && ALLOWED_TARGET_SET.has(value);
}

/** Находит первое `healthengine://...` в argv (cold start или second-instance). */
function parseDeepLinkArg(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    if (typeof arg !== 'string') continue;
    const trimmed = arg.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_URL_LENGTH) continue;
    if (trimmed.toLowerCase().startsWith(`${DEEP_LINK_SCHEME}://`)) return trimmed;
  }
  return null;
}

/**
 * Разбирает URL протокола в объект запуска (формат WidgetLaunch renderer'а):
 * `{ target, dayIndex, exercise, summaryPeriod }`. null — не наш URL или
 * неизвестная цель/битый формат.
 */
function parseDeepLinkUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_URL_LENGTH) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${DEEP_LINK_SCHEME}:`) return null;
  if (parsed.username || parsed.password || parsed.port) return null;

  const host = (parsed.hostname || '').toLowerCase();
  const pathName = (parsed.pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
  const rawTarget = parsed.searchParams.get('target');
  let target = '';
  if (rawTarget !== null) {
    target = rawTarget.trim().toLowerCase();
  } else if (host === 'open' || host === '') {
    target = pathName || 'home';
  } else if (isAllowedTarget(host) && (!pathName || pathName === 'open')) {
    target = host;
  } else if (isAllowedTarget(pathName) && (host === 'open' || host === '')) {
    target = pathName;
  }
  if (!isAllowedTarget(target)) return null;

  const rawDay = parsed.searchParams.get('day');
  let dayIndex = -1;
  if (rawDay !== null && /^\d{1,3}$/.test(rawDay.trim())) {
    const n = Number(rawDay.trim());
    if (Number.isSafeInteger(n) && n >= 0 && n <= 366) dayIndex = n;
  }

  const rawExercise = parsed.searchParams.get('exercise');
  const exercise = typeof rawExercise === 'string' ? rawExercise.trim().slice(0, MAX_EXERCISE_LENGTH) : '';

  const rawPeriod = parsed.searchParams.get('period');
  const summaryPeriod = rawPeriod ? PERIOD_ALIASES.get(rawPeriod.trim().toLowerCase()) || '' : '';

  return { target, dayIndex, exercise, summaryPeriod };
}

module.exports = {
  DEEP_LINK_SCHEME,
  ALLOWED_TARGETS,
  MAX_URL_LENGTH,
  MAX_EXERCISE_LENGTH,
  isAllowedTarget,
  parseDeepLinkArg,
  parseDeepLinkUrl,
};
