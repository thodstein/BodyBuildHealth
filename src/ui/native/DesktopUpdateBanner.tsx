/**
 * DesktopUpdateBanner.tsx — обновления Windows-версии Health Engine.
 *
 * Поток: версия из desktop-моста → фид GitHub Releases (windowsUrl — NSIS
 * Setup .exe) → баннер → скачивание с прогрессом в main-процессе → запуск
 * установщика и штатное закрытие приложения. Только платформа desktop:
 * на web/Telegram/APK возвращает null (там AppUpdateBanner / автообновление).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { getAppPlatform } from '../../core/app-platform';
import {
  fetchLatestRelease,
  isNewerVersion,
  readUpdateState,
  shouldCheckNow,
  writeUpdateState,
  UPDATE_CHECK_EVENT,
  type UpdateRelease,
} from '../../core/app-updater';
import {
  desktopDownloadAndInstallUpdate,
  desktopGetInfo,
  desktopInfoSync,
  desktopOnCheckUpdates,
  desktopOnUpdateProgress,
  getDesktopApi,
} from '../../core/desktop-bridge';
import { toastStore } from '../../core/toast';

type Phase = 'idle' | 'available' | 'downloading' | 'ready' | 'error';

function strings(en: boolean) {
  return en
    ? {
        title: (v: string) => `Update ${v} available`,
        sub: 'Windows installer — download and install without reinstalling manually',
        install: 'Download and install',
        later: 'Later',
        skip: 'Skip version',
        downloading: (p: number) => `Downloading installer… ${Math.round(p * 100)}%`,
        ready: 'Installer launched — the app will close to complete the update',
        hide: 'Hide',
        failed: (reason: string) => `Update failed: ${reason}`,
        retry: 'Retry',
        latest: (v: string) => `You have the latest version ${v}`,
        found: (v: string) => `Update ${v} available`,
        noVersion: 'Could not detect the app version',
        noFeed: 'Update server is unreachable',
        noInstaller: (v: string) => `Version ${v} is out, but the Windows installer is not published yet`,
      }
    : {
        title: (v: string) => `Доступно обновление ${v}`,
        sub: 'Установщик для Windows — скачать и установить в один клик',
        install: 'Скачать и установить',
        later: 'Позже',
        skip: 'Пропустить версию',
        downloading: (p: number) => `Скачивание установщика… ${Math.round(p * 100)}%`,
        ready: 'Установщик запущен — приложение закроется для завершения обновления',
        hide: 'Скрыть',
        failed: (reason: string) => `Не удалось обновить: ${reason}`,
        retry: 'Повторить',
        latest: (v: string) => `Установлена последняя версия ${v}`,
        found: (v: string) => `Доступна версия ${v}`,
        noVersion: 'Не удалось определить версию приложения',
        noFeed: 'Сервер обновлений недоступен',
        noInstaller: (v: string) => `Версия ${v} есть, но Windows-установщик ещё не опубликован`,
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
  cursor: 'pointer',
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
  cursor: 'pointer',
};

export const DesktopUpdateBanner: React.FC = () => {
  const [phase, setPhase] = useState<Phase>('idle');
  const [release, setRelease] = useState<UpdateRelease | null>(null);
  const [progress, setProgress] = useState(0);
  const [errorText, setErrorText] = useState('');
  const [dismissed, setDismissed] = useState(false);
  const en = typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('en');
  const T = strings(en);

  const runCheck = useCallback(async (manual: boolean) => {
    try {
      if (!manual && !shouldCheckNow()) return;
      const info = await desktopGetInfo();
      const installed = String(info?.version || desktopInfoSync()?.version || '').trim();
      if (!installed) {
        writeUpdateState({ lastResult: 'Версия не определилась — desktop-мост не ответил' });
        if (manual) toastStore.error('Не удалось узнать версию приложения');
        return;
      }
      const latest = await fetchLatestRelease();
      if (!latest) {
        writeUpdateState({ lastResult: 'Нет связи с сервером обновлений — проверка не удалась' });
        if (manual) toastStore.error('Не удалось проверить обновления — нет связи');
        return;
      }
      if (!isNewerVersion(latest.version, installed)) {
        writeUpdateState({
          lastCheck: Date.now(),
          lastResult: `Установлена последняя версия ${installed}`,
        });
        if (manual) toastStore.success(`Установлена последняя версия ${installed}`);
        return;
      }
      if (!latest.windowsUrl) {
        writeUpdateState({ lastResult: `Версия ${latest.version} есть, Windows-установщик не опубликован` });
        if (manual) toastStore.error(`Версия ${latest.version} есть, но Windows-установщик ещё не опубликован`);
        return;
      }
      if (!manual && readUpdateState().skippedVersion === latest.version) return;
      writeUpdateState({
        lastCheck: Date.now(),
        lastResult: `Доступна версия ${latest.version}`,
      });
      setRelease(latest);
      setErrorText('');
      setDismissed(false);
      setPhase('available');
      if (manual) toastStore.success(`Доступна версия ${latest.version}`);
    } catch {
      writeUpdateState({ lastResult: 'Проверка не удалась' });
      if (manual) toastStore.error('Не удалось проверить обновления');
    }
  }, []);

  useEffect(() => {
    if (getAppPlatform() !== 'desktop' || !getDesktopApi()) return;
    let alive = true;
    const check = (manual: boolean) => {
      if (!alive) return;
      void runCheck(manual);
    };
    check(false);
    const onManual = () => check(true);
    window.addEventListener(UPDATE_CHECK_EVENT, onManual);
    const offMenu = desktopOnCheckUpdates(() => check(true));
    const offProgress = desktopOnUpdateProgress((p) => {
      const value = Number(p?.percent);
      if (alive && Number.isFinite(value)) setProgress(Math.min(1, Math.max(0, value)));
    });
    return () => {
      alive = false;
      window.removeEventListener(UPDATE_CHECK_EVENT, onManual);
      if (typeof offMenu === 'function') offMenu();
      if (typeof offProgress === 'function') offProgress();
    };
  }, [runCheck]);

  if (getAppPlatform() !== 'desktop' || !getDesktopApi()) return null;
  if (dismissed || phase === 'idle' || !release) return null;

  const install = async () => {
    const url = release.windowsUrl;
    if (!url || phase === 'downloading') return;
    setErrorText('');
    setProgress(0);
    setPhase('downloading');
    const res = await desktopDownloadAndInstallUpdate(url);
    if (res.ok) {
      setPhase('ready');
    } else {
      setErrorText(res.error || 'unknown error');
      setPhase('error');
    }
  };

  const skip = () => {
    writeUpdateState({ skippedVersion: release.version });
    setPhase('idle');
  };

  return (
    <div style={cardStyle} role="status" aria-label="desktop-update" data-testid="desktop-update">
      <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>{T.title(release.version)}</div>
      <div style={{ fontSize: 12.5, color: 'rgba(226,236,255,0.78)', marginBottom: 10 }}>{T.sub}</div>

      {phase === 'downloading' ? (
        <div>
          <div style={{ fontSize: 12.5, marginBottom: 6 }}>{T.downloading(progress)}</div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            style={{ height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}
          >
            <div
              style={{
                height: '100%',
                width: `${Math.round(progress * 100)}%`,
                background: 'linear-gradient(135deg, var(--accent), var(--accent-2))',
                transition: 'width 0.2s ease',
              }}
            />
          </div>
        </div>
      ) : phase === 'ready' ? (
        <div
          style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}
        >
          <span style={{ fontSize: 12.5 }}>{T.ready}</span>
          <button type="button" style={btnGhost} onClick={() => setDismissed(true)}>
            {T.hide}
          </button>
        </div>
      ) : phase === 'error' ? (
        <div>
          <div style={{ fontSize: 12.5, color: '#ffb4b4', marginBottom: 8 }}>{T.failed(errorText)}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" style={btnPrimary} onClick={() => void install()}>
              {T.retry}
            </button>
            <button type="button" style={btnGhost} onClick={() => setDismissed(true)}>
              {T.later}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" style={btnPrimary} onClick={() => void install()}>
            {T.install}
          </button>
          <button type="button" style={btnGhost} onClick={() => setDismissed(true)}>
            {T.later}
          </button>
          <button type="button" style={btnGhost} onClick={skip}>
            {T.skip}
          </button>
        </div>
      )}
    </div>
  );
};
