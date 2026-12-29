/**
 * DesktopUpdateBanner.tsx — баннер автообновления Windows-версии Health Engine.
 *
 * Источник правды — main-процесс: он сам проверяет обновления, скачивает
 * установщик, проверяет SHA-256/подпись и ставит его при выходе. Баннер только
 * показывает DesktopUpdateStatus из desktop-моста, даёт перезапустить сразу
 * (ready) или повторить проверку после ошибки. Обновления обязательные:
 * «Пропустить версию» и «Позже» во время скачивания отсутствуют. Скрыть можно
 * только готовое/устанавливаемое/ошибочное состояние; установка при выходе
 * происходит в любом случае. Только платформа desktop: на web/APK/Telegram — null.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAppPlatform } from '../../core/app-platform';
import {
  desktopCheckUpdate,
  desktopGetUpdateState,
  desktopInstallUpdate,
  desktopOnUpdateStatus,
  getDesktopApi,
  type DesktopUpdateStatus,
} from '../../core/desktop-bridge';
import { desktopUpdateErrorText, desktopUpdatePercent, desktopUpdateSignatureNote } from '../desktop/update-text';

const VISIBLE_PHASES = new Set<DesktopUpdateStatus['phase']>([
  'available',
  'downloading',
  'verifying',
  'ready',
  'installing',
  'error',
]);

function strings(en: boolean) {
  return en
    ? {
        titleAvailable: (v: string) => `Update ${v} available`,
        titleDownloading: (v: string) => `Downloading update ${v}`,
        titleVerifying: (v: string) => `Verifying update ${v}`,
        titleReady: (v: string) => `Update ${v} is ready to install`,
        titleInstalling: (v: string) => `Installing update ${v}`,
        titleError: (v: string) => `Update to ${v} failed`,
        subAvailable:
          'The update is mandatory: the installer downloads automatically and is applied when you exit the app.',
        subDownloading: (pct: number) => `Downloading installer… ${pct}%`,
        subVerifying: 'Verifying installer integrity and signature…',
        subReady: 'Restart the app to install now, or the update will be applied automatically when you exit.',
        subInstalling: 'Installing the update… the app will close and restart',
        restart: 'Restart and update',
        hide: 'Hide',
        retry: 'Retry',
        progressLabel: 'Update download progress',
      }
    : {
        titleAvailable: (v: string) => `Доступно обновление ${v}`,
        titleDownloading: (v: string) => `Скачиваем обновление ${v}`,
        titleVerifying: (v: string) => `Проверяем обновление ${v}`,
        titleReady: (v: string) => `Обновление ${v} готово к установке`,
        titleInstalling: (v: string) => `Устанавливаем обновление ${v}`,
        titleError: (v: string) => `Не удалось обновить до ${v}`,
        subAvailable:
          'Обновление обязательное: установщик скачается автоматически и установится при выходе из приложения.',
        subDownloading: (pct: number) => `Скачивание установщика… ${pct}%`,
        subVerifying: 'Проверяем целостность и подпись установщика…',
        subReady:
          'Перезапустите приложение, чтобы установить сейчас, или обновление установится автоматически при выходе.',
        subInstalling: 'Устанавливаем обновление… приложение закроется и перезапустится',
        restart: 'Перезапустить и обновить',
        hide: 'Скрыть',
        retry: 'Повторить',
        progressLabel: 'Прогресс скачивания обновления',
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

const subStyle: React.CSSProperties = {
  fontSize: 12.5,
  color: 'rgba(226, 236, 255, 0.78)',
  marginBottom: 10,
  lineHeight: 1.4,
};

const noteStyle: React.CSSProperties = {
  fontSize: 12,
  color: 'rgba(226, 236, 255, 0.78)',
  marginBottom: 8,
  lineHeight: 1.4,
};

const errorStyle: React.CSSProperties = {
  fontSize: 12.5,
  color: '#ffb4b4',
  marginBottom: 8,
  lineHeight: 1.4,
};

function isBannerVisible(status: DesktopUpdateStatus | null): status is DesktopUpdateStatus {
  if (!status || typeof status !== 'object') return false;
  if (!VISIBLE_PHASES.has(status.phase)) return false;
  const latest = String(status.latestVersion || '').trim();
  if (!latest) return false;
  // Ошибка проверки без версии (например, офлайн) остаётся в карточке настроек.
  if (status.phase === 'error') return true;
  const current = String(status.currentVersion || '').trim();
  return latest !== current;
}

export const DesktopUpdateBanner: React.FC = () => {
  const en = typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('en');
  const T = strings(en);
  const supported = getAppPlatform() === 'desktop' && !!getDesktopApi();

  const [status, setStatus] = useState<DesktopUpdateStatus | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installError, setInstallError] = useState('');
  const [installBusy, setInstallBusy] = useState(false);
  const [retryBusy, setRetryBusy] = useState(false);
  const statusRef = useRef<DesktopUpdateStatus | null>(null);
  const aliveRef = useRef(true);

  const applyStatus = useCallback((next: DesktopUpdateStatus | null | undefined) => {
    if (!next || typeof next !== 'object') return;
    const prev = statusRef.current;
    statusRef.current = next;
    const phaseChanged = !prev || prev.phase !== next.phase;
    const versionChanged = !prev || String(prev.latestVersion || '') !== String(next.latestVersion || '');
    if (phaseChanged || versionChanged) {
      setDismissed(false);
      setInstallError('');
    }
    setStatus(next);
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    if (!supported) {
      return () => {
        aliveRef.current = false;
      };
    }
    let alive = true;
    let off: (() => void) | null = null;
    try {
      off = desktopOnUpdateStatus((next) => {
        if (alive) applyStatus(next);
      });
    } catch {
      off = null;
    }
    try {
      void Promise.resolve(desktopGetUpdateState())
        .then((initial) => {
          if (alive) applyStatus(initial);
        })
        .catch(() => {});
    } catch {
      /* мост недоступен — остаёмся без статуса */
    }
    return () => {
      alive = false;
      aliveRef.current = false;
      try {
        if (typeof off === 'function') off();
      } catch {
        /* ignore */
      }
    };
  }, [supported, applyStatus]);

  if (!supported || dismissed || !isBannerVisible(status)) return null;

  const phase = status.phase;
  const version = String(status.latestVersion || '').trim();
  const pct = desktopUpdatePercent(status.percent);
  const signatureNote = phase === 'ready' ? desktopUpdateSignatureNote(status, en) : '';
  const errorText = phase === 'error' ? desktopUpdateErrorText(status.errorCode || '', status.error || '', en) : '';

  let title = T.titleAvailable(version);
  let sub = T.subAvailable;
  if (phase === 'downloading') {
    title = T.titleDownloading(version);
    sub = T.subDownloading(pct);
  } else if (phase === 'verifying') {
    title = T.titleVerifying(version);
    sub = T.subVerifying;
  } else if (phase === 'ready') {
    title = T.titleReady(version);
    sub = T.subReady;
  } else if (phase === 'installing') {
    title = T.titleInstalling(version);
    sub = T.subInstalling;
  } else if (phase === 'error') {
    title = T.titleError(version);
    sub = '';
  }

  const handleRestart = async () => {
    if (installBusy) return;
    setInstallBusy(true);
    setInstallError('');
    try {
      const res = await desktopInstallUpdate();
      if (!res || res.ok !== true) {
        const detail = res && typeof res.error === 'string' ? res.error.trim() : '';
        if (aliveRef.current) setInstallError(detail || desktopUpdateErrorText('install', '', en));
      }
    } catch {
      if (aliveRef.current) setInstallError(desktopUpdateErrorText('install', '', en));
    } finally {
      if (aliveRef.current) setInstallBusy(false);
    }
  };

  const handleRetry = async () => {
    if (retryBusy) return;
    setRetryBusy(true);
    try {
      const next = await desktopCheckUpdate();
      if (aliveRef.current) applyStatus(next);
    } catch {
      /* статус ошибки остаётся на экране */
    } finally {
      if (aliveRef.current) setRetryBusy(false);
    }
  };

  return (
    <div
      className="d-update-banner"
      style={cardStyle}
      role="status"
      aria-label="desktop-update"
      data-testid="desktop-update"
    >
      <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>{title}</div>
      {sub ? <div style={subStyle}>{sub}</div> : null}

      {phase === 'downloading' ? (
        <div
          role="progressbar"
          aria-label={T.progressLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          style={{ height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}
        >
          <div
            style={{
              height: '100%',
              width: `${pct}%`,
              background: 'linear-gradient(135deg, var(--accent), var(--accent-2))',
              transition: 'width 0.2s ease',
            }}
          />
        </div>
      ) : null}

      {phase === 'ready' ? (
        <>
          {signatureNote ? (
            <div data-testid="desktop-update-signature" style={noteStyle}>
              {signatureNote}
            </div>
          ) : null}
          {installError ? (
            <div role="alert" style={errorStyle}>
              {installError}
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              style={{ ...btnPrimary, opacity: installBusy ? 0.6 : 1 }}
              disabled={installBusy}
              onClick={() => void handleRestart()}
            >
              {T.restart}
            </button>
            <button type="button" style={btnGhost} onClick={() => setDismissed(true)}>
              {T.hide}
            </button>
          </div>
        </>
      ) : null}

      {phase === 'installing' ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" style={btnGhost} onClick={() => setDismissed(true)}>
            {T.hide}
          </button>
        </div>
      ) : null}

      {phase === 'error' ? (
        <div>
          <div style={errorStyle}>{errorText}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              style={{ ...btnPrimary, opacity: retryBusy ? 0.6 : 1 }}
              disabled={retryBusy}
              onClick={() => void handleRetry()}
            >
              {T.retry}
            </button>
            <button type="button" style={btnGhost} onClick={() => setDismissed(true)}>
              {T.hide}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
