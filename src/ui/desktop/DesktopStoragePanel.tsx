/**
 * DesktopStoragePanel.tsx — «Данные → Хранилище» Windows-версии.
 *
 * Показывает занятое место в localStorage (ключи/байты и разбивку по префиксам
 * `he_desktop_`, `he_`, прочее) и видео подходов из IndexedDB: список с
 * размерами и датами, удаление ролика, очистку старых (>30 дней) и честную
 * пометку, что ролики входят в полную резервную копию (JSON) в пределах лимита.
 *
 * Все строки — через pick(locale, RU, EN); вне desktop-моста панель работает
 * как обычный React-компонент (localStorage/IndexedDB — браузерные API).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildBackupVideoNotice,
  deleteApproachVideo,
  estimateLocalStorageBytes,
  formatBytes,
  listApproachVideos,
  pruneApproachVideos,
  summarizeLocalStorageByPrefix,
  type DesktopApproachVideo,
  type LocalStorageEstimate,
  type LocalStoragePrefixSummary,
} from '../../core/desktop-storage';
import { pick, useLocale, type Locale } from '../../data/interactions-labels';
import { DesktopBanner } from './DesktopBanner';

export interface DesktopStoragePanelProps {
  locale?: Locale;
}

const STORAGE_PREFIXES: readonly string[] = ['he_desktop_', 'he_'];
const PRUNE_KEEP_DAYS = 30;

function readLocalEstimate(): LocalStorageEstimate {
  try {
    return estimateLocalStorageBytes();
  } catch {
    return { keys: 0, bytes: 0 };
  }
}

function readLocalPrefixes(): LocalStoragePrefixSummary[] {
  try {
    return summarizeLocalStorageByPrefix(undefined, STORAGE_PREFIXES);
  } catch {
    return summarizeLocalStorageByPrefix(null, STORAGE_PREFIXES);
  }
}

function formatVideoDate(createdAt: number | null, locale: Locale): string {
  if (createdAt === null || !Number.isFinite(createdAt) || createdAt <= 0) return '—';
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '—';
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return locale === 'en' ? `${year}-${month}-${day}` : `${day}.${month}.${year}`;
}

export const DesktopStoragePanel: React.FC<DesktopStoragePanelProps> = ({ locale: localeProp }) => {
  const hookLocale = useLocale();
  const locale: Locale = localeProp ?? hookLocale;
  const [estimate, setEstimate] = useState<LocalStorageEstimate>(readLocalEstimate);
  const [prefixes, setPrefixes] = useState<LocalStoragePrefixSummary[]>(readLocalPrefixes);
  const [videos, setVideos] = useState<DesktopApproachVideo[] | null>(null);
  const [videosError, setVideosError] = useState(false);
  const [busyVideoId, setBusyVideoId] = useState<string | null>(null);
  const [pruning, setPruning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const aliveRef = useRef(true);

  const refreshLocal = useCallback(() => {
    setEstimate(readLocalEstimate());
    setPrefixes(readLocalPrefixes());
  }, []);

  const refreshVideos = useCallback(async () => {
    setVideosError(false);
    try {
      const list = await listApproachVideos();
      if (!aliveRef.current) return;
      setVideos(Array.isArray(list) ? list : []);
    } catch {
      if (!aliveRef.current) return;
      setVideos(null);
      setVideosError(true);
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    void refreshVideos();
    return () => {
      aliveRef.current = false;
    };
  }, [refreshVideos]);

  const totalVideoBytes = useMemo(
    () =>
      (videos ?? []).reduce(
        (sum, video) => sum + (Number.isFinite(video.bytes) && video.bytes > 0 ? video.bytes : 0),
        0,
      ),
    [videos],
  );

  const handleDelete = useCallback(
    async (video: DesktopApproachVideo) => {
      if (busyVideoId || pruning) return;
      setBusyVideoId(video.id);
      setStatus(null);
      try {
        const ok = await deleteApproachVideo(video.id);
        if (!aliveRef.current) return;
        setStatus(
          ok
            ? pick(locale, 'Видео удалено', 'Video deleted')
            : pick(locale, 'Не удалось удалить видео', 'Could not delete the video'),
        );
        await refreshVideos();
      } catch {
        if (aliveRef.current) {
          setStatus(pick(locale, 'Не удалось удалить видео', 'Could not delete the video'));
        }
      } finally {
        if (aliveRef.current) setBusyVideoId(null);
      }
    },
    [busyVideoId, locale, pruning, refreshVideos],
  );

  const handlePrune = useCallback(async () => {
    if (pruning || busyVideoId) return;
    setPruning(true);
    setStatus(null);
    try {
      const removed = await pruneApproachVideos(PRUNE_KEEP_DAYS);
      if (!aliveRef.current) return;
      const count = Number.isFinite(removed) && removed > 0 ? Math.floor(removed) : 0;
      setStatus(
        count > 0
          ? pick(locale, `Удалено старых видео: ${count}`, `Old videos removed: ${count}`)
          : pick(locale, `Старых видео (>${PRUNE_KEEP_DAYS} дней) нет`, `No videos older than ${PRUNE_KEEP_DAYS} days`),
      );
      await refreshVideos();
    } catch {
      if (aliveRef.current) {
        setStatus(pick(locale, 'Не удалось очистить старые видео', 'Could not clean up old videos'));
      }
    } finally {
      if (aliveRef.current) setPruning(false);
    }
  }, [busyVideoId, locale, pruning, refreshVideos]);

  const prefixLabel = (prefix: string): string => (prefix === '*' ? pick(locale, 'прочее', 'other') : prefix);

  const localSummary = pick(
    locale,
    `Ключей: ${estimate.keys} · ${formatBytes(estimate.bytes, locale)}`,
    `Keys: ${estimate.keys} · ${formatBytes(estimate.bytes, locale)}`,
  );

  const videosSummary =
    videos !== null
      ? pick(
          locale,
          `Видео: ${videos.length} · ${formatBytes(totalVideoBytes, locale)}`,
          `Videos: ${videos.length} · ${formatBytes(totalVideoBytes, locale)}`,
        )
      : null;

  const videosBusy = pruning || busyVideoId !== null;
  const pruneDisabled = videosBusy || videos === null || videos.length === 0;

  return (
    <div className="d-storage-panel" data-desktop-storage-panel="">
      <div className="d-settings-row" data-settings-row="storage-local">
        <div className="d-settings-row-label">
          <span>{pick(locale, 'Локальное хранилище', 'Local storage')}</span>
          <small>
            {pick(locale, 'Ключи и объём localStorage этого компьютера', 'localStorage keys and size on this computer')}
          </small>
        </div>
        <div className="d-settings-row-control">
          <span data-storage-local-summary="">{localSummary}</span>
          <button type="button" className="d-btn d-btn-ghost" data-storage-refresh="" onClick={refreshLocal}>
            {pick(locale, 'Обновить', 'Refresh')}
          </button>
        </div>
      </div>

      <div className="d-table-wrap" data-storage-prefixes="">
        <table className="d-table">
          <thead>
            <tr>
              <th scope="col">{pick(locale, 'Префикс', 'Prefix')}</th>
              <th scope="col">{pick(locale, 'Ключей', 'Keys')}</th>
              <th scope="col">{pick(locale, 'Размер', 'Size')}</th>
            </tr>
          </thead>
          <tbody>
            {prefixes.map((row) => (
              <tr key={row.prefix} data-storage-prefix={row.prefix}>
                <td>{prefixLabel(row.prefix)}</td>
                <td className="d-table--num">{row.keys}</td>
                <td className="d-table--num">{formatBytes(row.bytes, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="d-settings-row" data-settings-row="storage-videos">
        <div className="d-settings-row-label">
          <span>{pick(locale, 'Видео подходов', 'Approach videos')}</span>
          <small>
            {pick(
              locale,
              'Ролики в памяти приложения (IndexedDB); входят в полную резервную копию (JSON) в пределах лимита',
              'Clips stored in app memory (IndexedDB); included in the full backup (JSON) within the size limit',
            )}
          </small>
        </div>
        <div className="d-settings-row-control">
          {videosSummary ? <span data-storage-videos-summary="">{videosSummary}</span> : null}
          <button
            type="button"
            className="d-btn d-btn-ghost"
            data-storage-prune=""
            disabled={pruneDisabled}
            onClick={() => void handlePrune()}
          >
            {pruning
              ? pick(locale, 'Очистка…', 'Cleaning…')
              : pick(locale, 'Очистить старые (>30 дней)', 'Clean up old (>30 days)')}
          </button>
        </div>
      </div>

      {videosError ? (
        <div className="d-error-state" data-storage-state="error" role="alert">
          <div className="d-error-title">
            {pick(locale, 'Не удалось прочитать видео подходов', 'Could not read approach videos')}
          </div>
          <p className="d-error-text">
            {pick(locale, 'Хранилище видео недоступно или повреждено.', 'Video storage is unavailable or damaged.')}
          </p>
          <button
            type="button"
            className="d-btn d-btn-ghost d-error-retry"
            data-storage-retry=""
            onClick={() => void refreshVideos()}
          >
            {pick(locale, 'Повторить', 'Retry')}
          </button>
        </div>
      ) : videos === null ? (
        <div className="d-empty" data-storage-state="loading" role="status">
          <div className="d-empty-text">{pick(locale, 'Загрузка видео…', 'Loading videos…')}</div>
        </div>
      ) : videos.length === 0 ? (
        <div className="d-empty" data-storage-state="empty">
          <div className="d-empty-text">{pick(locale, 'Видео подходов нет', 'No approach videos')}</div>
        </div>
      ) : (
        <div className="d-table-wrap">
          <table className="d-table" data-storage-videos="">
            <thead>
              <tr>
                <th scope="col">{pick(locale, 'Видео подхода', 'Approach video')}</th>
                <th scope="col">{pick(locale, 'Размер', 'Size')}</th>
                <th scope="col">{pick(locale, 'Дата', 'Date')}</th>
                <th scope="col">
                  <span className="d-sr-only">{pick(locale, 'Действия', 'Actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {videos.map((video) => {
                const label = video.label || video.id;
                const deleting = busyVideoId === video.id;
                return (
                  <tr key={video.id} data-video-id={video.id}>
                    <td>{label}</td>
                    <td className="d-table--num">{formatBytes(video.bytes, locale)}</td>
                    <td className="d-table--num">{formatVideoDate(video.createdAt, locale)}</td>
                    <td>
                      <button
                        type="button"
                        className="d-btn d-btn-danger"
                        data-video-delete={video.id}
                        disabled={videosBusy}
                        aria-label={pick(locale, `Удалить видео: ${label}`, `Delete video: ${label}`)}
                        onClick={() => void handleDelete(video)}
                      >
                        {deleting ? pick(locale, 'Удаление…', 'Deleting…') : pick(locale, 'Удалить', 'Delete')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {videos !== null && videos.length > 0 ? (
        <div data-storage-notice="">
          <DesktopBanner tone="info">{buildBackupVideoNotice(videos.length, locale)}</DesktopBanner>
        </div>
      ) : null}

      {status ? (
        <p className="d-settings-note" role="status" aria-live="polite" data-storage-status="">
          {status}
        </p>
      ) : null}
    </div>
  );
};
