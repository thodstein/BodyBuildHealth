/**
 * PLSetVideoButton.tsx — 🎥 видео к подходу (с разбором техники/VBT).
 *
 * Исправления:
 * - `persist()` перечитывает актуальный стор из localStorage перед записью,
 *   чтобы запись в двух соседних подходах не перетирала друг друга;
 * - кнопка «Разобрать» открывает единый `VideoAnalysisStage` (работает и на Web, и в APK)
 *   с линиями, углами, цветной траекторией и авто-записью VBT в `he_cv_reports`.
 */
import React from 'react';
import {
  findSetVideo,
  readSetVideoStore,
  removeSetVideo,
  upsertSetVideo,
  writeSetVideoStore,
  type PLSetVideoStore,
} from '../../../engines/lms/pl-set-video.engine';
import {
  deleteSetVideoFile,
  isVideoCaptureSupported,
  playSetVideo,
  recordSetVideo,
  resolvePlayableVideoUrl,
} from '../../../core/native-bridge';
import {
  getSetVideoStorageUsage,
  isSetVideoUri,
  pruneSetVideoBlobs,
  type SetVideoStorageUsage,
} from '../../../core/pl-set-video-store';
import { isDesktopApp } from '../../../core/app-platform';
import { hapticImpact } from '../../../core/telegram';
import { VideoAnalysisStage } from '../TrainingScreen_parts/VideoAnalysisStage';
import type { Lift } from '../../../engines/lms/weakpoint-pl';
import { vbtQualityFromVideoFrames, type VbtVlQuality } from '../../../engines/lms/pl-vbt-loop.engine';

/** V-04: результат видео-разбора подхода для VBT-контура плеера. */
export interface PLSetVideoAnalysis {
  /** Средняя концентрическая скорость подхода (MCV), м/с; null — не измерена. */
  velocity: number | null;
  /** Качество трекинга для Velocity Loss ('ok' — принимать, 'low'/'unknown' — игнорировать VL). */
  vlQuality: VbtVlQuality;
  /** Доля кадров с треком грифа (0..1), если измерима. */
  detectionRate?: number;
  velocityLossPct?: number | null;
}

export interface PLSetVideoButtonProps {
  date: string;
  exercise: string;
  setNumber: number;
  onNote?: (msg: string) => void;
  /** V-04: сообщить плееру скорость и качество трекинга из разбора этого подхода. */
  onAnalyzedSet?: (analysis: PLSetVideoAnalysis) => void;
}

const getStorage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

function guessLift(exercise: string): Lift {
  const s = exercise.toLowerCase();
  if (/жим|bench|press/.test(s)) return 'bench';
  if (/сумо|sumo/.test(s)) return 'sumo';
  if (/тяг|dead/.test(s)) return 'deadlift';
  return 'squat';
}

/** Доля общего лимита, после которой показываем предупреждение о вытеснении старых видео. */
const STORAGE_WARN_RATIO = 0.8;

function formatStorageMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return String(Math.round(mb));
  return mb.toFixed(1).replace(/\.0$/, '');
}

export const PLSetVideoButton: React.FC<PLSetVideoButtonProps> = ({
  date,
  exercise,
  setNumber,
  onNote,
  onAnalyzedSet,
}) => {
  const [store, setStore] = React.useState<PLSetVideoStore>(() => readSetVideoStore(getStorage()));
  const [busy, setBusy] = React.useState(false);
  const [analyzeOpen, setAnalyzeOpen] = React.useState(false);
  const [playableUrl, setPlayableUrl] = React.useState<string | null>(null);
  const [storageUsage, setStorageUsage] = React.useState<SetVideoStorageUsage | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [usageTick, setUsageTick] = React.useState(0);
  const ref = findSetVideo(store, date, exercise, setNumber);

  React.useEffect(() => {
    if (!isDesktopApp()) {
      setStorageUsage(null);
      return;
    }
    let alive = true;
    void getSetVideoStorageUsage()
      .then((usage) => {
        if (alive) setStorageUsage(usage);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [usageTick]);

  React.useEffect(() => {
    let alive = true;
    let ownedUrl: string | null = null;
    const releaseOwned = () => {
      if (!ownedUrl) return;
      const url = ownedUrl;
      ownedUrl = null;
      try {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    };
    if (!analyzeOpen || !ref?.uri) {
      setPlayableUrl(null);
      return;
    }
    if (typeof resolvePlayableVideoUrl !== 'function') {
      setPlayableUrl(null);
      return;
    }
    const sourceUri = ref.uri;
    void resolvePlayableVideoUrl(sourceUri)
      .then((resolved) => {
        const owned = Boolean(resolved && isSetVideoUri(sourceUri) && resolved !== sourceUri);
        if (!alive) {
          // idb-ссылка превращается в новый blob-URL — если эффект уже снят, освобождаем его.
          if (owned && resolved) {
            try {
              URL.revokeObjectURL(resolved);
            } catch {
              /* ignore */
            }
          }
          return;
        }
        if (owned) ownedUrl = resolved;
        setPlayableUrl(resolved);
      })
      .catch(() => {
        if (alive) setPlayableUrl(null);
      });
    return () => {
      alive = false;
      releaseOwned();
    };
  }, [analyzeOpen, ref?.uri]);

  const persistFresh = (mutator: (fresh: PLSetVideoStore) => { store: PLSetVideoStore; removed?: string | null }) => {
    // Перечитываем свежий стор прямо перед записью, чтобы соседние строки не перезаписали друг друга.
    const fresh = readSetVideoStore(getStorage());
    const { store: next, removed } = mutator(fresh);
    const { store: pruned, droppedUris } = writeSetVideoStore(getStorage(), next);
    setStore(pruned);
    if (removed) void deleteSetVideoFile(removed);
    for (const uri of droppedUris) void deleteSetVideoFile(uri);
    if (isDesktopApp()) {
      // Чистим осиротевшие записи IndexedDB (idb:set-video/), не привязанные к подходам,
      // и обновляем индикатор занятого места (после удаления/замены видео).
      const keepUris = pruned.items.map((item) => item.uri);
      void pruneSetVideoBlobs({ keepUris }).catch(() => {});
      setUsageTick((n) => n + 1);
    }
    return pruned;
  };

  const onRecord = async () => {
    if (busy) return;
    if (!isVideoCaptureSupported()) {
      onNote?.(
        isDesktopApp()
          ? '🎥 Запись видео недоступна: не найдена камера или MediaRecorder.'
          : '🎥 Запись видео доступна в приложении (APK). В браузере ролик не сохранится — откройте тренировку в приложении.',
      );
      return;
    }
    setBusy(true);
    setSaveError(null);
    try {
      const res = await recordSetVideo();
      if (!res) {
        onNote?.('🎥 Запись видео отменена или камера недоступна.');
        return;
      }
      persistFresh((fresh) => {
        const { store: next, replacedUri } = upsertSetVideo(fresh, {
          date,
          exercise,
          setNumber,
          uri: res.uri,
          source: 'recorded',
        });
        return { store: next, removed: replacedUri };
      });
      hapticImpact('light');
      const desktop = isDesktopApp();
      const persistent = res.persistent === true || isSetVideoUri(res.uri);
      if (desktop && !persistent) {
        // native-bridge уже откатился на blob-URL после сбоя хранилища — говорим честно.
        setSaveError('Не удалось сохранить видео в постоянное хранилище — ссылка действует до перезапуска приложения.');
      }
      onNote?.(
        `🎥 Видео привязано к подходу ${setNumber} · ${exercise}. ` +
          (desktop
            ? persistent
              ? 'Видео сохранено в приложении и переживёт перезапуск.'
              : 'Ссылка действует до перезапуска приложения.'
            : 'Ссылка хранится в приложении.'),
      );
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Не удалось сохранить видео.';
      setSaveError(msg);
      onNote?.('🎥 ' + msg);
    } finally {
      setBusy(false);
      if (isDesktopApp()) setUsageTick((n) => n + 1);
    }
  };

  const onPlay = async () => {
    if (!ref) return;
    hapticImpact('light');
    const ok = await playSetVideo(ref.uri);
    if (!ok) onNote?.('🎥 Не удалось открыть видео: файл удалён или ссылка устарела. Запишите ролик заново.');
  };

  const onRemove = () => {
    persistFresh((fresh) => {
      const { store: next, removedUri } = removeSetVideo(fresh, date, exercise, setNumber);
      return { store: next, removed: removedUri };
    });
    onNote?.('🎥 Ссылка на видео снята.');
  };

  const lift = guessLift(exercise);
  const capacityWarning =
    isDesktopApp() &&
    storageUsage &&
    storageUsage.maxBytes > 0 &&
    storageUsage.totalBytes > storageUsage.maxBytes * STORAGE_WARN_RATIO
      ? `Видео занимают ${formatStorageMb(storageUsage.totalBytes)} из ${formatStorageMb(storageUsage.maxBytes)} МБ — старые записи удаляются автоматически`
      : null;
  const warningText = saveError || capacityWarning;

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
        {ref ? (
          <>
            <button
              type="button"
              data-pl="set-video-play"
              onClick={onPlay}
              title={ref.source === 'gallery' ? 'Видео из галереи' : 'Записанное в приложении'}
              style={{
                minHeight: 44,
                padding: '4px 8px',
                borderRadius: 8,
                border: '1px solid var(--info, #1e90ff)',
                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                color: 'var(--info, #1e90ff)',
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🎥 видео
            </button>
            <button
              type="button"
              data-pl="set-video-analyze"
              onClick={() => setAnalyzeOpen(true)}
              title="Разобрать технику и скорость"
              aria-label="Разобрать технику и скорость"
              style={{
                minHeight: 44,
                minWidth: 44,
                width: 44,
                justifyContent: 'center',
                padding: '4px 7px',
                borderRadius: 8,
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--accent, #00e68a)',
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              📐
            </button>
            <button
              type="button"
              data-pl="set-video-remove"
              onClick={onRemove}
              aria-label="Убрать видео подхода"
              style={{
                minHeight: 44,
                minWidth: 44,
                width: 44,
                borderRadius: 8,
                border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                background: 'transparent',
                color: 'var(--text, #f8fafc)',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </>
        ) : (
          <button
            type="button"
            data-pl="set-video-record"
            onClick={onRecord}
            disabled={busy}
            aria-label="Записать видео подхода"
            style={{
              minHeight: 44,
              minWidth: 44,
              width: 44,
              justifyContent: 'center',
              padding: '4px 8px',
              borderRadius: 8,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
              fontSize: 11,
              fontWeight: 700,
              cursor: busy ? 'wait' : 'pointer',
            }}
          >
            {busy ? '…' : '🎥'}
          </button>
        )}
        {analyzeOpen && (
          <VideoAnalysisStage
            lift={lift}
            title={`${exercise} · подход ${setNumber}`}
            initialUrl={playableUrl}
            defaultFullscreen
            hideControlsWhenEmpty
            onClose={() => {
              setAnalyzeOpen(false);
              setPlayableUrl(null);
            }}
            onAnalyzed={(m, fileName) => {
              try {
                const raw = JSON.parse(localStorage.getItem('he_cv_reports') || '[]');
                const list = Array.isArray(raw) ? raw : [];
                list.unshift({
                  ts: Date.now(),
                  lift,
                  fileName: fileName || `${exercise}-set${setNumber}`,
                  result: {
                    elbowAvgDeg: m.elbowAvgDeg ?? 0,
                    gripRatio: m.gripRatio ?? 0,
                    barVelocity: m.barVelocity ?? null,
                    bridge: m.bridge ?? null,
                    barXLoopCm: m.barXLoopCm ?? null,
                    barXDriftCm: m.barXDriftCm ?? null,
                    stickingKneeDeg: m.stickingKneeDeg ?? null,
                    stickingElbowDeg: m.stickingElbowDeg ?? null,
                    stickingPhase: m.stickingPhase ?? null,
                    measured: true,
                    note: `Подход ${setNumber} (${exercise}) — BlazePose PRO`,
                  },
                });
                localStorage.setItem('he_cv_reports', JSON.stringify(list.slice(0, 20)));
              } catch {
                /* битый журнал he_cv_reports не должен ронять разбор */
              }
              // V-04: скорость подхода (MCV) и качество трекинга → VBT-контур плеера.
              const meanV = m.meanConcentricMs;
              const velocity =
                typeof meanV === 'number' && Number.isFinite(meanV) && meanV > 0 ? Math.round(meanV * 100) / 100 : null;
              onNote?.(
                `📐 Разбор готов: ` +
                  [
                    m.barVelocity != null ? `vmax ${m.barVelocity.toFixed(2)} м/с` : '',
                    velocity != null ? `средняя ${velocity.toFixed(2)} м/с (в VBT)` : '',
                    m.barXLoopCm != null ? `xLoop ${m.barXLoopCm} см` : '',
                    m.romCm != null ? `ROM ${m.romCm} см` : '',
                  ]
                    .filter(Boolean)
                    .join(' · '),
              );
              // Вызывается после onNote: плеер может заменить сообщение на «скорость из видео + качество».
              onAnalyzedSet?.({
                velocity,
                ...vbtQualityFromVideoFrames(m.frames),
                ...(typeof m.velocityLossPct === 'number' && Number.isFinite(m.velocityLossPct)
                  ? { velocityLossPct: m.velocityLossPct }
                  : {}),
              });
            }}
          />
        )}
      </span>
      {warningText && (
        <span
          data-testid="video-storage-warning"
          data-pl="video-storage-warning"
          data-kind={saveError ? 'error' : 'warn'}
          role={saveError ? 'alert' : 'status'}
          style={{
            fontSize: 10,
            lineHeight: 1.3,
            fontWeight: 600,
            color: saveError ? 'var(--danger, #ef4444)' : 'var(--warning, #f59e0b)',
            maxWidth: 220,
          }}
        >
          {warningText}
        </span>
      )}
    </span>
  );
};

export default PLSetVideoButton;
