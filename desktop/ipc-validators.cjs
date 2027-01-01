'use strict';

/**
 * ipc-validators.cjs — чистые валидаторы аргументов IPC и безопасности
 * Windows-версии Health Engine (desktop/main.cjs).
 *
 * Модуль намеренно не зависит от Electron: все функции детерминированы,
 * не бросают наружу исключений на «грязных» входах и покрываются
 * юнит-тестами в desktop/__tests__ (D-04/D-15/D-16/D-18).
 */

const crypto = require('node:crypto');
const nodePath = require('node:path');

const DEFAULT_APP_SCHEME = 'app';
const DEFAULT_APP_HOST = 'healthengine.local';
const MAX_SAFE_FILE_NAME = 160;

/**
 * Фактические хосты renderer'а для connect-src (D-16):
 *  • Supabase (облако, REST/Realtime) — wildcard поддомена проекта;
 *  • Vercel — food-vision и update-asset; GitHub API/ungh/зеркала — обновления;
 *  • OpenFoodFacts — штрихкоды/поиск продуктов;
 *  • NCBI (PubMed E-utilities, PubChem) и FDA — исследования/справочники;
 *  • CDN OCR/MediaPipe и Google Storage (модели) — офлайн-фолбэки;
 *  • OpenAI — дефолтный endpoint AI-коуча (пользовательский ключ).
 */
const RENDERER_CONNECT_HOSTS = Object.freeze([
  "'self'",
  'app:',
  'data:',
  'blob:',
  'https://*.supabase.co',
  'wss://*.supabase.co',
  'https://api.github.com',
  'https://body-build-health.vercel.app',
  'https://ungh.cc',
  'https://gh-proxy.com',
  'https://ghfast.top',
  'https://world.openfoodfacts.org',
  'https://ru.openfoodfacts.org',
  'https://search.openfoodfacts.org',
  'https://eutils.ncbi.nlm.nih.gov',
  'https://pubchem.ncbi.nlm.nih.gov',
  'https://api.fda.gov',
  'https://cdn.jsdelivr.net',
  'https://cdnjs.cloudflare.com',
  'https://storage.googleapis.com',
  'https://api.openai.com',
]);

// CSP для не-HTML ассетов (JS/CSS/JSON): действует только при прямой
// навигации/открытии документа — как defense-in-depth, подгрузку модулей не
// ограничивает. Для HTML-документа собирается полная политика с hash'ами.
const STATIC_ASSET_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** Точная проверка origin приложения (не путать с app://healthengine.local.evil). */
function isAppOriginUrl(raw, options = {}) {
  try {
    const scheme = typeof options.scheme === 'string' && options.scheme ? options.scheme : DEFAULT_APP_SCHEME;
    const host = typeof options.host === 'string' && options.host ? options.host : DEFAULT_APP_HOST;
    const url = new URL(String(raw || ''));
    return url.protocol === `${scheme}:` && url.host === host;
  } catch {
    return false;
  }
}

/**
 * Проверяет, что IPC-событие пришло из окна приложения (точный origin
 * app://healthengine.local). senderFrame.url — приоритетно (корректно для
 * subframes), иначе sender.getURL(). Уничтоженный sender → false.
 */
function isTrustedIpcSenderEvent(event, isAppOrigin = isAppOriginUrl) {
  try {
    const sender = event && event.sender;
    if (!sender || (typeof sender.isDestroyed === 'function' && sender.isDestroyed())) return false;
    let url = '';
    try {
      if (event.senderFrame && typeof event.senderFrame.url === 'string') url = event.senderFrame.url;
    } catch {
      /* frame мог быть уже уничтожен */
    }
    if (!url && typeof sender.getURL === 'function') url = sender.getURL();
    return typeof isAppOrigin === 'function' ? isAppOrigin(url) === true : isAppOriginUrl(url);
  } catch {
    return false;
  }
}

/**
 * Общий wrapper доверенных IPC-каналов (D-15). Возвращает `{ handle, on }`:
 *  • handle(channel, listener, denyValue?) — регистрирует ipcMain.handle;
 *    недоверенный sender получает denyValue (по умолчанию `{ ok:false, error:'forbidden' }`);
 *  • on(channel, listener) — регистрирует ipcMain.on и молча отбрасывает
 *    события недоверенных sender'ов.
 * Электронный ipcMain инжектируется, поэтому логика тестируется без Electron.
 */
function createIpcGate(options = {}) {
  const ipc = options.ipcMain;
  if (!ipc || typeof ipc.handle !== 'function' || typeof ipc.on !== 'function') {
    throw new TypeError('createIpcGate: требуется ipcMain с handle/on');
  }
  const isTrusted = typeof options.isTrusted === 'function' ? options.isTrusted : () => false;
  const defaultDeny = Object.prototype.hasOwnProperty.call(options, 'defaultDeny')
    ? options.defaultDeny
    : { ok: false, error: 'forbidden' };

  function isAllowed(event) {
    try {
      return isTrusted(event) === true;
    } catch {
      return false;
    }
  }

  function handle(channel, listener, denyValue) {
    if (typeof channel !== 'string' || !channel) throw new TypeError('createIpcGate: пустой IPC-канал');
    if (typeof listener !== 'function') throw new TypeError('createIpcGate: обработчик не функция');
    const deny = arguments.length >= 3 ? denyValue : defaultDeny;
    ipc.handle(channel, (event, ...args) => {
      if (!isAllowed(event)) return typeof deny === 'function' ? deny(event) : deny;
      return listener(event, ...args);
    });
  }

  function on(channel, listener) {
    if (typeof channel !== 'string' || !channel) throw new TypeError('createIpcGate: пустой IPC-канал');
    if (typeof listener !== 'function') throw new TypeError('createIpcGate: обработчик не функция');
    ipc.on(channel, (event, ...args) => {
      if (!isAllowed(event)) return;
      listener(event, ...args);
    });
  }

  return { handle, on };
}

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function safeFileName(name, fallback = 'file.txt') {
  const raw = String(name || '').replace(/\\/g, '/');
  const base = nodePath.posix.basename(raw);
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')
    .replace(/[\s.]+$/g, '')
    .trim();
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned.slice(0, MAX_SAFE_FILE_NAME) : fallback;
}

function backupFileName(name) {
  const safe = safeFileName(name, 'backup.json');
  return /^[A-Za-z0-9._-]{1,120}$/.test(safe) ? safe : safe.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
}

/** Валидация payload `he:save-file`: utf8/base64, лимит размера, безопасное имя. */
function validateSaveFilePayload(payload, options = {}) {
  const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const maxBytes =
    typeof options.maxBytes === 'number' && Number.isFinite(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes
      : 512 * 1024 * 1024;
  if (typeof source.data !== 'string') return { ok: false, error: 'Нет данных для сохранения' };
  if (source.data.length > maxBytes) return { ok: false, error: 'Файл слишком большой' };
  const encoding = source.encoding === 'base64' ? 'base64' : 'utf8';
  return { ok: true, fileName: safeFileName(source.suggestedName), encoding, data: source.data };
}

const EXTERNAL_URL_RE = /^(https?:|mailto:|tel:)/i;
const MS_SETTINGS_URL_RE = /^ms-settings:[a-z0-9-]+$/i;

/** Разрешённая внешняя ссылка (https/mailto/tel; для open-external ещё ms-settings). */
function isAllowedExternalUrl(raw, options = {}) {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (!url || url.length > 2048) return false;
  if (EXTERNAL_URL_RE.test(url)) return true;
  const allowMsSettings = options.allowMsSettings !== false;
  return allowMsSettings && MS_SETTINGS_URL_RE.test(url);
}

/** Нормализованный URL или '' (отказ). */
function normalizeExternalUrl(raw, options = {}) {
  const url = typeof raw === 'string' ? raw.trim() : '';
  return isAllowedExternalUrl(url, options) ? url : '';
}

/** Допустимый масштаб интерфейса (100/110/125/150/200%). */
function isAllowedUiZoom(percent, allowed = [100, 110, 125, 150, 200]) {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return false;
  if (allowed instanceof Set) return allowed.has(percent);
  return Array.isArray(allowed) && allowed.includes(percent);
}

/** Валидация payload `he:print-html`: непустой HTML в пределах лимита байт. */
function validatePrintHtmlPayload(payload, options = {}) {
  const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const maxBytes =
    typeof options.maxBytes === 'number' && Number.isFinite(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes
      : 20 * 1024 * 1024;
  const html = typeof source.html === 'string' ? source.html : '';
  if (!html) return { ok: false, error: 'Нет HTML для печати' };
  if (Buffer.byteLength(html, 'utf8') > maxBytes) return { ok: false, error: 'HTML для печати слишком большой' };
  return { ok: true, html };
}

/**
 * Валидация маршрута вкладки вторичного окна (W5-52): tab — только из белого
 * списка разделов, subTab ≤ maxSubTab, title ≤ maxTitle. Ошибка → null.
 */
function normalizeWindowRoute(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const allowedTabs =
    options.allowedTabs instanceof Set
      ? options.allowedTabs
      : new Set(Array.isArray(options.allowedTabs) ? options.allowedTabs : []);
  const maxSubTab = Number.isFinite(options.maxSubTab) && options.maxSubTab > 0 ? options.maxSubTab : 120;
  const maxTitle = Number.isFinite(options.maxTitle) && options.maxTitle > 0 ? options.maxTitle : 80;
  const tab = typeof raw.tab === 'string' ? raw.tab : '';
  if (!allowedTabs.has(tab)) return null;
  let subTab = null;
  if (raw.subTab !== undefined && raw.subTab !== null) {
    if (typeof raw.subTab !== 'string' || raw.subTab.length > maxSubTab) return null;
    subTab = raw.subTab;
  }
  let title = '';
  if (raw.title !== undefined && raw.title !== null) {
    if (typeof raw.title !== 'string' || raw.title.length > maxTitle) return null;
    title = raw.title;
  }
  return { tab, subTab, title };
}

/**
 * D-14: политика popup-окон `window.open`/`target=_blank` — запрещать всегда.
 * Внутренние маршруты открываются только через `he:open-new-window`; внешние
 * http(s)/mailto/tel уходят в системный браузер (`externalUrl`).
 */
function classifyWindowOpen(rawUrl, options = {}) {
  const target = typeof rawUrl === 'string' ? rawUrl : '';
  const checkOrigin = typeof options.isAppOrigin === 'function' ? options.isAppOrigin : isAppOriginUrl;
  if (!target || target === 'about:blank' || checkOrigin(target)) {
    return { action: 'deny', externalUrl: '', reason: 'internal' };
  }
  if (EXTERNAL_URL_RE.test(target)) {
    return { action: 'deny', externalUrl: target, reason: 'external' };
  }
  return { action: 'deny', externalUrl: '', reason: 'blocked' };
}

/**
 * D-16: SHA-256-хэши инлайн-скриптов HTML-документа в формате CSP-источников
 * (`'sha256-<base64>'`). Скрипты с `src` и неисполняемые `application/json`
 * пропускаются; пустые — тоже.
 */
function extractInlineScriptHashes(html) {
  const out = [];
  const source = typeof html === 'string' ? html : '';
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let match;
  while ((match = re.exec(source)) !== null) {
    const attrs = match[1] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    if (/\btype\s*=\s*["']?application\/(?:ld\+)?json/i.test(attrs)) continue;
    const content = match[2] || '';
    if (!content.trim()) continue;
    const digest = crypto.createHash('sha256').update(content, 'utf8').digest('base64');
    const token = `'sha256-${digest}'`;
    if (!out.includes(token)) out.push(token);
  }
  return out;
}

/**
 * D-16: сборка CSP документа app://. script-src — только 'self', app: и
 * SHA-256-хэши инлайн-скриптов (без eval/inline-токенов); connect-src —
 * allowlist фактических хостов renderer'а. style-src сохраняет inline для
 * React-стилей.
 */
function buildContentSecurityPolicy(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const appScheme = typeof opts.appScheme === 'string' && opts.appScheme ? opts.appScheme : DEFAULT_APP_SCHEME;
  const hashes = (Array.isArray(opts.inlineScriptHashes) ? opts.inlineScriptHashes : []).filter(
    (item) => typeof item === 'string' && /^'sha256-[A-Za-z0-9+/=]+'$/.test(item),
  );
  const connectHosts = (Array.isArray(opts.connectHosts) ? opts.connectHosts : RENDERER_CONNECT_HOSTS).filter(
    (item) => typeof item === 'string' && item.length > 0 && !/[\s;]/.test(item),
  );
  const scriptSrc = ["'self'", `${appScheme}:`, ...hashes].join(' ');
  return [
    `default-src 'self' ${appScheme}: data: blob:`,
    `script-src ${scriptSrc}`,
    `style-src 'self' 'unsafe-inline' ${appScheme}:`,
    `img-src 'self' ${appScheme}: data: blob: https:`,
    `media-src 'self' ${appScheme}: data: blob: https:`,
    `font-src 'self' ${appScheme}: data:`,
    `connect-src ${connectHosts.join(' ')}`,
    `worker-src 'self' ${appScheme}: blob: data:`,
    `child-src 'self' ${appScheme}: blob: data:`,
    `frame-src 'self' ${appScheme}: blob: data:`,
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');
}

/** D-18: содержимое диалога после падения renderer-процесса. */
function buildCrashDialogContent(details, options = {}) {
  const source = details && typeof details === 'object' ? details : {};
  const reason = typeof source.reason === 'string' && source.reason ? source.reason : 'unknown';
  const codeNumber = Number(source.exitCode);
  const exitCode = Number.isFinite(codeNumber) ? codeNumber : 0;
  const isQuitting = options.isQuitting === true;
  const ru = String(options.locale || '')
    .toLowerCase()
    .startsWith('ru');
  const offerReload = !isQuitting && reason !== 'clean-exit' && reason !== 'killed';
  return {
    offerReload,
    reason,
    exitCode,
    options: {
      type: 'warning',
      title: 'Health Engine',
      message: ru ? 'Окно приложения аварийно завершилось' : 'The app window crashed',
      detail: ru
        ? `Причина: ${reason} (код ${exitCode}). Окно можно перезагрузить без потери данных.`
        : `Reason: ${reason} (code ${exitCode}). You can reload the window without losing data.`,
      buttons: [ru ? 'Перезагрузить окно' : 'Reload window', ru ? 'Закрыть' : 'Close'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    },
  };
}

/** Валидация геометрии окна (window-state.json / состояние вторичных окон). */
function normalizeWindowBoundsState(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const minWidth = typeof options.minWidth === 'number' && options.minWidth > 0 ? options.minWidth : 100;
  const minHeight = typeof options.minHeight === 'number' && options.minHeight > 0 ? options.minHeight : 100;
  const width = Number(raw.width);
  const height = Number(raw.height);
  const x = Number(raw.x);
  const y = Number(raw.y);
  if (![width, height, x, y].every(Number.isFinite)) return null;
  if (width < minWidth || height < minHeight) return null;
  if (width > 10000 || height > 10000) return null;
  if (Math.abs(x) > 100000 || Math.abs(y) > 100000) return null;
  return {
    width: Math.round(width),
    height: Math.round(height),
    x: Math.round(x),
    y: Math.round(y),
    isMaximized: raw.isMaximized === true,
  };
}

/** Валидация запроса поиска по странице (Ctrl+F). */
function validateFindInPagePayload(payload, maxLength = 200) {
  const limit = typeof maxLength === 'number' && maxLength > 0 ? maxLength : 200;
  const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const text = typeof source.text === 'string' ? source.text.trim() : '';
  if (text.length < 1 || text.length > limit) return { ok: false, text: '' };
  return { ok: true, text, forward: source.forward !== false, findNext: source.findNext === true };
}

/** Допустимое действие остановки поиска; неизвестное сводится к clearSelection. */
function normalizeFindAction(action, allowedActions) {
  const allowed =
    allowedActions instanceof Set ? allowedActions : new Set(Array.isArray(allowedActions) ? allowedActions : []);
  return allowed.has(action) ? action : 'clearSelection';
}

module.exports = {
  DEFAULT_APP_SCHEME,
  DEFAULT_APP_HOST,
  RENDERER_CONNECT_HOSTS,
  STATIC_ASSET_CSP,
  isAppOriginUrl,
  isTrustedIpcSenderEvent,
  createIpcGate,
  cleanText,
  safeFileName,
  backupFileName,
  validateSaveFilePayload,
  isAllowedExternalUrl,
  normalizeExternalUrl,
  isAllowedUiZoom,
  validatePrintHtmlPayload,
  normalizeWindowRoute,
  classifyWindowOpen,
  extractInlineScriptHashes,
  buildContentSecurityPolicy,
  buildCrashDialogContent,
  normalizeWindowBoundsState,
  validateFindInPagePayload,
  normalizeFindAction,
};
