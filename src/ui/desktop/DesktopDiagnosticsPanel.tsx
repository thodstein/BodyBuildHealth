/**
 * DesktopDiagnosticsPanel.tsx — «Локальная диагностика» Windows-версии.
 *
 * JSONL-журнал событий Electron лежит в `userData/diagnostics` (без сети).
 * Панель умеет открыть папку журналов, скачать текстовый бандл
 * `health-engine-diagnostics.txt` через системный диалог сохранения
 * (`desktopSaveTextFile`) и открыть общую папку данных приложения.
 *
 * Все строки — через pick(locale, RU, EN). Ошибки моста показываются в
 * `.d-error-state`, успех — статусом «Сохранено»/«Папка открыта».
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  desktopGetDiagnosticsBundle,
  desktopOpenDataFolder,
  desktopOpenDiagnosticsFolder,
  desktopSaveTextFile,
} from '../../core/desktop-bridge';
import { pick, useLocale, type Locale } from '../../data/interactions-labels';

export interface DesktopDiagnosticsPanelProps {
  locale?: Locale;
}

export const DIAGNOSTICS_FILE_NAME = 'health-engine-diagnostics.txt';

type BusyKind = 'download' | 'open-folder' | 'open-data' | null;

function errorText(error: unknown): string {
  if (typeof error === 'string') return error.trim();
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message.trim();
  }
  return '';
}

export const DesktopDiagnosticsPanel: React.FC<DesktopDiagnosticsPanelProps> = ({ locale: localeProp }) => {
  const hookLocale = useLocale();
  const locale: Locale = localeProp ?? hookLocale;
  const [busy, setBusy] = useState<BusyKind>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const aliveRef = useRef(true);
  const busyRef = useRef<BusyKind>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const begin = useCallback((kind: Exclude<BusyKind, null>): boolean => {
    if (busyRef.current) return false;
    busyRef.current = kind;
    if (aliveRef.current) {
      setBusy(kind);
      setStatus(null);
      setError(null);
    }
    return true;
  }, []);

  const finish = useCallback(() => {
    busyRef.current = null;
    if (aliveRef.current) setBusy(null);
  }, []);

  const handleDownload = useCallback(async () => {
    if (!begin('download')) return;
    try {
      const bundle = await desktopGetDiagnosticsBundle();
      if (!aliveRef.current) return;
      if (!bundle || bundle.ok !== true) {
        setError(
          errorText(bundle?.error) ||
            pick(locale, 'Не удалось получить диагностический журнал', 'Could not get the diagnostics log'),
        );
        return;
      }
      const text = typeof bundle.text === 'string' ? bundle.text : '';
      const res = await desktopSaveTextFile(DIAGNOSTICS_FILE_NAME, text);
      if (!aliveRef.current) return;
      if (res?.saved === true) {
        setStatus(pick(locale, 'Сохранено', 'Saved'));
        return;
      }
      if (res?.canceled === true) {
        setStatus(pick(locale, 'Сохранение отменено', 'Save cancelled'));
        return;
      }
      setError(
        errorText(res?.error) ||
          pick(locale, 'Не удалось сохранить журнал диагностики', 'Could not save the diagnostics log'),
      );
    } catch (err) {
      if (aliveRef.current) {
        setError(
          errorText(err) ||
            pick(locale, 'Не удалось сохранить журнал диагностики', 'Could not save the diagnostics log'),
        );
      }
    } finally {
      finish();
    }
  }, [begin, finish, locale]);

  const handleOpenFolder = useCallback(async () => {
    if (!begin('open-folder')) return;
    try {
      const res = await desktopOpenDiagnosticsFolder();
      if (!aliveRef.current) return;
      if (res && res.ok === true) {
        setStatus(pick(locale, 'Папка открыта', 'Folder opened'));
      } else {
        setError(
          errorText(res?.error) ||
            pick(locale, 'Не удалось открыть папку диагностики', 'Could not open the diagnostics folder'),
        );
      }
    } catch (err) {
      if (aliveRef.current) {
        setError(
          errorText(err) ||
            pick(locale, 'Не удалось открыть папку диагностики', 'Could not open the diagnostics folder'),
        );
      }
    } finally {
      finish();
    }
  }, [begin, finish, locale]);

  const handleOpenDataFolder = useCallback(async () => {
    if (!begin('open-data')) return;
    try {
      const ok = await desktopOpenDataFolder();
      if (!aliveRef.current) return;
      if (ok === true) {
        setStatus(pick(locale, 'Папка открыта', 'Folder opened'));
      } else {
        setError(pick(locale, 'Не удалось открыть папку данных', 'Could not open the data folder'));
      }
    } catch (err) {
      if (aliveRef.current) {
        setError(errorText(err) || pick(locale, 'Не удалось открыть папку данных', 'Could not open the data folder'));
      }
    } finally {
      finish();
    }
  }, [begin, finish, locale]);

  const disabled = busy !== null;

  return (
    <div className="d-diagnostics-panel" data-desktop-diagnostics-panel="">
      <div className="d-settings-row" data-settings-row="diagnostics-local">
        <div className="d-settings-row-label">
          <span>{pick(locale, 'Локальная диагностика', 'Local diagnostics')}</span>
          <small>
            {pick(
              locale,
              'JSONL-журнал в userData/diagnostics — локально, без сети',
              'JSONL log in userData/diagnostics — local only, no network',
            )}
          </small>
        </div>
        <div className="d-settings-row-control">
          <button
            type="button"
            className="d-btn"
            data-diagnostics-download=""
            disabled={disabled}
            onClick={() => void handleDownload()}
          >
            {busy === 'download'
              ? pick(locale, 'Сохранение…', 'Saving…')
              : pick(locale, 'Скачать журнал', 'Download log')}
          </button>
          <button
            type="button"
            className="d-btn d-btn-ghost"
            data-diagnostics-open-folder=""
            disabled={disabled}
            onClick={() => void handleOpenFolder()}
          >
            {pick(locale, 'Открыть папку', 'Open folder')}
          </button>
          <button
            type="button"
            className="d-btn d-btn-ghost"
            data-diagnostics-open-data=""
            disabled={disabled}
            onClick={() => void handleOpenDataFolder()}
          >
            {pick(locale, 'Открыть папку данных', 'Open data folder')}
          </button>
        </div>
      </div>

      {error ? (
        <div className="d-error-state" data-diagnostics-error="" role="alert">
          <div className="d-error-title">
            {pick(locale, 'Не удалось выполнить действие', 'Could not complete the action')}
          </div>
          <p className="d-error-text">{error}</p>
        </div>
      ) : null}

      {status ? (
        <p className="d-settings-note" role="status" aria-live="polite" data-diagnostics-status="">
          {status}
        </p>
      ) : null}
    </div>
  );
};
