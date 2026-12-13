/**
 * AppUpdateBanner.tsx — самообновление APK без сторов. ТОЛЬКО native.
 * В Telegram/web возвращает null (там обновления прилетают с сервера сами).
 *
 * Поток: версия из App.getInfo → фид GitHub Releases → баннер →
 * DownloadManager (плагин AppUpdater) → системный установщик.
 * Стили инлайн: styles-native.css — зона блочного агента, не трогаем.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAppPlatform } from '../../core/app-platform';
import {
  fetchLatestRelease,
  isNewerVersion,
  readUpdateState,
  resolveDownloadUrls,
  shouldCheckNow,
  writeUpdateState,
  UPDATE_CHECK_EVENT,
  type UpdateRelease,
} from '../../core/app-updater';
import { toastStore } from '../../core/toast';
import { withTimeoutOr } from '../../core/async-timeout';
import {
  getDeviceInfo,
  installDownloadedApk,
  openUnknownSourcesSettings,
  pollApkDownload,
  startApkDownload,
} from '../../core/native-bridge';
import {
  deleteLiveBundle,
  getLiveBundleId,
  isBundleCompatible,
  reloadToLiveBundle,
  stageLiveBundle,
} from '../../core/live-update';

type Phase = 'idle' | 'available' | 'downloading' | 'ready' | 'staged' | 'error';

/**
 * Бюджеты на нативные вызовы в проверке. Мост Capacitor может не ответить
 * вовсе — без таймаутов проверка висит до перезапуска: ни баннера, ни тоста,
 * ни `lastCheck`. Пользователь видит ровно «обновления не работают».
 */
const DEVICE_INFO_TIMEOUT_MS = 5000;
const LIVE_BUNDLE_TIMEOUT_MS = 4000;

function strings(en: boolean) {
  return en
    ? {
        title: (v: string) => `Update ${v} available`,
        sub: 'Without Play Market — download and install in one tap',
        update: 'Update',
        fastUpdate: 'Fast update (no reinstall)',
        apkInstead: 'Full APK instead',
        staged: 'Ready — restart the app to apply',
        restartNow: 'Restart now',
        later: 'Later',
        skip: 'Skip version',
        installing: (p: number) => `Downloading… ${Math.round(p * 100)}%`,
        install: 'Install',
        allowUnknown:
          'Installation is blocked — allow it: Settings → Apps → Health Engine → Install unknown apps, then tap Install again.',
        openSettings: 'Open settings',
        failed: 'Failed. Check the connection and free space, then try again.',
        retry: 'Retry',
      }
    : {
        title: (v: string) => `Доступно обновление ${v}`,
        sub: 'Без Play Market — скачать и поставить в один тап',
        update: 'Обновить',
        fastUpdate: 'Быстрое обновление (без переустановки)',
        apkInstead: 'Полный APK вместо',
        staged: 'Готово — перезапустите приложение',
        restartNow: 'Перезапустить сейчас',
        later: 'Позже',
        skip: 'Пропустить версию',
        installing: (p: number) => `Скачивание… ${Math.round(p * 100)}%`,
        install: 'Установить',
        allowUnknown:
          'Установка заблокирована — разрешите: Настройки → Приложения → Health Engine → Установка неизвестных приложений, затем нажмите «Установить» ещё раз.',
        openSettings: 'Открыть настройки',
        failed: 'Не получилось. Проверьте сеть и свободное место, попробуйте ещё раз.',
        retry: 'Повторить',
      };
}

const cardStyle: React.CSSProperties = {
  position: 'fixed',
  top: 'calc(env(safe-area-inset-top, 0px) + 10px)',
  left: 12,
  right: 12,
  zIndex: 9999,
  borderRadius: 18,
  padding: '12px 14px',
  background: 'rgba(9, 18, 34, 0.96)',
  border: '1px solid rgba(var(--accent-rgb, 201, 247, 58), 0.35)',
  boxShadow: '0 12px 40px rgba(0, 0, 0, 0.55)',
  color: '#f4f7ff',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', 'Segoe UI', Roboto, sans-serif",
};

const btnPrimary: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 16px',
  borderRadius: 12,
  border: 'none',
  fontWeight: 700,
  background: 'linear-gradient(135deg, var(--accent), var(--accent-2))',
  color: 'var(--accent-contrast)',
};

const btnGhost: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 12px',
  borderRadius: 12,
  border: '1px solid rgba(140, 190, 255, 0.25)',
  background: 'transparent',
  color: '#e2ecff',
};

export const AppUpdateBanner: React.FC = () => {
  const [phase, setPhase] = useState<Phase>('idle');
  const [release, setRelease] = useState<UpdateRelease | null>(null);
  const [progress, setProgress] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Быстрый путь (OTA-бандл) доступен: есть .zip + мажор совпал + ещё не стоит. */
  const [ota, setOta] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Очередь ссылок на APK: CDN → зеркала → прямой GitHub; индекс текущей. */
  const apkUrlsRef = useRef<string[]>([]);
  const apkUrlIndexRef = useRef(0);
  const en = typeof navigator !== 'undefined' && (navigator.language || '').startsWith('en');

  /** Явная проверка (в т.ч. из настроек): показывает результат даже без обновления. */
  const runCheck = useCallback(async (manual: boolean) => {
    try {
      if (!manual && !shouldCheckNow()) return;
      // Версию и активный OTA-бандл спрашиваем у натива ОГРАНИЧЕННО по времени:
      // зависший плагин иначе прячет и баннер, и тост, и запись lastCheck.
      const info = await withTimeoutOr(getDeviceInfo(), DEVICE_INFO_TIMEOUT_MS, null);
      const installed = (info?.appVersion || '').trim();
      // Без версии сборки сравнивать не с чем — тихо выходим (и не съедаем
      // суточное окно: следующий запуск попробует снова).
      if (!installed) {
        writeUpdateState({ lastResult: 'Версия не определилась — ядро приложения не ответило' });
        if (manual) toastStore.error('Не удалось узнать версию — приложение не ответило');
        return;
      }
      // Действующая версия = max(APK, применённый OTA): иначе после «быстрого
      // обновления» баннер продолжал бы звать на полный APK каждый день.
      const liveId = await withTimeoutOr(getLiveBundleId(), LIVE_BUNDLE_TIMEOUT_MS, null);
      const effective = liveId && isNewerVersion(liveId, installed) ? liveId : installed;
      const latest = await fetchLatestRelease();
      if (!latest) {
        // Неудачная проверка НЕ съедает суточное окно: иначе один запуск без
        // сети откладывал бы авто-обновление на сутки вперёд.
        writeUpdateState({ lastResult: 'Нет связи с сервером обновлений — проверка не удалась' });
        if (manual) toastStore.error('Не удалось проверить обновления — нет связи');
        return;
      }
      if (!isNewerVersion(latest.version, effective)) {
        writeUpdateState({
          lastCheck: Date.now(),
          lastResult: `Установлена последняя версия ${effective}`,
        });
        if (manual) toastStore.success(`✅ У вас последняя версия ${effective}`);
        return;
      }
      // Пропущенную версию не навязываем при фоновой проверке, но ручная
      // проверка — это явная просьба показать, что есть.
      if (!manual && readUpdateState().skippedVersion === latest.version) return;
      // Быстрый путь — только при совместимом мажоре и ещё не применённом бандле.
      writeUpdateState({
        lastCheck: Date.now(),
        lastResult: `Доступна версия ${latest.version}`,
      });
      setOta(Boolean(latest.bundleUrl && isBundleCompatible(latest.version, installed) && liveId !== latest.version));
      setRelease(latest);
      setPhase('available');
      if (manual) toastStore.success(`⬆️ Доступна версия ${latest.version}`);
    } catch {
      writeUpdateState({ lastResult: 'Проверка не удалась' });
      if (manual) toastStore.error('Не удалось проверить обновления');
    }
  }, []);

  useEffect(() => {
    if (getAppPlatform() !== 'native') return;
    void runCheck(false);
    const onManual = () => {
      void runCheck(true);
    };
    window.addEventListener(UPDATE_CHECK_EVENT, onManual);
    // Приложение может жить в памяти сутками: без проверки при возврате в
    // foreground «авто-обновление» ждало бы следующего холодного старта.
    // Суточное окно (shouldCheckNow) остаётся — лишних запросов нет.
    let removeResume: (() => void) | null = null;
    let disposed = false;
    void (async () => {
      try {
        const { App } = await import('@capacitor/app');
        const handle = await App.addListener('resume', () => {
          if (!disposed) void runCheck(false);
        });
        removeResume = () => {
          void handle?.remove?.();
        };
        if (disposed) removeResume();
      } catch {
        /* resume-триггер опционален */
      }
    })();
    return () => {
      disposed = true;
      window.removeEventListener(UPDATE_CHECK_EVENT, onManual);
      if (removeResume) removeResume();
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [runCheck]);

  if (getAppPlatform() !== 'native') return null;
  if (phase === 'idle' || !release) return null;
  const T = strings(en);

  const stopPoll = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const startApkFromCurrent = async (): Promise<void> => {
    const urls = apkUrlsRef.current;
    const url = urls[apkUrlIndexRef.current];
    if (!url) {
      setFailed(true);
      setPhase('error');
      return;
    }
    const id = await startApkDownload(url);
    if (id === null) {
      // Ссылка не принята DownloadManager'ом — сразу следующая.
      if (apkUrlIndexRef.current + 1 < urls.length) {
        apkUrlIndexRef.current += 1;
        await startApkFromCurrent();
        return;
      }
      setFailed(true);
      setPhase('error');
      return;
    }
    pollRef.current = setInterval(async () => {
      const st = await pollApkDownload(id);
      setProgress(st.progress);
      if (st.status === 'done') {
        stopPoll();
        setPhase('ready');
      } else if (st.status === 'failed') {
        stopPoll();
        // CDN/зеркало не отдало файл — пробуем следующую ссылку, а не
        // показываем тупик «не получилось» с первой попытки.
        if (apkUrlIndexRef.current + 1 < apkUrlsRef.current.length) {
          apkUrlIndexRef.current += 1;
          setProgress(0);
          void startApkFromCurrent();
          return;
        }
        setFailed(true);
        setPhase('error');
      }
    }, 1000);
  };

  const startDownload = async () => {
    setFailed(false);
    setBlocked(false);
    setOta(false);
    setPhase('downloading');
    setProgress(0);
    apkUrlsRef.current = await resolveDownloadUrls(release.apkUrl, { assetId: release.apkAssetId });
    apkUrlIndexRef.current = 0;
    await startApkFromCurrent();
  };

  const doInstall = async () => {
    setBlocked(false);
    const res = await installDownloadedApk();
    if (res === 'blocked') {
      setBlocked(true);
      return;
    }
    if (res === false) {
      setFailed(true);
      setPhase('error');
    }
    // true = системный установщик открыт, дальше ведёт Android.
  };

  /** Быстрый путь: скачать web-бандл и назначить следующим (без переустановки). */
  const startFastUpdate = async () => {
    if (!release?.bundleUrl) return;
    setFailed(false);
    setPhase('downloading');
    setProgress(0);
    // CDN-резолв → зеркала → прямой GitHub. После неудачи чистим бандл:
    // иначе следующий downloadBundle упадёт на ERROR_BUNDLE_EXISTS.
    const urls = await resolveDownloadUrls(release.bundleUrl, { assetId: release.bundleAssetId });
    for (const url of urls) {
      const ok = await stageLiveBundle(release.version, url, setProgress);
      if (ok) {
        setProgress(1);
        setPhase('staged');
        return;
      }
      await deleteLiveBundle(release.version);
      setProgress(0);
    }
    setFailed(true);
    setPhase('error');
  };

  return (
    <div style={cardStyle} role="alert" aria-label="app-update">
      <div style={{ fontWeight: 800, fontSize: 15 }}>{T.title(release.version)}</div>
      <div style={{ opacity: 0.75, fontSize: 12.5, marginTop: 2 }}>{T.sub}</div>
      {phase === 'downloading' && (
        <div
          style={{
            height: 8,
            borderRadius: 99,
            background: 'rgba(140,190,255,0.15)',
            marginTop: 10,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.round(progress * 100)}%`,
              height: '100%',
              background: 'linear-gradient(135deg, var(--accent), var(--accent-2))',
            }}
          />
        </div>
      )}
      {phase === 'available' && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {ota ? (
            <button style={btnPrimary} onClick={startFastUpdate}>
              {T.fastUpdate}
            </button>
          ) : (
            <button style={btnPrimary} onClick={startDownload}>
              {T.update}
            </button>
          )}
          {ota && (
            <button style={btnGhost} onClick={startDownload}>
              {T.apkInstead}
            </button>
          )}
          <button
            style={btnGhost}
            onClick={() => {
              setPhase('idle');
            }}
          >
            {T.later}
          </button>
          <button
            style={btnGhost}
            onClick={() => {
              writeUpdateState({ skippedVersion: release.version });
              setPhase('idle');
            }}
          >
            {T.skip}
          </button>
        </div>
      )}
      {phase === 'downloading' && (
        <div style={{ marginTop: 10, fontSize: 13, opacity: 0.9 }}>{T.installing(progress)}</div>
      )}
      {phase === 'ready' && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button style={btnPrimary} onClick={doInstall}>
            {T.install}
          </button>
        </div>
      )}
      {phase === 'staged' && (
        <div style={{ marginTop: 10 }}>
          <div style={{ opacity: 0.9, fontSize: 13 }}>{T.staged}</div>
          <button
            style={{ ...btnPrimary, marginTop: 8 }}
            onClick={() => {
              void reloadToLiveBundle();
            }}
          >
            {T.restartNow}
          </button>
        </div>
      )}
      {blocked && (
        <div style={{ marginTop: 10, fontSize: 13 }}>
          <div style={{ opacity: 0.9 }}>{T.allowUnknown}</div>
          <button
            style={{ ...btnGhost, marginTop: 8 }}
            onClick={() => {
              void openUnknownSourcesSettings();
            }}
          >
            {T.openSettings}
          </button>
        </div>
      )}
      {phase === 'error' && (
        <div style={{ marginTop: 10, fontSize: 13 }}>
          <div style={{ opacity: 0.9 }}>{T.failed}</div>
          <button style={{ ...btnGhost, marginTop: 8 }} onClick={startDownload}>
            {T.retry}
          </button>
        </div>
      )}
    </div>
  );
};
