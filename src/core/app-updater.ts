/**
 * app-updater.ts — самообновление APK без сторов (GitHub Releases как сервер).
 *
 * Контракт:
 * - чистые функции (parse/compare/pick) — детерминированы, покрыты тестами;
 * - сеть изолирована в fetchLatestRelease (таймаут, любой сбой = null, не throw);
 * - состояние (lastCheck/skippedVersion) — localStorage `he_app_update_v1`;
 * - вне native не вызывается вообще (гейт в AppUpdateBanner).
 *
 * Источник по умолчанию — latest-релиз репозитория, приоритет:
 * api.github.com → зеркало ungh.cc (тот же релиз, другие имена полей);
 * переопределяется переменной сборки VITE_APP_UPDATE_URL (например, JSON на
 * своём хостинге, тогда источник один).
 * Ожидаемый формат ответа: GitHub Release ({ tag_name, assets[], body }),
 * ответ ungh.cc ({ release: { tag, assets[].downloadUrl } }) либо плоский
 * { version, apkUrl, notes? }.
 */

export interface UpdateAsset {
  name?: string;
  /** GitHub REST: числовой id ассета (нужен для API-редиректа на CDN). */
  id?: number;
  browser_download_url?: string;
  /** ungh.cc отдаёт то же поле под этим именем. */
  downloadUrl?: string;
}

export interface UpdateRelease {
  /** Версия без префикса v: "3.0.1". */
  version: string;
  /** Прямая ссылка на .apk (полное обновление). */
  apkUrl: string;
  /** Прямая ссылка на web-bundle .zip (быстрое OTA) или null. */
  bundleUrl: string | null;
  notes: string;
  /** id ассетов из GitHub REST — для резолва CDN без github.com. */
  apkAssetId?: number;
  bundleAssetId?: number;
  /** Windows-установщик (.exe) для desktop-версии; есть только у релизов с Windows-сборкой. */
  windowsUrl?: string;
  windowsAssetId?: number;
}

export const UPDATE_STATE_KEY = 'he_app_update_v1';
/** Пауза между авто-проверками: сутки. */
export const UPDATE_CHECK_INTERVAL_MS = 24 * 3600 * 1000;

const REPO = 'thodstein/BodyBuildHealth';
/**
 * Фид обновлений — несколько независимых источников. api.github.com отдаёт
 * 60 запросов/час на IP и в части сетей недоступен вовсе; ungh.cc — публичное
 * CORS-зеркало релизов GitHub без лимитов. Порядок = приоритет.
 */
const DEFAULT_ENDPOINTS = [
  `https://api.github.com/repos/${REPO}/releases/latest`,
  `https://ungh.cc/repos/${REPO}/releases/latest`,
];

/** URL фидов обновлений: env-оверрайд → GitHub API → зеркало. */
export function updateEndpoints(): string[] {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string> })?.env;
    if (env?.VITE_APP_UPDATE_URL) return [env.VITE_APP_UPDATE_URL];
  } catch {
    /* ignore */
  }
  return DEFAULT_ENDPOINTS;
}

/** Основной URL фида (совместимость с прежним API модуля). */
export function updateEndpoint(): string {
  return updateEndpoints()[0];
}

/** "v3.0.1 " → "3.0.1". */
export function parseVersionTag(tag: string): string {
  return (tag || '').trim().replace(/^[vV]/, '');
}

/** Числовое сравнение версий: 3.0.10 > 3.0.9 (строковое дало бы наоборот). */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const pa = parseVersionTag(a).split('.');
  const pb = parseVersionTag(b).split('.');
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = Number(pa[i]);
    const y = Number(pb[i]);
    const nx = Number.isFinite(x) ? x : 0;
    const ny = Number.isFinite(y) ? y : 0;
    if (nx > ny) return 1;
    if (nx < ny) return -1;
  }
  return 0;
}

/** True, когда latest строго новее installed. Пустые входы = false. */
export function isNewerVersion(latest: string, installed: string): boolean {
  if (!latest || !installed) return false;
  if (!parseVersionTag(latest) || !parseVersionTag(installed)) return false;
  return compareVersions(latest, installed) === 1;
}

/**
 * URL ассета в обеих формах: GitHub REST кладёт browser_download_url,
 * зеркало ungh.cc — downloadUrl (те же байты, тот же адрес).
 */
export function assetUrl(asset: UpdateAsset): string {
  if (!asset || typeof asset !== 'object') return '';
  const url = asset.browser_download_url || asset.downloadUrl || '';
  return typeof url === 'string' ? url : '';
}

/**
 * Выбор APK из ассетов релиза: приоритет подписанному app-release.apk,
 * иначе первый .apk. Не-APK и записи без URL отбрасываются.
 */
export function pickApkAsset(assets: unknown): UpdateAsset | null {
  if (!Array.isArray(assets)) return null;
  const apks = (assets as UpdateAsset[]).filter(
    (a) => a && /\.apk($|\?)/i.test(a.name || '') && assetUrl(a).length > 0,
  );
  if (apks.length === 0) return null;
  return apks.find((a) => /release/i.test(a.name || '')) ?? apks[0];
}

export function pickApkAssetUrl(assets: unknown): string | null {
  const asset = pickApkAsset(assets);
  return asset ? assetUrl(asset) : null;
}

/**
 * Выбор web-бандла (.zip с dist) из ассетов релиза для OTA.
 * Имя канона: web-bundle-<tag>.zip (кладёт CI, см. android-apk.yml).
 */
export function pickBundleAsset(assets: unknown): UpdateAsset | null {
  if (!Array.isArray(assets)) return null;
  const found = (assets as UpdateAsset[]).find(
    (a) => a && /\.zip($|\?)/i.test(a.name || '') && /bundle/i.test(a.name || '') && assetUrl(a).length > 0,
  );
  return found ?? null;
}

export function pickBundleAssetUrl(assets: unknown): string | null {
  const asset = pickBundleAsset(assets);
  return asset ? assetUrl(asset) : null;
}

/**
 * Выбор Windows-установщика из ассетов релиза. Приоритет:
 * NSIS Setup (exe) → любой .exe с windows/x64 в имени → первый .exe.
 * Portable ZIP/APK/IPA и записи без URL отбрасываются.
 */
export function pickWindowsAsset(assets: unknown): UpdateAsset | null {
  if (!Array.isArray(assets)) return null;
  const exes = (assets as UpdateAsset[]).filter(
    (a) => a && /\.exe($|\?)/i.test(a.name || '') && assetUrl(a).length > 0,
  );
  if (exes.length === 0) return null;
  const setup = exes.filter((a) => /setup|installer/i.test(a.name || ''));
  const win = (setup.length > 0 ? setup : exes).filter((a) => /windows|win32|win64|x64|amd64/i.test(a.name || ''));
  return win[0] ?? setup[0] ?? exes[0];
}

export function pickWindowsAssetUrl(assets: unknown): string | null {
  const asset = pickWindowsAsset(assets);
  return asset ? assetUrl(asset) : null;
}

/**
 * Резолвер ссылки на ассет (Vercel): `github.com/.../releases/download/...`
 * в ряде сетей недоступен по 443, хотя api.github.com отвечает. Эндпоинт
 * превращает browser_download_url в подписанную CDN-ссылку
 * release-assets.githubusercontent.com (см. api/update-asset.ts).
 */
const DEFAULT_ASSET_RESOLVER = 'https://body-build-health.vercel.app/api/update-asset';
const REPO_SLUG = 'thodstein/BodyBuildHealth';

export function updateAssetResolverUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string> })?.env;
    if (env?.VITE_APP_UPDATE_ASSET_URL) return env.VITE_APP_UPDATE_ASSET_URL;
  } catch {
    /* ignore */
  }
  return DEFAULT_ASSET_RESOLVER;
}

/** API-URL ассета: с `Accept: application/octet-stream` отвечает 302 на CDN. */
export function assetApiUrl(assetId: number): string {
  return `https://api.github.com/repos/${REPO_SLUG}/releases/assets/${assetId}`;
}

interface NativeHttp {
  request?: (opts: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

/**
 * Нативный резолв (Android/iOS): CapacitorHttp делает HEAD с заголовком
 * `Accept: application/octet-stream` и `disableRedirects` — GitHub отвечает
 * 302, `Location` и есть подписанный CDN-URL. Не зависит от CORS и от
 * доступности github.com (api.github.com при этом обычно жив).
 */
async function resolveViaNativeApi(assetId: number): Promise<string | null> {
  if (!Number.isFinite(assetId) || assetId <= 0) return null;
  let http: NativeHttp | null = null;
  try {
    const core = await import('@capacitor/core');
    http = (core as unknown as { CapacitorHttp?: NativeHttp }).CapacitorHttp ?? null;
  } catch {
    return null;
  }
  if (!http?.request) return null;
  for (const method of ['HEAD', 'GET'] as const) {
    try {
      const res = await http.request({
        url: assetApiUrl(assetId),
        method,
        headers: { Accept: 'application/octet-stream' },
        disableRedirects: true,
        connectTimeout: 8000,
        readTimeout: 8000,
      });
      const status = Number(res?.status ?? 0);
      if (status >= 300 && status < 400) {
        const headers = (res?.headers ?? {}) as Record<string, string>;
        const location = headers.location || headers.Location || '';
        if (typeof location === 'string' && /^https:\/\//i.test(location)) return location;
      }
    } catch {
      /* пробуем следующий метод/фолбэк */
    }
  }
  return null;
}

/**
 * Зеркала на случай, если резолвер/CDN недоступны: прокси принимают полный
 * github-URL как путь. Не первый выбор — скорость и живучесть у CDN выше.
 */
const ASSET_MIRRORS = ['https://gh-proxy.com/', 'https://ghfast.top/'];

/** Ссылки на ассет в порядке попыток: CDN-резолв → зеркала → прямой GitHub. */
export function downloadUrlVariants(url: string): string[] {
  const u = (url || '').trim();
  if (!u) return [];
  if (!/^https:\/\/github\.com\/.+\/releases\/download\//i.test(u)) return [u];
  return [...ASSET_MIRRORS.map((mirror) => `${mirror}${u}`), u];
}

export interface ResolveDownloadOptions {
  /** id ассета из GitHub REST — включает нативный 302-резолв без сервера. */
  assetId?: number;
  fetchFn?: FetchFn;
  timeoutMs?: number;
}

/**
 * Асинхронно расширяет список ссылок: подписанный CDN-URL идёт первым, чтобы
 * скачивание не зависело от доступности github.com. Порядок: нативный
 * API-редирект → Vercel-резолвер → зеркала → прямой URL. Любой сбой не
 * блокирует обновление.
 */
export async function resolveDownloadUrls(url: string, options: ResolveDownloadOptions = {}): Promise<string[]> {
  const variants = downloadUrlVariants(url);
  if (variants.length === 0) return [];

  // 1) Нативный резолв: работает даже если Vercel/прокси недоступны.
  if (options.assetId) {
    const cdn = await resolveViaNativeApi(options.assetId);
    if (cdn) return [cdn, ...variants.filter((v) => v !== cdn)];
  }

  if (variants[0] === url) return variants; // не GitHub-ассет — резолвер не нужен

  // 2) Серверный резолвер (Vercel) — тот же 302, но без CapacitorHttp.
  const impl = options.fetchFn ?? (globalThis as unknown as { fetch?: FetchFn }).fetch;
  if (typeof impl !== 'function') return variants;
  const timeoutMs = options.timeoutMs ?? 8000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    try {
      ctrl.abort();
    } catch {
      /* ignore */
    }
  }, timeoutMs);
  try {
    const res = await impl(`${updateAssetResolverUrl()}?url=${encodeURIComponent(url)}`, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (res?.ok) {
      const data = (await res.json()) as { url?: unknown };
      if (typeof data?.url === 'string' && /^https:\/\//i.test(data.url)) {
        return [data.url, ...variants];
      }
    }
  } catch {
    /* резолвер недоступен — ниже зеркала */
  } finally {
    clearTimeout(timer);
  }
  return variants;
}

type FetchFn = (
  input: string,
  init?: Record<string, unknown>,
) => Promise<{
  ok: boolean;
  json: () => Promise<unknown>;
}>;

/**
 * Тело ответа → UpdateRelease. Понимает все формы фида: GitHub REST
 * (`tag_name` + `assets[].browser_download_url`), зеркало ungh.cc
 * (`{ release: { tag, assets[].downloadUrl } }`) и плоскую конфигурацию
 * (`{ version, apkUrl, notes }`) для self-hosted VITE_APP_UPDATE_URL.
 */
export function parseReleasePayload(payload: unknown): UpdateRelease | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as Record<string, unknown>;
  const inner = root.release && typeof root.release === 'object' ? (root.release as Record<string, unknown>) : root;
  const version = parseVersionTag(String(inner.tag_name ?? inner.tag ?? inner.version ?? ''));
  if (!version) return null;
  const explicit = typeof inner.apkUrl === 'string' && inner.apkUrl ? inner.apkUrl : null;
  const explicitWindows =
    typeof inner.windowsUrl === 'string'
      ? inner.windowsUrl
      : typeof inner.desktopUrl === 'string'
        ? inner.desktopUrl
        : null;
  const apkAsset = pickApkAsset(inner.assets);
  const bundleAsset = pickBundleAsset(inner.assets);
  const windowsAsset = pickWindowsAsset(inner.assets);
  const apkUrl = explicit ?? (apkAsset ? assetUrl(apkAsset) : null);
  const windowsUrl = explicitWindows ?? (windowsAsset ? assetUrl(windowsAsset) : null);
  if (!apkUrl && !windowsUrl) return null;
  const notes = String(inner.body ?? inner.notes ?? inner.markdown ?? '').slice(0, 2000);
  return {
    version,
    apkUrl: apkUrl ?? '',
    bundleUrl: bundleAsset ? assetUrl(bundleAsset) : null,
    notes,
    ...(apkAsset && typeof apkAsset.id === 'number' ? { apkAssetId: apkAsset.id } : {}),
    ...(bundleAsset && typeof bundleAsset.id === 'number' ? { bundleAssetId: bundleAsset.id } : {}),
    ...(windowsUrl ? { windowsUrl } : {}),
    ...(windowsAsset && typeof windowsAsset.id === 'number' ? { windowsAssetId: windowsAsset.id } : {}),
  };
}

/** Один фид со своим таймаутом: любая проблема сети/формы = null. */
async function fetchReleaseFrom(url: string, impl: FetchFn, timeoutMs: number): Promise<UpdateRelease | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    try {
      ctrl.abort();
    } catch {
      /* ignore */
    }
  }, timeoutMs);
  try {
    const res = await impl(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res || !res.ok) return null;
    return parseReleasePayload(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * latest-релиз с первого ответившего фида. Источники перебираются по
 * приоритету: api.github.com лимитирован (60/час на IP) и в части сетей
 * недоступен вовсе, зеркало отдаёт тот же релиз. Все упали = null.
 * Таймаут действует на каждый фид отдельно: зависший первый не съедает
 * шанс второго.
 */
export async function fetchLatestRelease(fetchFn?: FetchFn, timeoutMs = 8000): Promise<UpdateRelease | null> {
  const impl = fetchFn ?? (globalThis as unknown as { fetch?: FetchFn }).fetch;
  if (typeof impl !== 'function') return null;
  for (const url of updateEndpoints()) {
    const release = await fetchReleaseFrom(url, impl, timeoutMs);
    if (release) return release;
  }
  return null;
}

export interface UpdateCheckState {
  lastCheck: number;
  skippedVersion: string;
  /**
   * Человеческий итог последней проверки («Установлена последняя версия 3.0.20»,
   * «Нет связи с GitHub»…). Живёт в storage, чтобы настройки могли ответить на
   * вопрос «почему нет баннера», даже если тост не заметили.
   */
  lastResult: string;
}

/** Итог проверки для настроек: пишет writeUpdateState и рассылает событие. */
export const UPDATE_STATE_EVENT = 'he:update-state';

/** Состояние проверок (терпит битый storage — отдаёт дефолт). */
export function readUpdateState(): UpdateCheckState {
  const fallback: UpdateCheckState = {
    lastCheck: 0,
    skippedVersion: '',
    lastResult: '',
  };
  try {
    const raw = localStorage.getItem(UPDATE_STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UpdateCheckState>;
    return {
      lastCheck: typeof parsed.lastCheck === 'number' && Number.isFinite(parsed.lastCheck) ? parsed.lastCheck : 0,
      skippedVersion: typeof parsed.skippedVersion === 'string' ? parsed.skippedVersion : '',
      lastResult: typeof parsed.lastResult === 'string' ? parsed.lastResult : '',
    };
  } catch {
    return fallback;
  }
}

/** Частичное обновление состояния (merge, не затирает соседние поля). */
export function writeUpdateState(patch: Partial<UpdateCheckState>): void {
  try {
    const next = { ...readUpdateState(), ...patch };
    localStorage.setItem(UPDATE_STATE_KEY, JSON.stringify(next));
  } catch {
    /* quota/SSR — молча */
  }
  // Настройки слушают это событие: итог виден даже без тоста.
  try {
    window.dispatchEvent(new Event(UPDATE_STATE_EVENT));
  } catch {
    /* SSR/без window */
  }
}

/** True, когда с прошлой проверки прошло ≥ суток (или её не было). */
export function shouldCheckNow(now = Date.now()): boolean {
  const { lastCheck } = readUpdateState();
  if (!lastCheck) return true;
  return now - lastCheck >= UPDATE_CHECK_INTERVAL_MS;
}

/**
 * Ручная проверка обновлений из настроек.
 *
 * Проверка живёт в баннере (`AppUpdateBanner`) — там же скачивание и установка.
 * Дублировать этот поток в настройках нельзя: два места = две разные ошибки.
 * Поэтому кнопка в настройках лишь просит баннер проверить прямо сейчас.
 */
export const UPDATE_CHECK_EVENT = 'he:check-updates';

export function requestUpdateCheck(): void {
  try {
    window.dispatchEvent(new Event(UPDATE_CHECK_EVENT));
  } catch {
    /* SSR/без window — нечего проверять */
  }
}
