/**
 * VideoAnalysisStage.tsx — профессиональный видео-плеер разбора техники
 * уровня OnForm / Metric Lift / WL Analysis / Iron Path.
 *
 * Возможности:
 * - 3 режима ввода: нативная камера (`capture="environment"`), галерея,
 *   живая камера Web/TG (`getUserMedia` + `MediaRecorder` + live-скелет + REC-таймер + звук глубины);
 * - детерминированный авто-запуск разбора по `loadedmetadata` (без гонки `setTimeout`);
 * - полноценный пустой экран в fullscreen (кнопки камеры/галереи всегда под рукой);
 * - зум `1× / 1.5× / 2×`, покадровый шаг `-1f / +1f`, скорость `0.25× / 0.5× / 1×`;
 * - слои: Скелет, Углы, Отвес, Глубина (линия параллели), Сетка, Траектория скорости,
 *   Rep 1 vs N, Призрак PR-сессии;
 * - тренерская разметка OnForm: Линия, Стрелка, Круг, Угол, Отвес, Горизонт + 4 цвета + Undo;
 * - 2-точковая калибровка диска 45 см (с зум-лупой) + 1-таповый ZNCC «Трек блина»;
 * - авто-детектор ошибок и оценка техники `0–100` с подсветкой проблемных суставов;
 * - синхронизированный график скорости/угла и кликабельная таблица повторов;
 * - история сессий, ghost-сравнение и режим Side-by-Side (2 видео рядом с офсетом ±1f);
 * - экспорт: 4-панельный PNG фаз (с оценкой), полное аннотированное видео MP4/WebM,
 *   CSV покадровых данных (Kinovea/Excel), текстовый отчёт.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Lift } from '../../../engines/lms/weakpoint-pl';
import {
  analyzeVideoWithWorker,
  estimateVbtLoadMetrics,
  getPoseLandmarker,
  interpretMetrics,
  jointAngleDeg,
  nextPoseTimestampMs,
  recomputePoseMetricsFromFrames,
  type AnalyzedVideoFrame,
  type PoseLandmark,
  type PoseMetrics,
} from '../../../engines/cv/pose-engine';
import {
  DEFAULT_OVERLAY_LAYERS,
  computeContainRect,
  drawLiveCameraHud,
  drawSkeletonOverlay,
  exportAnnotatedVideo,
  findFrameAtTime,
  renderAnalysisOverlay,
  renderCurrentFramePng,
  renderKeyframesSummaryPng,
  type CoachMarkup,
  type OverlayLayerFlags,
} from '../../../engines/cv/video-overlay-renderer';
import { releaseVideoElement, sampleVideoFrames } from '../../../engines/cv/video-frame-sampler';
import {
  applyPlateTrackToFrames,
  summarizePlateTrackQuality,
  trackPlateOnFrames,
  type TrackableImageFrame,
} from '../../../engines/cv/bar-plate-tracker';
import { analyzeTechnicalFaults, type TechnicalFault } from '../../../engines/cv/video-fault-detector';
import {
  buildFrameSeriesCsv,
  compareVideoSessions,
  deleteVideoSession,
  loadVideoSessions,
  saveVideoSession,
  updateVideoSessionNote,
  updateVideoSessionWeight,
  type VideoProSession,
} from '../../../engines/cv/video-session-store';
import { preferredVideoMime } from '../../../engines/pro/trajectory-overlay.engine';
import { copyOrShareText, saveBlobApk, saveTextFileApk } from '../../../core/apk-share';
import { isCapacitorNative } from '../../../core/app-platform';
import { registerBackInterceptor } from '../../../core/native-bridge';
import { AthIcon } from '../../kit/athletic-ui';

export interface VideoAnalysisStageProps {
  lift: Lift;
  title?: string;
  subtitle?: string;
  athleteHeightCm?: number | null;
  shoulderWidthCm?: number | null;
  initialUrl?: string | null;
  onAnalyzed?: (metrics: PoseMetrics, fileName?: string) => void;
  onClose?: () => void;
  defaultFullscreen?: boolean;
  captureLabel?: string;
  hideControlsWhenEmpty?: boolean;
  testId?: string;
}

const FRAME_STEP_SEC = 1 / 30;
const SPEEDS = [0.25, 0.5, 1] as const;
const ZOOMS = [1, 1.5, 2] as const;

type MarkupTool = 'none' | 'line' | 'arrow' | 'circle' | 'angle' | 'plumb' | 'horizon' | 'pen';

const MARKUP_COLORS: ReadonlyArray<{ hex: string; cssVar: string; label: string }> = [
  { hex: '#facc15', cssVar: 'var(--warning, #facc15)', label: 'Жёлтый' },
  { hex: '#ef4444', cssVar: 'var(--danger, #ef4444)', label: 'Красный' },
  { hex: '#22c55e', cssVar: 'var(--ok, #22c55e)', label: 'Зелёный' },
  { hex: '#38bdf8', cssVar: 'var(--accent, #38bdf8)', label: 'Голубой' },
];

const BTN_BASE: React.CSSProperties = {
  minHeight: 40,
  padding: '6px 10px',
  borderRadius: 10,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--border-subtle, rgba(255,255,255,0.12))',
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

let sharedAudioCtx: AudioContext | null = null;

function playDepthChime(): void {
  try {
    const AudioCtx = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {
    /* ignore audio blocked */
  }
}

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
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [depthBeep, setDepthBeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const [metrics, setMetrics] = useState<PoseMetrics | null>(null);
  const [weightKg, setWeightKg] = useState<string>('');
  const [coachNote, setCoachNote] = useState<string>('');
  const [chartMode, setChartMode] = useState<'vel' | 'accel' | 'xy'>('vel');
  const [hoverNorm, setHoverNorm] = useState<{ x: number; y: number } | null>(null);
  const [layers, setLayers] = useState<OverlayLayerFlags>(DEFAULT_OVERLAY_LAYERS);
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(1);

  const [calibrating, setCalibrating] = useState(false);
  const [calibP1, setCalibP1] = useState<{ x: number; y: number } | null>(null);
  const [calibP2, setCalibP2] = useState<{ x: number; y: number } | null>(null);
  const [calibKnownCm, setCalibKnownCm] = useState(45);

  const [plateMode, setPlateMode] = useState(false);
  const [plateBusy, setPlateBusy] = useState(false);

  const [markupTool, setMarkupTool] = useState<MarkupTool>('none');
  const [markupColor, setMarkupColor] = useState<string>(MARKUP_COLORS[0].hex);
  const [markups, setMarkups] = useState<CoachMarkup[]>([]);
  const [draftMarkupPts, setDraftMarkupPts] = useState<Array<{ x: number; y: number }>>([]);
  const [activeFaultId, setActiveFaultId] = useState<string | null>(null);

  const [compareOpen, setCompareOpen] = useState(false);
  const [sessions, setSessions] = useState<VideoProSession[]>(() => loadVideoSessions(lift));
  const [ghostSessionId, setGhostSessionId] = useState<string | null>(null);
  const [refVideoUrl, setRefVideoUrl] = useState<string | null>(null);
  const [refOffsetSec, setRefOffsetSec] = useState<number>(0);
  const [mirrored, setMirrored] = useState(false);
  const [refMirrored, setRefMirrored] = useState(false);
  const [trimStart, setTrimStart] = useState<number | null>(null);
  const [trimEnd, setTrimEnd] = useState<number | null>(null);
  const [abLoop, setAbLoop] = useState(false);

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [curTime, setCurTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const refVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const ownUrlRef = useRef<string | null>(null);
  const refOwnUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const liveLmRef = useRef<any>(null);
  const lastDepthBeepRef = useRef<number>(0);
  const pendingAutoAnalyzeRef = useRef<string | null>(initialUrl ? (title || 'video') : null);
  const activeSessionIdRef = useRef<string | null>(null);
  const drawingPenRef = useRef<{ active: boolean; pts: Array<{ x: number; y: number }> }>({ active: false, pts: [] });
  const plateFramesRef = useRef<TrackableImageFrame[]>([]);
  const camInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const refInputRef = useRef<HTMLInputElement | null>(null);

  const frames = metrics?.frames ?? [];
  const reps = metrics?.reps ?? [];
  const scorecard = useMemo(() => (metrics ? analyzeTechnicalFaults(metrics, lift) : null), [metrics, lift]);
  const cue = useMemo(() => {
    if (scorecard?.faults.length) return scorecard.faults[0].title;
    return interpretMetrics(metrics, lift)?.suggestion ?? null;
  }, [metrics, lift, scorecard]);

  const activeFault: TechnicalFault | null = useMemo(() => {
    if (!scorecard?.faults.length) return null;
    if (activeFaultId) {
      return scorecard.faults.find((f) => f.id === activeFaultId) ?? null;
    }
    // Автоматически подсвечиваем суставы активной ошибки рядом с текущим кадром.
    const near = scorecard.faults.find((f) => f.atT != null && Math.abs(f.atT - curTime) <= 0.35);
    return near ?? null;
  }, [activeFaultId, curTime, scorecard]);

  const ghostSession = useMemo(
    () => (ghostSessionId ? sessions.find((s) => s.id === ghostSessionId) ?? null : null),
    [ghostSessionId, sessions],
  );

  const ghostComparison = useMemo(() => {
    if (!ghostSession || !metrics || !scorecard) return null;
    return compareVideoSessions(
      {
        vmax: metrics.barVelocity ?? null,
        xLoopCm: metrics.barXLoopCm ?? null,
        romCm: metrics.romCm ?? null,
        score: scorecard.score,
      },
      ghostSession,
    );
  }, [ghostSession, metrics, scorecard]);

  useEffect(() => {
    setSessions(loadVideoSessions(lift));
  }, [lift]);

  // Таймер REC в режиме живой камеры.
  useEffect(() => {
    if (!isRecording) {
      setRecElapsedSec(0);
      return;
    }
    const start = Date.now();
    const id = setInterval(() => {
      setRecElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => clearInterval(id);
  }, [isRecording]);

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

  const revokeRefUrl = useCallback(() => {
    if (refOwnUrlRef.current) {
      try { URL.revokeObjectURL(refOwnUrlRef.current); } catch { /* ignore */ }
      refOwnUrlRef.current = null;
    }
  }, []);

  const closeStage = useCallback(() => {
    abortRef.current?.abort();
    stopLiveTracks();
    setIsFullscreen(false);
    onClose?.();
  }, [onClose, stopLiveTracks]);

  useEffect(() => {
    if (!isFullscreen || typeof registerBackInterceptor !== 'function') return;
    return registerBackInterceptor(() => {
      closeStage();
      return true;
    });
  }, [isFullscreen, closeStage]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopLiveTracks();
      releaseVideoElement(videoRef.current);
      releaseVideoElement(refVideoRef.current);
      revokeOwnedUrl();
      revokeRefUrl();
      plateFramesRef.current = [];
    };
  }, [stopLiveTracks, revokeOwnedUrl, revokeRefUrl]);

  useEffect(() => {
    if (initialUrl && initialUrl !== videoUrl) {
      revokeOwnedUrl();
      setVideoUrl(initialUrl);
      setIsFullscreen(true);
      setMetrics(null);
      setTrimStart(null);
      setTrimEnd(null);
      setAbLoop(false);
      setMirrored(false);
      setStatusMsg('Подготовка видео к разбору…');
      pendingAutoAnalyzeRef.current = title || 'video';
    }
  }, [initialUrl, revokeOwnedUrl, title, videoUrl]);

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
        const contain = computeContainRect(rectCss.width, rectCss.height, vw, vh);
        let livePts: PoseLandmark[] | null = null;
        let liveKnee: number | null = null;
        const lm = liveLmRef.current;
        if (lm && video.readyState >= 2) {
          try {
            const res = lm.detectForVideo(video, nextPoseTimestampMs());
            const pts = res?.landmarks?.[0] as PoseLandmark[] | undefined;
            if (pts && pts.length >= 29) {
              livePts = pts;
              drawSkeletonOverlay(ctx, contain, pts);
              const hp = pts[23], kn = pts[25], ak = pts[27];
              if (hp && kn && ak && (hp.visibility ?? 1) > 0.3 && (kn.visibility ?? 1) > 0.3 && (ak.visibility ?? 1) > 0.3) {
                liveKnee = jointAngleDeg(hp, kn, ak);
                if (depthBeep && isRecording && liveKnee <= 98 && Date.now() - lastDepthBeepRef.current > 1800) {
                  lastDepthBeepRef.current = Date.now();
                  playDepthChime();
                }
              }
            }
          } catch { /* ignore live frame error */ }
        }
        drawLiveCameraHud(ctx, contain, livePts, {
          recording: isRecording,
          elapsedSec: recElapsedSec,
          liveKneeDeg: liveKnee,
        });
        ctx.restore();
        return;
      }

      const t = timeOverride ?? video.currentTime ?? curTime;
      renderAnalysisOverlay(ctx, rectCss.width, rectCss.height, vw, vh, frames, t, layers, {
        reps,
        title,
        cue,
        highlightJoints: activeFault?.highlightJoints,
        calibP1,
        calibP2,
        calibCm: calibKnownCm,
        sourceEl: calibrating || plateMode ? video : null,
        markups,
        draftMarkupPts,
        ghostTrail: ghostSession?.trail,
        mirror: mirrored,
        hoverNorm: calibrating || plateMode ? hoverNorm : null,
      });
      ctx.restore();
    },
    [
      activeFault?.highlightJoints,
      calibrating,
      calibKnownCm,
      calibP1,
      calibP2,
      cue,
      curTime,
      depthBeep,
      draftMarkupPts,
      frames,
      ghostSession?.trail,
      hoverNorm,
      isLiveCam,
      isRecording,
      layers,
      markups,
      metrics?.videoSize,
      mirrored,
      plateMode,
      recElapsedSec,
      reps,
      title,
    ],
  );

  useEffect(() => {
    if (!isFullscreen && !videoUrl) return;
    const video = videoRef.current;
    if (!video) return;
    let rafId = 0;
    let rvfcId = 0;
    let alive = true;

    const tick = () => {
      if (!alive) return;
      if (!isLiveCam) {
        const cur = video.currentTime || 0;
        if (abLoop && !video.paused && trimEnd != null && cur >= trimEnd) {
          const loopStart = trimStart ?? 0;
          try { video.currentTime = loopStart; } catch { /* ignore */ }
          setCurTime(loopStart);
        } else {
          setCurTime(cur);
        }
        if (refVideoRef.current && refVideoUrl && !video.paused) {
          const targetRef = Math.max(0, (abLoop && trimEnd != null && cur >= trimEnd ? trimStart ?? 0 : cur) + refOffsetSec);
          if (Math.abs((refVideoRef.current.currentTime || 0) - targetRef) > 0.18) {
            try { refVideoRef.current.currentTime = targetRef; } catch { /* ignore */ }
          }
        }
      }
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
      if (pendingAutoAnalyzeRef.current) {
        const fn = pendingAutoAnalyzeRef.current;
        pendingAutoAnalyzeRef.current = null;
        void runAnalysis(fn);
      }
    };
    const onResize = () => drawOverlay();

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('loadeddata', onMeta);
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
      video.removeEventListener('loadeddata', onMeta);
      window.removeEventListener('resize', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abLoop, drawOverlay, isFullscreen, isLiveCam, refOffsetSec, refVideoUrl, trimEnd, trimStart, videoUrl]);

  useEffect(() => {
    drawOverlay();
  }, [drawOverlay, layers, calibP1, calibP2, metrics, zoom]);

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
      setActiveFaultId(null);
      plateFramesRef.current = [];
      try {
        const res = await analyzeVideoWithWorker(
          video,
          lift,
          (p) => setProgress(p),
          {
            athleteHeightCm: athleteHeightCm ?? undefined,
            shoulderWidthCm: shoulderWidthCm ?? undefined,
            startTime: trimStart ?? undefined,
            endTime: trimEnd ?? undefined,
            signal: ctrl.signal,
          },
        );
        if (ctrl.signal.aborted) return;
        if (!res || !res.frames?.length) {
          setStatusMsg('Поза не распознана. Проверьте, что в кадре весь силуэт и хороший свет.');
          return;
        }
        setMetrics(res);
        const sc = analyzeTechnicalFaults(res, lift);
        const wNum = parseFloat(weightKg);
        const saved = saveVideoSession({
          lift,
          metrics: res,
          scorecard: sc,
          label: fileName,
          weightKg: Number.isFinite(wNum) && wNum > 0 ? wNum : null,
          note: coachNote.trim() || undefined,
        });
        activeSessionIdRef.current = saved.id;
        setSessions(loadVideoSessions(lift));
        setStatusMsg(
          `Оценка ${sc.score}/100 (${sc.grade}) · ${res.frames.length} кадров` +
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
    [athleteHeightCm, lift, onAnalyzed, shoulderWidthCm, trimEnd, trimStart, weightKg],
  );

  const loadBlobOrFile = useCallback(
    (blobOrFile: File | Blob, fileName: string, autoRun = true) => {
      stopLiveTracks();
      revokeOwnedUrl();
      const url = URL.createObjectURL(blobOrFile);
      ownUrlRef.current = url;
      setVideoUrl(url);
      setVideoFile(
        blobOrFile instanceof File
          ? blobOrFile
          : new File([blobOrFile], fileName, { type: blobOrFile.type || 'video/mp4' }),
      );
      setMetrics(null);
      setCalibP1(null);
      setCalibP2(null);
      setCalibrating(false);
      setPlateMode(false);
      setMarkupTool('none');
      setMarkups([]);
      setDraftMarkupPts([]);
      setActiveFaultId(null);
      setZoom(1);
      setTrimStart(null);
      setTrimEnd(null);
      setAbLoop(false);
      setMirrored(false);
      activeSessionIdRef.current = null;
      setExportMsg(null);
      plateFramesRef.current = [];
      setIsFullscreen(true);
      pendingAutoAnalyzeRef.current = autoRun ? fileName : null;
      setStatusMsg(autoRun ? 'Подготовка видео к разбору…' : null);
    },
    [revokeOwnedUrl, stopLiveTracks],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    loadBlobOrFile(file, file.name, true);
  };

  const handleRefFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    revokeRefUrl();
    const url = URL.createObjectURL(file);
    refOwnUrlRef.current = url;
    setRefVideoUrl(url);
    setRefOffsetSec(0);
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
      setStatusMsg('Наведите камеру на весь силуэт и нажмите «Начать запись».');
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

  const runPlateTracking = async (seedX: number, seedY: number) => {
    const video = videoRef.current;
    if (!video || !metrics?.frames?.length) return;
    setPlateBusy(true);
    setStatusMsg('Захват и сопровождение блина (ZNCC)…');
    try {
      let cached = plateFramesRef.current;
      if (!cached.length) {
        const next: TrackableImageFrame[] = [];
        await sampleVideoFrames(
          video,
          ({ t, width, height, ctx }) => {
            next.push({ t, width, height, imageData: ctx.getImageData(0, 0, width, height) });
          },
          { maxDim: 320, targetFps: 10, maxFrames: 60 },
        );
        cached = next;
        plateFramesRef.current = next;
      }
      if (!cached.length) {
        setStatusMsg('Не удалось извлечь кадры для трекинга блина.');
        return;
      }
      let seedIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < cached.length; i++) {
        const d = Math.abs(cached[i].t - curTime);
        if (d < bestDiff) {
          bestDiff = d;
          seedIdx = i;
        }
      }
      const track = trackPlateOnFrames(cached, { xNorm: seedX, yNorm: seedY, frameIndex: seedIdx });
      const q = summarizePlateTrackQuality(track);
      const qLabel = q.quality === 'high' ? 'высокое' : q.quality === 'medium' ? 'среднее' : 'низкое';
      const size = metrics.videoSize ?? { w: video.videoWidth || 360, h: video.videoHeight || 640 };
      const patchedFrames = applyPlateTrackToFrames(metrics.frames, track, size);
      const updated = recomputePoseMetricsFromFrames(patchedFrames, lift, size, {
        calibrationCmPerPx: metrics.cmPerPx ?? undefined,
        athleteHeightCm: athleteHeightCm ?? undefined,
        shoulderWidthCm: shoulderWidthCm ?? undefined,
      });
      setMetrics(updated);
      setPlateMode(false);
      setStatusMsg(
        `Трек блина (${track.length} к., качество ${qLabel} ${Math.round(q.avgScore * 100)}%${q.lostCount ? `, потерь ${q.lostCount}` : ''}) · xLoop ${updated.barXLoopCm ?? '—'} см · vmax ${updated.barVelocity?.toFixed(2) ?? '—'} м/с`,
      );
      onAnalyzed?.(updated, videoFile?.name);
    } catch {
      setStatusMsg('Ошибка трекинга блина — попробуйте тапнуть на контрастный край диска.');
    } finally {
      setPlateBusy(false);
    }
  };

  const normPointFromClient = (clientX: number, clientY: number): { x: number; y: number } | null => {
    if (!canvasRef.current || !videoRef.current) return null;
    const box = canvasRef.current.getBoundingClientRect();
    const vw = videoRef.current.videoWidth || metrics?.videoSize?.w || box.width;
    const vh = videoRef.current.videoHeight || metrics?.videoSize?.h || box.height;
    const contain = computeContainRect(box.width, box.height, vw, vh);
    let nx = (clientX - box.left - contain.x) / Math.max(1, contain.w);
    const ny = (clientY - box.top - contain.y) / Math.max(1, contain.h);
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
    if (mirrored) nx = 1 - nx;
    return { x: nx, y: ny };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (markupTool !== 'pen' || calibrating || plateMode) return;
    const pt = normPointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    drawingPenRef.current = { active: true, pts: [pt] };
    setDraftMarkupPts([pt]);
    try { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = normPointFromClient(e.clientX, e.clientY);
    if (calibrating || plateMode) {
      setHoverNorm(pt);
    }
    if (!drawingPenRef.current.active || markupTool !== 'pen') return;
    if (!pt) return;
    const pts = drawingPenRef.current.pts;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.008) {
      pts.push(pt);
      setDraftMarkupPts(pts.slice());
    }
  };

  const finishPenStroke = () => {
    if (!drawingPenRef.current.active) return;
    const pts = drawingPenRef.current.pts.slice();
    drawingPenRef.current = { active: false, pts: [] };
    setDraftMarkupPts([]);
    if (pts.length >= 2) {
      setMarkups((prev) => [...prev, { kind: 'pen', points: pts, color: markupColor }]);
    }
  };

  // Интерактивные клики: трек блина, калибровка 45 см, тренерская разметка.
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if ((!calibrating && !plateMode && (markupTool === 'none' || markupTool === 'pen')) || !canvasRef.current || !videoRef.current) return;
    const box = canvasRef.current.getBoundingClientRect();
    const vw = videoRef.current.videoWidth || metrics?.videoSize?.w || box.width;
    const vh = videoRef.current.videoHeight || metrics?.videoSize?.h || box.height;
    const pt = normPointFromClient(e.clientX, e.clientY);
    if (!pt) return;
    const { x: nx, y: ny } = pt;

    if (plateMode) {
      void runPlateTracking(nx, ny);
      return;
    }

    if (!calibrating && markupTool !== 'none') {
      if (markupTool === 'plumb') {
        setMarkups((prev) => [...prev, { kind: 'plumb', x: nx, color: markupColor }]);
        setDraftMarkupPts([]);
        return;
      }
      if (markupTool === 'horizon') {
        setMarkups((prev) => [...prev, { kind: 'horizon', y: ny, color: markupColor }]);
        setDraftMarkupPts([]);
        return;
      }
      const nextPts = [...draftMarkupPts, { x: nx, y: ny }];
      if (markupTool === 'line' && nextPts.length >= 2) {
        setMarkups((prev) => [...prev, { kind: 'line', p1: nextPts[0], p2: nextPts[1], color: markupColor }]);
        setDraftMarkupPts([]);
      } else if (markupTool === 'arrow' && nextPts.length >= 2) {
        setMarkups((prev) => [...prev, { kind: 'arrow', p1: nextPts[0], p2: nextPts[1], color: markupColor }]);
        setDraftMarkupPts([]);
      } else if (markupTool === 'circle' && nextPts.length >= 2) {
        const r = Math.hypot(nextPts[1].x - nextPts[0].x, nextPts[1].y - nextPts[0].y);
        setMarkups((prev) => [...prev, { kind: 'circle', center: nextPts[0], radiusNorm: Math.max(0.02, r), color: markupColor }]);
        setDraftMarkupPts([]);
      } else if (markupTool === 'angle' && nextPts.length >= 3) {
        setMarkups((prev) => [...prev, { kind: 'angle', a: nextPts[0], b: nextPts[1], c: nextPts[2], color: markupColor }]);
        setDraftMarkupPts([]);
      } else {
        setDraftMarkupPts(nextPts);
      }
      return;
    }

    if (!calibP1 || (calibP1 && calibP2)) {
      setCalibP1({ x: nx, y: ny });
      setCalibP2(null);
      return;
    }
    setCalibP2({ x: nx, y: ny });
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
    if (refVideoRef.current && refVideoUrl) {
      refVideoRef.current.pause();
      try { refVideoRef.current.currentTime = Math.max(0, target + refOffsetSec); } catch { /* ignore */ }
    }
    drawOverlay(target);
  };

  const stepFrame = (dir: -1 | 1) => seekTo(curTime + dir * FRAME_STEP_SEC);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.playbackRate = speed;
      v.play().catch(() => {});
      if (refVideoRef.current && refVideoUrl) {
        refVideoRef.current.playbackRate = speed;
        try { refVideoRef.current.currentTime = Math.max(0, (v.currentTime || 0) + refOffsetSec); } catch { /* ignore */ }
        refVideoRef.current.play().catch(() => {});
      }
    } else {
      v.pause();
      refVideoRef.current?.pause();
    }
  };

  const setPlaybackSpeed = (s: (typeof SPEEDS)[number]) => {
    setSpeed(s);
    if (videoRef.current) videoRef.current.playbackRate = s;
    if (refVideoRef.current) refVideoRef.current.playbackRate = s;
  };

  const handleExportFramePng = async () => {
    const v = videoRef.current;
    if (!v || !frames.length) return;
    setExportMsg('Сохранение снимка текущего кадра…');
    const blob = await renderCurrentFramePng(v, frames, reps, layers, curTime, {
      title: title || `Кадр: ${lift}`,
      cue,
      markups,
      highlightJoints: activeFault?.highlightJoints,
      ghostTrail: layers.ghostSession ? ghostSession?.trail : undefined,
      mirror: mirrored,
    });
    if (!blob) {
      setExportMsg('Не удалось сохранить PNG кадра.');
      return;
    }
    const outcome = await saveBlobApk(`kadr-${lift}-${Date.now()}.png`, blob);
    setExportMsg(outcome === 'failed' ? 'Не удалось сохранить PNG кадра.' : 'Снимок кадра сохранён.');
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
      scorecard?.faults[0] ? `Фокус: ${scorecard.faults[0].title}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const blob = await renderKeyframesSummaryPng(v, frames, reps, {
      title: title || `Видео-разбор: ${lift}`,
      footer: footer || undefined,
      markups,
      scoreText: scorecard ? `${scorecard.score}/100 · ${scorecard.grade}` : undefined,
      ghostTrail: layers.ghostSession ? ghostSession?.trail : undefined,
    });
    if (!blob) {
      setExportMsg('Не удалось создать PNG.');
      return;
    }
    const outcome = await saveBlobApk(`razbor-${lift}-${Date.now()}.png`, blob);
    setExportMsg(outcome === 'failed' ? 'Не удалось сохранить PNG.' : 'PNG-карточка фаз готова.');
  };

  const handleExportVideo = async () => {
    const src = videoFile || videoUrl;
    if (!src || !frames.length) return;
    setExportMsg('Рендер видео со скелетом, углами и траекторией…');
    const res = await exportAnnotatedVideo(src, frames, reps, layers, {
      title: title || lift,
      cue,
      markups,
      highlightJoints: activeFault?.highlightJoints,
      ghostTrail: layers.ghostSession ? ghostSession?.trail : undefined,
      trimStart: trimStart ?? undefined,
      trimEnd: trimEnd ?? undefined,
      mirror: mirrored,
      onProgress: (p) => setExportMsg(`Рендер видео… ${p}%`),
    });
    if (!res?.blob) {
      setExportMsg('Экспорт видео недоступен в этом браузере. Используйте PNG-карточку.');
      return;
    }
    const ext = res.mime.includes('mp4') ? 'mp4' : 'webm';
    const outcome = await saveBlobApk(`razbor-${lift}-${Date.now()}.${ext}`, res.blob);
    setExportMsg(outcome === 'failed' ? 'Не удалось сохранить видео.' : 'Видео с полным разбором готово.');
  };

  const handleExportCsv = async () => {
    if (!frames.length) return;
    const csv = buildFrameSeriesCsv(frames, metrics?.videoSize ?? { w: 360, h: 640 }, metrics?.cmPerPx ?? 0.25);
    const outcome = await saveTextFileApk(`razbor-${lift}-${Date.now()}.csv`, csv, 'text/csv;charset=utf-8');
    setExportMsg(outcome === 'failed' ? 'Не удалось сохранить CSV.' : 'CSV трека сохранён.');
  };

  const handleCopyReport = async () => {
    if (!metrics || !scorecard) return;
    const lines = [
      `Разбор техники: ${title || lift}`,
      `Оценка: ${scorecard.score}/100 (${scorecard.grade}) — ${scorecard.summary}`,
      metrics.barVelocity != null ? `vmax: ${metrics.barVelocity.toFixed(2)} м/с` : '',
      metrics.meanConcentricMs != null ? `vMean: ${metrics.meanConcentricMs.toFixed(2)} м/с` : '',
      metrics.barXLoopCm != null ? `xLoop: ${metrics.barXLoopCm} см` : '',
      metrics.romCm != null ? `ROM: ${metrics.romCm} см` : '',
      metrics.velocityLossPct != null ? `Потеря скорости: −${metrics.velocityLossPct}%` : '',
      metrics.maxBarTiltDeg != null ? `Макс. перекос грифа: ${metrics.maxBarTiltDeg.toFixed(1)}°` : '',
      vbtStats.meanPowerW != null ? `Мощность: ${vbtStats.meanPowerW} Вт (пик ${vbtStats.peakPowerW ?? '—'} Вт)` : '',
      vbtStats.est1RMKg != null ? `Оценка 1RM: ${vbtStats.est1RMKg} кг (${vbtStats.estPct1RM}%)` : '',
      coachNote.trim() ? `Заметка тренера: ${coachNote.trim()}` : '',
      ...scorecard.faults.map((f) => `• ${f.title}: ${f.measured} (норма ${f.norm}) → ${f.drill}`),
    ].filter(Boolean);
    const outcome = await copyOrShareText(lines.join('\n'), title || 'Видео-разбор');
    setExportMsg(outcome === 'failed' ? 'Не удалось скопировать отчёт.' : 'Отчёт скопирован.');
  };

  const vbtStats = useMemo(
    () =>
      estimateVbtLoadMetrics(
        lift,
        parseFloat(weightKg),
        metrics?.meanConcentricMs,
        metrics?.barVelocity,
        metrics?.romCm,
        metrics?.peakAccelMs2,
      ),
    [lift, metrics?.barVelocity, metrics?.meanConcentricMs, metrics?.peakAccelMs2, metrics?.romCm, weightKg],
  );

  // Горячие клавиши для десктопа (Esc, Space, ← / →) при открытом полноэкранном разборе.
  useEffect(() => {
    if (!isFullscreen || typeof window === 'undefined') return;
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeStage();
      } else if (ev.key === ' ' && videoUrl && !isLiveCam) {
        ev.preventDefault();
        togglePlay();
      } else if (ev.key === 'ArrowLeft' && videoUrl && !isLiveCam) {
        ev.preventDefault();
        stepFrame(-1);
      } else if (ev.key === 'ArrowRight' && videoUrl && !isLiveCam) {
        ev.preventDefault();
        stepFrame(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
      aria-pressed={Boolean(layers[key])}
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
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {title || 'Разбор движения'}
                </div>
                {subtitle && (
                  <div style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.68))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subtitle}</div>
                )}
              </div>
              {videoUrl && (
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  style={{ ...BTN_BASE, minHeight: 36, padding: '4px 8px', fontSize: 11 }}
                >
                  Другое
                </button>
              )}
              <button type="button" onClick={closeStage} style={BTN_BASE} aria-label="Закрыть разбор">
                <AthIcon name="x" size={16} />
                Закрыть
              </button>
            </div>

            {/* Основная область: пустой экран / живая камера / видео + canvas / side-by-side */}
            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 220,
                background: 'var(--surface-0, #000)',
                overflow: zoom > 1 ? 'auto' : 'hidden',
                display: 'flex',
              }}
            >
              {!videoUrl && !isLiveCam ? (
                <div
                  data-testid={`${testId}-empty`}
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 12,
                    padding: 20,
                    textAlign: 'center',
                  }}
                >
                  <AthIcon name="target" size={32} />
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                    Выберите или снимите видео подхода
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.68))', maxWidth: 320 }}>
                    Скелет BlazePose, дуги углов, вертикальный отвес, линия глубины, цветная траектория скорости, оценка 0–100 и экспорт видео.
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                    <button
                      type="button"
                      onClick={() => (isNative ? camInputRef.current?.click() : void startLiveCamera())}
                      style={{ ...BTN_ACTIVE, minHeight: 46 }}
                    >
                      <AthIcon name="target" size={15} />
                      {isNative ? 'Снять камерой' : 'Живая камера'}
                    </button>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      style={{ ...BTN_BASE, minHeight: 46 }}
                    >
                      Из галереи
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      position: 'relative',
                      flex: refVideoUrl && compareOpen ? '1 1 50%' : '1 1 100%',
                      minWidth: 0,
                      height: '100%',
                      overflow: zoom > 1 ? 'auto' : 'hidden',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: `${zoom * 100}%`,
                        height: `${zoom * 100}%`,
                      }}
                    >
                      <video
                        ref={videoRef}
                        src={!isLiveCam && videoUrl ? videoUrl : undefined}
                        playsInline
                        muted={isLiveCam}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          display: 'block',
                          transform: mirrored ? 'scaleX(-1)' : undefined,
                        }}
                      />
                      <canvas
                        ref={canvasRef}
                        onClick={handleCanvasClick}
                        onPointerDown={handleCanvasPointerDown}
                        onPointerMove={handleCanvasPointerMove}
                        onPointerUp={finishPenStroke}
                        onPointerCancel={finishPenStroke}
                        onPointerLeave={() => setHoverNorm(null)}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          touchAction: markupTool === 'pen' ? 'none' : undefined,
                          pointerEvents: calibrating || plateMode || markupTool !== 'none' ? 'auto' : 'none',
                          cursor: calibrating || plateMode || markupTool !== 'none' ? 'crosshair' : 'default',
                        }}
                      />
                    </div>
                  </div>
                  {refVideoUrl && compareOpen && (
                    <div
                      data-testid={`${testId}-side-by-side`}
                      style={{
                        flex: '1 1 50%',
                        minWidth: 0,
                        height: '100%',
                        borderLeft: '2px solid var(--accent-line, rgba(56,189,248,0.45))',
                        position: 'relative',
                        background: 'var(--surface-0, #000)',
                      }}
                    >
                      <video
                        ref={refVideoRef}
                        src={refVideoUrl}
                        playsInline
                        muted
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          display: 'block',
                          transform: refMirrored ? 'scaleX(-1)' : undefined,
                        }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background: 'var(--overlay, rgba(7,11,18,0.75))',
                          color: 'var(--accent, #38bdf8)',
                        }}
                      >
                        ЭТАЛОН ({refOffsetSec >= 0 ? '+' : ''}{refOffsetSec.toFixed(2)}с)
                      </div>
                    </div>
                  )}
                </>
              )}

              {(busy || plateBusy) && (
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
                  <div>{plateBusy ? 'Сопровождение блина (ZNCC)…' : `Разбор позы и траектории… ${progress}%`}</div>
                  {!plateBusy && (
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
                  )}
                </div>
              )}
            </div>

            {/* Панель управления */}
            {(videoUrl || isLiveCam) && (
              <div
                style={{
                  padding: '8px 12px 12px',
                  borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
                  background: 'var(--surface-1, #0c121b)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  maxHeight: '45vh',
                  overflowY: 'auto',
                }}
              >
                {statusMsg && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.86))' }}>
                    {statusMsg}
                  </div>
                )}
                {exportMsg && (
                  <div style={{ fontSize: 11.5, color: 'var(--accent, #38bdf8)' }}>{exportMsg}</div>
                )}

                {isLiveCam ? (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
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
                      {isRecording ? `Стоп (${recElapsedSec}с)` : 'Начать запись'}
                    </button>
                    <button
                      type="button"
                      aria-pressed={depthBeep}
                      onClick={() => setDepthBeep((v) => !v)}
                      style={depthBeep ? BTN_ACTIVE : BTN_BASE}
                    >
                      Звук глубины
                    </button>
                    <button type="button" onClick={stopLiveTracks} style={BTN_BASE}>
                      Отмена
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Скраббер + график скорости/угла */}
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
                        {duration > 0 && trimStart != null && trimStart > 0 && (
                          <div
                            style={{
                              position: 'absolute',
                              top: 0,
                              bottom: 0,
                              left: 0,
                              width: `${Math.min(100, (trimStart / duration) * 100)}%`,
                              background: 'var(--overlay, rgba(0,0,0,0.52))',
                            }}
                          />
                        )}
                        {duration > 0 && trimEnd != null && trimEnd < duration && (
                          <div
                            style={{
                              position: 'absolute',
                              top: 0,
                              bottom: 0,
                              left: `${Math.max(0, (trimEnd / duration) * 100)}%`,
                              right: 0,
                              background: 'var(--overlay, rgba(0,0,0,0.52))',
                            }}
                          />
                        )}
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
                      {frames.length >= 4 && duration > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ display: 'flex', gap: 4 }} data-testid={`${testId}-chart-tabs`}>
                            {([
                              ['vel', 'Скорость / ∠'],
                              ['accel', 'Ускорение'],
                              ['xy', 'XY путь (см)'],
                            ] as const).map(([mode, label]) => (
                              <button
                                key={mode}
                                type="button"
                                aria-pressed={chartMode === mode}
                                onClick={() => setChartMode(mode)}
                                style={chartMode === mode ? { ...BTN_ACTIVE, minHeight: 30, fontSize: 10.5, padding: '3px 8px' } : { ...BTN_BASE, minHeight: 30, fontSize: 10.5, padding: '3px 8px' }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          {chartMode === 'vel' && (() => {
                            const W = 320;
                            const H = 56;
                            const vs = frames.map((f) => f.velocityMs ?? 0);
                            const vMax = Math.max(0.4, ...vs.map((v) => Math.abs(v)));
                            const angs = frames.map((f) => f.kneeDeg ?? f.elbowDeg);
                            const validAngs = angs.filter((a): a is number => a != null);
                            const aMin = validAngs.length ? Math.min(...validAngs) : 0;
                            const aSpan = validAngs.length ? Math.max(10, Math.max(...validAngs) - aMin) : 1;
                            const xOf = (t: number) => Math.max(0, Math.min(W, (t / duration) * W));
                            const vyOf = (v: number) => H / 2 - (v / vMax) * (H * 0.42);
                            const vPath = frames
                              .map((f, i) => `${i === 0 ? 'M' : 'L'}${xOf(f.t).toFixed(1)},${vyOf(f.velocityMs ?? 0).toFixed(1)}`)
                              .join(' ');
                            const aPath = frames
                              .map((f, i) => {
                                const a = angs[i];
                                if (a == null) return '';
                                const ay = H - 6 - ((a - aMin) / aSpan) * (H - 14);
                                return `${xOf(f.t).toFixed(1)},${ay.toFixed(1)}`;
                              })
                              .filter(Boolean)
                              .join(' ');
                            const playX = xOf(curTime);
                            return (
                              <svg
                                data-testid={`${testId}-chart`}
                                viewBox={`0 0 ${W} ${H}`}
                                onClick={(ev) => {
                                  const box = ev.currentTarget.getBoundingClientRect();
                                  const frac = Math.max(0, Math.min(1, (ev.clientX - box.left) / Math.max(1, box.width)));
                                  seekTo(frac * duration);
                                }}
                                role="img"
                                aria-label="График скорости и угла по времени"
                                style={{
                                  width: '100%',
                                  height: 56,
                                  borderRadius: 8,
                                  background: 'var(--surface-0, rgba(0,0,0,0.35))',
                                  borderWidth: 1,
                                  borderStyle: 'solid',
                                  borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
                                  cursor: 'pointer',
                                  display: 'block',
                                }}
                              >
                                <line x1={0} y1={H / 2} x2={W} y2={H / 2} stroke="var(--border-subtle, rgba(255,255,255,0.12))" strokeDasharray="3 3" />
                                {reps.map((r) => (
                                  <rect
                                    key={r.repIndex}
                                    x={xOf(r.startT)}
                                    y={0}
                                    width={Math.max(2, xOf(r.endT) - xOf(r.startT))}
                                    height={H}
                                    fill="var(--ok-soft, rgba(34,197,94,0.12))"
                                  />
                                ))}
                                {aPath && (
                                  <polyline points={aPath} fill="none" stroke="var(--warning, #f59e0b)" strokeWidth={1.4} opacity={0.85} />
                                )}
                                <path d={vPath} fill="none" stroke="var(--accent, #38bdf8)" strokeWidth={2} />
                                {reps.map(
                                  (r) =>
                                    r.stickingT != null && (
                                      <circle
                                        key={`pt-${r.repIndex}`}
                                        cx={xOf(r.stickingT)}
                                        cy={vyOf(findFrameAtTime(frames, r.stickingT)?.velocityMs ?? 0)}
                                        r={3.5}
                                        fill="var(--danger, #ef4444)"
                                      />
                                    ),
                                )}
                                <line x1={playX} y1={0} x2={playX} y2={H} stroke="var(--text, #f8fafc)" strokeWidth={1.6} />
                              </svg>
                            );
                          })()}
                          {chartMode === 'accel' && (() => {
                            const W = 320;
                            const H = 56;
                            const accs = frames.map((f) => f.accelMs2 ?? 0);
                            const aMax = Math.max(2, ...accs.map((a) => Math.abs(a)));
                            const xOf = (t: number) => Math.max(0, Math.min(W, (t / duration) * W));
                            const yOf = (a: number) => H / 2 - (a / aMax) * (H * 0.42);
                            const aPath = frames
                              .map((f, i) => `${i === 0 ? 'M' : 'L'}${xOf(f.t).toFixed(1)},${yOf(f.accelMs2 ?? 0).toFixed(1)}`)
                              .join(' ');
                            const playX = xOf(curTime);
                            return (
                              <svg
                                data-testid={`${testId}-accel-chart`}
                                viewBox={`0 0 ${W} ${H}`}
                                onClick={(ev) => {
                                  const box = ev.currentTarget.getBoundingClientRect();
                                  const frac = Math.max(0, Math.min(1, (ev.clientX - box.left) / Math.max(1, box.width)));
                                  seekTo(frac * duration);
                                }}
                                role="img"
                                aria-label="График ускорения по времени"
                                style={{
                                  width: '100%',
                                  height: 56,
                                  borderRadius: 8,
                                  background: 'var(--surface-0, rgba(0,0,0,0.35))',
                                  borderWidth: 1,
                                  borderStyle: 'solid',
                                  borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
                                  cursor: 'pointer',
                                  display: 'block',
                                }}
                              >
                                <line x1={0} y1={H / 2} x2={W} y2={H / 2} stroke="var(--border-subtle, rgba(255,255,255,0.12))" strokeDasharray="3 3" />
                                <path d={aPath} fill="none" stroke="var(--ok, #22c55e)" strokeWidth={2} />
                                <line x1={playX} y1={0} x2={playX} y2={H} stroke="var(--text, #f8fafc)" strokeWidth={1.6} />
                              </svg>
                            );
                          })()}
                          {chartMode === 'xy' && (() => {
                            const valid = frames.filter((f) => f.barSmooth || f.barNorm);
                            if (valid.length < 2) return null;
                            const vw = metrics?.videoSize?.w || 360;
                            const vh = metrics?.videoSize?.h || 640;
                            const cm = metrics?.cmPerPx || 0.25;
                            const b0 = (valid[0].barSmooth || valid[0].barNorm)!;
                            const pts = valid.map((f) => {
                              const b = (f.barSmooth || f.barNorm)!;
                              return { t: f.t, x: (b.x - b0.x) * vw * cm, y: (b0.y - b.y) * vh * cm, v: f.velocityMs ?? 0 };
                            });
                            const minX = Math.min(-6, ...pts.map((p) => p.x));
                            const maxX = Math.max(6, ...pts.map((p) => p.x));
                            const minY = Math.min(...pts.map((p) => p.y));
                            const maxY = Math.max(minY + 10, ...pts.map((p) => p.y));
                            const W = 220;
                            const H = 120;
                            const pad = 12;
                            const spanX = Math.max(12, maxX - minX);
                            const spanY = Math.max(12, maxY - minY);
                            const sx = (x: number) => pad + ((x - minX) / spanX) * (W - pad * 2);
                            const sy = (y: number) => H - pad - ((y - minY) / spanY) * (H - pad * 2);
                            const curF = findFrameAtTime(valid, curTime);
                            const curB = curF ? (curF.barSmooth || curF.barNorm)! : b0;
                            const curX = sx((curB.x - b0.x) * vw * cm);
                            const curY = sy((b0.y - curB.y) * vh * cm);
                            const poly = pts.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
                            return (
                              <svg
                                data-testid={`${testId}-xymap`}
                                viewBox={`0 0 ${W} ${H}`}
                                onClick={(ev) => {
                                  const box = ev.currentTarget.getBoundingClientRect();
                                  const gx = ((ev.clientX - box.left) / Math.max(1, box.width)) * W;
                                  const gy = ((ev.clientY - box.top) / Math.max(1, box.height)) * H;
                                  let bestT = pts[0].t;
                                  let bestD = Infinity;
                                  for (const p of pts) {
                                    const d = Math.hypot(sx(p.x) - gx, sy(p.y) - gy);
                                    if (d < bestD) { bestD = d; bestT = p.t; }
                                  }
                                  seekTo(bestT);
                                }}
                                role="img"
                                aria-label="2D траектория грифа XY в сантиметрах"
                                style={{
                                  width: '100%',
                                  height: 112,
                                  borderRadius: 8,
                                  background: 'var(--surface-0, rgba(0,0,0,0.35))',
                                  borderWidth: 1,
                                  borderStyle: 'solid',
                                  borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
                                  cursor: 'pointer',
                                  display: 'block',
                                }}
                              >
                                <line x1={sx(0)} y1={0} x2={sx(0)} y2={H} stroke="var(--border-subtle, rgba(255,255,255,0.22))" strokeDasharray="3 3" />
                                <polyline points={poly} fill="none" stroke="var(--accent, #38bdf8)" strokeWidth={2} />
                                {reps.map((r) => {
                                  if (r.stickingT == null) return null;
                                  const sf = findFrameAtTime(valid, r.stickingT);
                                  if (!sf) return null;
                                  const sb = (sf.barSmooth || sf.barNorm)!;
                                  return (
                                    <circle
                                      key={`xy-s-${r.repIndex}`}
                                      cx={sx((sb.x - b0.x) * vw * cm)}
                                      cy={sy((b0.y - sb.y) * vh * cm)}
                                      r={4}
                                      fill="var(--danger, #ef4444)"
                                    />
                                  );
                                })}
                                <circle cx={curX} cy={curY} r={4.5} fill="var(--ok, #22c55e)" stroke="var(--text, #f8fafc)" strokeWidth={1.5} />
                                <text x={6} y={12} fill="var(--text-dim, rgba(248,250,252,0.65))" fontSize={8.5}>
                                  {`x: ${minX.toFixed(0)}…+${maxX.toFixed(0)} см · y: ${spanY.toFixed(0)} см`}
                                </text>
                              </svg>
                            );
                          })()}
                        </div>
                      )}
                    </div>

                    {/* Воспроизведение, шаг кадра, скорость и зум */}
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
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
                      <div style={{ display: 'flex', gap: 4 }} data-testid={`${testId}-zoom`}>
                        {ZOOMS.map((z) => (
                          <button
                            key={z}
                            type="button"
                            aria-pressed={zoom === z}
                            onClick={() => setZoom(z)}
                            style={zoom === z ? BTN_ACTIVE : BTN_BASE}
                          >
                            {z}×z
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        aria-label="Отразить видео"
                        aria-pressed={mirrored}
                        onClick={() => setMirrored((v) => !v)}
                        style={mirrored ? BTN_ACTIVE : BTN_BASE}
                      >
                        ↔
                      </button>
                      <div style={{ display: 'flex', gap: 4 }} data-testid={`${testId}-trim`}>
                        <button
                          type="button"
                          aria-pressed={trimStart != null}
                          onClick={() => {
                            setTrimStart(Math.round(curTime * 100) / 100);
                            if (trimEnd != null && curTime >= trimEnd) setTrimEnd(null);
                          }}
                          style={trimStart != null ? BTN_ACTIVE : BTN_BASE}
                        >
                          {trimStart != null ? `[A ${trimStart.toFixed(1)}` : '[A'}
                        </button>
                        <button
                          type="button"
                          aria-pressed={trimEnd != null}
                          onClick={() => {
                            const nextEnd = Math.round(curTime * 100) / 100;
                            if (trimStart == null || nextEnd > trimStart + 0.1) setTrimEnd(nextEnd);
                          }}
                          style={trimEnd != null ? BTN_ACTIVE : BTN_BASE}
                        >
                          {trimEnd != null ? `B] ${trimEnd.toFixed(1)}` : 'B]'}
                        </button>
                        <button
                          type="button"
                          aria-pressed={abLoop}
                          disabled={trimStart == null && trimEnd == null}
                          onClick={() => setAbLoop((v) => !v)}
                          style={abLoop ? BTN_ACTIVE : BTN_BASE}
                        >
                          ↻ A–B
                        </button>
                        {(trimStart != null || trimEnd != null) && (
                          <button
                            type="button"
                            onClick={() => { setTrimStart(null); setTrimEnd(null); setAbLoop(false); }}
                            style={BTN_BASE}
                            aria-label="Сбросить обрезку A–B"
                          >
                            ✕ A–B
                          </button>
                        )}
                      </div>
                      <span
                        className="ath-num"
                        style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.72))', marginLeft: 'auto' }}
                      >
                        {curTime.toFixed(2)} / {duration.toFixed(2)}с
                      </span>
                    </div>

                    {/* Быстрый переход к фазам 1-го повтора */}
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

                    {/* Слои анализа, трек блина и калибровка */}
                    <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
                      {layerToggle('skeleton', 'Скелет')}
                      {layerToggle('angles', 'Углы')}
                      {layerToggle('plumb', 'Отвес')}
                      {layerToggle('depthLine', 'Глубина')}
                      {layerToggle('grid', 'Сетка')}
                      {layerToggle('comBalance', 'ЦМ/баланс')}
                      {layerToggle('velocityVector', 'Вектор v')}
                      {layerToggle('barPath', 'Траектория')}
                      {reps.length >= 2 && layerToggle('compareReps', 'Rep 1 vs N')}
                      <button
                        type="button"
                        onClick={() => {
                          setCalibrating((v) => !v);
                          setPlateMode(false);
                          setMarkupTool('none');
                          setDraftMarkupPts([]);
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
                      <button
                        type="button"
                        disabled={!frames.length || plateBusy}
                        onClick={() => {
                          setPlateMode((v) => !v);
                          setCalibrating(false);
                          setMarkupTool('none');
                          setDraftMarkupPts([]);
                          setStatusMsg(
                            !plateMode
                              ? 'Нажмите точно в центр блина на кадре — трекер отследит его по всему видео.'
                              : null,
                          );
                        }}
                        style={plateMode ? BTN_ACTIVE : BTN_BASE}
                      >
                        Трек блина
                      </button>
                      <button
                        type="button"
                        aria-pressed={compareOpen}
                        onClick={() => setCompareOpen((v) => !v)}
                        style={compareOpen ? BTN_ACTIVE : BTN_BASE}
                      >
                        Сравнение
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

                    {/* Тренерская разметка OnForm + палитра */}
                    <div style={{ display: 'flex', gap: 5, overflowX: 'auto', alignItems: 'center' }} data-testid={`${testId}-markup-bar`}>
                      <span style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.65))', whiteSpace: 'nowrap' }}>Разметка:</span>
                      {([
                        ['line', 'Линия'],
                        ['arrow', 'Стрелка'],
                        ['circle', 'Круг'],
                        ['angle', 'Угол'],
                        ['plumb', 'Отвес'],
                        ['horizon', 'Горизонт'],
                        ['pen', 'Маркер'],
                      ] as const).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={markupTool === id}
                          onClick={() => {
                            setCalibrating(false);
                            setPlateMode(false);
                            setDraftMarkupPts([]);
                            setMarkupTool((prev) => (prev === id ? 'none' : id));
                          }}
                          style={markupTool === id ? BTN_ACTIVE : BTN_BASE}
                        >
                          {label}
                        </button>
                      ))}
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center', paddingLeft: 4 }}>
                        {MARKUP_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            aria-label={`Цвет разметки: ${c.label}`}
                            aria-pressed={markupColor === c.hex}
                            onClick={() => setMarkupColor(c.hex)}
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 99,
                              background: c.cssVar,
                              borderWidth: markupColor === c.hex ? 2.5 : 1,
                              borderStyle: 'solid',
                              borderColor: markupColor === c.hex ? 'var(--text, #f8fafc)' : 'var(--border-subtle, rgba(255,255,255,0.25))',
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          />
                        ))}
                      </div>
                      {markups.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => { setMarkups((prev) => prev.slice(0, -1)); setDraftMarkupPts([]); }}
                            style={BTN_BASE}
                            aria-label="Отменить последнюю разметку"
                          >
                            ↩
                          </button>
                          <button
                            type="button"
                            onClick={() => { setMarkups([]); setDraftMarkupPts([]); }}
                            style={BTN_BASE}
                          >
                            Очистить
                          </button>
                        </>
                      )}
                    </div>

                    {/* Панель сравнения: Ghost-сессия и Side-by-Side 2-е видео */}
                    {compareOpen && (
                      <div
                        data-testid={`${testId}-compare`}
                        style={{
                          padding: 8,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderStyle: 'solid',
                          borderColor: 'var(--border-subtle, rgba(255,255,255,0.12))',
                          background: 'var(--surface-0, rgba(0,0,0,0.25))',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <button type="button" onClick={() => refInputRef.current?.click()} style={BTN_ACTIVE}>
                            {refVideoUrl ? 'Заменить 2-е видео' : '2 видео рядом (эталон)'}
                          </button>
                          {refVideoUrl && (
                            <>
                              <button type="button" onClick={() => setRefOffsetSec((v) => Math.round((v - 0.033) * 1000) / 1000)} style={BTN_BASE}>
                                Эталон −1f
                              </button>
                              <button type="button" onClick={() => setRefOffsetSec((v) => Math.round((v + 0.033) * 1000) / 1000)} style={BTN_BASE}>
                                Эталон +1f
                              </button>
                              <button
                                type="button"
                                aria-pressed={refMirrored}
                                onClick={() => setRefMirrored((v) => !v)}
                                style={refMirrored ? BTN_ACTIVE : BTN_BASE}
                              >
                                Эталон ↔
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  releaseVideoElement(refVideoRef.current);
                                  revokeRefUrl();
                                  setRefVideoUrl(null);
                                }}
                                style={BTN_BASE}
                              >
                                Убрать 2-е
                              </button>
                            </>
                          )}
                        </div>
                        {sessions.length > 0 && (
                          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', alignItems: 'center' }}>
                            <span style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(248,250,252,0.68))', whiteSpace: 'nowrap' }}>Призрак:</span>
                            {sessions.slice(0, 6).map((s) => {
                              const active = ghostSessionId === s.id;
                              return (
                                <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextId = active ? null : s.id;
                                      setGhostSessionId(nextId);
                                      setLayers((prev) => ({ ...prev, ghostSession: Boolean(nextId) }));
                                    }}
                                    style={active ? BTN_ACTIVE : { ...BTN_BASE, minHeight: 34, fontSize: 11 }}
                                  >
                                    {s.score}/100{s.weightKg ? ` · ${s.weightKg}кг` : ''}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Удалить сессию"
                                    onClick={() => {
                                      deleteVideoSession(s.id);
                                      setSessions(loadVideoSessions(lift));
                                      if (active) setGhostSessionId(null);
                                    }}
                                    style={{ ...BTN_BASE, minHeight: 34, padding: '2px 6px', fontSize: 10 }}
                                  >
                                    ✕
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        )}
                        {ghostComparison && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {ghostComparison.lines.map((ln) => (
                              <span key={ln} className="ath-badge ath-num">{ln}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Оценка техники 0–100 и кликабельные ошибки */}
                    {scorecard && (
                      <div
                        data-testid={`${testId}-scorecard`}
                        style={{
                          padding: 8,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderStyle: 'solid',
                          borderColor:
                            scorecard.score >= 85
                              ? 'var(--ok, rgba(34,197,94,0.45))'
                              : scorecard.score >= 65
                                ? 'var(--warning, rgba(245,158,11,0.45))'
                                : 'var(--danger, rgba(239,68,68,0.45))',
                          background: 'var(--surface-0, rgba(0,0,0,0.28))',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span
                            className="ath-num"
                            style={{
                              fontSize: 16,
                              fontWeight: 900,
                              color:
                                scorecard.score >= 85
                                  ? 'var(--ok, #22c55e)'
                                  : scorecard.score >= 65
                                    ? 'var(--warning, #f59e0b)'
                                    : 'var(--danger, #ef4444)',
                            }}
                          >
                            {scorecard.score}/100 · {scorecard.grade}
                          </span>
                          <span style={{ fontSize: 11.5, color: 'var(--text, #f8fafc)', flex: '1 1 160px' }}>
                            {scorecard.summary}
                          </span>
                          <input
                            type="number"
                            value={weightKg}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setWeightKg(raw);
                              if (activeSessionIdRef.current) {
                                const w = parseFloat(raw);
                                updateVideoSessionWeight(activeSessionIdRef.current, Number.isFinite(w) && w > 0 ? w : null);
                                setSessions(loadVideoSessions(lift));
                              }
                            }}
                            placeholder="Вес, кг"
                            aria-label="Вес штанги кг"
                            style={{
                              width: 78,
                              minHeight: 32,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderStyle: 'solid',
                              borderColor: 'var(--border-subtle, rgba(255,255,255,0.16))',
                              background: 'var(--surface-2, rgba(255,255,255,0.06))',
                              color: 'var(--text, #f8fafc)',
                              padding: '4px 6px',
                              fontSize: 11.5,
                            }}
                          />
                        </div>
                        <input
                          type="text"
                          value={coachNote}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCoachNote(val);
                            if (activeSessionIdRef.current) {
                              updateVideoSessionNote(activeSessionIdRef.current, val);
                              setSessions(loadVideoSessions(lift));
                            }
                          }}
                          placeholder="Заметка тренера по подходу…"
                          aria-label="Заметка тренера"
                          style={{
                            width: '100%',
                            minHeight: 34,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderStyle: 'solid',
                            borderColor: 'var(--border-subtle, rgba(255,255,255,0.14))',
                            background: 'var(--surface-2, rgba(255,255,255,0.05))',
                            color: 'var(--text, #f8fafc)',
                            padding: '4px 8px',
                            fontSize: 11.5,
                            boxSizing: 'border-box',
                          }}
                        />
                        {scorecard.positives.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {scorecard.positives.map((p) => (
                              <span key={p} className="ath-badge" style={{ color: 'var(--ok, #22c55e)' }}>
                                ✓ {p}
                              </span>
                            ))}
                          </div>
                        )}
                        {scorecard.faults.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {scorecard.faults.map((f) => {
                              const isSel = activeFaultId === f.id;
                              return (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveFaultId(isSel ? null : f.id);
                                    if (f.atT != null) seekTo(f.atT);
                                  }}
                                  style={{
                                    ...BTN_BASE,
                                    justifyContent: 'space-between',
                                    whiteSpace: 'normal',
                                    textAlign: 'left',
                                    padding: '6px 8px',
                                    borderColor: isSel
                                      ? 'var(--danger, #ef4444)'
                                      : f.severity === 'crit'
                                        ? 'var(--danger, rgba(239,68,68,0.4))'
                                        : 'var(--warning, rgba(245,158,11,0.35))',
                                  }}
                                >
                                  <span style={{ flex: 1 }}>
                                    <b style={{ color: f.severity === 'crit' ? 'var(--danger, #f87171)' : 'var(--warning, #fbbf24)' }}>
                                      {f.title}
                                    </b>{' '}
                                    <span style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(248,250,252,0.75))', fontWeight: 500 }}>
                                      · {f.measured} (норма {f.norm}) — {f.drill}
                                    </span>
                                  </span>
                                  {f.atT != null && (
                                    <span className="ath-num" style={{ fontSize: 10.5, color: 'var(--accent, #38bdf8)', marginLeft: 6 }}>
                                      {f.atT.toFixed(2)}с →
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Кликабельная таблица повторов */}
                    {reps.length >= 1 && (
                      <div style={{ overflowX: 'auto' }} data-testid={`${testId}-reps`}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                          <thead>
                            <tr style={{ color: 'var(--text-dim, rgba(248,250,252,0.65))', textAlign: 'left', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.1))' }}>
                              <th style={{ padding: '4px 6px' }}>#</th>
                              <th style={{ padding: '4px 6px' }}>vMean</th>
                              <th style={{ padding: '4px 6px' }}>vPeak</th>
                              <th style={{ padding: '4px 6px' }}>Δv%</th>
                              <th style={{ padding: '4px 6px' }}>ROM</th>
                              <th style={{ padding: '4px 6px' }}>xLoop</th>
                              <th style={{ padding: '4px 6px' }}>Темп</th>
                              <th style={{ padding: '4px 6px' }}>Срыв</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reps.map((r) => (
                              <tr
                                key={r.repIndex}
                                onClick={() => seekTo(r.stickingT ?? r.bottomT)}
                                style={{
                                  cursor: 'pointer',
                                  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
                                }}
                              >
                                <td style={{ padding: '6px', fontWeight: 800 }}>R{r.repIndex}</td>
                                <td className="ath-num" style={{ padding: '6px' }}>{r.meanConcentricMs != null ? `${r.meanConcentricMs.toFixed(2)}` : '—'}</td>
                                <td className="ath-num" style={{ padding: '6px' }}>{r.peakConcentricMs != null ? `${r.peakConcentricMs.toFixed(2)}` : '—'}</td>
                                <td className="ath-num" style={{ padding: '6px', color: (r.velocityLossPct ?? 0) >= 20 ? 'var(--danger, #f87171)' : 'var(--text, #f8fafc)' }}>
                                  {r.velocityLossPct != null ? `−${r.velocityLossPct}%` : '—'}
                                </td>
                                <td className="ath-num" style={{ padding: '6px' }}>{r.romCm} см</td>
                                <td className="ath-num" style={{ padding: '6px' }}>{r.xLoopCm} см</td>
                                <td className="ath-num" style={{ padding: '6px', whiteSpace: 'nowrap' }}>
                                  {r.eccentricSec != null || r.pauseSec != null || r.concentricSec != null
                                    ? `${(r.eccentricSec ?? 0).toFixed(1)}/${(r.pauseSec ?? 0).toFixed(1)}/${(r.concentricSec ?? 0).toFixed(1)}`
                                    : '—'}
                                </td>
                                <td style={{ padding: '6px', color: 'var(--accent, #38bdf8)', whiteSpace: 'nowrap' }}>
                                  {r.stickingT != null ? `${r.stickingT.toFixed(2)}с →` : 'низ →'}{' '}
                                  <button
                                    type="button"
                                    aria-label={`Зациклить повтор ${r.repIndex}`}
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      setTrimStart(r.startT);
                                      setTrimEnd(r.endT);
                                      setAbLoop(true);
                                      seekTo(r.startT);
                                    }}
                                    style={{ ...BTN_BASE, minHeight: 24, padding: '1px 5px', fontSize: 10 }}
                                  >
                                    ↻
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Телеметрия кадра */}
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
                        {vbtStats.meanPowerW != null && (
                          <span className="ath-badge ath-num">Мощность {vbtStats.meanPowerW} Вт</span>
                        )}
                        {vbtStats.peakPowerW != null && (
                          <span className="ath-badge ath-num">Пик {vbtStats.peakPowerW} Вт</span>
                        )}
                        {vbtStats.workJ != null && (
                          <span className="ath-badge ath-num">Работа {vbtStats.workJ} Дж</span>
                        )}
                        {vbtStats.est1RMKg != null && (
                          <span className="ath-badge ath-num">≈{vbtStats.estPct1RM}% · e1RM {vbtStats.est1RMKg} кг</span>
                        )}
                        {vbtStats.vbtZone && (
                          <span className="ath-badge">{vbtStats.vbtZone}</span>
                        )}
                        {metrics.maxBarTiltDeg != null && metrics.maxBarTiltDeg >= 3 && (
                          <span className="ath-badge ath-num" style={{ color: metrics.maxBarTiltDeg >= 6 ? 'var(--danger, #f87171)' : 'var(--warning, #fbbf24)' }}>
                            Перекос {metrics.maxBarTiltDeg.toFixed(1)}°
                          </span>
                        )}
                        {currentFrame?.kneeDeg != null && (
                          <span className="ath-badge ath-num">кол {Math.round(currentFrame.kneeDeg)}°</span>
                        )}
                      </div>
                    )}

                    {/* Экспорт */}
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
                        onClick={() => void handleExportFramePng()}
                        disabled={!frames.length}
                        style={BTN_BASE}
                      >
                        PNG кадра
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
                        disabled={!frames.length || (!videoFile && !videoUrl)}
                        style={BTN_ACTIVE}
                      >
                        <AthIcon name="zap" size={14} />
                        Видео с разбором
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportCsv()}
                        disabled={!frames.length}
                        style={BTN_BASE}
                      >
                        CSV трека
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyReport()}
                        disabled={!scorecard}
                        style={BTN_BASE}
                      >
                        Отчёт
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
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
      <input
        ref={refInputRef}
        type="file"
        accept="video/*"
        onChange={handleRefFileChange}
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
          {scorecard && (
            <span className="ath-badge ath-num">{scorecard.score}/100 · {scorecard.grade}</span>
          )}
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
