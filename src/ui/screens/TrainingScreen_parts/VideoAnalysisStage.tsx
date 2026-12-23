/**
 * VideoAnalysisStage.tsx — единый интерактивный видео-плеер разбора техники
 * уровня топ-приложений (OnForm / Metric Lift / WL Analysis / Iron Path).
 *
 * Возможности:
 * - 3 режима ввода: нативная камера (`capture="environment"`), галерея,
 *   живая камера Web/TG (`getUserMedia` + `MediaRecorder` + live-скелет на превью);
 * - один `<video>` декодер (без двойного декодирования в WebView);
 * - синхронизированный `<canvas>` оверлей (`requestVideoFrameCallback` + DPR scaling):
 *   скелет BlazePose (33 точки), дуги углов, вертикальный отвес, цветная траектория
 *   скорости (зелёный/янтарный/красный), мёртвая точка, сравнение Rep 1 vs Rep N, HUD;
 * - покадровый шаг `-1f / +1f`, скорость `0.25× / 0.5× / 1×`, скраббер с полосами повторов
 *   и метками срыва, быстрые переходы (Старт / Низ / Срыв / Финиш);
 * - 2-точковая калибровка диска 45 см прямо на кадре с зум-лупой → живой пересчёт метрик;
 * - экспорт PNG-карточки фаз и аннотированного видео через `saveBlobApk`;
 * - полноэкранный портал поверх навбара с поддержкой кнопки Android Back (`registerBackInterceptor`).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Lift } from '../../../engines/lms/weakpoint-pl';
import {
  analyzeVideoWithWorker,
  getPoseLandmarker,
  interpretMetrics,
  nextPoseTimestampMs,
  recomputePoseMetricsFromFrames,
  type AnalyzedVideoFrame,
  type PoseLandmark,
  type PoseMetrics,
} from '../../../engines/cv/pose-engine';
import {
  DEFAULT_OVERLAY_LAYERS,
  computeContainRect,
  drawSkeletonOverlay,
  findFrameAtTime,
  renderAnalysisOverlay,
  renderKeyframesSummaryPng,
  type OverlayLayerFlags,
} from '../../../engines/cv/video-overlay-renderer';
import { releaseVideoElement } from '../../../engines/cv/video-frame-sampler';
import { preferredVideoMime, recordVideoWithOverlay } from '../../../engines/pro/trajectory-overlay.engine';
import { saveBlobApk } from '../../../core/apk-share';
import { isCapacitorNative } from '../../../core/app-platform';
import { registerBackInterceptor } from '../../../core/native-bridge';
import { AthIcon } from '../../kit/athletic-ui';

export interface VideoAnalysisStageProps {
  lift: Lift;
  title?: string;
  subtitle?: string;
  athleteHeightCm?: number | null;
  shoulderWidthCm?: number | null;
  /** Внешний предзагруженный клип (например, из PLSetVideoButton). */
  initialUrl?: string | null;
  /** Вызывается при получении/пересчёте метрик (включая калибровку 45 см). */
  onAnalyzed?: (metrics: PoseMetrics, fileName?: string) => void;
  /** Вызывается при закрытии, если компонент открыт как модалка. */
  onClose?: () => void;
  /** Начальный режим: встроенная карточка или сразу полноэкранный разбор. */
  defaultFullscreen?: boolean;
  /** Текст основной кнопки записи. */
  captureLabel?: string;
  /** Скрыть встроенную панель, если родитель сам управляет открытием. */
  hideControlsWhenEmpty?: boolean;
  /** Пользовательский `data-testid` / атрибут. */
  testId?: string;
}

const FRAME_STEP_SEC = 1 / 30;
const SPEEDS = [0.25, 0.5, 1] as const;

const BTN_BASE: React.CSSProperties = {
  minHeight: 40,
  padding: '6px 10px',
  borderRadius: 10,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
  background: 'var(--surface-2, rgba(255,255,255,0.06))',
  color: 'var(--text, #f8fafc)',
  fontSize: 12,
  fontWeight: 700,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const BTN_ACTIVE: React.CSSProperties = {
  ...BTN_BASE,
  background: 'var(--accent-soft, rgba(56,189,248,0.18))',
  borderColor: 'var(--accent-line, rgba(56,189,248,0.55))',
  color: 'var(--accent, #38bdf8)',
};

export function VideoAnalysisStage({
  lift,
  title,
  subtitle,
  athleteHeightCm,
  shoulderWidthCm,
  initialUrl,
  onAnalyzed,
  onClose,
  defaultFullscreen = false,
  captureLabel = 'Снять видео',
  hideControlsWhenEmpty = false,
  testId = 'video-analysis-stage',
}: VideoAnalysisStageProps): JSX.Element {
  const isNative = isCapacitorNative();
  const [videoUrl, setVideoUrl] = useState<string | null>(initialUrl ?? null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(defaultFullscreen || Boolean(initialUrl));
  const [isLiveCam, setIsLiveCam] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const [metrics, setMetrics] = useState<PoseMetrics | null>(null);
  const [layers, setLayers] = useState<OverlayLayerFlags>(DEFAULT_OVERLAY_LAYERS);
  const [calibrating, setCalibrating] = useState(false);
  const [calibP1, setCalibP1] = useState<{ x: number; y: number } | null>(null);
  const [calibP2, setCalibP2] = useState<{ x: number; y: number } | null>(null);
  const [calibKnownCm, setCalibKnownCm] = useState(45);

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [curTime, setCurTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const ownUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const liveLmRef = useRef<any>(null);
  const camInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const frames = metrics?.frames ?? [];
  const reps = metrics?.reps ?? [];
  const cue = useMemo(() => interpretMetrics(metrics, lift)?.suggestion ?? null, [metrics, lift]);

  const stopLiveTracks = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try { recorderRef.current.stop(); } catch { /* ignore */ }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      try { streamRef.current.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      streamRef.current = null;
    }
    setIsRecording(false);
    setIsLiveCam(false);
  }, []);

  const revokeOwnedUrl = useCallback(() => {
    if (ownUrlRef.current) {
      try { URL.revokeObjectURL(ownUrlRef.current); } catch { /* ignore */ }
      ownUrlRef.current = null;
    }
  }, []);

  const closeStage = useCallback(() => {
    abortRef.current?.abort();
    stopLiveTracks();
    setIsFullscreen(false);
    onClose?.();
  }, [onClose, stopLiveTracks]);

  // Android hardware Back closes fullscreen portal cleanly.
  useEffect(() => {
    if (!isFullscreen || typeof registerBackInterceptor !== 'function') return;
    return registerBackInterceptor(() => {
      closeStage();
      return true;
    });
  }, [isFullscreen, closeStage]);

  // Cleanup decoder, URL and camera on unmount.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopLiveTracks();
      releaseVideoElement(videoRef.current);
      revokeOwnedUrl();
    };
  }, [stopLiveTracks, revokeOwnedUrl]);

  // Sync external initialUrl.
  useEffect(() => {
    if (initialUrl && initialUrl !== videoUrl) {
      revokeOwnedUrl();
      setVideoUrl(initialUrl);
      setIsFullscreen(true);
      setMetrics(null);
      setStatusMsg(null);
    }
  }, [initialUrl, revokeOwnedUrl, videoUrl]);

  // Oтрисовка оверлея на текущий кадр (DPR-aware).
  const drawOverlay = useCallback(
    (timeOverride?: number) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;
      const rectCss = canvas.getBoundingClientRect();
      if (rectCss.width <= 0 || rectCss.height <= 0) return;
      const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
      const targetW = Math.round(rectCss.width * dpr);
      const targetH = Math.round(rectCss.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const vw = video.videoWidth || metrics?.videoSize?.w || rectCss.width;
      const vh = video.videoHeight || metrics?.videoSize?.h || rectCss.height;

      if (isLiveCam) {
        ctx.clearRect(0, 0, rectCss.width, rectCss.height);
        const lm = liveLmRef.current;
        if (lm && video.readyState >= 2) {
          try {
            const res = lm.detectForVideo(video, nextPoseTimestampMs());
            const pts = res?.landmarks?.[0] as PoseLandmark[] | undefined;
            if (pts && pts.length >= 29) {
              const contain = computeContainRect(rectCss.width, rectCss.height, vw, vh);
              drawSkeletonOverlay(ctx, contain, pts);
            }
          } catch { /* ignore live frame error */ }
        }
        ctx.restore();
        return;
      }

      const t = timeOverride ?? video.currentTime ?? curTime;
      renderAnalysisOverlay(ctx, rectCss.width, rectCss.height, vw, vh, frames, t, layers, {
        reps,
        title,
        cue,
        calibP1,
        calibP2,
        calibCm: calibKnownCm,
        sourceEl: calibrating ? video : null,
      });
      ctx.restore();
    },
    [calibrating, calibKnownCm, calibP1, calibP2, cue, curTime, frames, isLiveCam, layers, metrics?.videoSize, reps, title],
  );

  // Цикл синхронизации оверлея с воспроизведением (`requestVideoFrameCallback` + `rAF`).
  useEffect(() => {
    if (!isFullscreen && !videoUrl) return;
    const video = videoRef.current;
    if (!video) return;
    let rafId = 0;
    let rvfcId = 0;
    let alive = true;

    const tick = () => {
      if (!alive) return;
      if (!isLiveCam) setCurTime(video.currentTime || 0);
      drawOverlay();
      if (isLiveCam || !video.paused) {
        if (!isLiveCam && typeof (video as any).requestVideoFrameCallback === 'function') {
          rvfcId = (video as any).requestVideoFrameCallback(() => tick());
        } else {
          rafId = requestAnimationFrame(tick);
        }
      }
    };

    tick();
    const onPlay = () => { setPlaying(true); tick(); };
    const onPause = () => { setPlaying(false); drawOverlay(); };
    const onSeeked = () => { setCurTime(video.currentTime || 0); drawOverlay(); };
    const onMeta = () => {
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      drawOverlay();
    };
    const onResize = () => drawOverlay();

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('loadedmetadata', onMeta);
    window.addEventListener('resize', onResize);

    return () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (rvfcId && typeof (video as any).cancelVideoFrameCallback === 'function') {
        try { (video as any).cancelVideoFrameCallback(rvfcId); } catch { /* ignore */ }
      }
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('loadedmetadata', onMeta);
      window.removeEventListener('resize', onResize);
    };
  }, [drawOverlay, isFullscreen, isLiveCam, videoUrl]);

  // Перерисовываем при переключении слоёв/калибровки.
  useEffect(() => {
    drawOverlay();
  }, [drawOverlay, layers, calibP1, calibP2, metrics]);

  const runAnalysis = useCallback(
    async (fileName?: string) => {
      const video = videoRef.current;
      if (!video) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setBusy(true);
      setProgress(5);
      setStatusMsg('Загрузка модели и разбор кадров…');
      setExportMsg(null);
      try {
        const res = await analyzeVideoWithWorker(
          video,
          lift,
          (p) => setProgress(p),
          {
            athleteHeightCm: athleteHeightCm ?? undefined,
            shoulderWidthCm: shoulderWidthCm ?? undefined,
            signal: ctrl.signal,
          },
        );
        if (ctrl.signal.aborted) return;
        if (!res || !res.frames?.length) {
          setStatusMsg('Поза не распознана. Проверьте, что в кадре весь силуэт и хороший свет.');
          return;
        }
        setMetrics(res);
        setStatusMsg(
          `Готово: ${res.frames.length} кадров` +
            (res.reps?.length ? ` · ${res.reps.length} повт.` : '') +
            (res.barVelocity != null ? ` · пик ${res.barVelocity.toFixed(2)} м/с` : ''),
        );
        onAnalyzed?.(res, fileName);
      } catch {
        setStatusMsg('Ошибка анализа видео. Попробуйте более короткий ролик (3–12 сек).');
      } finally {
        setBusy(false);
        setProgress(100);
      }
    },
    [athleteHeightCm, lift, onAnalyzed, shoulderWidthCm],
  );

  const loadBlobOrFile = useCallback(
    (blobOrFile: File | Blob, fileName: string, autoRun = true) => {
      stopLiveTracks();
      revokeOwnedUrl();
      const url = URL.createObjectURL(blobOrFile);
      ownUrlRef.current = url;
      setVideoUrl(url);
      setVideoFile(blobOrFile instanceof File ? blobOrFile : new File([blobOrFile], fileName, { type: blobOrFile.type || 'video/mp4' }));
      setMetrics(null);
      setCalibP1(null);
      setCalibP2(null);
      setCalibrating(false);
      setExportMsg(null);
      setIsFullscreen(true);
      setStatusMsg(autoRun ? 'Подготовка видео к разбору…' : null);
      if (autoRun) {
        setTimeout(() => { void runAnalysis(fileName); }, 250);
      }
    },
    [revokeOwnedUrl, runAnalysis, stopLiveTracks],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    loadBlobOrFile(file, file.name, true);
  };

  const startLiveCamera = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      camInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      revokeOwnedUrl();
      setVideoUrl(null);
      setMetrics(null);
      streamRef.current = stream;
      setIsLiveCam(true);
      setIsFullscreen(true);
      setStatusMsg('Наведите камеру на весь силуэт и нажмите «Запись».');
      // Загружаем модель для live-скелета параллельно.
      getPoseLandmarker().then((lm) => { liveLmRef.current = lm; }).catch(() => { liveLmRef.current = null; });
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      camInputRef.current?.click();
    }
  };

  const toggleRecording = () => {
    if (isRecording) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch { /* ignore */ }
      }
      return;
    }
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') return;
    const container = preferredVideoMime();
    recChunksRef.current = [];
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, { mimeType: container.mime });
    } catch {
      rec = new MediaRecorder(stream);
    }
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
    };
    rec.onstop = () => {
      const blob = new Blob(recChunksRef.current, { type: rec.mimeType || container.mime });
      stopLiveTracks();
      if (blob.size > 0) {
        loadBlobOrFile(blob, `live-${lift}-${Date.now()}.${container.ext}`, true);
      }
    };
    recorderRef.current = rec;
    rec.start();
    setIsRecording(true);
    setStatusMsg('Идёт запись… Выполните подход и нажмите «Стоп и разобрать».');
  };

  // Интерактивная калибровка 2 точками (диск 45 см).
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!calibrating || !canvasRef.current || !videoRef.current) return;
    const box = canvasRef.current.getBoundingClientRect();
    const vw = videoRef.current.videoWidth || metrics?.videoSize?.w || box.width;
    const vh = videoRef.current.videoHeight || metrics?.videoSize?.h || box.height;
    const contain = computeContainRect(box.width, box.height, vw, vh);
    const nx = (e.clientX - box.left - contain.x) / Math.max(1, contain.w);
    const ny = (e.clientY - box.top - contain.y) / Math.max(1, contain.h);
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;

    if (!calibP1 || (calibP1 && calibP2)) {
      setCalibP1({ x: nx, y: ny });
      setCalibP2(null);
      return;
    }
    setCalibP2({ x: nx, y: ny });
    // Пересчитываем cmPerPx в системе координат `metrics.videoSize`.
    const refW = metrics?.videoSize?.w || vw;
    const refH = metrics?.videoSize?.h || vh;
    const pxDist = Math.hypot((nx - calibP1.x) * refW, (ny - calibP1.y) * refH);
    if (pxDist > 8 && metrics?.frames?.length) {
      const cmPerPx = calibKnownCm / pxDist;
      const updated = recomputePoseMetricsFromFrames(metrics.frames, lift, { w: refW, h: refH }, {
        calibrationCmPerPx: cmPerPx,
        athleteHeightCm: athleteHeightCm ?? undefined,
        shoulderWidthCm: shoulderWidthCm ?? undefined,
      });
      setMetrics(updated);
      setCalibrating(false);
      setStatusMsg(
        `Калибровка ${calibKnownCm} см применена · ROM ${updated.romCm ?? '—'} см · пик ${updated.barVelocity?.toFixed(2) ?? '—'} м/с`,
      );
      onAnalyzed?.(updated, videoFile?.name);
    }
  };

  const seekTo = (t: number) => {
    const v = videoRef.current;
    if (!v) return;
    const target = Math.max(0, Math.min(duration || v.duration || t, t));
    v.pause();
    v.currentTime = target;
    setCurTime(target);
    drawOverlay(target);
  };

  const stepFrame = (dir: -1 | 1) => seekTo(curTime + dir * FRAME_STEP_SEC);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.playbackRate = speed;
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const setPlaybackSpeed = (s: (typeof SPEEDS)[number]) => {
    setSpeed(s);
    if (videoRef.current) videoRef.current.playbackRate = s;
  };

  const handleExportPng = async () => {
    const v = videoRef.current;
    if (!v || !frames.length) return;
    setExportMsg('Генерация PNG-карточки фаз…');
    const footer = [
      metrics?.barVelocity != null ? `vmax ${metrics.barVelocity.toFixed(2)} м/с` : '',
      metrics?.meanConcentricMs != null ? `vMean ${metrics.meanConcentricMs.toFixed(2)} м/с` : '',
      metrics?.barXLoopCm != null ? `xLoop ${metrics.barXLoopCm} см` : '',
      metrics?.romCm != null ? `ROM ${metrics.romCm} см` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const blob = await renderKeyframesSummaryPng(v, frames, reps, {
      title: title || `Видео-разбор: ${lift}`,
      footer: footer || undefined,
    });
    if (!blob) {
      setExportMsg('Не удалось создать PNG.');
      return;
    }
    const outcome = await saveBlobApk(`razbor-${lift}-${Date.now()}.png`, blob);
    setExportMsg(outcome === 'failed' ? 'Не удалось сохранить PNG.' : 'PNG-карточка фаз готова.');
  };

  const handleExportVideo = async () => {
    if (!videoFile || !frames.length) return;
    setExportMsg('Рендер видео с траекторией…');
    const pts = frames
      .filter((f) => f.barSmooth || f.barNorm)
      .map((f) => {
        const b = (f.barSmooth || f.barNorm)!;
        const cm = metrics?.cmPerPx || 0.25;
        const vw = metrics?.videoSize?.w || 360;
        const vh = metrics?.videoSize?.h || 640;
        return { t: f.t, x: b.x * vw * cm, y: (1 - b.y) * vh * cm };
      });
    const res = await recordVideoWithOverlay({
      file: videoFile,
      liftRu: title || lift,
      points: pts,
      vmax: metrics?.barVelocity ?? undefined,
      xLoopCm: metrics?.barXLoopCm ?? undefined,
    });
    if (!res?.blob) {
      setExportMsg('Экспорт видео недоступен в этом браузере. Используйте PNG-карточку.');
      return;
    }
    const ext = res.mime.includes('mp4') ? 'mp4' : 'webm';
    const outcome = await saveBlobApk(`razbor-${lift}-${Date.now()}.${ext}`, res.blob);
    setExportMsg(outcome === 'failed' ? 'Не удалось сохранить видео.' : 'Видео с оверлеем готово.');
  };

  const currentFrame: AnalyzedVideoFrame | null = useMemo(
    () => (frames.length ? findFrameAtTime(frames, curTime) : null),
    [frames, curTime],
  );
  const firstRep = reps[0];

  const layerToggle = (key: keyof OverlayLayerFlags, label: string) => (
    <button
      key={key}
      type="button"
      onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
      style={layers[key] ? BTN_ACTIVE : BTN_BASE}
      aria-pressed={layers[key]}
    >
      {label}
    </button>
  );

  const stagePortal =
    isFullscreen && typeof document !== 'undefined'
      ? createPortal(
          <div
            data-testid={`${testId}-modal`}
            className="ath-scope"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 25000,
              background: 'var(--bg, #070b12)',
              display: 'flex',
              flexDirection: 'column',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
          >
            {/* Шапка модалки */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '10px 12px',
                borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  {title || 'Разбор движения'}
                </div>
                {subtitle && (
                  <div style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{subtitle}</div>
                )}
              </div>
              <button type="button" onClick={closeStage} style={BTN_BASE} aria-label="Закрыть разбор">
                <AthIcon name="x" size={16} />
                Закрыть
              </button>
            </div>

            {/* Основная область: видео + синхронизированный canvas */}
            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 240,
                background: 'var(--surface-0, #000)',
                overflow: 'hidden',
              }}
            >
              <video
                ref={videoRef}
                src={!isLiveCam && videoUrl ? videoUrl : undefined}
                playsInline
                muted={isLiveCam}
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
              />
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  pointerEvents: calibrating ? 'auto' : 'none',
                  cursor: calibrating ? 'crosshair' : 'default',
                }}
              />
              {busy && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'var(--overlay, rgba(7,11,18,0.65))',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    color: 'var(--text, #f8fafc)',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  <div>Разбор позы и траектории… {progress}%</div>
                  <div
                    style={{
                      width: 200,
                      height: 6,
                      borderRadius: 99,
                      background: 'var(--surface-2, rgba(255,255,255,0.16))',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${progress}%`,
                        background: 'var(--accent, #38bdf8)',
                        transition: 'width 150ms linear',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Панель управления */}
            <div
              style={{
                padding: '8px 12px 12px',
                borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
                background: 'var(--surface-1, #0c121b)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxHeight: '42vh',
                overflowY: 'auto',
              }}
            >
              {statusMsg && (
                <div style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.82))' }}>
                  {statusMsg}
                </div>
              )}
              {exportMsg && (
                <div style={{ fontSize: 11.5, color: 'var(--accent, #38bdf8)' }}>{exportMsg}</div>
              )}

              {isLiveCam ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={toggleRecording}
                    style={{
                      ...BTN_ACTIVE,
                      flex: 1,
                      minHeight: 46,
                      background: isRecording
                        ? 'var(--danger-soft, rgba(239,68,68,0.22))'
                        : 'var(--accent-soft, rgba(56,189,248,0.2))',
                      borderColor: isRecording
                        ? 'var(--danger, #ef4444)'
                        : 'var(--accent-line, rgba(56,189,248,0.5))',
                      color: isRecording ? 'var(--danger, #f87171)' : 'var(--accent, #38bdf8)',
                    }}
                  >
                    <AthIcon name={isRecording ? 'check' : 'target'} size={15} />
                    {isRecording ? 'Стоп и разобрать' : 'Начать запись'}
                  </button>
                  <button type="button" onClick={stopLiveTracks} style={BTN_BASE}>
                    Отмена
                  </button>
                </div>
              ) : (
                <>
                  {/* Скраббер с полосами повторов и метками мёртвой точки */}
                  <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div
                      style={{
                        position: 'relative',
                        height: 8,
                        borderRadius: 99,
                        background: 'var(--surface-2, rgba(255,255,255,0.12))',
                        overflow: 'hidden',
                      }}
                    >
                      {duration > 0 &&
                        reps.map((r) => (
                          <div
                            key={r.repIndex}
                            style={{
                              position: 'absolute',
                              top: 0,
                              bottom: 0,
                              left: `${(r.startT / duration) * 100}%`,
                              width: `${Math.max(1.5, ((r.endT - r.startT) / duration) * 100)}%`,
                              background: 'var(--ok-soft, rgba(34,197,94,0.38))',
                            }}
                          />
                        ))}
                      {duration > 0 &&
                        reps.map(
                          (r) =>
                            r.stickingT != null && (
                              <div
                                key={`s-${r.repIndex}`}
                                style={{
                                  position: 'absolute',
                                  top: 0,
                                  bottom: 0,
                                  width: 3,
                                  left: `${(r.stickingT / duration) * 100}%`,
                                  background: 'var(--danger, #ef4444)',
                                }}
                              />
                            ),
                        )}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.1, duration)}
                      step={0.02}
                      value={Math.min(curTime, Math.max(0.1, duration))}
                      onChange={(e) => seekTo(Number(e.target.value))}
                      aria-label="Позиция видео"
                      style={{ width: '100%', accentColor: 'var(--accent, #38bdf8)' }}
                    />
                  </div>

                  {/* Кнопки воспроизведения и покадровый шаг */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="button" onClick={() => stepFrame(-1)} style={BTN_BASE} aria-label="Кадр назад">
                      −1f
                    </button>
                    <button type="button" onClick={togglePlay} style={BTN_ACTIVE}>
                      {playing ? 'Пауза' : 'Пуск'}
                    </button>
                    <button type="button" onClick={() => stepFrame(1)} style={BTN_BASE} aria-label="Кадр вперёд">
                      +1f
                    </button>
                    {SPEEDS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setPlaybackSpeed(s)}
                        style={speed === s ? BTN_ACTIVE : BTN_BASE}
                      >
                        {s}×
                      </button>
                    ))}
                    <span
                      className="ath-num"
                      style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.72))', marginLeft: 'auto' }}
                    >
                      {curTime.toFixed(2)} / {duration.toFixed(2)}с
                    </span>
                  </div>

                  {/* Быстрый переход к ключевым фазам 1-го повтора */}
                  {firstRep && (
                    <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
                      <button type="button" onClick={() => seekTo(firstRep.startT)} style={BTN_BASE}>
                        Старт
                      </button>
                      <button type="button" onClick={() => seekTo(firstRep.bottomT)} style={BTN_BASE}>
                        Низ
                      </button>
                      {firstRep.stickingT != null && (
                        <button type="button" onClick={() => seekTo(firstRep.stickingT!)} style={BTN_BASE}>
                          Срыв
                        </button>
                      )}
                      <button type="button" onClick={() => seekTo(firstRep.endT)} style={BTN_BASE}>
                        Финиш
                      </button>
                    </div>
                  )}

                  {/* Слои анализа и калибровка 45 см */}
                  <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
                    {layerToggle('skeleton', 'Скелет')}
                    {layerToggle('angles', 'Углы')}
                    {layerToggle('plumb', 'Отвес')}
                    {layerToggle('barPath', 'Траектория')}
                    {reps.length >= 2 && layerToggle('compareReps', 'Rep 1 vs N')}
                    <button
                      type="button"
                      onClick={() => {
                        setCalibrating((v) => !v);
                        setCalibP1(null);
                        setCalibP2(null);
                        setStatusMsg(
                          !calibrating
                            ? `Поставьте 2 точки по краям диска (${calibKnownCm} см) на кадре.`
                            : null,
                        );
                      }}
                      style={calibrating ? BTN_ACTIVE : BTN_BASE}
                    >
                      <AthIcon name="target" size={14} />
                      {calibKnownCm} см
                    </button>
                  </div>

                  {calibrating && (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11.5 }}>
                      <span style={{ color: 'var(--text-dim, rgba(248,250,252,0.75))' }}>Эталон (см):</span>
                      {[45, 35, 25].map((cm) => (
                        <button
                          key={cm}
                          type="button"
                          onClick={() => setCalibKnownCm(cm)}
                          style={calibKnownCm === cm ? BTN_ACTIVE : BTN_BASE}
                        >
                          {cm}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Компактная телеметрия кадра и экспорт */}
                  {metrics && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {metrics.barVelocity != null && (
                        <span className="ath-badge ath-num">vmax {metrics.barVelocity.toFixed(2)} м/с</span>
                      )}
                      {metrics.meanConcentricMs != null && (
                        <span className="ath-badge ath-num">vMean {metrics.meanConcentricMs.toFixed(2)} м/с</span>
                      )}
                      {metrics.barXLoopCm != null && (
                        <span className="ath-badge ath-num">xLoop {metrics.barXLoopCm} см</span>
                      )}
                      {metrics.romCm != null && (
                        <span className="ath-badge ath-num">ROM {metrics.romCm} см</span>
                      )}
                      {metrics.velocityLossPct != null && (
                        <span className="ath-badge ath-num">Δv −{metrics.velocityLossPct}%</span>
                      )}
                      {currentFrame?.kneeDeg != null && (
                        <span className="ath-badge ath-num">кол {Math.round(currentFrame.kneeDeg)}°</span>
                      )}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => void runAnalysis(videoFile?.name)}
                      disabled={busy || !videoUrl}
                      style={BTN_BASE}
                    >
                      <AthIcon name="cpu" size={14} />
                      Пересчитать
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportPng()}
                      disabled={!frames.length}
                      style={BTN_BASE}
                    >
                      <AthIcon name="chart" size={14} />
                      PNG фаз
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportVideo()}
                      disabled={!frames.length || !videoFile}
                      style={BTN_ACTIVE}
                    >
                      <AthIcon name="zap" size={14} />
                      Видео с разбором
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div data-testid={testId} className="ath-scope">
      <input
        ref={camInputRef}
        type="file"
        accept="video/*"
        capture="environment"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="video/*"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      {!hideControlsWhenEmpty && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {isNative ? (
            <button
              type="button"
              onClick={() => camInputRef.current?.click()}
              style={{ ...BTN_ACTIVE, minHeight: 44 }}
            >
              <AthIcon name="target" size={15} />
              {captureLabel}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startLiveCamera()}
              style={{ ...BTN_ACTIVE, minHeight: 44 }}
            >
              <AthIcon name="target" size={15} />
              {captureLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            style={{ ...BTN_BASE, minHeight: 44 }}
          >
            Из галереи
          </button>
          {videoUrl && (
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              style={{ ...BTN_BASE, minHeight: 44 }}
            >
              Открыть разбор
            </button>
          )}
        </div>
      )}

      {!isFullscreen && metrics && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {metrics.barVelocity != null && (
            <span className="ath-badge ath-num">vmax {metrics.barVelocity.toFixed(2)} м/с</span>
          )}
          {metrics.barXLoopCm != null && (
            <span className="ath-badge ath-num">xLoop {metrics.barXLoopCm} см</span>
          )}
          {metrics.kneeMinDeg != null && (
            <span className="ath-badge ath-num">колено мин {metrics.kneeMinDeg}°</span>
          )}
          {metrics.elbowAvgDeg != null && (
            <span className="ath-badge ath-num">локти {metrics.elbowAvgDeg}°</span>
          )}
          {metrics.reps?.length ? (
            <span className="ath-badge ath-num">{metrics.reps.length} повт.</span>
          ) : null}
        </div>
      )}

      {stagePortal}
    </div>
  );
}
