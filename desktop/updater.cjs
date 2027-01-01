'use strict';

/**
 * updater.cjs — движок обязательного автообновления Windows-версии
 * (desktop/main.cjs). Чистый CommonJS без внешних зависимостей (только
 * встроенные модули Node): разбор версий и ленты GitHub Releases, проверка
 * URL по allowlist, загрузка установщика с проверкой SHA-256, проверка
 * подписи Authenticode через PowerShell и атомарное хранилище состояния.
 *
 * Все сетевые/файловые ошибки возвращаются как значения (никогда не
 * выбрасываются наружу), строки ошибок — на русском для UI приложения.
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const childProcess = require('node:child_process');
const { parseBlockmap, planDifferential, applyPlan } = require('./blockmap.cjs');

const DEFAULT_FEED_URL = 'https://api.github.com/repos/thodstein/BodyBuildHealth/releases?per_page=20';
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
// Реальный NSIS-установщик со всем офлайн-каталогом уже ~528 МБ (3.0.54),
// поэтому лимит — 1,5 ГиБ: защита от вредоносного раздувания, но с запасом.
const MAX_INSTALLER_BYTES = 1536 * 1024 * 1024;
const INSTALLER_NAME_RE = /^HealthEngine-Setup-[0-9A-Za-z._-]+-windows-x64\.exe$/i;
const BLOCKMAP_NAME_RE = /^HealthEngine-Setup-[0-9A-Za-z._-]+-windows-x64\.exe\.blockmap$/i;
const CHECKSUM_ASSET_RE = /^SHA256SUMS-windows\.txt$/i;
const MAX_BLOCKMAP_FETCH_BYTES = 8 * 1024 * 1024;
const DIFFERENTIAL_RANGE_CHUNK_BYTES = 32 * 1024 * 1024;
const DIFFERENTIAL_MAX_DOWNLOAD_RATIO = 0.9;
const AUTHENTICODE_TIMEOUT_MS = 60000;
const AUTHENTICODE_DEFAULT_RETRIES = 1;

const RELEASE_OWNER = 'thodstein';
const RELEASE_REPO = 'BodyBuildHealth';
const RELEASE_DOWNLOAD_PREFIX = `/${RELEASE_OWNER}/${RELEASE_REPO}/releases/download/`;
const RELEASE_FEED_PATH_RE = /^\/repos\/thodstein\/BodyBuildHealth\/releases(?:\/|$)/;
const GITHUB_CDN_ASSET_MARKER = '/github-production-release-asset-';
const MAX_NOTES_LENGTH = 4000;
const STATE_VERSION = 1;
const STATE_MAX_BYTES = 2 * 1024 * 1024;
const PROGRESS_INTERVAL_MS = 150;
const SHA256_RE = /^[0-9a-fA-F]{64}$/;
const INSTALLER_CLEANUP_RE = /^HealthEngine-Setup-.+\.exe(\.part)?$/i;
const INSTALLER_PART_RE = /\.exe\.part$/i;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);
const DOWNLOAD_HEADERS = { 'User-Agent': 'HealthEngine-Desktop' };

const PUBLIC_PHASES = new Set([
  'idle',
  'checking',
  'up-to-date',
  'available',
  'downloading',
  'verifying',
  'ready',
  'installing',
  'error',
]);
const PUBLIC_ERROR_CODES = new Set([
  'network',
  'feed',
  'url',
  'checksum-missing',
  'checksum',
  'signature',
  'download',
  'disk-space',
  'io',
  'install',
  'unknown',
]);
const SIGNATURE_STATUSES = new Set(['valid', 'unsigned', 'unknown', 'invalid']);

// D-11: политика издателя обновлений (независимый trust root приложения).
// Самоподписанный сертификат сборки: thumbprint + CN/O subject. После X1
// (OV/EV или Azure Trusted Signing) в trustedAuthoritySubjects добавляется
// subject УЦ — он имеет приоритет над самоподписанным списком.
// Пока сборки не подписаны (нет WIN_CSC_LINK), неподписанный установщик
// принимается, но его статус явно остаётся 'unsigned'/'unknown' в UI.
const PUBLISHER_POLICY = Object.freeze({
  selfSigned: Object.freeze({
    thumbprint: '443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B',
    commonName: 'Health Engine',
    organization: 'BodyBuildHealth',
  }),
  trustedAuthoritySubjects: Object.freeze([]),
  allowUnsignedUntilSigned: true,
});

// D-10: метаданные проверенного установщика рядом с файлом (SHA-256 +
// Authenticode) — нужны для отката и кеша restoreUpdateState (D-19).
const INSTALLER_META_SUFFIX = '.verified.json';
const INSTALLER_META_SCHEMA = 1;
const MAX_INSTALLER_META_BYTES = 64 * 1024;

// Скрипт-блок `& { ... } --%`: путь к файлу приходит отдельным аргументом
// (не интерполируется в скрипт), а `--%` не даёт PowerShell разбирать его как
// код/команду (пробелы, кавычки, `$()` в пути безопасны). Служебный токен
// связывается с param($stopToken), а сам путь попадает в `$args[0]` скрипт-блока.
const AUTHENTICODE_SCRIPT = [
  "$ErrorActionPreference = 'Stop';",
  '& {',
  'param($stopToken)',
  'try {',
  '$sig = Get-AuthenticodeSignature -LiteralPath $args[0];',
  "$subject = '';",
  "$thumbprint = '';",
  'if ($sig.SignerCertificate) { $subject = [string]$sig.SignerCertificate.Subject; $thumbprint = [string]$sig.SignerCertificate.Thumbprint };',
  '[pscustomobject]@{ Status = [string]$sig.Status; Subject = $subject; Thumbprint = $thumbprint } | ConvertTo-Json -Compress',
  '} catch {',
  "[pscustomobject]@{ Status = 'Unknown'; Subject = ''; Thumbprint = '' } | ConvertTo-Json -Compress",
  '}',
  '} --%',
].join(' ');

class UpdaterError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'UpdaterError';
    this.code = code;
  }
}

/* ------------------------------------------------------------------ */
/* Версии                                                              */
/* ------------------------------------------------------------------ */

/** Разбирает версию вида "v3.0.55" в массив чисел; мусор/пустое -> null. */
function parseVersion(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  const match = /^[vV]?(\d+(?:\.\d+){0,3})$/.exec(text);
  if (!match) return null;
  const parts = [];
  for (const raw of match[1].split('.')) {
    const num = Number(raw);
    if (!Number.isSafeInteger(num) || num < 0) return null;
    parts.push(num);
  }
  return parts;
}

function versionParts(value) {
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    const out = [];
    for (const part of value) {
      if (typeof part !== 'number' || !Number.isFinite(part) || part < 0) return null;
      const num = Math.trunc(part);
      if (!Number.isSafeInteger(num)) return null;
      out.push(num);
    }
    return out;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    const num = Math.trunc(value);
    return Number.isSafeInteger(num) ? [num] : null;
  }
  return parseVersion(value);
}

/** Сравнивает версии численно; недостающие части = 0. */
function compareVersions(a, b) {
  const left = versionParts(a) || [];
  const right = versionParts(b) || [];
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const lv = left[i] || 0;
    const rv = right[i] || 0;
    if (lv > rv) return 1;
    if (lv < rv) return -1;
  }
  return 0;
}

/** true, только если обе версии валидны и latest строго новее current. */
function isNewerVersion(latest, current) {
  const left = versionParts(latest);
  const right = versionParts(current);
  if (!left || !right) return false;
  return compareVersions(left, right) > 0;
}

/* ------------------------------------------------------------------ */
/* Контрольные суммы                                                   */
/* ------------------------------------------------------------------ */

function normalizeSha256(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!SHA256_RE.test(text)) return null;
  return text.toLowerCase();
}

function extractSha256(value) {
  if (typeof value !== 'string') return null;
  const match = /^(?:sha256:)?([0-9a-fA-F]{64})$/i.exec(value.trim());
  return match ? match[1].toLowerCase() : null;
}

function extractDigestSha256(value) {
  if (typeof value !== 'string') return null;
  const match = /^sha256:([0-9a-fA-F]{64})$/i.exec(value.trim());
  return match ? match[1].toLowerCase() : null;
}

/** Разбирает SHA256SUMS: lowercase filename -> lowercase 64-hex sha256. */
function parseChecksums(text) {
  const out = {};
  if (typeof text !== 'string' || !text) return out;
  const normalized = text.replace(/^\uFEFF/, '');
  for (const rawLine of normalized.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const name = match[2].trim();
    if (!name) continue;
    out[name.toLowerCase()] = hash;
  }
  return out;
}

function verifyChecksum(expectedHex, actualHex) {
  try {
    const expected = normalizeSha256(expectedHex);
    const actual = normalizeSha256(actualHex);
    if (!expected || !actual) return false;
    const left = Buffer.from(expected, 'hex');
    const right = Buffer.from(actual, 'hex');
    if (left.length !== 32 || right.length !== 32) return false;
    return crypto.timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    try {
      if (typeof filePath !== 'string' || !filePath) {
        reject(new Error('Некорректный путь к файлу'));
        return;
      }
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      let settled = false;
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('error', (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      });
      stream.on('end', () => {
        if (settled) return;
        settled = true;
        try {
          resolve(hash.digest('hex'));
        } catch (error) {
          reject(error);
        }
      });
    } catch (error) {
      reject(error);
    }
  });
}

/* ------------------------------------------------------------------ */
/* URL allowlist                                                       */
/* ------------------------------------------------------------------ */

function parseHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const text = rawUrl.trim();
  if (!text) return null;
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

function hasCredentials(url) {
  return Boolean(url.username || url.password);
}

function isLoopbackHttp(url) {
  return url.protocol === 'http:' && !hasCredentials(url) && LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
}

function isSafePathSegment(segment) {
  if (!segment || segment === '.' || segment === '..') return false;
  if (segment.includes('/') || segment.includes('\\') || segment.includes('\0')) return false;
  return true;
}

function splitReleaseDownloadPath(pathname) {
  if (typeof pathname !== 'string') return null;
  const parts = pathname.split('/');
  if (parts.length !== 7) return null;
  const [, owner, repo, releases, download, rawTag, rawBase] = parts;
  if (owner !== RELEASE_OWNER || repo !== RELEASE_REPO || releases !== 'releases' || download !== 'download') {
    return null;
  }
  if (!rawTag || !rawBase) return null;
  let tag;
  let basename;
  try {
    tag = decodeURIComponent(rawTag);
    basename = decodeURIComponent(rawBase);
  } catch {
    return null;
  }
  if (!isSafePathSegment(tag) || !isSafePathSegment(basename)) return null;
  return { tag, basename };
}

function isAllowedGithubReleaseAsset(rawUrl, nameRe) {
  const url = parseHttpUrl(rawUrl);
  if (!url || hasCredentials(url)) return false;
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'github.com' || url.port) return false;
  const parsed = splitReleaseDownloadPath(url.pathname);
  if (!parsed) return false;
  return nameRe.test(parsed.basename);
}

function validateReleaseFeedUrl(rawUrl, { allowLoopback = false } = {}) {
  const url = parseHttpUrl(rawUrl);
  if (!url || hasCredentials(url)) return false;
  if (url.protocol === 'https:' && url.hostname.toLowerCase() === 'api.github.com' && !url.port) {
    return RELEASE_FEED_PATH_RE.test(url.pathname);
  }
  if (allowLoopback && isLoopbackHttp(url)) return true;
  return false;
}

function isAllowedInstallerUrl(rawUrl, { allowLoopback = false } = {}) {
  const url = parseHttpUrl(rawUrl);
  if (!url || hasCredentials(url)) return false;
  if (isAllowedGithubReleaseAsset(rawUrl, INSTALLER_NAME_RE)) return true;
  if (allowLoopback && isLoopbackHttp(url)) return true;
  return false;
}

function isAllowedChecksumUrl(rawUrl, { allowLoopback = false } = {}) {
  const url = parseHttpUrl(rawUrl);
  if (!url || hasCredentials(url)) return false;
  if (isAllowedGithubReleaseAsset(rawUrl, CHECKSUM_ASSET_RE)) return true;
  if (allowLoopback && isLoopbackHttp(url)) return true;
  return false;
}

function isAllowedBlockmapUrl(rawUrl, options = {}) {
  const url = parseHttpUrl(rawUrl);
  if (!url || hasCredentials(url)) return false;
  const allowLoopback = Boolean(options && options.allowLoopback === true);
  if (isAllowedGithubReleaseAsset(rawUrl, BLOCKMAP_NAME_RE)) return true;
  if (allowLoopback && isLoopbackHttp(url)) return true;
  return false;
}

function isAllowedDownloadFinalUrl(rawUrl, { allowLoopback = false } = {}) {
  const url = parseHttpUrl(rawUrl);
  if (!url || hasCredentials(url)) return false;
  if (url.protocol === 'https:' && !url.port) {
    const host = url.hostname.toLowerCase();
    if (host === 'github.com') {
      const pathname = url.pathname;
      return pathname.startsWith(RELEASE_DOWNLOAD_PREFIX) || pathname.includes(GITHUB_CDN_ASSET_MARKER);
    }
    if (host === 'objects.githubusercontent.com' || host.endsWith('.githubusercontent.com')) return true;
    return false;
  }
  if (allowLoopback && isLoopbackHttp(url)) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Ассеты и релизы                                                     */
/* ------------------------------------------------------------------ */

function assetUrl(asset) {
  if (!asset || typeof asset !== 'object') return null;
  const raw = asset.browser_download_url || asset.downloadUrl || asset.url;
  return typeof raw === 'string' ? raw.trim() : null;
}

function isAllowedAssetUrl(rawUrl, allowLoopback) {
  const url = parseHttpUrl(rawUrl);
  if (!url || hasCredentials(url)) return false;
  if (url.protocol === 'https:') return true;
  return Boolean(allowLoopback && isLoopbackHttp(url));
}

function installerScore(name, url) {
  let score = 0;
  if (/^HealthEngine-Setup-/i.test(name)) score += 2;
  if (isAllowedGithubReleaseAsset(url, INSTALLER_NAME_RE)) score += 4;
  return score;
}

/** Выбирает установщик из assets (валидное имя + https URL); предпочитает Setup. */
function pickInstallerAsset(assets, options = {}) {
  if (!Array.isArray(assets)) return null;
  const allowLoopback = Boolean(options && options.allowLoopback === true);
  let best = null;
  let bestScore = -1;
  for (const asset of assets) {
    if (!asset || typeof asset !== 'object') continue;
    const name = typeof asset.name === 'string' ? asset.name.trim() : '';
    if (!name || !INSTALLER_NAME_RE.test(name)) continue;
    const url = assetUrl(asset);
    if (!url || !isAllowedAssetUrl(url, allowLoopback)) continue;
    const candidate = { name, url };
    if (typeof asset.size === 'number' && Number.isFinite(asset.size) && asset.size >= 0) {
      candidate.size = asset.size;
    }
    if (typeof asset.digest === 'string' && asset.digest.trim()) {
      candidate.digest = asset.digest.trim();
    }
    const score = installerScore(name, url);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/** Выбирает файл контрольных сумм SHA256SUMS-windows.txt. */
function pickChecksumAsset(assets, options = {}) {
  if (!Array.isArray(assets)) return null;
  const allowLoopback = Boolean(options && options.allowLoopback === true);
  for (const asset of assets) {
    if (!asset || typeof asset !== 'object') continue;
    const name = typeof asset.name === 'string' ? asset.name.trim() : '';
    if (!name || !CHECKSUM_ASSET_RE.test(name)) continue;
    const url = assetUrl(asset);
    if (!url || !isAllowedAssetUrl(url, allowLoopback)) continue;
    return { name, url };
  }
  return null;
}

/** Выбирает blockmap для того же установщика: `<installerName>.blockmap`. */
function pickBlockmapAsset(assets, installerName, options = {}) {
  if (!Array.isArray(assets) || typeof installerName !== 'string' || !installerName.trim()) return null;
  const allowLoopback = Boolean(options && options.allowLoopback === true);
  const expectedName = `${installerName.trim()}.blockmap`;
  if (!BLOCKMAP_NAME_RE.test(expectedName)) return null;
  const expectedLower = expectedName.toLowerCase();
  for (const asset of assets) {
    if (!asset || typeof asset !== 'object') continue;
    const name = typeof asset.name === 'string' ? asset.name.trim() : '';
    if (!name || name.toLowerCase() !== expectedLower) continue;
    const url = assetUrl(asset);
    if (!url || !isAllowedBlockmapUrl(url, { allowLoopback })) continue;
    const candidate = { name, url, size: null };
    if (typeof asset.size === 'number' && Number.isFinite(asset.size) && asset.size >= 0) {
      candidate.size = asset.size;
    }
    return candidate;
  }
  return null;
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

/** Нормализует GitHub / ungh / плоские фикстуры релиза в единый объект. */
function parseReleasePayload(payload, options = {}) {
  try {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const allowLoopback = Boolean(options && options.allowLoopback === true);
    const nested =
      payload.release && typeof payload.release === 'object' && !Array.isArray(payload.release)
        ? payload.release
        : null;
    const source = nested || payload;

    const rawVersion = firstString(source.tag_name, source.tag, source.version, payload.tag_name, payload.version);
    const parts = parseVersion(rawVersion);
    if (!parts) return null;
    const version = parts.join('.');
    const tag =
      firstString(payload.tag, source.tag_name, source.tag, payload.tag_name, payload.version, source.version) ||
      rawVersion;

    const notesSource = nested
      ? firstString(source.markdown, source.body, source.notes, payload.markdown, payload.body, payload.notes)
      : firstString(source.markdown, source.body, source.notes);
    const notes = notesSource.slice(0, MAX_NOTES_LENGTH);
    const publishedAt = firstString(
      source.publishedAt,
      source.published_at,
      source.published,
      payload.publishedAt,
      payload.published_at,
      payload.published,
    );

    const sourceAssets = Array.isArray(source.assets)
      ? source.assets
      : Array.isArray(payload.assets)
        ? payload.assets
        : [];

    let picked = pickInstallerAsset(sourceAssets, { allowLoopback });
    if (!picked) {
      const flatUrlRaw = typeof payload.installerUrl === 'string' ? payload.installerUrl.trim() : '';
      if (flatUrlRaw) {
        let derivedName = '';
        try {
          const parsedUrl = new URL(flatUrlRaw);
          derivedName = decodeURIComponent(path.posix.basename(parsedUrl.pathname));
        } catch {
          derivedName = '';
        }
        const providedName =
          typeof payload.installerName === 'string' && payload.installerName.trim()
            ? payload.installerName.trim()
            : derivedName;
        if (providedName && INSTALLER_NAME_RE.test(providedName)) {
          picked = { name: providedName, url: flatUrlRaw };
        }
      }
    }
    if (!picked) return null;
    if (!INSTALLER_NAME_RE.test(picked.name)) return null;
    if (!isAllowedInstallerUrl(picked.url, { allowLoopback })) return null;

    let checksums = null;
    const checksumAsset = pickChecksumAsset(sourceAssets, { allowLoopback });
    if (checksumAsset && isAllowedChecksumUrl(checksumAsset.url, { allowLoopback })) {
      checksums = { name: checksumAsset.name, url: checksumAsset.url };
    } else if (
      typeof payload.checksumUrl === 'string' &&
      isAllowedChecksumUrl(payload.checksumUrl, { allowLoopback })
    ) {
      checksums = { name: 'SHA256SUMS-windows.txt', url: payload.checksumUrl.trim() };
    }

    const blockmap = pickBlockmapAsset(sourceAssets, picked.name, { allowLoopback });

    const explicitSha = extractSha256(payload.sha256);
    const digestSha = extractDigestSha256(picked.digest);
    const sha256 = explicitSha || digestSha || null;

    return {
      version,
      tag,
      notes,
      publishedAt,
      installer: {
        name: picked.name,
        url: picked.url,
        size: typeof picked.size === 'number' && Number.isFinite(picked.size) && picked.size >= 0 ? picked.size : null,
        digest: typeof picked.digest === 'string' && picked.digest.trim() ? picked.digest.trim() : null,
      },
      checksums,
      blockmap,
      sha256,
    };
  } catch {
    return null;
  }
}

function isDraftRelease(raw) {
  if (!raw || typeof raw !== 'object') return false;
  if (raw.draft === true) return true;
  if (raw.release && typeof raw.release === 'object' && raw.release.draft === true) return true;
  return false;
}

function isPrereleaseRelease(raw) {
  if (!raw || typeof raw !== 'object') return false;
  if (raw.prerelease === true) return true;
  if (raw.release && typeof raw.release === 'object' && raw.release.prerelease === true) return true;
  return false;
}

function releasePreference(info) {
  let score = 0;
  if (info.checksums) score += 2;
  if (info.sha256) score += 1;
  return score;
}

/**
 * Выбирает самый новый валидный релиз новее currentVersion (список или один payload).
 * options.includePrerelease=true (бета-канал) допускает GitHub prerelease-релизы;
 * draft-релизы и релизы без валидного установщика отбрасываются всегда.
 */
function selectUpdateRelease(payloadOrList, currentVersion, options = {}) {
  try {
    let items;
    if (Array.isArray(payloadOrList)) items = payloadOrList;
    else if (payloadOrList && typeof payloadOrList === 'object' && Array.isArray(payloadOrList.releases)) {
      items = payloadOrList.releases;
    } else if (payloadOrList && typeof payloadOrList === 'object') items = [payloadOrList];
    else return null;

    const allowLoopback = Boolean(options && options.allowLoopback === true);
    const includePrerelease = Boolean(options && options.includePrerelease === true);
    let best = null;
    for (const raw of items) {
      if (isDraftRelease(raw)) continue;
      if (!includePrerelease && isPrereleaseRelease(raw)) continue;
      const info = parseReleasePayload(raw, { allowLoopback });
      if (!info) continue;
      if (!isNewerVersion(info.version, currentVersion)) continue;
      if (!best) {
        best = info;
        continue;
      }
      const cmp = compareVersions(info.version, best.version);
      if (cmp > 0) best = info;
      else if (cmp === 0 && releasePreference(info) > releasePreference(best)) best = info;
    }
    return best;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Сеть: лента, контрольные суммы, загрузка                            */
/* ------------------------------------------------------------------ */

function abortError() {
  const error = new Error('Операция отменена');
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  return error;
}

function raceWithAbort(promise, signal) {
  if (!signal) return Promise.resolve(promise);
  if (signal.aborted) {
    try {
      Promise.resolve(promise).catch(() => {});
    } catch {
      /* ignore */
    }
    return Promise.reject(abortError());
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(promise).then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
  });
}

function readResponseJson(response, signal) {
  if (response && typeof response.json === 'function') {
    return raceWithAbort(
      Promise.resolve().then(() => response.json()),
      signal,
    );
  }
  if (response && typeof response.text === 'function') {
    return raceWithAbort(
      Promise.resolve().then(() => response.text()),
      signal,
    ).then((text) => JSON.parse(text));
  }
  return Promise.reject(new Error('Ответ без тела'));
}

function readResponseText(response, signal) {
  if (response && typeof response.text === 'function') {
    return raceWithAbort(
      Promise.resolve().then(() => response.text()),
      signal,
    );
  }
  if (response && typeof response.json === 'function') {
    return raceWithAbort(
      Promise.resolve().then(() => response.json()),
      signal,
    ).then((value) => JSON.stringify(value));
  }
  return Promise.reject(new Error('Ответ без тела'));
}

function isHttpErrorResponse(response) {
  if (!response) return true;
  if (response.ok === false) return true;
  if (typeof response.status === 'number' && (response.status < 200 || response.status >= 300)) return true;
  return false;
}

async function fetchReleaseFeed({
  feedUrl = DEFAULT_FEED_URL,
  currentVersion = '',
  fetchImpl = globalThis.fetch,
  allowLoopback = false,
  includePrerelease = false,
  timeoutMs = 12000,
  userAgent = 'HealthEngine-Desktop',
} = {}) {
  if (!validateReleaseFeedUrl(feedUrl, { allowLoopback })) {
    return { ok: false, errorCode: 'feed', error: 'Недопустимый адрес ленты обновлений' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, errorCode: 'network', error: 'Недоступен сетевой клиент для проверки обновлений' };
  }

  const controller = new AbortController();
  let timedOut = false;
  let timer = null;
  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  try {
    let response;
    try {
      response = await raceWithAbort(
        Promise.resolve().then(() =>
          fetchImpl(feedUrl.trim(), {
            method: 'GET',
            redirect: 'follow',
            headers: {
              Accept: 'application/vnd.github+json',
              'User-Agent': typeof userAgent === 'string' && userAgent ? userAgent : 'HealthEngine-Desktop',
            },
            signal: controller.signal,
          }),
        ),
        controller.signal,
      );
    } catch (error) {
      if (timedOut || controller.signal.aborted) {
        return { ok: false, errorCode: 'network', error: 'Превышено время ожидания проверки обновлений' };
      }
      return { ok: false, errorCode: 'network', error: 'Ошибка сети при проверке обновлений' };
    }

    if (!response || isHttpErrorResponse(response)) {
      const status = response && typeof response.status === 'number' ? response.status : '';
      return {
        ok: false,
        errorCode: 'network',
        error: status ? `Сервис обновлений вернул HTTP ${status}` : 'Сервис обновлений не ответил',
      };
    }

    let payload;
    try {
      payload = await readResponseJson(response, controller.signal);
    } catch (error) {
      if (timedOut || controller.signal.aborted) {
        return { ok: false, errorCode: 'network', error: 'Превышено время ожидания проверки обновлений' };
      }
      return { ok: false, errorCode: 'feed', error: 'Некорректный ответ ленты обновлений' };
    }

    let releases;
    let releasesSeen;
    if (Array.isArray(payload)) {
      releases = payload;
      releasesSeen = payload.length;
    } else if (payload && typeof payload === 'object' && Array.isArray(payload.releases)) {
      releases = payload.releases;
      releasesSeen = payload.releases.length;
    } else if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      releases = [payload];
      releasesSeen = 1;
    } else {
      return { ok: false, errorCode: 'feed', error: 'Некорректный ответ ленты обновлений' };
    }

    const release = selectUpdateRelease(releases, currentVersion, { allowLoopback, includePrerelease });
    return { ok: true, release, releasesSeen };
  } catch {
    if (timedOut || controller.signal.aborted) {
      return { ok: false, errorCode: 'network', error: 'Превышено время ожидания проверки обновлений' };
    }
    return { ok: false, errorCode: 'network', error: 'Ошибка сети при проверке обновлений' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchChecksum({
  url,
  fileName,
  fetchImpl = globalThis.fetch,
  allowLoopback = false,
  timeoutMs = 10000,
} = {}) {
  if (!isAllowedChecksumUrl(url, { allowLoopback })) {
    return { ok: false, error: 'Недопустимый адрес файла контрольных сумм' };
  }
  if (typeof fileName !== 'string' || !fileName.trim()) {
    return { ok: false, error: 'Не указано имя файла установщика' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'Недоступен сетевой клиент для загрузки контрольных сумм' };
  }

  const controller = new AbortController();
  let timedOut = false;
  let timer = null;
  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  try {
    let response;
    try {
      response = await raceWithAbort(
        Promise.resolve().then(() =>
          fetchImpl(url.trim(), {
            method: 'GET',
            redirect: 'follow',
            headers: { 'User-Agent': 'HealthEngine-Desktop' },
            signal: controller.signal,
          }),
        ),
        controller.signal,
      );
    } catch {
      if (timedOut || controller.signal.aborted) {
        return { ok: false, error: 'Превышено время ожидания загрузки контрольных сумм' };
      }
      return { ok: false, error: 'Ошибка сети при загрузке контрольных сумм' };
    }

    if (!response || isHttpErrorResponse(response)) {
      const status = response && typeof response.status === 'number' ? response.status : '';
      return {
        ok: false,
        error: status ? `Сервис обновлений вернул HTTP ${status}` : 'Сервис обновлений не ответил',
      };
    }

    let text;
    try {
      text = await readResponseText(response, controller.signal);
    } catch {
      if (timedOut || controller.signal.aborted) {
        return { ok: false, error: 'Превышено время ожидания загрузки контрольных сумм' };
      }
      return { ok: false, error: 'Не удалось прочитать файл контрольных сумм' };
    }

    const checksums = parseChecksums(text);
    const base = fileName.trim().replace(/\\/g, '/').split('/').pop() || fileName.trim();
    const key = base.toLowerCase();
    return { ok: true, hash: Object.prototype.hasOwnProperty.call(checksums, key) ? checksums[key] : null };
  } catch {
    if (timedOut || controller.signal.aborted) {
      return { ok: false, error: 'Превышено время ожидания загрузки контрольных сумм' };
    }
    return { ok: false, error: 'Ошибка сети при загрузке контрольных сумм' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function headerValue(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') {
    try {
      return headers.get(name);
    } catch {
      return null;
    }
  }
  if (typeof headers === 'object') {
    const target = name.toLowerCase();
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === target) return headers[key];
    }
  }
  return null;
}

function createBodyReader(response) {
  const body = response && response.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    return {
      read: () => reader.read(),
      cancel: async () => {
        try {
          await reader.cancel();
        } catch {
          /* поток уже закрыт */
        }
      },
    };
  }
  if (body && typeof body[Symbol.asyncIterator] === 'function') {
    const iterator = body[Symbol.asyncIterator]();
    return {
      read: () => iterator.next(),
      cancel: async () => {
        try {
          if (typeof iterator.return === 'function') await iterator.return();
        } catch {
          /* поток уже закрыт */
        }
      },
    };
  }
  if (typeof body === 'string' || Buffer.isBuffer(body) || body instanceof Uint8Array) {
    let sent = false;
    return {
      read: async () => {
        if (sent) return { done: true, value: undefined };
        sent = true;
        return { done: false, value: Buffer.isBuffer(body) ? body : Buffer.from(body) };
      },
      cancel: async () => {},
    };
  }
  if (response && typeof response.arrayBuffer === 'function') {
    let loaded = false;
    return {
      read: async () => {
        if (loaded) return { done: true, value: undefined };
        loaded = true;
        const buffer = Buffer.from(await response.arrayBuffer());
        if (!buffer.length) return { done: true, value: undefined };
        return { done: false, value: buffer };
      },
      cancel: async () => {},
    };
  }
  return null;
}

async function cancelBody(response) {
  try {
    const body = response && response.body;
    if (body && typeof body.cancel === 'function') await body.cancel();
  } catch {
    /* ignore */
  }
}

function toErrorMessage(error) {
  if (error && typeof error.message === 'string' && error.message) return error.message;
  return 'неизвестная ошибка';
}

/* ------------------------------------------------------------------ */
/* Свободное место на диске                                            */
/* ------------------------------------------------------------------ */

/**
 * Сколько свободного места нужно под установщик: сам файл + 5% запаса на
 * временные данные установки и 64 МиБ резерва. Для некорректного размера — 0.
 */
function estimateRequiredDiskBytes(totalBytes) {
  if (typeof totalBytes !== 'number' || !Number.isFinite(totalBytes) || totalBytes <= 0) return 0;
  return Math.ceil(totalBytes * 1.05) + 64 * 1024 * 1024;
}

function statfsNumber(value) {
  if (typeof value === 'bigint') {
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }
  if (typeof value !== 'number') return null;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Проверяет свободное место в каталоге. Если statfs недоступен/упал
 * (ENOSYS, ENOENT и т.п.) — не блокирует загрузку: { ok: true, available: null }.
 */
/** Ближайший существующий предок пути (для statfs по ещё не созданной папке). */
function nearestExistingDir(dirPath) {
  let current = path.resolve(dirPath);
  for (let i = 0; i < 16; i += 1) {
    try {
      if (fs.existsSync(current)) return current;
    } catch {
      return current;
    }
    const parent = path.dirname(current);
    if (!parent || parent === current) return current;
    current = parent;
  }
  return current;
}

async function checkDiskSpace(dirPath, requiredBytes, options = {}) {
  const required =
    typeof requiredBytes === 'number' && Number.isFinite(requiredBytes) && requiredBytes > 0 ? requiredBytes : 0;
  if (required <= 0) return { ok: true, available: null, required: 0 };
  try {
    if (typeof dirPath !== 'string' || !dirPath.trim()) return { ok: true, available: null, required };
    const statfsImpl = options && typeof options.statfsImpl === 'function' ? options.statfsImpl : fsp.statfs;
    let stat = null;
    try {
      stat = await statfsImpl(dirPath);
    } catch (error) {
      // Папка обновлений могла ещё не существовать — проверяем ближайший
      // существующий предок (та же файловая система); прочие ошибки — unknown.
      if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
        const ancestor = nearestExistingDir(dirPath);
        if (ancestor && ancestor !== dirPath) stat = await statfsImpl(ancestor);
      } else {
        throw error;
      }
    }
    if (!stat || typeof stat !== 'object') return { ok: true, available: null, required };
    let rawAvailable = statfsNumber(stat.bavail);
    if (rawAvailable === null) rawAvailable = statfsNumber(stat.bfree);
    const blockSize = statfsNumber(stat.bsize);
    if (rawAvailable === null || blockSize === null || blockSize <= 0) {
      return { ok: true, available: null, required };
    }
    const available = rawAvailable * blockSize;
    if (!Number.isFinite(available)) return { ok: true, available: null, required };
    return { ok: available >= required, available, required };
  } catch {
    return { ok: true, available: null, required };
  }
}

/* ------------------------------------------------------------------ */
/* Дифференциальная загрузка по blockmap                               */
/* ------------------------------------------------------------------ */

function createTimeoutController(timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;
  let timer = null;
  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const armTimer = () => {
    clearTimer();
    if (typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }
  };
  const onExternalAbort = () => controller.abort();
  if (externalSignal && typeof externalSignal.addEventListener === 'function') {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  return {
    controller,
    armTimer,
    isAborted: () => controller.signal.aborted || timedOut,
    cleanup: () => {
      clearTimer();
      if (externalSignal && typeof externalSignal.removeEventListener === 'function') {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

async function readResponseBufferLimited(response, { maxBytes, expectedLength, signal, armTimer }) {
  const reader = createBodyReader(response);
  if (!reader) throw new Error('Ответ без тела');
  const chunks = [];
  let received = 0;
  try {
    for (;;) {
      const result = await raceWithAbort(reader.read(), signal);
      if (!result || result.done) break;
      if (typeof armTimer === 'function') armTimer();
      if (result.value === undefined || result.value === null) continue;
      const chunk = Buffer.isBuffer(result.value) ? result.value : Buffer.from(result.value);
      if (!chunk.length) continue;
      received += chunk.length;
      if (received > maxBytes) throw new Error('Ответ превышает допустимый размер');
      chunks.push(chunk);
    }
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      /* поток уже закрыт */
    }
    throw error;
  }
  if (typeof expectedLength === 'number' && received !== expectedLength) {
    throw new Error(`Размер ответа не совпал: ожидалось ${expectedLength}, получено ${received}`);
  }
  return Buffer.concat(chunks, received);
}

async function fetchBlockmapBuffer(rawUrl, { fetchImpl, allowLoopback, timeoutMs, signal }) {
  if (!isAllowedBlockmapUrl(rawUrl, { allowLoopback })) {
    throw new Error('Недопустимый адрес blockmap');
  }
  if (typeof fetchImpl !== 'function') throw new Error('Недоступен сетевой клиент');
  const url = rawUrl.trim();
  const ctx = createTimeoutController(timeoutMs, signal);
  ctx.armTimer();
  try {
    let response;
    try {
      response = await raceWithAbort(
        Promise.resolve().then(() =>
          fetchImpl(url, {
            method: 'GET',
            redirect: 'follow',
            headers: { ...DOWNLOAD_HEADERS },
            signal: ctx.controller.signal,
          }),
        ),
        ctx.controller.signal,
      );
    } catch {
      if (ctx.isAborted()) throw new Error('Загрузка blockmap превысила время ожидания');
      throw new Error('Ошибка сети при загрузке blockmap');
    }
    ctx.armTimer();
    if (ctx.isAborted()) {
      await cancelBody(response);
      throw new Error('Загрузка blockmap превысила время ожидания');
    }
    if (!response || isHttpErrorResponse(response)) {
      await cancelBody(response);
      const status = response && typeof response.status === 'number' ? response.status : '';
      throw new Error(status ? `Сервис обновлений вернул HTTP ${status}` : 'Сервис обновлений не ответил');
    }
    const finalUrl = typeof response.url === 'string' && response.url ? response.url : url;
    if (!isAllowedDownloadFinalUrl(finalUrl, { allowLoopback })) {
      await cancelBody(response);
      throw new Error('Blockmap перенаправлен на недопустимый адрес');
    }
    const contentLengthRaw = headerValue(response.headers, 'content-length');
    const contentLengthNum = Number(contentLengthRaw);
    const contentLength =
      contentLengthRaw !== null && contentLengthRaw !== '' && Number.isFinite(contentLengthNum) && contentLengthNum > 0
        ? Math.trunc(contentLengthNum)
        : 0;
    if (contentLength > MAX_BLOCKMAP_FETCH_BYTES) {
      await cancelBody(response);
      throw new Error('Файл blockmap превышает допустимый размер');
    }
    const buffer = await readResponseBufferLimited(response, {
      maxBytes: MAX_BLOCKMAP_FETCH_BYTES,
      signal: ctx.controller.signal,
      armTimer: ctx.armTimer,
    });
    if (contentLength > 0 && buffer.length !== contentLength) {
      throw new Error('Размер файла blockmap не совпал с Content-Length');
    }
    return buffer;
  } finally {
    ctx.cleanup();
  }
}

async function fetchInstallerRangeBuffer({ url, start, end, totalBytes, fetchImpl, allowLoopback, timeoutMs, signal }) {
  if (typeof fetchImpl !== 'function') throw new Error('Недоступен сетевой клиент');
  const expectedLength = end - start + 1;
  if (
    !Number.isSafeInteger(start) ||
    start < 0 ||
    !Number.isSafeInteger(end) ||
    end < start ||
    !Number.isSafeInteger(totalBytes) ||
    totalBytes <= 0 ||
    end >= totalBytes ||
    expectedLength <= 0
  ) {
    throw new Error('Некорректный диапазон загрузки');
  }
  const requestUrl = typeof url === 'string' ? url.trim() : '';
  const ctx = createTimeoutController(timeoutMs, signal);
  ctx.armTimer();
  try {
    let response;
    try {
      response = await raceWithAbort(
        Promise.resolve().then(() =>
          fetchImpl(requestUrl, {
            method: 'GET',
            redirect: 'follow',
            headers: { ...DOWNLOAD_HEADERS, Range: `bytes=${start}-${end}` },
            signal: ctx.controller.signal,
          }),
        ),
        ctx.controller.signal,
      );
    } catch {
      if (ctx.isAborted()) throw new Error('Загрузка диапазона превысила время ожидания');
      throw new Error('Ошибка сети при загрузке диапазона');
    }
    ctx.armTimer();
    if (ctx.isAborted()) {
      await cancelBody(response);
      throw new Error('Загрузка диапазона превысила время ожидания');
    }
    if (!response) throw new Error('Сервис обновлений не ответил');
    const status = typeof response.status === 'number' ? response.status : 0;
    if (response.ok === false || (status !== 200 && status !== 206)) {
      await cancelBody(response);
      throw new Error(status ? `Сервер обновлений вернул HTTP ${status}` : 'Сервер обновлений вернул ошибку');
    }
    const finalUrl = typeof response.url === 'string' && response.url ? response.url : requestUrl;
    if (!isAllowedDownloadFinalUrl(finalUrl, { allowLoopback })) {
      await cancelBody(response);
      throw new Error('Установщик перенаправлен на недопустимый адрес');
    }
    if (status === 200) {
      const fullRange = start === 0 && end === totalBytes - 1;
      if (!fullRange) {
        await cancelBody(response);
        throw new Error('Сервер не поддерживает Range-запросы');
      }
    } else {
      const contentRange = headerValue(response.headers, 'content-range');
      const match =
        typeof contentRange === 'string' ? /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(contentRange.trim()) : null;
      if (!match) {
        await cancelBody(response);
        throw new Error('Ответ 206 без корректного Content-Range');
      }
      const rangeStart = Number(match[1]);
      const rangeEnd = Number(match[2]);
      const rangeTotal = match[3] === '*' ? totalBytes : Number(match[3]);
      if (rangeStart !== start || rangeEnd !== end || rangeTotal !== totalBytes) {
        await cancelBody(response);
        throw new Error('Content-Range не совпал с запрошенным диапазоном');
      }
    }
    const contentLengthRaw = headerValue(response.headers, 'content-length');
    if (contentLengthRaw !== null && contentLengthRaw !== '') {
      const contentLength = Number(contentLengthRaw);
      if (!Number.isFinite(contentLength) || Math.trunc(contentLength) !== expectedLength) {
        await cancelBody(response);
        throw new Error('Content-Length не совпал с размером диапазона');
      }
    }
    return await readResponseBufferLimited(response, {
      maxBytes: expectedLength,
      expectedLength,
      signal: ctx.controller.signal,
      armTimer: ctx.armTimer,
    });
  } finally {
    ctx.cleanup();
  }
}

async function tryDifferentialDownload({
  url,
  destPath,
  expectedSha256,
  allowLoopback,
  fetchImpl,
  onProgress,
  maxBytes,
  timeoutMs,
  signal,
  existingInstallerPath,
  oldBlockmapUrl,
  newBlockmapUrl,
}) {
  if (typeof existingInstallerPath !== 'string' || !existingInstallerPath.trim()) return null;
  if (typeof oldBlockmapUrl !== 'string' || !oldBlockmapUrl.trim()) return null;
  if (typeof newBlockmapUrl !== 'string' || !newBlockmapUrl.trim()) return null;
  if (!isAllowedBlockmapUrl(oldBlockmapUrl, { allowLoopback })) return null;
  if (!isAllowedBlockmapUrl(newBlockmapUrl, { allowLoopback })) return null;
  if (typeof fetchImpl !== 'function') return null;
  if (signal && signal.aborted) return null;
  if (!isAllowedInstallerUrl(url, { allowLoopback })) return null;

  let oldStat;
  try {
    oldStat = await fsp.stat(existingInstallerPath);
  } catch {
    return null;
  }
  if (!oldStat || typeof oldStat.isFile !== 'function' || !oldStat.isFile()) return null;

  const partPath = `${destPath}.part`;
  let succeeded = false;
  try {
    const [oldBuffer, newBuffer] = await Promise.all([
      fetchBlockmapBuffer(oldBlockmapUrl, { fetchImpl, allowLoopback, timeoutMs, signal }),
      fetchBlockmapBuffer(newBlockmapUrl, { fetchImpl, allowLoopback, timeoutMs, signal }),
    ]);
    const oldMap = parseBlockmap(oldBuffer);
    const newMap = parseBlockmap(newBuffer);
    const plan = planDifferential(oldMap, newMap);
    const totalBytes = plan.totalBytes;
    if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0) return null;
    if (totalBytes > maxBytes) return null;
    if (!(plan.downloadBytes > 0)) return null;
    if (plan.downloadBytes > totalBytes * DIFFERENTIAL_MAX_DOWNLOAD_RATIO) return null;

    // Копируемые блоки должны помещаться в реальный старый установщик.
    for (const action of plan.actions) {
      if (action.type !== 'copy') continue;
      const end = action.from + action.size;
      if (
        !Number.isSafeInteger(action.from) ||
        action.from < 0 ||
        !Number.isSafeInteger(action.size) ||
        action.size <= 0 ||
        end > oldStat.size
      ) {
        return null;
      }
    }

    let downloadedSoFar = 0;
    let lastProgressAt = 0;
    const emitProgress = (force) => {
      if (typeof onProgress !== 'function') return;
      if (!force) {
        const now = Date.now();
        if (now - lastProgressAt < PROGRESS_INTERVAL_MS) return;
        lastProgressAt = now;
      }
      try {
        const received = Math.min(totalBytes, plan.copyBytes + downloadedSoFar);
        const percent = totalBytes > 0 ? Math.max(0, Math.min(1, received / totalBytes)) : 0;
        onProgress({ received, total: totalBytes, percent });
      } catch {
        /* ошибка обработчика прогресса не должна ломать загрузку */
      }
    };
    const fetchRange = async (start, end) => {
      const rangeLength = end - start + 1;
      if (!Number.isSafeInteger(rangeLength) || rangeLength <= 0) {
        throw new Error('Некорректный диапазон загрузки');
      }
      const chunks = [];
      let cursor = start;
      while (cursor <= end) {
        const chunkEnd = Math.min(end, cursor + DIFFERENTIAL_RANGE_CHUNK_BYTES - 1);
        const expected = chunkEnd - cursor + 1;
        const buffer = await fetchInstallerRangeBuffer({
          url,
          start: cursor,
          end: chunkEnd,
          totalBytes,
          fetchImpl,
          allowLoopback,
          timeoutMs,
          signal,
        });
        if (buffer.length !== expected) {
          throw new Error('Размер загруженного диапазона не совпал с запрошенным');
        }
        chunks.push(buffer);
        downloadedSoFar += buffer.length;
        emitProgress(false);
        cursor = chunkEnd + 1;
      }
      return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, rangeLength);
    };

    emitProgress(true);
    await applyPlan({ oldPath: existingInstallerPath, destPath: partPath, plan, fetchRange });
    const actualSha256 = await sha256File(partPath);
    if (!verifyChecksum(expectedSha256, actualSha256)) {
      throw new Error('Контрольная сумма дифференциально собранного установщика не совпала');
    }
    await fsp.rename(partPath, destPath);
    succeeded = true;
    emitProgress(true);
    return {
      ok: true,
      filePath: destPath,
      bytes: totalBytes,
      sha256: actualSha256,
      differential: true,
      downloadedBytes: plan.downloadBytes,
      copiedBytes: plan.copyBytes,
    };
  } catch {
    return null;
  } finally {
    if (!succeeded) {
      try {
        await fsp.unlink(partPath);
      } catch {
        /* файл мог не создаваться */
      }
    }
  }
}

async function downloadInstaller({
  url,
  destPath,
  expectedSha256,
  expectedSize,
  allowLoopback = false,
  fetchImpl = globalThis.fetch,
  onProgress,
  maxBytes = MAX_INSTALLER_BYTES,
  timeoutMs = 120000,
  signal,
  minFreeBytes,
  statfsImpl,
  checkDiskSpace: checkDiskSpaceImpl = null,
  existingInstallerPath,
  oldBlockmapUrl,
  newBlockmapUrl,
} = {}) {
  if (!isAllowedInstallerUrl(url, { allowLoopback })) {
    return { ok: false, errorCode: 'url', error: 'Недопустимый адрес установщика' };
  }
  const expectedHash = normalizeSha256(expectedSha256);
  if (!expectedHash) {
    return { ok: false, errorCode: 'checksum', error: 'Некорректная контрольная сумма установщика' };
  }
  if (typeof destPath !== 'string' || !destPath.trim()) {
    return { ok: false, errorCode: 'io', error: 'Не указан путь для сохранения установщика' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, errorCode: 'network', error: 'Недоступен сетевой клиент для загрузки обновления' };
  }

  const limit =
    typeof maxBytes === 'number' && Number.isFinite(maxBytes) && maxBytes >= 0 ? maxBytes : MAX_INSTALLER_BYTES;
  const expectedSizeValue =
    typeof expectedSize === 'number' && Number.isFinite(expectedSize) && expectedSize >= 0 ? expectedSize : null;
  if (expectedSizeValue !== null && expectedSizeValue > limit) {
    return { ok: false, errorCode: 'too-large', error: 'Установщик превышает допустимый размер' };
  }
  if (signal && signal.aborted) {
    return { ok: false, errorCode: 'timeout', error: 'Загрузка обновления отменена' };
  }

  // Предпроверка свободного места до открытия .part и сетевого запроса.
  // Если размер установщика неизвестен (например, loopback/e2e-лента без size),
  // проверку пропускаем, чтобы не блокировать загрузку.
  if (expectedSizeValue !== null && expectedSizeValue > 0) {
    const estimated = estimateRequiredDiskBytes(expectedSizeValue);
    const minFree =
      typeof minFreeBytes === 'number' && Number.isFinite(minFreeBytes) && minFreeBytes > 0 ? minFreeBytes : 0;
    const requiredBytes = Math.max(estimated, minFree);
    let space;
    try {
      const spaceCheck = typeof checkDiskSpaceImpl === 'function' ? checkDiskSpaceImpl : checkDiskSpace;
      space = await spaceCheck(path.dirname(destPath), requiredBytes, { statfsImpl });
    } catch {
      space = { ok: true, available: null, required: requiredBytes };
    }
    if (space && space.ok === false) {
      return { ok: false, errorCode: 'disk-space', error: 'Недостаточно места на диске для загрузки обновления' };
    }
  }

  // Пробуем дифференциальную сборку из уже проверенного установщика текущей
  // версии. Любая ошибка/невыгодный план молча возвращает к полной загрузке.
  if (!(signal && signal.aborted)) {
    const differentialResult = await tryDifferentialDownload({
      url,
      destPath,
      expectedSha256: expectedHash,
      allowLoopback,
      fetchImpl,
      onProgress,
      maxBytes: limit,
      timeoutMs,
      signal,
      existingInstallerPath,
      oldBlockmapUrl,
      newBlockmapUrl,
    });
    if (differentialResult && differentialResult.ok) return differentialResult;
  }
  if (signal && signal.aborted) {
    return { ok: false, errorCode: 'timeout', error: 'Загрузка обновления отменена' };
  }

  const partPath = `${destPath}.part`;
  let handle = null;
  let reader = null;
  let succeeded = false;
  let removeDestOnFailure = false;
  let timedOut = false;
  let externallyAborted = false;
  let timer = null;

  const controller = new AbortController();
  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort();
  };
  if (signal && typeof signal.addEventListener === 'function') {
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  // Таймаут — idle-таймаут: сбрасывается на каждом полученном чанке (и при
  // старте/ответе сервера), поэтому медленная загрузка 100–1500 МБ не обрывается
  // по общему времени, а зависший поток без данных прерывается за timeoutMs.
  const armIdleTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }
  };
  armIdleTimer();

  const isAborted = () => controller.signal.aborted || timedOut || externallyAborted;
  const abortedFailure = () => {
    if (externallyAborted) return new UpdaterError('timeout', 'Загрузка обновления отменена');
    return new UpdaterError('timeout', 'Загрузка обновления превысила время ожидания');
  };

  const emitProgress = (received, total, force) => {
    if (typeof onProgress !== 'function') return;
    try {
      const percent = total > 0 ? Math.max(0, Math.min(1, received / total)) : 0;
      onProgress({ received, total, percent });
    } catch {
      /* ошибка обработчика прогресса не должна ломать загрузку */
    }
  };

  try {
    let response;
    try {
      response = await raceWithAbort(
        Promise.resolve().then(() =>
          fetchImpl(url.trim(), {
            method: 'GET',
            redirect: 'follow',
            headers: { ...DOWNLOAD_HEADERS },
            signal: controller.signal,
          }),
        ),
        controller.signal,
      );
    } catch {
      if (isAborted()) throw abortedFailure();
      throw new UpdaterError('network', 'Ошибка сети при загрузке обновления');
    }
    armIdleTimer();
    if (isAborted()) {
      await cancelBody(response);
      throw abortedFailure();
    }
    if (!response) throw new UpdaterError('network', 'Сервис обновлений не ответил');
    if (isHttpErrorResponse(response)) {
      await cancelBody(response);
      const status = typeof response.status === 'number' ? response.status : '';
      throw new UpdaterError(
        'http',
        status ? `Сервер обновлений вернул HTTP ${status}` : 'Сервер обновлений вернул ошибку',
      );
    }

    const finalUrl = typeof response.url === 'string' && response.url ? response.url : url.trim();
    if (!isAllowedDownloadFinalUrl(finalUrl, { allowLoopback })) {
      await cancelBody(response);
      throw new UpdaterError('redirect', 'Установщик перенаправлен на недопустимый адрес');
    }

    const contentLengthRaw = headerValue(response.headers, 'content-length');
    const contentLengthNum = Number(contentLengthRaw);
    const contentLength =
      contentLengthRaw !== null && contentLengthRaw !== '' && Number.isFinite(contentLengthNum) && contentLengthNum > 0
        ? Math.trunc(contentLengthNum)
        : 0;
    if (contentLength > limit) {
      await cancelBody(response);
      throw new UpdaterError('too-large', 'Установщик превышает допустимый размер');
    }
    const total = contentLength > 0 ? contentLength : expectedSizeValue || 0;

    reader = createBodyReader(response);
    if (!reader) throw new UpdaterError('network', 'Сервер не вернул данные установщика');

    try {
      await fsp.mkdir(path.dirname(destPath), { recursive: true });
      handle = await fsp.open(partPath, 'w');
    } catch {
      throw new UpdaterError('io', 'Не удалось сохранить установщик на диск');
    }

    let received = 0;
    let lastProgressAt = 0;
    const progress = (force) => {
      if (!force) {
        const now = Date.now();
        if (now - lastProgressAt < PROGRESS_INTERVAL_MS) return;
        lastProgressAt = now;
      }
      emitProgress(received, total, force);
    };

    try {
      for (;;) {
        if (isAborted()) throw abortedFailure();
        let result;
        try {
          result = await raceWithAbort(reader.read(), controller.signal);
        } catch (error) {
          if (isAborted()) throw abortedFailure();
          if (error instanceof UpdaterError) throw error;
          throw new UpdaterError('network', 'Ошибка сети при загрузке обновления');
        }
        if (isAborted()) throw abortedFailure();
        if (!result || result.done) break;
        armIdleTimer();
        if (result.value === undefined || result.value === null) continue;
        const chunk = Buffer.isBuffer(result.value) ? result.value : Buffer.from(result.value);
        if (!chunk.length) continue;
        received += chunk.length;
        if (received > limit) {
          throw new UpdaterError('too-large', 'Установщик превышает допустимый размер');
        }
        try {
          let offset = 0;
          while (offset < chunk.length) {
            const written = await handle.write(chunk, offset, chunk.length - offset, null);
            const bytesWritten = written && typeof written.bytesWritten === 'number' ? written.bytesWritten : 0;
            if (!bytesWritten) throw new Error('нулевая запись');
            offset += bytesWritten;
          }
        } catch {
          throw new UpdaterError('io', 'Не удалось сохранить установщик на диск');
        }
        progress(false);
      }
    } catch (error) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      throw error;
    }

    if (isAborted()) throw abortedFailure();

    try {
      await handle.close();
      handle = null;
    } catch {
      throw new UpdaterError('io', 'Не удалось сохранить установщик на диск');
    }
    if (isAborted()) throw abortedFailure();
    progress(true);

    let actualSha256;
    try {
      actualSha256 = await sha256File(partPath);
    } catch {
      throw new UpdaterError('io', 'Не удалось прочитать загруженный установщик');
    }
    if (!verifyChecksum(expectedHash, actualSha256)) {
      removeDestOnFailure = true;
      throw new UpdaterError('checksum', 'Контрольная сумма установщика не совпала');
    }

    try {
      await fsp.rename(partPath, destPath);
    } catch {
      throw new UpdaterError('io', 'Не удалось сохранить установщик на диск');
    }
    succeeded = true;
    return { ok: true, filePath: destPath, bytes: received, sha256: actualSha256, differential: false };
  } catch (error) {
    if (error instanceof UpdaterError) {
      return { ok: false, errorCode: error.code, error: error.message };
    }
    if (isAborted()) {
      const failure = abortedFailure();
      return { ok: false, errorCode: failure.code, error: failure.message };
    }
    return { ok: false, errorCode: 'io', error: `Не удалось загрузить установщик: ${toErrorMessage(error)}` };
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && typeof signal.removeEventListener === 'function') {
      signal.removeEventListener('abort', onExternalAbort);
    }
    if (handle) {
      try {
        await handle.close();
      } catch {
        /* ignore */
      }
    }
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
    }
    if (!succeeded) {
      try {
        await fsp.unlink(partPath);
      } catch {
        /* файл мог не создаваться */
      }
      if (removeDestOnFailure) {
        try {
          await fsp.unlink(destPath);
        } catch {
          /* файл мог отсутствовать */
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Authenticode (PowerShell)                                           */
/* ------------------------------------------------------------------ */

function mapAuthenticodeStatus(status) {
  if (typeof status !== 'string') return 'unknown';
  switch (status.trim().toLowerCase()) {
    case 'valid':
      return 'valid';
    case 'notsigned':
      return 'unsigned';
    case 'hashmismatch':
    case 'nottrusted':
      return 'invalid';
    default:
      return 'unknown';
  }
}

function verifyAuthenticodeOnce(filePath, { timeoutMs, spawnImpl }) {
  const unknown = { status: 'unknown', subject: '' };

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };

    try {
      const target = filePath;
      const args = [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        AUTHENTICODE_SCRIPT,
        target,
      ];
      const child = spawnImpl('powershell.exe', args, { windowsHide: true });
      if (!child || typeof child.on !== 'function') {
        finish(unknown);
        return;
      }
      let stdout = '';
      if (child.stdout && typeof child.stdout.on === 'function') {
        child.stdout.on('data', (chunk) => {
          stdout += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
        });
      }
      if (child.stderr && typeof child.stderr.on === 'function') {
        child.stderr.on('data', () => {});
      }
      child.on('error', () => finish(unknown));
      child.on('close', (code) => {
        if (settled) return;
        if (code !== 0) {
          finish(unknown);
          return;
        }
        try {
          const text = stdout.replace(/^\uFEFF/, '').trim();
          const start = text.indexOf('{');
          const end = text.lastIndexOf('}');
          if (start < 0 || end <= start) {
            finish(unknown);
            return;
          }
          const parsed = JSON.parse(text.slice(start, end + 1));
          if (!parsed || typeof parsed !== 'object') {
            finish(unknown);
            return;
          }
          const status = mapAuthenticodeStatus(parsed.Status);
          const subject = typeof parsed.Subject === 'string' ? parsed.Subject : '';
          const thumbprint = typeof parsed.Thumbprint === 'string' ? parsed.Thumbprint.trim() : '';
          finish({ status, subject, ...(thumbprint ? { thumbprint } : {}) });
        } catch {
          finish(unknown);
        }
      });

      if (settled) return;
      const limit =
        typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
          ? timeoutMs
          : AUTHENTICODE_TIMEOUT_MS;
      timer = setTimeout(() => {
        try {
          if (typeof child.kill === 'function') child.kill();
        } catch {
          /* ignore */
        }
        finish(unknown);
      }, limit);
    } catch {
      finish(unknown);
    }
  });
}

async function verifyAuthenticode(filePath, options = {}) {
  const timeoutMs = options && options.timeoutMs;
  const platform = options && typeof options.platform === 'string' ? options.platform : process.platform;
  const spawnImpl = options && typeof options.spawnImpl === 'function' ? options.spawnImpl : childProcess.spawn;
  const unknown = { status: 'unknown', subject: '' };

  try {
    if (platform !== 'win32') return unknown;
    if (typeof filePath !== 'string' || !filePath.trim()) return unknown;
    if (typeof spawnImpl !== 'function') return unknown;
  } catch {
    return unknown;
  }

  // Повторяем попытку только при неопределённом результате (таймаут, сбой
  // запуска PowerShell, ошибка разбора). Явный статус (valid/unsigned/invalid)
  // не повторяем; options.retries === 0 отключает повтор.
  const retries = options && options.retries === 0 ? 0 : AUTHENTICODE_DEFAULT_RETRIES;
  let result = await verifyAuthenticodeOnce(filePath, { timeoutMs, spawnImpl });
  for (let attempt = 0; attempt < retries && result && result.status === 'unknown'; attempt += 1) {
    result = await verifyAuthenticodeOnce(filePath, { timeoutMs, spawnImpl });
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Установка и состояние                                               */
/* ------------------------------------------------------------------ */

function installerArgs(restart) {
  return ['--updated', '/S', restart ? '--force-run' : '--no-force-run'];
}

function baseNameAny(value) {
  if (typeof value !== 'string') return '';
  const normalized = value.replace(/\\/g, '/');
  const base = normalized.split('/').pop();
  return base || '';
}

async function cleanupOldInstallers(dir, keepFileName) {
  let deleted = 0;
  try {
    if (typeof dir !== 'string' || !dir.trim()) return 0;
    const keepItems = Array.isArray(keepFileName) ? keepFileName : [keepFileName];
    const keepBases = new Set();
    for (const item of keepItems) {
      const base = baseNameAny(item).toLowerCase();
      if (base) keepBases.add(base);
    }
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return 0;
    }
    for (const entry of entries) {
      try {
        if (!entry || !entry.isFile()) continue;
        const name = entry.name;
        const lower = name.toLowerCase();
        // Незавершённые загрузки (*.exe.part) удаляем всегда, даже для keep-имени.
        if (INSTALLER_PART_RE.test(lower)) {
          try {
            await fsp.unlink(path.join(dir, name));
            deleted += 1;
          } catch {
            /* файл мог быть занят/удалён */
          }
          continue;
        }
        if (!INSTALLER_CLEANUP_RE.test(name)) continue;
        if (keepBases.has(lower)) continue;
        try {
          await fsp.unlink(path.join(dir, name));
          deleted += 1;
        } catch {
          /* файл мог быть занят/удалён */
        }
      } catch {
        /* пропускаем проблемную запись */
      }
    }
  } catch {
    return deleted;
  }
  return deleted;
}

function readState(filePath) {
  try {
    if (typeof filePath !== 'string' || !filePath) return null;
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > STATE_MAX_BYTES) return null;
    const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (Object.prototype.hasOwnProperty.call(parsed, 'version') && parsed.version !== STATE_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeFileAtomic(filePath, text) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString('hex')}.tmp`,
  );
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, filePath);
    return true;
  } catch {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* временный файл не создан или уже удалён */
    }
    return false;
  }
}

function writeState(filePath, state) {
  try {
    if (typeof filePath !== 'string' || !filePath) return false;
    if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
    const text = JSON.stringify(state);
    return writeFileAtomic(filePath, text);
  } catch {
    return false;
  }
}

function toNonNegativeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function publicStatus(update) {
  const source = update && typeof update === 'object' && !Array.isArray(update) ? update : {};
  const phase = typeof source.phase === 'string' && PUBLIC_PHASES.has(source.phase) ? source.phase : 'idle';
  const receivedBytes = toNonNegativeNumber(source.receivedBytes);
  const totalBytes = toNonNegativeNumber(source.totalBytes);
  let percent = 0;
  if (typeof source.percent === 'number' && Number.isFinite(source.percent)) {
    percent = Math.max(0, Math.min(1, source.percent));
  } else if (totalBytes > 0) {
    percent = Math.max(0, Math.min(1, receivedBytes / totalBytes));
  }
  const rawErrorCode = typeof source.errorCode === 'string' ? source.errorCode.trim() : '';
  const errorCode = !rawErrorCode ? '' : PUBLIC_ERROR_CODES.has(rawErrorCode) ? rawErrorCode : 'unknown';
  const signatureStatus =
    typeof source.signatureStatus === 'string' && SIGNATURE_STATUSES.has(source.signatureStatus)
      ? source.signatureStatus
      : '';
  const installerName = baseNameAny(typeof source.installerName === 'string' ? source.installerName : '').slice(0, 260);

  return {
    phase,
    currentVersion: typeof source.currentVersion === 'string' ? source.currentVersion : '',
    latestVersion: typeof source.latestVersion === 'string' ? source.latestVersion : '',
    percent,
    receivedBytes,
    totalBytes,
    error: typeof source.error === 'string' ? source.error.slice(0, 1000) : '',
    errorCode,
    releaseNotes: typeof source.releaseNotes === 'string' ? source.releaseNotes.slice(0, MAX_NOTES_LENGTH) : '',
    publishedAt: typeof source.publishedAt === 'string' ? source.publishedAt : '',
    checkedAt: toNonNegativeNumber(source.checkedAt),
    readyAt: toNonNegativeNumber(source.readyAt),
    installerName,
    checksumVerified: source.checksumVerified === true,
    signatureStatus,
    canRestart: phase === 'ready',
    mandatory: true,
  };
}

/* ------------------------------------------------------------------ */
/* Политика издателя и метаданные установщика (D-10/D-11)              */
/* ------------------------------------------------------------------ */

function normalizeThumbprint(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() : '';
}

/** Разбирает Subject сертификата (`CN=Health Engine, O=BodyBuildHealth`) в поля. */
function parseSubjectFields(subject) {
  const fields = {};
  if (typeof subject !== 'string' || !subject.trim()) return fields;
  for (const part of subject.split(',')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const key = part.slice(0, index).trim().toUpperCase();
    const rawValue = part.slice(index + 1).trim();
    const value = rawValue.replace(/^"(.*)"$/, '$1');
    if (key && !(key in fields)) fields[key] = value;
  }
  return fields;
}

function matchesSelfSignedPublisher(signature, policy) {
  const selfSigned = policy && policy.selfSigned;
  if (!selfSigned) return false;
  if (normalizeThumbprint(signature && signature.thumbprint) !== normalizeThumbprint(selfSigned.thumbprint))
    return false;
  const fields = parseSubjectFields(signature && signature.subject);
  return fields.CN === selfSigned.commonName && fields.O === selfSigned.organization;
}

function matchesTrustedAuthoritySubject(subject, policy) {
  const list = policy && Array.isArray(policy.trustedAuthoritySubjects) ? policy.trustedAuthoritySubjects : [];
  const haystack = String(subject || '').toLowerCase();
  if (!haystack) return false;
  return list.some((item) => typeof item === 'string' && item.trim() && haystack.includes(item.trim().toLowerCase()));
}

/**
 * D-11: решение о доверии подписи установщика.
 *  • valid + самоподписанный thumbprint/CN/O из allowlist → allowed 'self-signed';
 *  • valid + subject из trustedAuthoritySubjects (будущий УЦ) → allowed 'trusted-authority';
 *  • valid с любым другим издателем/подменённым сертификатом → отказ;
 *  • invalid → отказ всегда;
 *  • unsigned/unknown → allowed только пока сборки не подписаны
 *    (allowUnsigned=true или PUBLISHER_POLICY.allowUnsignedUntilSigned и env
 *    HE_DESKTOP_REQUIRE_SIGNED !== '1'), статус остаётся явным.
 */
function evaluatePublisherPolicy(signature, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const policy = opts.policy && typeof opts.policy === 'object' ? opts.policy : PUBLISHER_POLICY;
  const env = opts.env && typeof opts.env === 'object' ? opts.env : process.env;
  const allowUnsigned =
    typeof opts.allowUnsigned === 'boolean'
      ? opts.allowUnsigned
      : policy.allowUnsignedUntilSigned === true && env.HE_DESKTOP_REQUIRE_SIGNED !== '1';
  const source = signature && typeof signature === 'object' ? signature : {};
  const status = SIGNATURE_STATUSES.has(source.status) ? source.status : 'unknown';
  const subject = typeof source.subject === 'string' ? source.subject : '';
  if (status === 'invalid') {
    return { allowed: false, status, publisher: 'untrusted', reason: 'invalid-signature' };
  }
  if (status === 'valid') {
    if (matchesSelfSignedPublisher(source, policy)) {
      return { allowed: true, status, publisher: 'self-signed', reason: '' };
    }
    if (matchesTrustedAuthoritySubject(subject, policy)) {
      return { allowed: true, status, publisher: 'trusted-authority', reason: '' };
    }
    return { allowed: false, status, publisher: 'untrusted', reason: 'untrusted-publisher' };
  }
  if (allowUnsigned) {
    return { allowed: true, status, publisher: 'unsigned-build', reason: '' };
  }
  return {
    allowed: false,
    status,
    publisher: 'untrusted',
    reason: status === 'unsigned' ? 'unsigned-rejected' : 'signature-unknown',
  };
}

function installerMetaPath(filePath) {
  return typeof filePath === 'string' && filePath ? `${filePath}${INSTALLER_META_SUFFIX}` : '';
}

/** Читает и валидирует sidecar метаданных установщика; ошибка → null. */
function readInstallerMeta(filePath) {
  try {
    const metaPath = installerMetaPath(filePath);
    if (!metaPath) return null;
    const stat = fs.statSync(metaPath);
    if (!stat.isFile() || stat.size > MAX_INSTALLER_META_BYTES) return null;
    const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8').replace(/^\uFEFF/, ''));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (parsed.schema !== INSTALLER_META_SCHEMA) return null;
    if (typeof parsed.sha256 !== 'string' || !SHA256_RE.test(parsed.sha256)) return null;
    const rawSignature = parsed.signature;
    if (!rawSignature || typeof rawSignature !== 'object' || Array.isArray(rawSignature)) return null;
    const signature = {
      status: SIGNATURE_STATUSES.has(rawSignature.status) ? rawSignature.status : 'unknown',
      subject: typeof rawSignature.subject === 'string' ? rawSignature.subject.slice(0, 500) : '',
      ...(typeof rawSignature.thumbprint === 'string' && rawSignature.thumbprint.trim()
        ? { thumbprint: rawSignature.thumbprint.trim() }
        : {}),
    };
    return {
      schema: INSTALLER_META_SCHEMA,
      installerVersion: typeof parsed.installerVersion === 'string' ? parsed.installerVersion.slice(0, 64) : '',
      sha256: parsed.sha256.toLowerCase(),
      signature,
      publisher: typeof parsed.publisher === 'string' ? parsed.publisher.slice(0, 64) : '',
      size: Number.isFinite(Number(parsed.size)) ? Math.max(0, Math.floor(Number(parsed.size))) : 0,
      mtimeMs: Number.isFinite(Number(parsed.mtimeMs)) ? Math.max(0, Number(parsed.mtimeMs)) : 0,
      verifiedAt: Number.isFinite(Number(parsed.verifiedAt)) ? Math.max(0, Math.floor(Number(parsed.verifiedAt))) : 0,
    };
  } catch {
    return null;
  }
}

/** Атомарно пишет sidecar метаданных проверенного установщика; true при успехе. */
function writeInstallerMeta(filePath, meta) {
  try {
    const metaPath = installerMetaPath(filePath);
    if (!metaPath || !meta || typeof meta !== 'object') return false;
    if (typeof meta.sha256 !== 'string' || !SHA256_RE.test(meta.sha256)) return false;
    const signature = meta.signature && typeof meta.signature === 'object' ? meta.signature : null;
    if (!signature) return false;
    return writeState(metaPath, {
      schema: INSTALLER_META_SCHEMA,
      installerVersion: typeof meta.installerVersion === 'string' ? meta.installerVersion.slice(0, 64) : '',
      sha256: meta.sha256.toLowerCase(),
      signature: {
        status: SIGNATURE_STATUSES.has(signature.status) ? signature.status : 'unknown',
        subject: typeof signature.subject === 'string' ? signature.subject.slice(0, 500) : '',
        ...(typeof signature.thumbprint === 'string' && signature.thumbprint.trim()
          ? { thumbprint: signature.thumbprint.trim() }
          : {}),
      },
      publisher: typeof meta.publisher === 'string' ? meta.publisher.slice(0, 64) : '',
      size: Number.isFinite(Number(meta.size)) ? Math.max(0, Math.floor(Number(meta.size))) : 0,
      mtimeMs: Number.isFinite(Number(meta.mtimeMs)) ? Math.max(0, Number(meta.mtimeMs)) : 0,
      verifiedAt: Number.isFinite(Number(meta.verifiedAt)) ? Math.max(0, Math.floor(Number(meta.verifiedAt))) : 0,
    });
  } catch {
    return false;
  }
}

/** D-19: кеш SHA/подписи действителен, пока совпадают размер и mtime файла. */
function isInstallerMetaFresh(meta, stat) {
  try {
    if (!meta || typeof meta !== 'object' || !stat || typeof stat !== 'object') return false;
    if (typeof meta.sha256 !== 'string' || !SHA256_RE.test(meta.sha256)) return false;
    if (!meta.signature || typeof meta.signature !== 'object') return false;
    const size = Number(stat.size);
    const mtimeMs = Number(stat.mtimeMs);
    if (!Number.isFinite(size) || !Number.isFinite(mtimeMs) || size <= 0) return false;
    return meta.size === size && Math.abs(meta.mtimeMs - mtimeMs) < 1;
  } catch {
    return false;
  }
}

/**
 * D-10: повторная проверка установщика отката перед spawn.
 *  • ожидаемый SHA-256 и подпись берутся из sidecar, записанного при загрузке;
 *  • SHA-256 файла пересчитывается всегда (подмена файла в userData/updates
 *    отклоняется), затем заново проверяется Authenticode и политика издателя.
 * Возвращает `{ ok, sha256, signature, publisher }` или `{ ok:false, errorCode, error }`.
 */
async function verifyRollbackInstaller(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const filePath = typeof opts.filePath === 'string' ? opts.filePath : '';
  if (!filePath) return { ok: false, errorCode: 'io', error: 'Путь установщика отката не задан' };
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return { ok: false, errorCode: 'io', error: 'Установщик отката не найден' };
  }
  if (!stat.isFile() || stat.size <= 0) {
    return { ok: false, errorCode: 'io', error: 'Установщик отката не является файлом' };
  }
  const meta = opts.meta && typeof opts.meta === 'object' ? opts.meta : readInstallerMeta(filePath);
  if (
    !meta ||
    typeof meta.sha256 !== 'string' ||
    !SHA256_RE.test(meta.sha256) ||
    !meta.signature ||
    typeof meta.signature !== 'object'
  ) {
    return {
      ok: false,
      errorCode: 'checksum',
      error: 'Нет сохранённой контрольной суммы/подписи установщика отката',
    };
  }
  const shaImpl = typeof opts.sha256Impl === 'function' ? opts.sha256Impl : sha256File;
  const verifyImpl = typeof opts.verifySignatureImpl === 'function' ? opts.verifySignatureImpl : verifyAuthenticode;
  let actual;
  try {
    actual = await shaImpl(filePath);
  } catch {
    return { ok: false, errorCode: 'io', error: 'Не удалось прочитать установщик отката' };
  }
  if (!verifyChecksum(meta.sha256, actual)) {
    return {
      ok: false,
      errorCode: 'checksum',
      error: 'Контрольная сумма установщика отката не совпадает с сохранённой при загрузке',
      sha256: actual,
    };
  }
  let signature;
  try {
    signature = await verifyImpl(filePath);
  } catch {
    signature = { status: 'unknown', subject: '' };
  }
  const publisher = evaluatePublisherPolicy(signature, opts.policyOptions);
  if (!publisher.allowed) {
    return {
      ok: false,
      errorCode: 'signature',
      error:
        publisher.reason === 'invalid-signature'
          ? 'Подпись установщика отката повреждена или недействительна'
          : publisher.reason === 'unsigned-rejected' || publisher.reason === 'signature-unknown'
            ? 'Подпись установщика отката не подтверждена'
            : 'Издатель установщика отката не входит в список доверенных',
      signature,
      publisher,
    };
  }
  return { ok: true, sha256: actual, signature, publisher };
}

module.exports = {
  DEFAULT_FEED_URL,
  UPDATE_CHECK_INTERVAL_MS,
  MAX_INSTALLER_BYTES,
  INSTALLER_NAME_RE,
  CHECKSUM_ASSET_RE,
  BLOCKMAP_NAME_RE,
  PUBLIC_ERROR_CODES,
  PUBLISHER_POLICY,
  evaluatePublisherPolicy,
  installerMetaPath,
  readInstallerMeta,
  writeInstallerMeta,
  isInstallerMetaFresh,
  verifyRollbackInstaller,
  parseVersion,
  compareVersions,
  isNewerVersion,
  parseChecksums,
  pickInstallerAsset,
  pickChecksumAsset,
  pickBlockmapAsset,
  parseReleasePayload,
  selectUpdateRelease,
  validateReleaseFeedUrl,
  isAllowedInstallerUrl,
  isAllowedChecksumUrl,
  isAllowedBlockmapUrl,
  isAllowedDownloadFinalUrl,
  verifyChecksum,
  sha256File,
  mapAuthenticodeStatus,
  installerArgs,
  publicStatus,
  fetchReleaseFeed,
  fetchChecksum,
  downloadInstaller,
  verifyAuthenticode,
  estimateRequiredDiskBytes,
  checkDiskSpace,
  cleanupOldInstallers,
  readState,
  writeState,
};
