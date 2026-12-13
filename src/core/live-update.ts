/**
 * live-update.ts — OTA-подтягивание web-файлов внутрь установленного APK.
 *
 * Принцип как в TG Mini App (свежий dist без переустановки), но офлайн
 * не умирает: новый бандл применяется поверх, а встроенный dist остаётся
 * фолбэком (авто-откат по readyTimeout, если бандл не стартовал).
 *
 * Контракт:
 * - вне native каждый метод = null/false, исключений наружу нет;
 * - сеть/натив изолированы, чистые решения (какой бандл ставить) — в вызывателе;
 * - ready() вызывать один раз после успешного старта (main.tsx, native).
 */

import { isNewerVersion } from './app-updater';
import { withTimeout } from './async-timeout';

/**
 * Мост Capacitor иногда не отвечает вовсе. На пути к результату (проверка
 * обновлений, старт) такие вызовы ждём ограниченно — иначе «тихий» висяк:
 * ни баннера, ни тоста, ни записи lastCheck.
 */
const PLUGIN_QUERY_TIMEOUT_MS = 4000;
const PLUGIN_CALL_TIMEOUT_MS = 6000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LiveUpdatePlugin = any;

/**
 * Прокси Capacitor — thenable: если async-функция возвращает его напрямую,
 * Promise-ассимиляция вызывает `.then`, которого у плагина нет, и на старте
 * появляется unhandled rejection `LiveUpdate.then() is not implemented`.
 * Поэтому отдаём обычный объект-обёртку, а не сам прокси.
 */
interface LiveUpdateHandle {
  plugin: LiveUpdatePlugin;
}

async function liveUpdate(): Promise<LiveUpdateHandle | null> {
  try {
    const { isCapacitorNative } = await import('./app-platform');
    if (!isCapacitorNative()) return null;
    const { Capacitor } = await import('@capacitor/core');
    // Без нативной регистрации любой вызов прокси уходит в «not implemented».
    if (!Capacitor.isPluginAvailable('LiveUpdate')) return null;
    const mod = await import('@capawesome/capacitor-live-update');
    return mod.LiveUpdate ? { plugin: mod.LiveUpdate } : null;
  } catch {
    return null;
  }
}

/** Id текущего бандла (null = встроенный dist или не-native). */
export async function getLiveBundleId(): Promise<string | null> {
  try {
    const live = await liveUpdate();
    if (!live) return null;
    const ret = await withTimeout<{ bundleId?: string } | null>(
      live.plugin.getCurrentBundle(),
      PLUGIN_QUERY_TIMEOUT_MS,
      'LiveUpdate.getCurrentBundle',
    );
    const id = String(ret?.bundleId ?? '');
    return id ? id : null;
  } catch {
    return null;
  }
}

/**
 * Совместимость бандла с нативной оболочкой: совпадение мажора.
 * Натив меняется редко и только добавлением; мажор = ломающие изменения
 * натива → тогда только полное обновление APK, не OTA.
 */
export function isBundleCompatible(bundleVersion: string, nativeVersion: string): boolean {
  try {
    const norm = (v: string) => (v || '').trim().replace(/^[vV]/, '');
    const b = norm(bundleVersion).split('.')[0];
    const n = norm(nativeVersion).split('.')[0];
    if (!b || !n) return false;
    return b === n;
  } catch {
    return false;
  }
}

/**
 * Скачать self-hosted бандл и назначить следующим.
 * @returns true — staged, перезапустите приложение (или reload).
 */
export async function stageLiveBundle(
  bundleId: string,
  url: string,
  onProgress?: (progress: number) => void,
): Promise<boolean> {
  try {
    const live = await liveUpdate();
    if (!live || !bundleId || !url) return false;
    const plugin = live.plugin;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let handle: any = null;
    try {
      handle = await plugin.addListener(
        'downloadBundleProgress',
        (ev: { percent?: number; progress?: number; downloadedBytes?: number; totalBytes?: number }) => {
          try {
            // Плагин отдаёт `progress` (0..1) + байты; `percent` — на всякий случай
            // для старых версий. Раньше читали только несуществующий percent,
            // поэтому полоса всегда стояла на 0 %.
            const total = Number(ev?.totalBytes ?? 0);
            const downloaded = Number(ev?.downloadedBytes ?? 0);
            const raw = Number(ev?.progress ?? ev?.percent ?? (total > 0 ? downloaded / total : 0));
            const p = Number.isFinite(raw) ? raw : 0;
            onProgress?.(Math.min(1, Math.max(0, p > 1 ? p / 100 : p)));
          } catch {
            /* ignore */
          }
        },
      );
    } catch {
      /* прогресс опционален */
    }
    try {
      await plugin.downloadBundle({ url, bundleId });
      await withTimeout(plugin.setNextBundle({ bundleId }), PLUGIN_CALL_TIMEOUT_MS, 'LiveUpdate.setNextBundle');
      return true;
    } finally {
      try {
        await handle?.remove();
      } catch {
        /* ignore */
      }
    }
  } catch {
    return false;
  }
}

/** Удалить скачанный бандл (перед повторной попыткой с другого зеркала:
 *  downloadBundle падает на ERROR_BUNDLE_EXISTS, если папка уже есть). */
export async function deleteLiveBundle(bundleId: string): Promise<boolean> {
  try {
    const live = await liveUpdate();
    if (!live || !bundleId) return false;
    await withTimeout(live.plugin.deleteBundle({ bundleId }), PLUGIN_CALL_TIMEOUT_MS, 'LiveUpdate.deleteBundle');
    return true;
  } catch {
    return false;
  }
}

/** Перезагрузить WebView на staged-бандл (состояние вкладки потеряется). */
export async function reloadToLiveBundle(): Promise<boolean> {
  try {
    const live = await liveUpdate();
    if (!live) return false;
    await withTimeout(live.plugin.reload(), PLUGIN_CALL_TIMEOUT_MS, 'LiveUpdate.reload');
    return true;
  } catch {
    return false;
  }
}

/** «Приложение живо» — сбрасывает readyTimeout, отменяет авто-откат. */
export async function markAppReady(): Promise<void> {
  try {
    const live = await liveUpdate();
    if (!live) return;
    await withTimeout(live.plugin.ready(), PLUGIN_QUERY_TIMEOUT_MS, 'LiveUpdate.ready');
  } catch {
    /* ignore */
  }
}

/** Откат на встроенный dist (например, кнопка «починить» в настройках). */
export async function resetToBuiltInBundle(): Promise<boolean> {
  try {
    const live = await liveUpdate();
    if (!live) return false;
    await withTimeout(live.plugin.reset(), PLUGIN_QUERY_TIMEOUT_MS, 'LiveUpdate.reset');
    return true;
  } catch {
    return false;
  }
}

const RESET_GUARD_KEY = 'he_ota_reset_guard_v1';

/** Версия установленного APK (versionName) или '' вне native/при сбое. */
async function installedApkVersion(): Promise<string> {
  try {
    const { isCapacitorNative } = await import('./app-platform');
    if (!isCapacitorNative()) return '';
    const { App } = await import('@capacitor/app');
    const info = await withTimeout(App.getInfo(), PLUGIN_QUERY_TIMEOUT_MS, 'App.getInfo');
    return String(info?.version ?? '').trim();
  } catch {
    return '';
  }
}

/** Похоже на версию (иначе сравнивать нечего). */
function isVersionLike(v: string): boolean {
  return /^\d+(\.\d+)+$/.test((v || '').trim().replace(/^[vV]/, ''));
}

/**
 * Нужно ли сбросить активный OTA-бандл на встроенный dist.
 *
 * - бандл НОВЕЕ установленного APK → это и есть обновление, не трогаем;
 * - бандл не новее APK (равен или старше) → устарел: APK уже содержит эти файлы.
 *
 * Пустые/нечисловые версии = не трогаем (сравнивать нечего, риск откатить
 * живое обновление выше пользы).
 */
export function shouldResetOtaBundle(bundleId: string, apkVersion: string): boolean {
  const b = (bundleId || '').trim();
  const a = (apkVersion || '').trim();
  if (!b || !a) return false;
  if (!isVersionLike(b) || !isVersionLike(a)) return false;
  return !isNewerVersion(b, a);
}

function readResetGuard(): string {
  try {
    return localStorage.getItem(RESET_GUARD_KEY) || '';
  } catch {
    return '';
  }
}

function writeResetGuard(apkVersion: string): void {
  try {
    localStorage.setItem(RESET_GUARD_KEY, apkVersion);
  } catch {
    /* ignore */
  }
}

/**
 * OTA-бандл живёт в данных приложения и переживает установку нового APK:
 * скачанный однажды бандл молча перекрывает свежий встроенный dist, и правки
 * из новой сборки «не приезжают» — приложение выглядит так же, как до фикса.
 *
 * Решение — по версиям (см. shouldResetOtaBundle), а НЕ по метке сборки
 * `__APP_BUILD__`: метка меняется на каждой сборке, включая сам OTA-бандл,
 * поэтому по ней каждый только что применённый бандл сбрасывался при первом
 * же перезапуске — «быстрое обновление» откатывалось само, и перезапуск
 * возвращал старую версию.
 *
 * Возвращает true, если нужен reload (вызывающий делает reloadToLiveBundle()).
 */
export async function resetStaleOtaBundle(): Promise<boolean> {
  try {
    const bundleId = (await getLiveBundleId()) || '';
    if (!bundleId) return false; // встроенный dist — сбрасывать нечего
    const apkVersion = await installedApkVersion();
    if (!shouldResetOtaBundle(bundleId, apkVersion)) return false;
    // Один сброс на версию APK: если reset() почему-то не сработал, цикла
    // «сброс → reload → сброс» не будет.
    if (readResetGuard() === apkVersion) return false;
    writeResetGuard(apkVersion);
    return await resetToBuiltInBundle();
  } catch {
    return false;
  }
}

/** Версия активного OTA-бандла (для диагностики/баннера обновлений). */
export async function describeLiveBundle(): Promise<string> {
  const id = await getLiveBundleId();
  return id ? `OTA ${id}` : 'встроенный dist';
}
