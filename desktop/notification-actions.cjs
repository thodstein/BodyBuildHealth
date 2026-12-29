'use strict';

/**
 * notification-actions.cjs — действия в тостах Windows (desktop/main.cjs).
 *
 * Чистые CommonJS-хелперы без внешних зависимостей: сборка toast XML с
 * кнопками «Отложить 10 мин» / «Открыть», разбор arguments активации и
 * резолв ActivationArguments (`click`/`action`/`reply`) в действие и id
 * напоминания. Основной процесс сам показывает тост и применяет действие
 * (перенос напоминания на SNOOZE_MINUTES вперёд или фокус окна).
 *
 * В XML-атрибутах `&` экранируется как `&amp;` (иначе XML невалиден и
 * Windows не покажет тост); после XML-декодирования Windows/Electron отдаёт
 * строку вида `action=snooze&id=42`. parseToastArguments терпим и к
 * `&`/`;`, и к `&amp;`.
 */

const SNOOZE_MINUTES = 10;
const ACTION_SNOOZE = 'snooze';
const ACTION_OPEN = 'open';

const ACTION_INDEX = Object.freeze({
  0: ACTION_SNOOZE,
  1: ACTION_OPEN,
});

const LAUNCH_URL = 'healthengine://open?target=notes';
const MAX_TITLE = 200;
const MAX_BODY = 1000;

const ACTION_LABELS = Object.freeze({
  ru: Object.freeze({ snooze: 'Отложить 10 мин', open: 'Открыть' }),
  en: Object.freeze({ snooze: 'Snooze 10 min', open: 'Open' }),
});

/** Управляющие символы, недопустимые в XML 1.0 (кроме \t и \n). */
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B-\u001F\u007F]/g;

function normalizeReminderId(value) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
  return value === 0 ? 0 : value;
}

/** Экранирует `& < > " '` и вырезает управляющие символы (кроме \t и \n). */
function escapeXml(value, maxLength) {
  let text = value === null || value === undefined ? '' : String(value);
  text = text.replace(CONTROL_CHARS_RE, '');
  if (typeof maxLength === 'number' && Number.isFinite(maxLength) && maxLength > 0) {
    text = text.slice(0, Math.floor(maxLength));
  }
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Собирает toast XML с двумя кнопками. reminderId — целое >= 0 (иначе throws).
 * Иконка добавляется только для локального `file:///` URL (http/относительные
 * игнорируются).
 */
function buildReminderToastXml(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const reminderId = normalizeReminderId(opts.reminderId);
  if (reminderId === null) {
    throw new RangeError('reminderId must be a non-negative integer');
  }
  const labels = opts.en === true ? ACTION_LABELS.en : ACTION_LABELS.ru;
  const title = escapeXml(opts.title);
  const body = escapeXml(opts.body);
  const iconUrl = typeof opts.iconFileUrl === 'string' ? opts.iconFileUrl : '';
  const icon = iconUrl.startsWith('file:///')
    ? `<image placement="appLogoOverride" hint-crop="circle" src="${escapeXml(iconUrl)}"/>`
    : '';
  const snoozeArgs = `action=${ACTION_SNOOZE}&amp;id=${reminderId}`;
  const openArgs = `action=${ACTION_OPEN}&amp;id=${reminderId}`;
  return (
    `<toast launch="${LAUNCH_URL}">` +
    `<visual><binding template="ToastGeneric">` +
    `<text>${title}</text><text>${body}</text>${icon}` +
    `</binding></visual>` +
    `<actions>` +
    `<action content="${escapeXml(labels.snooze)}" arguments="${snoozeArgs}" />` +
    `<action content="${escapeXml(labels.open)}" arguments="${openArgs}" />` +
    `</actions></toast>`
  );
}

function safeDecodeValue(rawValue) {
  let text = String(rawValue).trim();
  if (text.length >= 2) {
    const first = text[0];
    const last = text[text.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      text = text.slice(1, -1).trim();
    }
  }
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text;
  }
}

function emptyParsedArgs() {
  return { action: '', id: null, title: '', body: '' };
}

/**
 * Терпимо разбирает arguments тоста: `action=snooze&id=42`, `action=open;id=42`,
 * URL-encoded значения, XML-экранированный `&amp;`. Никогда не бросает.
 */
function parseToastArguments(raw) {
  const result = emptyParsedArgs();
  if (typeof raw !== 'string') return result;
  try {
    const text = raw.replace(/&amp;/gi, '&');
    if (!text.trim()) return result;
    for (const part of text.split(/[&;]/)) {
      const segment = part.trim();
      if (!segment) continue;
      const eq = segment.indexOf('=');
      if (eq <= 0) continue;
      const key = segment.slice(0, eq).trim().toLowerCase();
      const value = safeDecodeValue(segment.slice(eq + 1));
      if (key === 'action') {
        const action = value.toLowerCase();
        result.action = action === ACTION_SNOOZE || action === ACTION_OPEN ? action : '';
      } else if (key === 'id') {
        result.id = /^\d+$/.test(value) ? normalizeReminderId(Number(value)) : null;
      } else if (key === 'title') {
        result.title = value.slice(0, MAX_TITLE);
      } else if (key === 'body') {
        result.body = value.slice(0, MAX_BODY);
      }
    }
    return result;
  } catch {
    return emptyParsedArgs();
  }
}

/** Индекс кнопки тоста → действие (0 — snooze, 1 — open, иначе ''). */
function actionFromIndex(index) {
  if (index === 0) return ACTION_SNOOZE;
  if (index === 1) return ACTION_OPEN;
  return '';
}

function emptyActivation() {
  return { action: '', id: null };
}

/**
 * Резолвит активацию тоста в `{ action, id }`.
 * Вход: `{ details, defaultReminderId }`, где details — ActivationArguments
 * (`{ type, arguments, actionIndex }`) или `{ index }`; допускается и прямой
 * details-объект. Аргументы с action+id приоритетнее; не-action типы
 * (`click`, `reply`, …) без валидных аргументов игнорируются; для `action`
 * (или без type) — fallback на actionFromIndex(actionIndex/index) + default id.
 */
function resolveToastActivation(input) {
  try {
    const src = input && typeof input === 'object' ? input : {};
    const hasDetails = 'details' in src;
    const directDetails =
      'type' in src || 'arguments' in src || 'argument' in src || 'actionIndex' in src || 'index' in src;
    const wrapperMode = hasDetails || (!directDetails && 'defaultReminderId' in src);
    const detailsRaw = hasDetails ? src.details : directDetails ? src : wrapperMode ? src.details : src;
    const details = detailsRaw && typeof detailsRaw === 'object' ? detailsRaw : {};
    const defaultReminderId = normalizeReminderId(src.defaultReminderId);
    const type = typeof details.type === 'string' ? details.type.trim().toLowerCase() : '';
    const rawArgs =
      typeof details.arguments === 'string'
        ? details.arguments
        : typeof details.argument === 'string'
          ? details.argument
          : '';
    const parsed = parseToastArguments(rawArgs);
    if (parsed.action && parsed.id !== null) {
      return { action: parsed.action, id: parsed.id };
    }
    if (type && type !== 'action') return emptyActivation();
    const rawIndex = details.actionIndex !== undefined ? details.actionIndex : details.index;
    const action = parsed.action || actionFromIndex(rawIndex);
    if (!action) return emptyActivation();
    return { action, id: defaultReminderId };
  } catch {
    return emptyActivation();
  }
}

module.exports = {
  SNOOZE_MINUTES,
  ACTION_SNOOZE,
  ACTION_OPEN,
  ACTION_INDEX,
  escapeXml,
  buildReminderToastXml,
  parseToastArguments,
  actionFromIndex,
  resolveToastActivation,
};
