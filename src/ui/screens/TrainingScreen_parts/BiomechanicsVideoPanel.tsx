/**
 * BiomechanicsVideoPanel.tsx — «Моё видео · Биомеханический разбор» (ТЗ 5) в стиле Motion Studio:
 * on-device CV-студия: импорт MP4/MOV, демо-треки, сцена со скелетом/грифом и HUD, таймлайн-транспорт
 * с маркерами дефектов/повторов/фаз, инспектор с табами (Оценка / Дефекты / Метрики / 3D Split-Screen / Правка (What-If) / Данные),
 * вторая проекция Side+Front (360°), Live VBT, ручная микрокоррекция, слой правок What-If «Факт → Правка» (OriginalTrack не изменяется),
 * экспорт CSV/JSON/SVG/PDF/PNG и burn-in.
 *
 * Логика CV-пайплайна, пороги и движок не меняются — только раскладка/визуализация сцены и таймлайна.
 */
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  analyzeVideoWithWorker,
  getPoseLandmarker,
  nextPoseTimestampMs,
  type PoseMetrics,
} from '../../../engines/cv/pose-engine';
import type { Lift } from '../../../engines/lms/weakpoint-pl';
import {
  analyzeVideoSamples,
  applyManualCorrectionWithFrames,
  type CvAnalysisResult,
  type CvAnalysisOptions,
  type CvFrameInput,
  type CvFullBodyMetrics,
  type CvFullBodySummary,
} from '../../../engines/biomechanics/cv-pipeline';
import {
  analyzeReps,
  locateRepAtTime,
  type RepAnalysis,
  type RepCheckStatus,
  type RepPhaseName,
  type RepScoreStatus,
  type RepSetAnalysis,
} from '../../../engines/biomechanics/cv-rep-analysis';
import { getExerciseCatalog, getExerciseBySlug } from '../../../engines/biomechanics/exercises';
import {
  generateBenchTrack,
  generateFrontalSquatTrack,
  generateSquatTrack,
} from '../../../engines/biomechanics/synthetic-tracks';
import { simulateExercise } from '../../../engines/biomechanics/simulator';
import { saveAnalysisSession } from '../../../engines/biomechanics/store';
import {
  buildAnalysisTelemetryJson,
  buildBiomechanicsPdf,
  buildReportSvg,
  buildSummaryFromAnalysis,
  buildTelemetryCsv,
  preferredVideoMime,
  shareBiomechFile,
  svgToPngDataUrl,
} from '../../../engines/biomechanics/export';
import { getBundleDef } from '../../../engines/biomechanics/muscles';
import { sampleVideoWithWorldLandmarks } from '../../../engines/biomechanics/video-capture';
import {
  analyzeDualProjection,
  LiveVbtTracker,
  liveGuardState,
  mergeThermalStatus,
  speakCueQueue,
  thermalStatusFromLatency,
  type LiveGuardState,
  type LiveRepRecord,
  type ThermalStatusLevel,
} from '../../../engines/biomechanics/live';
import { MP } from '../../../engines/biomechanics/kinematics';
import { readThermalStatus } from '../../../core/thermal-native';
import { planCompetitionAttempts } from '../../../engines/biomechanics/vbt';
import { Biomechanics3DView } from './Biomechanics3DView';
import { BiomechanicsVideoStage } from './BiomechanicsVideoStage';
import { BiomechanicsVideoWhatIfPanel, type WhatIfEditNumericKey } from './BiomechanicsVideoWhatIfPanel';
import { useBiomechT, type Locale } from './BiomechanicsI18n';
// Общие EN-трансляторы движковых сообщений scoring.ts / safe-zone.ts (RU passthrough).
import {
  exerciseDisplayName,
  translateCoachVerdict,
  translateDefectCue,
  translateDefectMessage,
  translateSafeZone,
} from './biomechanics-labhub-en';
// EN-трансляторы движковых строк CV-студии (warnings/noteRu полного тела, occlusion, live-куи, ошибки).
import {
  cvCalibrationNoteEn,
  cvFullBodyNoteEn,
  cvOcclusionMessageEn,
  liveCueSpeakLang,
  translateCvWarning,
  translateLiveCue,
  translateVideoEngineError,
} from './biomechanics-cv-en';
import { localizeCvResultForExport } from './biomechanics-export-en';
import {
  applyWhatIfPreset,
  buildWhatIfTargetCueJson,
  clampVideoWhatIfEdits,
  computeVideoWhatIf,
  emptyVideoWhatIfEdits,
  isWhatIfEdited,
  type VideoWhatIfEdits,
  type VideoWhatIfResult,
  type WhatIfScope,
} from '../../../engines/biomechanics/video-whatif';
import { containFitRect, drawPoseOverlay, type OverlayChip, type OverlayPoint } from './BiomechanicsVideoOverlay';
import type {
  Anthropometry,
  DisciplineProfile,
  ExerciseBiomechanicsConfig,
  RehabRestrictions,
} from '../../../engines/biomechanics/types';
import './BiomechanicsVideoStudio.css';

export interface BiomechanicsVideoPanelProps {
  anthropometry: Anthropometry;
  discipline: DisciplineProfile;
  exercise: ExerciseBiomechanicsConfig;
  /** Ограничения реабилитации (Safe Zone) — передаются в CV-анализ для флагов/советов. */
  rehab?: RehabRestrictions | null;
  onExerciseChange: (slug: string) => void;
  onSaved?: () => void;
  /**
   * Вкладка «Моё видео» активна. При active=false: видео ставится на паузу, live-камера и burn-in
   * останавливаются, незавершённый анализ файла/второй проекции отменяется через AbortController;
   * objectURL видео сохраняются для возврата во вкладку.
   */
  active?: boolean;
}

type InspectorTab = 'score' | 'defects' | 'metrics' | 'scene3d' | 'whatif' | 'data';

const VIDEO_TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: 'score', label: 'Оценка' },
  { id: 'defects', label: 'Дефекты' },
  { id: 'metrics', label: 'Метрики' },
  { id: 'scene3d', label: '3D Split-Screen' },
  { id: 'whatif', label: 'Правка (What-If)' },
  { id: 'data', label: 'Данные' },
];

/** Ключ localStorage для сохранённых целевых ориентиров What-If (массив ≤20 записей, устойчиво к битому JSON). */
const WHATIF_CUES_STORAGE_KEY = 'he_biomech_whatif_cues_v1';

interface WhatIfCueRecord {
  id: string;
  ts: number;
  exerciseSlug: string;
  scope: WhatIfScope;
  anchorFrameIndex: number;
  anchorTMs: number;
  edits: VideoWhatIfEdits;
  summaryRu: string;
}

function readStoredWhatIfCues(): WhatIfCueRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(WHATIF_CUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is WhatIfCueRecord => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string',
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

const COMP_LABEL: Record<string, string> = {
  trajectory: 'Траектория',
  safety: 'Безопасность',
  rom: 'Амплитуда',
  loadDistribution: 'Распределение нагрузки',
  tempo: 'Темп',
};

function scoreClass(total: number): string {
  if (total >= 80) return 'bv-score-pill--good';
  if (total >= 65) return 'bv-score-pill--mid';
  return 'bv-score-pill--low';
}

function compClass(v: number): string {
  if (v >= 80) return 'bv-bar-fill--good';
  if (v >= 60) return 'bv-bar-fill--mid';
  return 'bv-bar-fill--low';
}

function activationColor(a: number): string {
  if (a > 0.85) return '#ef4444';
  if (a > 0.7) return '#f97316';
  if (a > 0.45) return '#f59e0b';
  if (a > 0.2) return '#0ea5e9';
  return '#334155';
}

function validityClass(v: string): string {
  if (v === 'VALID') return 'bv-val bv-val--valid';
  if (v === 'LOW_PRECISION') return 'bv-val bv-val--low';
  return 'bv-val bv-val--na';
}

function degText(v: unknown): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v)}°` : '—';
}

function fmtNum(v: unknown, digits = 0): string {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '—';
}

// ── Карточка «Повторы: чек-лист и тайминги» (docs/2, дополнение; данные — из текущего result) ──
const REP_PHASE_LABEL_RU: Record<RepPhaseName, string> = {
  lower: 'опускание',
  stretch: 'растяжение',
  pull: 'тяга',
  squeeze: 'фиксация',
};
const REP_PHASE_LABEL_EN: Record<RepPhaseName, string> = {
  lower: 'lower',
  stretch: 'stretch',
  pull: 'pull',
  squeeze: 'squeeze',
};

/** Секунды из миллисекунд: 0–2 знака после запятой, RU — с запятой (1050 → «1,05»). */
function fmtRepSeconds(ms: number, locale: Locale): string {
  if (!Number.isFinite(ms)) return '—';
  let s = (Math.max(0, ms) / 1000).toFixed(2);
  s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (!s || s === '-0') s = '0';
  return locale === 'ru' ? s.replace('.', ',') : s;
}

function fmtRepSpeed(v: number, locale: Locale): string {
  if (!Number.isFinite(v)) return '—';
  const s = Math.max(0, v).toFixed(2);
  return locale === 'ru' ? s.replace('.', ',') : s;
}

function fmtRepPct(v: number, locale: Locale): string {
  if (!Number.isFinite(v)) return '—';
  let s = v.toFixed(1);
  if (s.endsWith('.0')) s = s.slice(0, -2);
  return `${locale === 'ru' ? s.replace('.', ',') : s}%`;
}

/** Статус повтора/подхода текстом (не только цветом): RU/EN. */
function repScoreStatusText(status: RepScoreStatus, locale: Locale): string {
  if (locale === 'en') {
    if (status === 'green') return 'green';
    if (status === 'yellow') return 'yellow';
    if (status === 'red') return 'red';
    return 'n/a';
  }
  if (status === 'green') return 'норма';
  if (status === 'yellow') return 'погранично';
  if (status === 'red') return 'ошибка';
  return 'н/д';
}

function repScoreStatusIcon(status: RepScoreStatus): string {
  if (status === 'green') return '✓';
  if (status === 'yellow') return '!';
  if (status === 'red') return '✗';
  return '–';
}

function repCheckStatusText(status: RepCheckStatus, locale: Locale): string {
  if (locale === 'en') {
    if (status === 'pass') return 'pass';
    if (status === 'fail') return 'fail';
    return 'n/a';
  }
  if (status === 'pass') return 'выполнено';
  if (status === 'fail') return 'не выполнено';
  return 'н/д';
}

function repCheckStatusIcon(status: RepCheckStatus): string {
  if (status === 'pass') return '✓';
  if (status === 'fail') return '✗';
  return '–';
}

/** Строки карточки «Полное тело · описательные измерения (без вердикта)». */
const FULL_BODY_ROWS: Array<{ key: keyof CvFullBodyMetrics; label: string }> = [
  { key: 'headTiltDeg', label: 'наклон головы' },
  { key: 'shoulderTiltDeg', label: 'наклон плеч' },
  { key: 'pelvicTiltDeg', label: 'наклон таза' },
  { key: 'trunkLateralLeanDeg', label: 'боковой наклон корпуса' },
  { key: 'kneeAsymmetryDeg', label: 'асимметрия коленей' },
  { key: 'hipAsymmetryDeg', label: 'асимметрия ТБС' },
];

/** Градусы с 1 знаком после запятой; null/нечисло → честное «н/д» (без выдуманных нулей). */
function fullBodyDegText(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(1)}°` : 'н/д';
}

/** EN для `result.calibration.note` (тонкий алиас `cvCalibrationNoteEn` из biomechanics-cv-en.ts). */
export function videoCalibrationNoteEn(locale: Locale, note: string): string {
  return cvCalibrationNoteEn(locale, note);
}

/** EN для `result.occlusion.message` (общий хелпер biomechanics-cv-en.ts; неизвестное → RU-fallback). */
export function videoOcclusionMessageEn(locale: Locale, message: string): string {
  return cvOcclusionMessageEn(locale, message);
}

/** EN для `liveGuard.reason` (простые шаблоны live.ts; неизвестное → RU-fallback). */
export function videoGuardReasonEn(locale: Locale, reason: string): string {
  if (locale !== 'en') return reason;
  const lowSuffix = ' Низкий заряд (<15%): частота ограничена 20 FPS.';
  let base = reason;
  let lowBattery = false;
  if (base.endsWith(lowSuffix)) {
    base = base.slice(0, -lowSuffix.length);
    lowBattery = true;
  }
  let en: string | null = null;
  if (base === 'Норма: инференс 30 FPS, полный live-конвейер.') {
    en = 'Normal: 30 FPS inference, full live pipeline.';
  } else {
    let m = /^Тепловой троттлинг \((.+)\): инференс снижен 30 → 20 FPS, интерполяция по PTS сохранена\.$/.exec(base);
    if (m) {
      en = `Thermal throttling (${m[1]}): inference reduced 30 → 20 FPS, PTS interpolation preserved.`;
    } else {
      m = /^Критический нагрев \((.+)\): инференс ограничен 15 FPS, 3D-сцена отключена\.$/.exec(base);
      if (m) en = `Critical heat (${m[1]}): inference limited to 15 FPS, 3D scene disabled.`;
    }
  }
  if (en === null) return reason;
  return lowBattery ? `${en} Low battery (<15%): rate limited to 20 FPS.` : en;
}

/** EN для `analyzeDualProjection().summary` (простой шаблон live.ts; неизвестное → RU-fallback). */
export function videoDualSummaryEn(locale: Locale, summary: string): string {
  if (locale !== 'en') return summary;
  const m = /^360° отчёт Side\+Front: оценка ([\d.]+)\/100 \(бок ([\d.]+) · фронт ([\d.]+)\), дефектов: (\d+)\.$/.exec(
    summary,
  );
  if (!m) return summary;
  return `360° Side+Front report: score ${m[1]}/100 (side ${m[2]} · front ${m[3]}), defects: ${m[4]}.`;
}

function liftForSlug(slug: string): Lift {
  if (slug.includes('bench') || slug.includes('board')) return 'bench' as Lift;
  if (slug.includes('incline')) return 'incline_press' as Lift;
  if (slug.includes('deadlift')) return (slug.includes('sumo') ? 'sumo' : 'deadlift') as Lift;
  if (slug.includes('ohp') || slug.includes('overhead') || slug.includes('press')) return 'ohp' as Lift;
  if (slug.includes('row')) return 'row' as Lift;
  if (slug.includes('pulldown') || slug.includes('pull_up')) return 'pulldown' as Lift;
  if (slug.includes('curl')) return 'biceps' as Lift;
  if (slug.includes('pushdown') || slug.includes('triceps')) return 'triceps' as Lift;
  return 'squat' as Lift;
}

function metricsToCvFrames(metrics: PoseMetrics): {
  frames: CvFrameInput[];
  calibration: CvAnalysisOptions['calibration'];
} {
  const vs = metrics.videoSize ?? { w: 640, h: 480 };
  const frames: CvFrameInput[] = (metrics.frames ?? []).map((f) => ({
    tMs: Math.round(f.t * 1000),
    width: vs.w,
    height: vs.h,
    landmarks: (f.landmarks ?? []).map((l) => ({
      x: l.x,
      y: l.y,
      z: l.z ?? 0,
      visibility: l.visibility ?? 0.9,
      presence: l.visibility ?? 0.9,
    })),
    barPx: f.barPx ?? undefined,
  }));
  const calibration: CvAnalysisOptions['calibration'] =
    metrics.cmPerPx && metrics.cmPerPx > 0 ? { mode: 'segment', pixelLength: 1, knownCm: metrics.cmPerPx } : undefined;
  return { frames, calibration };
}

export interface BurnInRecordResult {
  blob: Blob;
  mime: string;
  durationMs: number;
}

/** Минимальный размер валидного burn-in файла: пустой WebM-заголовок — ~110 байт (без кадров). */
const MIN_BURN_IN_BLOB_BYTES = 512;

/**
 * Локальная запись склеенного canvas (canvas.captureStream + MediaRecorder) с отменой:
 * rAF/таймер/сторож/дорожки/MediaRecorder освобождаются при завершении, ошибке и signal.abort().
 * Перебирает MIME-кандидаты (mp4 с авто-кодеком → webm → preferredVideoMime) и отбраковывает
 * пустой blob (например, недоступный H.264-энкодер в headless/WebView). Возвращает null, если
 * платформа не поддерживает запись, запись отменена или все кандидаты дали пустой файл.
 */
export async function recordBurnInCanvas(
  canvas: HTMLCanvasElement,
  drawFrame: (ctx: CanvasRenderingContext2D, timeMs: number) => void,
  opts: { durationMs: number; fps?: number; signal?: AbortSignal },
): Promise<BurnInRecordResult | null> {
  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (opts.signal?.aborted) return null;
  const fps = opts.fps ?? 30;
  const durationMs = Math.max(1, opts.durationMs);

  // canvas.captureStream отдаёт только видео (без аудио): сначала mp4 с авто-выбором кодека,
  // затем webm (VP8 легче для software-энкодера) и предпочитаемый движком формат.
  const rawCandidates: string[] = [];
  const addCandidate = (m: string) => {
    if (m && !rawCandidates.includes(m)) rawCandidates.push(m);
  };
  addCandidate('video/mp4');
  addCandidate('video/webm;codecs=vp8,opus');
  addCandidate('video/webm');
  addCandidate(preferredVideoMime());
  const supported = rawCandidates.filter((m) => {
    try {
      return typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  });
  const candidates: Array<string | undefined> = supported.length ? supported : [undefined];

  const recordOnce = (mime?: string): Promise<BurnInRecordResult | null> =>
    new Promise<BurnInRecordResult | null>((resolve) => {
      let stream: MediaStream;
      try {
        stream = canvas.captureStream(fps);
      } catch {
        resolve(null);
        return;
      }
      const ownTracks = stream.getVideoTracks();
      const stopTracks = () => {
        for (const t of ownTracks) {
          try {
            t.stop();
          } catch {
            /* ignore */
          }
        }
      };
      let recorder: MediaRecorder;
      try {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch {
        stopTracks();
        resolve(null);
        return;
      }
      let settled = false;
      let stopRequested = false;
      let rafId: number | null = null;
      let intervalId: ReturnType<typeof setInterval> | null = null;
      let watchdogId: ReturnType<typeof setTimeout> | null = null;
      let lastDrawAt = -1;
      const chunks: BlobPart[] = [];
      function cleanup(): void {
        if (rafId != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
        if (intervalId != null) clearInterval(intervalId);
        if (watchdogId != null) clearTimeout(watchdogId);
        rafId = null;
        intervalId = null;
        watchdogId = null;
        try {
          opts.signal?.removeEventListener('abort', onAbort);
        } catch {
          /* ignore */
        }
        stopTracks();
      }
      function finish(value: BurnInRecordResult | null): void {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      }
      function stopRecorder(): void {
        if (stopRequested) return;
        stopRequested = true;
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          finish(null);
        }
      }
      function onAbort(): void {
        finish(null);
        stopRecorder();
      }
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        finish({
          blob: new Blob(chunks, { type: recorder.mimeType || mime || 'video/webm' }),
          mime: recorder.mimeType || mime || 'video/webm',
          durationMs,
        });
      };
      recorder.onerror = () => {
        finish(null);
        stopRecorder();
      };
      try {
        opts.signal?.addEventListener('abort', onAbort, { once: true });
      } catch {
        /* ignore */
      }
      try {
        recorder.start();
      } catch {
        finish(null);
        return;
      }
      const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
      // Кадры рисуем с шагом 1000/fps: ведущий rAF (плавно на 60 Гц) + страховочный setInterval,
      // если rAF просел/задросселирован в фоне — запись сохраняет реальную длительность и 30 FPS.
      const frameStepMs = Math.max(8, 1000 / fps);
      const drawIfDue = () => {
        if (settled || stopRequested) return;
        if (opts.signal?.aborted) {
          onAbort();
          return;
        }
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (lastDrawAt >= 0 && now - lastDrawAt < frameStepMs * 0.55) return;
        lastDrawAt = now;
        const elapsed = now - start;
        try {
          drawFrame(ctx, Math.min(elapsed, durationMs));
        } catch {
          /* кадр не отрисован — запись продолжается без падения */
        }
        if (elapsed >= durationMs) stopRecorder();
      };
      const rafLoop = () => {
        if (settled || stopRequested) return;
        drawIfDue();
        if (!settled && !stopRequested && typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(rafLoop);
        }
      };
      drawIfDue();
      if (!settled && !stopRequested) {
        if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(rafLoop);
        intervalId = setInterval(drawIfDue, Math.max(8, Math.round(frameStepMs)));
      }
      // Страховка при троттлинге таймеров в фоне: запись не длится дольше durationMs + 400 мс.
      watchdogId = setTimeout(() => {
        if (!settled) stopRecorder();
      }, durationMs + 400);
    });

  for (const mime of candidates) {
    if (opts.signal?.aborted) return null;
    const res = await recordOnce(mime);
    if (opts.signal?.aborted) return null;
    // Пустой blob или WebM-заголовок без кадров (~110 байт) — пробуем следующий MIME-кандидат.
    if (res && res.blob.size >= MIN_BURN_IN_BLOB_BYTES) return res;
  }
  return null;
}

/** Подготовка отдельного скрытого <video> для burn-in реального ролика (покадрово по currentTime). */
async function prepareBurnInVideo(url: string, startMs: number): Promise<HTMLVideoElement | null> {
  if (typeof document === 'undefined' || !url) return null;
  try {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('playsinline', '');
    v.src = url;
    const ready = await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        v.onloadeddata = null;
        v.onerror = null;
        resolve(ok);
      };
      v.onloadeddata = () => finish(v.readyState >= 2 && v.videoWidth > 0);
      v.onerror = () => finish(false);
      setTimeout(() => finish(v.readyState >= 2 && v.videoWidth > 0), 2500);
      try {
        v.load();
      } catch {
        finish(false);
      }
    });
    if (!ready || v.videoWidth <= 0) return null;
    try {
      v.currentTime = Math.max(0, startMs) / 1000;
    } catch {
      /* остаёмся на первом кадре */
    }
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        v.onseeked = null;
        resolve();
      };
      v.onseeked = finish;
      setTimeout(finish, 800);
    });
    try {
      await v.play();
    } catch {
      /* кадр доступен для drawImage, пока readyState >= 2 */
    }
    return v;
  } catch {
    return null;
  }
}

function releaseVideoElement(v: HTMLVideoElement): void {
  try {
    v.pause();
  } catch {
    /* ignore */
  }
  try {
    v.removeAttribute('src');
    v.load();
  } catch {
    /* ignore */
  }
}

export const BiomechanicsVideoPanel: React.FC<BiomechanicsVideoPanelProps> = ({
  anthropometry,
  discipline,
  exercise,
  rehab = null,
  onExerciseChange,
  onSaved,
  active = true,
}) => {
  const { locale, L } = useBiomechT();
  const rehabActive = !!(rehab && (rehab.active ?? (rehab.zones?.length ?? 0) > 0));
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [result, setResult] = useState<CvAnalysisResult | null>(null);
  /** Источник текущего результата: реальный файл или синтетический демо-трек (для честной подписи сцены). */
  const [origin, setOrigin] = useState<'file' | 'demo'>('file');
  const [rawFrames, setRawFrames] = useState<CvFrameInput[]>([]);
  const [calibration, setCalibration] = useState<CvAnalysisOptions['calibration']>(undefined);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeTab, setActiveTab] = useState<InspectorTab>('score');
  // ── Video What-If Studio («Правка техники · Факт → Правка», ТЗ §5.7) ──
  const [whatIfEdits, setWhatIfEdits] = useState<VideoWhatIfEdits>(() => emptyVideoWhatIfEdits());
  const [whatIfPast, setWhatIfPast] = useState<VideoWhatIfEdits[]>([]);
  const [whatIfFuture, setWhatIfFuture] = useState<VideoWhatIfEdits[]>([]);
  const [whatIfScope, setWhatIfScope] = useState<WhatIfScope>('frame');
  const [whatIfAnchorFrame, setWhatIfAnchorFrame] = useState<number | null>(null);
  const [whatIfAnchorTms, setWhatIfAnchorTms] = useState<number | null>(null);
  const [whatIfShowAll, setWhatIfShowAll] = useState(false);
  const [whatIfCueStatus, setWhatIfCueStatus] = useState('');
  const whatIfEditsRef = useRef<VideoWhatIfEdits>(whatIfEdits);
  whatIfEditsRef.current = whatIfEdits;
  const [nudgeX, setNudgeX] = useState(0);
  const [nudgeY, setNudgeY] = useState(0);
  const [loadKg, setLoadKg] = useState(100);
  /** Вес, с которым реально посчитан показанный результат (для сохранения/ручных правок). */
  const [analyzedLoadKg, setAnalyzedLoadKg] = useState(100);
  const [selectedRep, setSelectedRep] = useState(0);
  const [exportMsg, setExportMsg] = useState('');
  const [burning, setBurning] = useState(false);
  const [frontUrl, setFrontUrl] = useState<string | null>(null);
  const [frontFileName, setFrontFileName] = useState('');
  const [frontResult, setFrontResult] = useState<CvAnalysisResult | null>(null);
  const [dualSummary, setDualSummary] = useState<ReturnType<typeof analyzeDualProjection> | null>(null);
  const [dualMsg, setDualMsg] = useState('');
  // ── Live VBT & Audio Biofeedback ──
  const [liveActive, setLiveActive] = useState(false);
  const [liveMsg, setLiveMsg] = useState('');
  const [liveGuard, setLiveGuard] = useState<LiveGuardState | null>(null);
  const [liveReps, setLiveReps] = useState<LiveRepRecord[]>([]);
  const [liveInfo, setLiveInfo] = useState<{
    vyMps: number;
    cue: string;
    stop: boolean;
    thermal: ThermalStatusLevel;
    latencyMs: number;
    fps: number;
  }>({
    vyMps: 0,
    cue: '',
    stop: false,
    thermal: 'NONE',
    latencyMs: 0,
    fps: 0,
  });
  const videoRef = useRef<HTMLVideoElement>(null);
  const frontVideoRef = useRef<HTMLVideoElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const liveRafRef = useRef<number | null>(null);
  const liveStoppedRef = useRef<boolean>(true);
  const liveStartingRef = useRef<boolean>(false);
  const liveSessionRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const frontUrlRef = useRef<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  videoUrlRef.current = videoUrl;
  frontUrlRef.current = frontUrl;
  const abortRef = useRef<AbortController | null>(null);
  const frontAbortRef = useRef<AbortController | null>(null);
  const burnCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burnAbortRef = useRef<AbortController | null>(null);

  /** Единый набор опций CV-анализа: одинаковый для запуска, ручных правок и второй проекции. */
  const makeAnalysisOptions = useCallback(
    (
      ex: ExerciseBiomechanicsConfig,
      calib: CvAnalysisOptions['calibration'],
      kg: number,
      plane?: CvAnalysisOptions['plane'],
    ): CvAnalysisOptions => ({
      exercise: ex,
      anthropometry,
      loadKg: kg,
      discipline,
      calibration: calib,
      equipment: { barPosition: 'HIGH_BAR' },
      ...(plane ? { plane } : {}),
      ...(rehabActive ? { rehabActive: true, rehabRestrictions: rehab ?? { zones: [], active: true } } : {}),
    }),
    [anthropometry, discipline, rehab, rehabActive],
  );

  const catalog = useMemo(() => getExerciseCatalog(), []);
  const visibleExercises = useMemo(() => {
    const list = catalog.filter(
      (e) =>
        e.supported_disciplines.includes(discipline) || e.muscle_bundles.some((b) => b.bundle_id.includes('vastus')),
    );
    return list.length >= 8 ? list : catalog;
  }, [catalog, discipline]);
  const tabs = useMemo(() => VIDEO_TABS.map((t) => ({ ...t, label: L(t.label) })), [locale, L]);

  // prefers-reduced-motion: автоплей демо не запускаем, декоративные анимации в CSS отключены.
  useEffect(() => {
    try {
      const mq =
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-reduced-motion: reduce)')
          : null;
      if (!mq) return undefined;
      setReducedMotion(!!mq.matches);
      const onChange = (e: MediaQueryListEvent) => setReducedMotion(!!e.matches);
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
      }
      return undefined;
    } catch {
      return undefined;
    }
  }, []);

  // Смена упражнения сбрасывает слой правок What-If, историю и якорь (OriginalTrack нового упражнения — другой).
  const prevExerciseSlugRef = useRef(exercise.slug);
  useEffect(() => {
    if (prevExerciseSlugRef.current === exercise.slug) return;
    prevExerciseSlugRef.current = exercise.slug;
    const base = emptyVideoWhatIfEdits();
    whatIfEditsRef.current = base;
    setWhatIfEdits(base);
    setWhatIfPast([]);
    setWhatIfFuture([]);
    setWhatIfScope('frame');
    setWhatIfAnchorFrame(null);
    setWhatIfAnchorTms(null);
    setWhatIfShowAll(false);
    setWhatIfCueStatus('');
  }, [exercise.slug]);

  const runAnalysis = useCallback(
    (
      frames: CvFrameInput[],
      calib: CvAnalysisOptions['calibration'],
      ex: ExerciseBiomechanicsConfig,
      sourceLabel: string,
      kind: 'file' | 'demo' = 'file',
    ) => {
      try {
        const res = analyzeVideoSamples(frames, makeAnalysisOptions(ex, calib, loadKg));
        setResult(res);
        setOrigin(kind);
        setRawFrames(frames);
        setCalibration(calib);
        setAnalyzedLoadKg(loadKg);
        setFrameIdx(0);
        setPlaying(false);
        setNudgeX(0);
        setNudgeY(0);
        setSelectedRep(0);
        setFrontResult(null);
        setDualSummary(null);
        const worldCount = frames.filter((f) => f.worldLandmarks && f.worldLandmarks.length >= 33).length;
        if (res.warnings.length) setStatusMsg(`${sourceLabel}: ${translateCvWarning(locale, res.warnings[0])}`);
        else if (res.occlusion.occludedFrames > 0)
          setStatusMsg(`${sourceLabel}: ${videoOcclusionMessageEn(locale, res.occlusion.message)}`);
        else
          setStatusMsg(
            `${sourceLabel}: ${L(
              `оценка ${res.score.total}/100 (${res.score.grade}), повторов: ${res.vbt.reps.length}`,
              `score ${res.score.total}/100 (${res.score.grade}), reps: ${res.vbt.reps.length}`,
            )}` +
              (worldCount > 0
                ? `, 3D world_landmarks: ${worldCount}/${frames.length} (${L('ретаргетинг активен', 'retargeting active')})`
                : ''),
          );
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setStatusMsg(L(`Ошибка CV-анализа: ${msg}`, `CV analysis error: ${translateVideoEngineError(locale, msg)}`));
      }
    },
    [L, loadKg, locale, makeAnalysisOptions],
  );

  const runFileAnalysis = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !videoUrl) {
      setStatusMsg(L('Сначала выберите видеофайл MP4/MOV.', 'Choose an MP4/MOV video file first.'));
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setProgress(3);
    setResult(null);
    setOrigin('file');
    setPlaying(false);
    setFrontResult(null);
    setDualSummary(null);
    setStatusMsg(
      L(
        'Загрузка Pose Landmarker и 3D world_landmarks (offline, on-device)…',
        'Loading Pose Landmarker and 3D world_landmarks (offline, on-device)…',
      ),
    );
    try {
      // Приоритет: собственный семплер с world_landmarks (для кватернионного ретаргетинга 3D).
      const sampled = await sampleVideoWithWorldLandmarks(video, {
        onProgress: (p) => {
          if (!ctrl.signal.aborted) setProgress(Math.max(3, Math.min(95, p)));
        },
        signal: ctrl.signal,
        maxFrames: 180,
        targetFps: 15,
      });
      if (ctrl.signal.aborted) return;
      if (sampled.frames.length >= 3) {
        runAnalysis(
          sampled.frames,
          undefined,
          exercise,
          L(`Видео «${fileName || 'ролик'}»`, `Video “${fileName || 'clip'}”`),
          'file',
        );
        return;
      }
      // Fallback: воркер pose-engine (2D landmarks + barPx трек).
      const metrics = await analyzeVideoWithWorker(
        video,
        liftForSlug(exercise.slug),
        (p) => {
          if (!ctrl.signal.aborted) setProgress(Math.max(3, Math.min(95, p)));
        },
        {
          athleteHeightCm: anthropometry.heightCm,
          maxFrames: 180,
          targetFps: 15,
          signal: ctrl.signal,
        },
      );
      if (ctrl.signal.aborted) return;
      if (!metrics || !metrics.frames?.length) {
        setStatusMsg(
          L(
            'Поза не распознана: весь атлет и гриф должны быть в кадре, хороший свет, съёмка сбоку/спереди на 2.5–3 м. Анализ без псевдо-данных остановлен.',
            'Pose not recognized: the whole athlete and the bar must be in frame, good lighting, side/front camera at 2.5–3 m. Analysis stopped without pseudo-data.',
          ),
        );
        return;
      }
      const mapped = metricsToCvFrames(metrics);
      runAnalysis(
        mapped.frames,
        mapped.calibration,
        exercise,
        L(`Видео «${fileName || 'ролик'}»`, `Video “${fileName || 'clip'}”`),
        'file',
      );
    } catch (e) {
      if (!ctrl.signal.aborted) {
        const msg = e instanceof Error ? e.message : String(e);
        setStatusMsg(
          L(
            `Ошибка анализа видео: ${msg}. Попробуйте ролик 3–15 с.`,
            `Video analysis error: ${translateVideoEngineError(locale, msg)}. Try a 3–15 s clip.`,
          ),
        );
      }
    } finally {
      // Обновляем busy/progress только если этот запуск всё ещё актуален (скрытие секции/новый запуск
      // обнуляют abortRef и сами сбрасывают состояние).
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setBusy(false);
        setProgress(ctrl.signal.aborted ? 0 : 100);
      }
    }
  }, [L, anthropometry.heightCm, exercise, fileName, locale, runAnalysis, videoUrl]);

  /** Вторая проекция (спереди): Side + Front → 360° объединённый отчёт. */
  const runFrontAnalysis = useCallback(async () => {
    const video = frontVideoRef.current;
    if (!video || !frontUrl) {
      setDualMsg(
        L('Сначала выберите второе видео (вид спереди/сзади).', 'Choose the second video (front/back view) first.'),
      );
      return;
    }
    if (!result) {
      setDualMsg(
        L(
          'Сначала проанализируйте основное видео (сбоку / сагиттальная проекция).',
          'Analyze the main video (side / sagittal projection) first.',
        ),
      );
      return;
    }
    frontAbortRef.current?.abort();
    const ctrl = new AbortController();
    frontAbortRef.current = ctrl;
    setBusy(true);
    setProgress(3);
    setDualMsg(
      L('Разбор второй проекции (фронтальная плоскость)…', 'Analyzing the second projection (frontal plane)…'),
    );
    try {
      const sampled = await sampleVideoWithWorldLandmarks(video, {
        onProgress: (p) => {
          if (!ctrl.signal.aborted) setProgress(Math.max(3, Math.min(95, p)));
        },
        signal: ctrl.signal,
        maxFrames: 180,
        targetFps: 15,
      });
      if (ctrl.signal.aborted) return;
      let frames = sampled.frames;
      let front: CvAnalysisResult;
      if (frames.length >= 3) {
        front = analyzeVideoSamples(frames, makeAnalysisOptions(exercise, undefined, loadKg, 'FRONTAL'));
      } else {
        const metrics = await analyzeVideoWithWorker(
          video,
          liftForSlug(exercise.slug),
          (p) => {
            if (!ctrl.signal.aborted) setProgress(Math.max(3, Math.min(95, p)));
          },
          {
            athleteHeightCm: anthropometry.heightCm,
            maxFrames: 180,
            targetFps: 15,
            signal: ctrl.signal,
          },
        );
        if (ctrl.signal.aborted) return;
        if (!metrics?.frames?.length) {
          setDualMsg(
            L(
              'Вторая проекция не распознана: нужен полный силуэт спереди/сзади, 2.5–3 м, ровный свет.',
              'Second projection not recognized: a full front/back silhouette is needed, 2.5–3 m, even lighting.',
            ),
          );
          return;
        }
        const mapped = metricsToCvFrames(metrics);
        frames = mapped.frames;
        front = analyzeVideoSamples(frames, makeAnalysisOptions(exercise, mapped.calibration, loadKg, 'FRONTAL'));
      }
      setFrontResult(front);
      const dual = analyzeDualProjection(result, front);
      setDualSummary(dual);
      setDualMsg(videoDualSummaryEn(locale, dual.summary));
    } catch (e) {
      if (!ctrl.signal.aborted) {
        const msg = e instanceof Error ? e.message : String(e);
        setDualMsg(
          L(
            `Ошибка анализа второй проекции: ${msg}`,
            `Second projection analysis error: ${translateVideoEngineError(locale, msg)}`,
          ),
        );
      }
    } finally {
      if (frontAbortRef.current === ctrl) {
        frontAbortRef.current = null;
        setBusy(false);
        setProgress(ctrl.signal.aborted ? 0 : 100);
      }
    }
  }, [L, anthropometry.heightCm, exercise, frontUrl, loadKg, locale, makeAnalysisOptions, result]);

  const runDemo = useCallback(
    (variant: 'ideal' | 'butt_wink' | 'frontal' | 'bench_pause' | 'bench_bounce') => {
      try {
        videoRef.current?.pause();
      } catch {
        /* ignore */
      }
      if (variant === 'frontal') {
        const ex = getExerciseBySlug('barbell_back_squat_high_bar') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateFrontalSquatTrack({ valgusCm: 9, durationMs: 3200, fps: 15 });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          L('Синтетический фронтальный трек (Knee Valgus)', 'Synthetic frontal track (Knee Valgus)'),
          'demo',
        );
      } else if (variant === 'bench_pause' || variant === 'bench_bounce') {
        const ex = getExerciseBySlug('barbell_bench_press_flat') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateBenchTrack({ variant: variant === 'bench_pause' ? 'pause_500' : 'bounce', fps: 30 });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          variant === 'bench_pause'
            ? L('Синтетика: жим лёжа с паузой', 'Synthetic: paused bench press')
            : L('Синтетика: жим лёжа с отбивом', 'Synthetic: bounce bench press'),
          'demo',
        );
      } else {
        const ex = getExerciseBySlug('barbell_back_squat_high_bar') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateSquatTrack({
          variant: variant === 'butt_wink' ? 'butt_wink' : 'ideal',
          durationMs: 4200,
          fps: 15,
        });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          variant === 'butt_wink'
            ? L('Синтетика: Butt Wink', 'Synthetic: Butt Wink')
            : L('Синтетика: эталонный присед', 'Synthetic: reference squat'),
          'demo',
        );
      }
      // Анимированное демо: автоплей, если пользователь не просил уменьшить движение;
      // на вкладке «Правка (What-If)» — стоп-кадр (якорь правки не должен «уезжать» с кадра).
      setPlaying(activeTab === 'whatif' ? false : !reducedMotion);
    },
    [L, activeTab, exercise, onExerciseChange, reducedMotion, runAnalysis],
  );

  const stopLive = useCallback(() => {
    liveSessionRef.current += 1;
    liveStartingRef.current = false;
    liveStoppedRef.current = true;
    if (liveRafRef.current != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(liveRafRef.current);
    }
    liveRafRef.current = null;
    const stream = liveStreamRef.current;
    liveStreamRef.current = null;
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    try {
      audioCtxRef.current?.close();
    } catch {
      /* ignore */
    }
    audioCtxRef.current = null;
    const v = liveVideoRef.current;
    if (v) {
      try {
        (v as HTMLVideoElement & { srcObject: MediaStream | null }).srcObject = null;
      } catch {
        /* ignore */
      }
    }
    setLiveActive(false);
  }, []);

  useEffect(() => {
    return () => {
      const fileRun = abortRef.current;
      abortRef.current = null;
      fileRun?.abort();
      const frontRun = frontAbortRef.current;
      frontAbortRef.current = null;
      frontRun?.abort();
      const burnRun = burnAbortRef.current;
      burnAbortRef.current = null;
      burnRun?.abort();
      stopLive();
      try {
        if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
        if (frontUrlRef.current) URL.revokeObjectURL(frontUrlRef.current);
      } catch {
        /* ignore */
      }
    };
  }, [stopLive]);

  // Скрытая вкладка: видео на паузе, live-камера и burn-in остановлены, незавершённый анализ
  // файла/второй проекции отменяется (AbortController). objectURL видео НЕ освобождаем — они нужны
  // при возврате во вкладку; повторный запуск после возврата работает (refs очищены).
  useEffect(() => {
    if (active) return;
    try {
      videoRef.current?.pause();
      frontVideoRef.current?.pause();
    } catch {
      /* ignore */
    }
    setPlaying(false);
    const fileRun = abortRef.current;
    const frontRun = frontAbortRef.current;
    if (fileRun) {
      abortRef.current = null;
      fileRun.abort();
    }
    if (frontRun) {
      frontAbortRef.current = null;
      frontRun.abort();
    }
    if (fileRun || frontRun) {
      setBusy(false);
      setProgress(0);
      if (fileRun)
        setStatusMsg(
          L(
            'Анализ отменён: секция скрыта. Видео и выбранный файл сохранены — вернитесь во вкладку и запустите анализ снова.',
            'Analysis canceled: section hidden. The video and selected file are kept — return to the tab and run the analysis again.',
          ),
        );
      if (frontRun)
        setDualMsg(
          L(
            'Анализ второй проекции отменён: секция скрыта. Запустите повторно после возврата.',
            'Second projection analysis canceled: section hidden. Run it again after returning.',
          ),
        );
    }
    if (!liveStoppedRef.current || liveStartingRef.current) stopLive();
    const burnRun = burnAbortRef.current;
    if (burnRun) {
      burnAbortRef.current = null;
      burnRun.abort();
      setBurning(false);
      setExportMsg(L('Запись burn-in остановлена: вкладка скрыта.', 'Burn-in recording stopped: tab hidden.'));
    }
  }, [L, active, stopLive]);

  // Проигрывание таймлайна (цикл по кадрам): interval с очисткой при паузе/скрытии/размонтировании.
  useEffect(() => {
    if (!playing || !active || !result || result.frames.length <= 1) return undefined;
    const baseMs = result.medianFrameDtMs > 0 && Number.isFinite(result.medianFrameDtMs) ? result.medianFrameDtMs : 66;
    // prefers-reduced-motion: шаг реже и без плавной анимации; автоплей демо не стартует.
    const tickMs = reducedMotion ? 450 : Math.max(40, Math.min(200, Math.round(baseMs)));
    const id = window.setInterval(() => {
      setFrameIdx((i) => (i + 1) % result.frames.length);
    }, tickMs);
    return () => window.clearInterval(id);
  }, [playing, active, result, reducedMotion]);

  // Результат сброшен/не получен — проигрывание не должно «догонять» новый результат.
  useEffect(() => {
    if (!result) setPlaying(false);
  }, [result]);

  const startLive = useCallback(async () => {
    if (liveStartingRef.current || !liveStoppedRef.current) return;
    setLiveMsg('');
    setLiveReps([]);
    setLiveInfo({ vyMps: 0, cue: '', stop: false, thermal: 'NONE', latencyMs: 0, fps: 30 });
    const md =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { mediaDevices?: MediaDevices }).mediaDevices
        : undefined;
    if (!md?.getUserMedia) {
      setLiveMsg(
        L(
          'Камера недоступна в этом окружении (нужен WebView/браузер с getUserMedia). Файловый анализ и демо-треки работают офлайн.',
          'Camera is unavailable in this environment (a WebView/browser with getUserMedia is required). File analysis and demo tracks work offline.',
        ),
      );
      return;
    }
    // AudioContext создаём синхронно в жесте пользователя и сразу resume(), иначе после
    // await getUserMedia/landmarker autoplay policy оставит beep-сигналы беззвучными.
    let audioCtx: AudioContext | null = null;
    try {
      const AC: typeof AudioContext | undefined =
        (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
          .AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        audioCtx = new AC();
        audioCtxRef.current = audioCtx;
        void audioCtx.resume().catch(() => undefined);
      }
    } catch {
      audioCtx = null;
    }
    const token = liveSessionRef.current + 1;
    liveSessionRef.current = token;
    liveStartingRef.current = true;
    // Общий cleanup неудачной/устаревшей попытки запуска live: останавливаем дорожки, сбрасываем
    // srcObject, закрываем AudioContext попытки. Токен сессии здесь НЕ меняем (его двигают только
    // startLive/stopLive), чтобы не сломать актуальный запуск/логику отмены.
    const cleanupAttempt = (stream: MediaStream | null, ownSession: boolean) => {
      try {
        stream?.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      const isCurrentStream = !!stream && liveStreamRef.current === stream;
      if (isCurrentStream) liveStreamRef.current = null;
      if (isCurrentStream || ownSession) {
        try {
          const v = liveVideoRef.current as (HTMLVideoElement & { srcObject: MediaStream | null }) | null;
          if (v) v.srcObject = null;
        } catch {
          /* ignore */
        }
      }
      if (ownSession) liveStartingRef.current = false;
      if (audioCtx) {
        if (audioCtxRef.current === audioCtx) audioCtxRef.current = null;
        try {
          const closed = audioCtx.close() as unknown;
          const p = closed as { catch?: (onRejected: () => void) => void } | null | undefined;
          if (p && typeof p.catch === 'function') p.catch(() => undefined);
        } catch {
          /* ignore */
        }
      }
    };
    try {
      const stream = await md.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (liveSessionRef.current !== token) {
        cleanupAttempt(stream, false);
        return;
      }
      liveStreamRef.current = stream;
      const video = liveVideoRef.current;
      const canvas = liveCanvasRef.current;
      if (!video || !canvas) {
        cleanupAttempt(stream, true);
        setLiveMsg(
          L('Не удалось инициализировать live-вьюпорт камеры.', 'Failed to initialize the live camera viewport.'),
        );
        return;
      }
      try {
        video.srcObject = stream;
      } catch {
        /* ignore */
      }
      try {
        await video.play();
      } catch {
        /* автоплей может быть заблокирован — кадры всё равно появятся после касания */
      }
      if (liveSessionRef.current !== token) {
        cleanupAttempt(stream, false);
        return;
      }
      const lm = await getPoseLandmarker();
      if (liveSessionRef.current !== token) {
        cleanupAttempt(stream, false);
        return;
      }
      if (!lm) {
        cleanupAttempt(stream, true);
        setLiveMsg(
          L(
            'Pose Landmarker не загрузился — live-режим остановлен без псевдо-данных.',
            'Pose Landmarker did not load — live mode stopped without pseudo-data.',
          ),
        );
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        cleanupAttempt(stream, true);
        setLiveMsg(L('Canvas 2D недоступен для live-HUD.', 'Canvas 2D is unavailable for the live HUD.'));
        return;
      }
      liveStoppedRef.current = false;
      liveStartingRef.current = false;
      setLiveActive(true);
      setLiveMsg(
        L(
          'Live VBT: 3D-сцена приостановлена (Light HUD), on-device Pose 30 FPS (троттлинг 20 FPS при нагреве). Оверлей: чёткие линии скелета, углы и ось грифа поверх кадра.',
          'Live VBT: 3D scene paused (Light HUD), on-device Pose at 30 FPS (throttled to 20 FPS on heat). Overlay: crisp skeleton lines, joint angles and the bar axis over the frame.',
        ),
      );

      const tracker = new LiveVbtTracker({ targetVelocityLossPct: 20 });
      const beep = (freq: number) => {
        if (!audioCtx) return;
        try {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.frequency.value = freq;
          osc.type = 'sine';
          gain.gain.value = 0.06;
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.12);
        } catch {
          /* ignore */
        }
      };
      let baselineMs = 0;
      let emaMs = 0;
      let thermalHeuristic: ThermalStatusLevel = 'NONE';
      let thermalNative: ThermalStatusLevel = 'NONE';
      let lastThermalPoll = 0;
      let thermalPollBusy = false;
      let targetFps = 30;
      let lastDetect = 0;
      let lastUi = 0;
      let stopAnnounced = false;
      let cueText = '';
      let liveStartMs = -1;
      const trail: OverlayPoint[] = [];

      const loop = (nowMs: number) => {
        if (liveStoppedRef.current) return;
        liveRafRef.current = requestAnimationFrame(loop);
        if (liveStartMs < 0) liveStartMs = nowMs;
        if (nowMs - lastDetect < 1000 / targetFps) return;
        lastDetect = nowMs;
        const vw = (video as HTMLVideoElement & { videoWidth?: number }).videoWidth || 640;
        const vh = (video as HTMLVideoElement & { videoHeight?: number }).videoHeight || 360;
        // Крупное превью до 960 px по ширине с сохранением пропорций кадра: чёткие линии и подписи.
        const dw = vw > 960 ? 960 : Math.max(480, vw);
        const dh = Math.max(2, Math.round((dw * vh) / Math.max(1, vw)));
        if (canvas.width !== dw) canvas.width = dw;
        if (canvas.height !== dh) canvas.height = dh;
        try {
          ctx.drawImage(video, 0, 0, dw, dh);
        } catch {
          return;
        }
        const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        let res: any = null;
        try {
          res = lm.detectForVideo(canvas, nextPoseTimestampMs());
        } catch {
          res = null;
        }
        const infMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
        baselineMs = baselineMs > 0 ? baselineMs * 0.98 + infMs * 0.02 : Math.max(1, infMs);
        emaMs = emaMs > 0 ? emaMs * 0.8 + infMs * 0.2 : infMs;
        const nextThermal = thermalStatusFromLatency(baselineMs, emaMs);
        if (nextThermal !== 'NONE') thermalHeuristic = nextThermal;
        else if (thermalHeuristic !== 'NONE' && emaMs < baselineMs * 1.25) thermalHeuristic = 'NONE';
        // Нативный PowerManager.thermalStatus (APK, API 29+) опрашивается раз в секунду.
        if (!thermalPollBusy && nowMs - lastThermalPoll > 1000) {
          thermalPollBusy = true;
          lastThermalPoll = nowMs;
          readThermalStatus()
            .then((s) => {
              if (s) thermalNative = s;
            })
            .finally(() => {
              thermalPollBusy = false;
            });
        }
        const thermal = mergeThermalStatus(thermalNative, thermalHeuristic);
        const guard = liveGuardState({ cameraActive: true, thermalStatus: thermal });
        targetFps = guard.inferenceFps;

        const lmks = res?.landmarks?.[0] as Array<{ x: number; y: number; visibility?: number }> | undefined;
        let vy = 0;
        let vl = 0;
        let stop = false;
        let barNorm: OverlayPoint | null = null;
        let hipNormX: number | null = null;
        if (lmks && lmks.length >= 33) {
          // VBT по центру запястий (как и раньше); камера facingMode: environment не зеркалится.
          const nose = lmks[0];
          const aL = lmks[27];
          const aR = lmks[28];
          const lowAnk = (aL?.visibility ?? 0) >= (aR?.visibility ?? 0) ? aL : aR;
          const pixelHeight = nose && lowAnk ? Math.abs(lowAnk.y - nose.y) * dh : 0;
          const l = lmks[MP.LEFT_WRIST];
          const r = lmks[MP.RIGHT_WRIST];
          const wl = Math.max(0, l?.visibility ?? 0);
          const wr = Math.max(0, r?.visibility ?? 0);
          if (l && r && wl + wr > 0.4) {
            const wx = (l.x * wl + r.x * wr) / (wl + wr);
            const wy = (l.y * wl + r.y * wr) / (wl + wr);
            barNorm = { x: wx, y: wy };
            if (pixelHeight > dh * 0.25) {
              const cmPerPx = anthropometry.heightCm / pixelHeight;
              const xCm = (wx * dw - dw / 2) * cmPerPx;
              const yCm = (dh - wy * dh) * cmPerPx;
              const upd = tracker.push({ tMs: nowMs, xCm, yCm });
              vy = upd.vyMps;
              vl = upd.velocityLossPct;
              stop = upd.stop;
              if (upd.cue) cueText = translateLiveCue(locale, upd.cue.spoken);
              if (upd.rep) {
                setLiveReps(tracker.getReps());
                if (upd.cue) {
                  speakCueQueue([translateLiveCue(locale, upd.cue.spoken)], { lang: liveCueSpeakLang(locale) });
                  beep(upd.cue.stopSignal ? 440 : 880);
                }
                if (upd.stop && !stopAnnounced) {
                  stopAnnounced = true;
                  beep(330);
                }
              }
            }
          }
          const hL = lmks[23];
          const hR = lmks[24];
          const hwl = Math.max(0, hL?.visibility ?? 0);
          const hwr = Math.max(0, hR?.visibility ?? 0);
          if (hL && hR && hwl + hwr > 0.4) {
            hipNormX = (hL.x * hwl + hR.x * hwr) / (hwl + hwr);
          }
          if (barNorm) {
            trail.push(barNorm);
            while (trail.length > 28) trail.shift();
          }
        }

        // Единый чёткий оверлей поверх кадра: скелет (14 пар), углы, ось/линия грифа, статус и HUD.
        const repsNow = tracker.getReps();
        const lastRepNow = repsNow.length ? repsNow[repsNow.length - 1] : null;
        const liveChips: OverlayChip[] = [];
        if (lastRepNow) {
          liveChips.push({
            text: L(
              `Повтор ${repsNow.length} · MCV ${lastRepNow.mcvMps.toFixed(2)} м/с`,
              `Rep ${repsNow.length} · MCV ${lastRepNow.mcvMps.toFixed(2)} m/s`,
            ),
            tone: 'good',
          });
          liveChips.push({
            text: L(`ROM ${lastRepNow.romCm.toFixed(0)} см`, `ROM ${lastRepNow.romCm.toFixed(0)} cm`),
            tone: 'info',
          });
        } else {
          liveChips.push({ text: L('Повтор —', 'Rep —'), tone: 'info' });
        }
        liveChips.push({
          text: L(
            `t = ${Math.max(0, Math.round((nowMs - liveStartMs) / 1000))} с`,
            `t = ${Math.max(0, Math.round((nowMs - liveStartMs) / 1000))} s`,
          ),
          tone: 'info',
        });
        // Масштаб оверлея: держим визуальный размер подписей ~12 CSS px и линий ~3.5 CSS px
        // на любом экране (390px APK / 720px desktop), а не только в пикселях канваса 960×540.
        const cssW =
          canvas.clientWidth > 0 ? canvas.clientWidth : typeof window !== 'undefined' ? window.innerWidth : 0;
        const displayScale = cssW > 0 ? dw / cssW : 1;
        const autoUi = Math.max(1, Math.min(1.6, Math.max(dw, dh) / 720));
        const liveUi = Math.max(autoUi, Math.min(2.8, (12 * displayScale) / 13));
        drawPoseOverlay(ctx, {
          landmarks: lmks ?? null,
          width: dw,
          height: dh,
          sourceSize: { width: vw, height: vh },
          locale,
          uiScale: liveUi,
          showFrame: true,
          axisX: barNorm ? barNorm.x : hipNormX,
          bar: barNorm ? { x: barNorm.x, y: barNorm.y, halfWidthPx: Math.round(dw * 0.07) } : null,
          trail,
          status: {
            title: L(`LIVE VBT · ${vy.toFixed(2)} м/с`, `LIVE VBT · ${vy.toFixed(2)} m/s`),
            detail:
              cueText ||
              (stop
                ? L('ОТСЕЧКА: порог Velocity Loss', 'CUTOFF: Velocity Loss threshold')
                : `VL ${vl.toFixed(0)}% · ${thermal === 'NONE' ? '30 FPS' : `${targetFps} FPS (thermal)`}`),
            tone: stop ? 'danger' : cueText ? 'good' : 'info',
          },
          chips: liveChips,
          waitingText: L(
            'Поза не распознана — встаньте в кадр полностью',
            'Pose not recognized — stand fully in frame',
          ),
        });

        if (nowMs - lastUi > 250) {
          lastUi = nowMs;
          setLiveGuard(guard);
          setLiveInfo({
            vyMps: vy,
            cue: cueText,
            stop,
            thermal,
            latencyMs: Math.round(emaMs * 10) / 10,
            fps: targetFps,
          });
        }
      };
      liveRafRef.current = requestAnimationFrame(loop);
    } catch (e) {
      stopLive();
      const msg = e instanceof Error ? e.message : String(e);
      setLiveMsg(
        L(
          `Не удалось запустить live-камеру: ${msg}. Разрешите доступ к камере или используйте импорт файла.`,
          `Failed to start the live camera: ${translateVideoEngineError(locale, msg)}. Allow camera access or use file import.`,
        ),
      );
    }
  }, [L, anthropometry.heightCm, locale, stopLive]);

  const applyCorrection = useCallback(() => {
    if (!result || !rawFrames.length) return;
    const f = rawFrames[Math.max(0, Math.min(rawFrames.length - 1, frameIdx))];
    try {
      const applied = applyManualCorrectionWithFrames(
        rawFrames,
        makeAnalysisOptions(exercise, calibration, analyzedLoadKg),
        { tMs: f.tMs, barDeltaPx: { dx: nudgeX, dy: nudgeY } },
      );
      setResult(applied.result);
      setRawFrames(applied.frames);
      setPlaying(false);
      setNudgeX(0);
      setNudgeY(0);
      setStatusMsg(
        L(
          `Ручная правка кадра PTS ${f.tMs} мс применена: моменты, Heatmap и вердикт пересчитаны.`,
          `Manual edit of frame PTS ${f.tMs} ms applied: moments, heatmap and verdict recalculated.`,
        ),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatusMsg(
        L(`Не удалось применить правку: ${msg}`, `Failed to apply the edit: ${translateVideoEngineError(locale, msg)}`),
      );
    }
  }, [
    L,
    analyzedLoadKg,
    calibration,
    exercise,
    frameIdx,
    locale,
    makeAnalysisOptions,
    nudgeX,
    nudgeY,
    rawFrames,
    result,
  ]);

  const saveToDiary = useCallback(() => {
    if (!result) return;
    try {
      const saved = saveAnalysisSession({
        result,
        exercise,
        videoLocalUri: videoUrl ? `local://${fileName || 'video'}` : `demo://${result.vbt.reps.length}_reps`,
        secondaryVideoLocalUri: frontResult ? `local://${frontFileName || 'front'}` : undefined,
        plane: result.planeView,
        discipline,
        loadWeightKg: analyzedLoadKg,
        lengthenedPartials: false,
        equipment: { barPosition: 'HIGH_BAR' },
        manualOverrides: result.frames.some((x) => x.manualEdited)
          ? { editedFrames: result.frames.filter((x) => x.manualEdited).map((x) => x.tMs) }
          : undefined,
      });
      setStatusMsg(
        L(
          `Сессия сохранена в дневник биомеханики: ${saved.session.id} (локально, офлайн).`,
          `Session saved to the biomechanics diary: ${saved.session.id} (local, offline).`,
        ),
      );
      onSaved?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatusMsg(L(`Ошибка сохранения: ${msg}`, `Save error: ${translateVideoEngineError(locale, msg)}`));
    }
  }, [
    L,
    analyzedLoadKg,
    discipline,
    exercise,
    fileName,
    frontFileName,
    frontResult,
    locale,
    onSaved,
    result,
    videoUrl,
  ]);

  const exportReport = useCallback(
    async (kind: 'csv' | 'json' | 'svg' | 'pdf' | 'png') => {
      if (!result) return;
      setExportMsg('');
      try {
        const disciplineLabel =
          locale === 'en'
            ? discipline === 'BODYBUILDING'
              ? 'Bodybuilding (BB)'
              : discipline === 'POWERLIFTING'
                ? 'Powerlifting (PL)'
                : 'Weightlifting (WL)'
            : discipline === 'BODYBUILDING'
              ? 'Бодибилдинг (ББ)'
              : discipline === 'POWERLIFTING'
                ? 'Пауэрлифтинг (ПЛ)'
                : 'Тяжёлая атлетика (ТА)';
        const localizedResult = localizeCvResultForExport(result, locale);
        const summary = buildSummaryFromAnalysis(localizedResult, exercise, disciplineLabel, locale);
        let ok = false;
        if (kind === 'csv')
          ok = await shareBiomechFile(`biomech_${exercise.slug}_telemetry.csv`, buildTelemetryCsv(result), 'text/csv');
        if (kind === 'json')
          ok = await shareBiomechFile(
            `biomech_${exercise.slug}_telemetry.json`,
            buildAnalysisTelemetryJson(localizedResult),
            'application/json',
          );
        if (kind === 'svg')
          ok = await shareBiomechFile(
            `biomech_${exercise.slug}_report.svg`,
            buildReportSvg(summary, locale),
            'image/svg+xml',
          );
        if (kind === 'pdf')
          ok = await shareBiomechFile(
            `biomech_${exercise.slug}_report.pdf`,
            buildBiomechanicsPdf(summary),
            'application/pdf',
          );
        if (kind === 'png') {
          const dataUrl = await svgToPngDataUrl(buildReportSvg(summary, locale));
          if (!dataUrl) {
            setExportMsg(
              L(
                'PNG-рендер недоступен в этом окружении — используйте SVG/PDF.',
                'PNG rendering is unavailable in this environment — use SVG/PDF.',
              ),
            );
            return;
          }
          const b64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          ok = await shareBiomechFile(`biomech_${exercise.slug}_report.png`, bytes, 'image/png');
          setExportMsg(
            ok
              ? L('PNG-инфографика сохранена локально (офлайн).', 'PNG infographic saved locally (offline).')
              : L(
                  'PNG сформирован, но сохранить файл не удалось (нет доступа к хранилищу).',
                  'PNG generated, but the file could not be saved (no storage access).',
                ),
          );
          return;
        }
        setExportMsg(
          ok
            ? L(
                `Экспорт ${kind.toUpperCase()} выполнен локально (офлайн).`,
                `${kind.toUpperCase()} export completed locally (offline).`,
              )
            : L(
                `Не удалось сохранить ${kind.toUpperCase()} — проверьте доступ к файлам/Share.`,
                `Failed to save ${kind.toUpperCase()} — check file/Share access.`,
              ),
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setExportMsg(L(`Ошибка экспорта: ${msg}`, `Export error: ${translateVideoEngineError(locale, msg)}`));
      }
    },
    [L, discipline, exercise, locale, result],
  );

  const exportBurnInVideo = useCallback(async () => {
    if (!result) return;
    if (burnAbortRef.current) burnAbortRef.current.abort();
    const ctrl = new AbortController();
    burnAbortRef.current = ctrl;
    // Гонка двух burn-in запусков: UI-состояния (exportMsg/burning) и refs обновляет только
    // актуальный запуск (burnAbortRef.current === ctrl); старый не перетирает новый.
    const isCurrent = () => burnAbortRef.current === ctrl;
    const finishCurrent = () => {
      if (!isCurrent()) return false;
      burnAbortRef.current = null;
      burnCanvasRef.current = null;
      setBurning(false);
      return true;
    };
    setExportMsg('');
    setBurning(true);
    const W = 960;
    const H = 540;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    burnCanvasRef.current = canvas;
    let srcVideo: HTMLVideoElement | null = null;
    const frames = result.frames;
    if (!frames.length) {
      finishCurrent();
      return;
    }
    const durMs = Math.max(1, result.durationMs || 3000);
    const totalReps = result.vbt.reps.length;
    const t0 = frames[0]?.tMs ?? 0;
    // Нормализованная траектория грифа (по кадрам с barPx) — одна на весь ролик.
    const trailNorm: OverlayPoint[] = [];
    for (const f of rawFrames) {
      const b = f.barPx;
      if (b && Number.isFinite(b.x) && Number.isFinite(b.y) && f.width > 0 && f.height > 0) {
        trailNorm.push({ x: b.x / f.width, y: b.y / f.height });
      }
    }
    // Дефекты, привязанные к ближайшему кадру (для чипов на записи).
    const defectBuckets: Array<Array<CvAnalysisResult['defects'][number]>> = frames.map(() => []);
    for (const d of result.defects) {
      let idx = -1;
      let best = Infinity;
      frames.forEach((f, i) => {
        let diff: number;
        if (d.timestampMs != null) diff = Math.abs(f.tMs - (t0 + d.timestampMs));
        else if (d.phasePct != null) diff = Math.abs(f.phasePct - d.phasePct);
        else return;
        if (diff < best) {
          best = diff;
          idx = i;
        }
      });
      if (idx >= 0) defectBuckets[idx].push(d);
    }
    const frameAtVideoTime = (tMs: number): number => {
      let best = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < frames.length; i += 1) {
        const diff = Math.abs(frames[i].tMs - tMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = i;
        }
      }
      return best;
    };
    setExportMsg(
      L(
        'Рендер burn-in видео (локальный MediaRecorder, 960×540, 30 FPS)…',
        'Rendering burn-in video (local MediaRecorder, 960×540, 30 FPS)…',
      ),
    );
    // Реальное видео: кадр берём из отдельного <video> по текущему времени.
    if (origin === 'file' && videoUrl) {
      srcVideo = await prepareBurnInVideo(videoUrl, frames[0]?.tMs ?? 0);
    }
    if (!isCurrent()) {
      // Секция скрыта или запущена новая запись: её состояние уже обновлено, не перетираем.
      if (srcVideo) releaseVideoElement(srcVideo);
      return;
    }
    if (ctrl.signal.aborted) {
      if (srcVideo) releaseVideoElement(srcVideo);
      finishCurrent();
      setExportMsg(L('Запись burn-in остановлена: вкладка скрыта.', 'Burn-in recording stopped: tab hidden.'));
      return;
    }
    // Canvas captureStream надёжнее отдаёт кадры, когда canvas в DOM (даже скрытый offscreen):
    // без этого Chrome/WebView может вернуть пустой blob (0 КБ).
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;left:-9999px;top:0;width:960px;height:540px;opacity:0;pointer-events:none;';
    try {
      document.body.appendChild(canvas);
    } catch {
      /* ignore */
    }
    const drawFrame = (ctx: CanvasRenderingContext2D, timeMs: number) => {
      let idx = Math.min(frames.length - 1, Math.max(0, Math.floor((timeMs / durMs) * frames.length)));
      let videoReady = false;
      let videoW = 0;
      let videoH = 0;
      if (srcVideo && srcVideo.readyState >= 2 && srcVideo.videoWidth > 0) {
        videoW = srcVideo.videoWidth;
        videoH = srcVideo.videoHeight;
        const fit = containFitRect(W, H, videoW, videoH);
        ctx.fillStyle = '#050b16';
        ctx.fillRect(0, 0, W, H);
        try {
          ctx.drawImage(srcVideo, fit.x, fit.y, fit.w, fit.h);
          videoReady = true;
          idx = frameAtVideoTime(srcVideo.currentTime * 1000);
        } catch {
          videoReady = false;
        }
      }
      const fi = Math.max(0, Math.min(frames.length - 1, idx));
      const ri = rawFrames.length ? Math.max(0, Math.min(rawFrames.length - 1, idx)) : -1;
      const cur = frames[fi];
      const raw = ri >= 0 ? rawFrames[ri] : undefined;
      const srcSize = videoReady
        ? { width: videoW, height: videoH }
        : {
            width: raw && raw.width > 0 ? raw.width : 640,
            height: raw && raw.height > 0 ? raw.height : 360,
          };
      if (!videoReady) {
        // Синтетическая сцена: тёмный blueprint-фон с сеткой и рамкой кадра.
        const fit = containFitRect(W, H, srcSize.width, srcSize.height);
        ctx.save();
        ctx.fillStyle = '#050b16';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 40; x < W; x += 40) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
        }
        for (let y = 40; y < H; y += 40) {
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
        }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fit.x + 2, fit.y + 2);
        ctx.lineTo(fit.x + fit.w - 2, fit.y + 2);
        ctx.lineTo(fit.x + fit.w - 2, fit.y + fit.h - 2);
        ctx.lineTo(fit.x + 2, fit.y + fit.h - 2);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
      // Позиция грифа и линия пола — в нормированных координатах исходного кадра.
      const barNorm =
        raw?.barPx &&
        Number.isFinite(raw.barPx.x) &&
        Number.isFinite(raw.barPx.y) &&
        srcSize.width > 0 &&
        srcSize.height > 0
          ? { x: raw.barPx.x / srcSize.width, y: raw.barPx.y / srcSize.height }
          : null;
      let floorNorm: number | null = null;
      if (raw?.landmarks && raw.landmarks.length >= 33 && srcSize.height > 0) {
        let maxY = -1;
        for (const i of [27, 28, 29, 30, 31, 32]) {
          const p = raw.landmarks[i];
          if (p && Number.isFinite(p.y) && (p.visibility ?? 1) >= 0.5) maxY = Math.max(maxY, p.y);
        }
        if (maxY > 0) floorNorm = Math.min(0.985, maxY + 0.015);
      }
      let repNo = 0;
      for (const r of result.vbt.reps) {
        if (cur && cur.tMs >= r.startMs) repNo = Math.max(repNo, r.repIndex + 1);
      }
      const repText =
        totalReps > 0 ? L(`повтор ${repNo}/${totalReps}`, `rep ${repNo}/${totalReps}`) : L('повторов: 0', 'reps: 0');
      const chips: OverlayChip[] = [
        {
          text: L(
            `t = ${(Math.min(timeMs, durMs) / 1000).toFixed(1)} / ${(durMs / 1000).toFixed(1)} с`,
            `t = ${(Math.min(timeMs, durMs) / 1000).toFixed(1)} / ${(durMs / 1000).toFixed(1)} s`,
          ),
          tone: 'info',
        },
      ];
      for (const d of (defectBuckets[fi] ?? []).slice(0, 4)) {
        chips.push({
          text: `${d.code}${d.phasePct != null ? ` ${Math.round(d.phasePct)}%` : ''}`,
          tone: d.severity === 'danger' ? 'danger' : 'warn',
        });
      }
      drawPoseOverlay(ctx, {
        landmarks: raw?.landmarks ?? null,
        width: W,
        height: H,
        sourceSize: srcSize,
        locale,
        showNumbers: true,
        bar: barNorm,
        trail: barNorm ? trailNorm : null,
        floorY: floorNorm,
        status: {
          title: L(`Биомеханика · ${exercise.name_ru}`, `Biomechanics · ${exerciseDisplayName(locale, exercise)}`),
          detail: `${Math.round(result.score.total)}/100 (${result.score.grade}) · ${repText} · ${
            cur ? fmtNum(cur.barVyMps, 2) : '0.00'
          } ${L('м/с')}${cur && cur.occluded ? ` · ${L('окклюзия', 'occlusion')}` : ''}`,
          tone: 'info',
        },
        chips,
        metrics: cur
          ? [
              { label: L('Колено'), value: degText(cur.angles.KNEE) },
              { label: L('ТБС'), value: degText(cur.angles.HIP) },
              { label: L('Голеностоп'), value: degText(cur.angles.ANKLE) },
              { label: L('Скорость'), value: `${fmtNum(cur.barVyMps, 2)} ${L('м/с')}` },
            ]
          : null,
        waitingText: L(
          'Поза не распознана — для кадра нет landmark-данных',
          'Pose not recognized — no landmark data for the frame',
        ),
        waitingHint: L(
          'Скелет и углы не рисуются, чтобы не подменять позу выдумкой',
          'Skeleton and angles are not drawn so the pose is not replaced with fiction',
        ),
      });
    };
    let res: BurnInRecordResult | null = null;
    try {
      res = await recordBurnInCanvas(canvas, drawFrame, { durationMs: durMs, fps: 30, signal: ctrl.signal });
    } finally {
      if (srcVideo) {
        releaseVideoElement(srcVideo);
        srcVideo = null;
      }
      try {
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      } catch {
        /* ignore */
      }
      // Снимаем «идёт запись» только для актуального запуска; burnAbortRef остаётся его
      // идентификатором до конца share-фазы (finishCurrent ниже).
      if (isCurrent()) {
        burnCanvasRef.current = null;
        setBurning(false);
      }
    }
    if (!isCurrent()) return;
    if (ctrl.signal.aborted) {
      finishCurrent();
      setExportMsg(L('Запись burn-in остановлена: вкладка скрыта.', 'Burn-in recording stopped: tab hidden.'));
      return;
    }
    if (!res) {
      finishCurrent();
      setExportMsg(
        L(
          'Запись видео недоступна в этом WebView (нужен MediaRecorder + canvas.captureStream). CSV/JSON/PDF экспорт доступен.',
          'Video recording is unavailable in this WebView (MediaRecorder + canvas.captureStream required). CSV/JSON/PDF export is available.',
        ),
      );
      return;
    }
    const ext = res.mime.includes('mp4') ? 'mp4' : 'webm';
    const ok = await shareBiomechFile(`biomech_${exercise.slug}_burnin.${ext}`, res.blob, res.mime || 'video/webm');
    if (!isCurrent()) return;
    finishCurrent();
    const sizeKb = (res.blob.size / 1024).toFixed(0);
    const durSec = (durMs / 1000).toFixed(1);
    setExportMsg(
      ok
        ? L(
            `Burn-in видео готово локально (${res.mime}, ${sizeKb} КБ, ${durSec} с, 960×540, 30 FPS).`,
            `Burn-in video ready locally (${res.mime}, ${sizeKb} KB, ${durSec} s, 960×540, 30 FPS).`,
          )
        : L(
            'Видео записано, но сохранить файл не удалось — проверьте доступ к хранилищу/Share.',
            'Video recorded, but the file could not be saved — check storage/Share access.',
          ),
    );
  }, [L, exercise.name_en, exercise.name_ru, exercise.slug, locale, origin, rawFrames, result, videoUrl]);

  const frameCount = result ? result.frames.length : 0;
  const safeIdx = frameCount ? Math.max(0, Math.min(frameCount - 1, frameIdx)) : 0;
  const frame = result && frameCount ? result.frames[safeIdx] : null;

  // ── Video What-If: расчёт кадра и команды слоя правок ──
  const whatIfActive = activeTab === 'whatif';

  const whatIfResult = useMemo<VideoWhatIfResult | null>(() => {
    if (!whatIfActive || !result || !frame || rawFrames.length === 0) return null;
    const idx = Math.max(0, Math.min(rawFrames.length - 1, safeIdx));
    const raw = rawFrames[idx];
    const fw = raw && raw.width > 0 ? raw.width : 360;
    const fh = raw && raw.height > 0 ? raw.height : 640;
    const calibrated = result.calibration && result.calibration.cmPerPx > 0 ? result.calibration.cmPerPx : 0.25;
    const durationMs = result.durationMs > 0 ? result.durationMs : 2400;
    // T_phase ≈ длительность одного повтора (клип / число повторов VBT); без повторов — длительность клипа.
    const repsCount = result.vbt?.reps?.length ?? 0;
    const phaseDurationSec = Math.min(6, Math.max(0.8, durationMs / 1000 / Math.max(1, repsCount)));
    try {
      return computeVideoWhatIf({
        frame: {
          frameIndex: idx,
          totalFrames: rawFrames.length,
          tMs: raw?.tMs ?? frame.tMs,
          phasePct: frame.phasePct ?? 0,
          width: fw,
          height: fh,
          cmPerPx: calibrated,
          barPx: raw?.barPx ?? null,
          landmarks: raw?.landmarks ?? null,
        },
        edits: whatIfEdits,
        scope: whatIfScope,
        anchorFrameIndex: whatIfAnchorFrame ?? idx,
        anchorTMs: whatIfAnchorTms ?? raw?.tMs ?? frame.tMs,
        phaseDurationSec,
        exerciseSlug: exercise.slug,
        sex: anthropometry.sex === 'FEMALE' ? 'FEMALE' : 'MALE',
        bodyMassKg: anthropometry.bodyWeightKg > 0 ? anthropometry.bodyWeightKg : 80,
        loadKg: analyzedLoadKg > 0 ? analyzedLoadKg : 0,
        plane: result.planeView,
      });
    } catch {
      return null;
    }
  }, [
    whatIfActive,
    result,
    frame,
    rawFrames,
    safeIdx,
    whatIfEdits,
    whatIfScope,
    whatIfAnchorFrame,
    whatIfAnchorTms,
    exercise.slug,
    anthropometry.sex,
    anthropometry.bodyWeightKg,
    analyzedLoadKg,
  ]);

  // What-If: правка идёт на стоп-кадре — вход на вкладку «Правка (What-If)» и любая правка ставят таймлайн на паузу,
  // иначе при воспроизведении кадр уходит с якоря и охват «только этот кадр» сразу перестаёт применяться.
  useEffect(() => {
    if (activeTab === 'whatif') setPlaying(false);
  }, [activeTab]);

  const commitWhatIfEdits = useCallback(
    (next: VideoWhatIfEdits) => {
      const cur = whatIfEditsRef.current;
      const clamped = clampVideoWhatIfEdits(next);
      if (JSON.stringify(cur) === JSON.stringify(clamped)) return;
      setPlaying(false);
      const wasEdited = isWhatIfEdited(cur);
      const nowEdited = isWhatIfEdited(clamped);
      const tMs = frame?.tMs ?? rawFrames[safeIdx]?.tMs ?? 0;
      if (!nowEdited) {
        setWhatIfAnchorFrame(null);
        setWhatIfAnchorTms(null);
      } else if (whatIfScope === 'frame' || !wasEdited || whatIfAnchorFrame === null) {
        // frame: якорь — текущий кадр правки; phase: якорь — кадр, на котором правку начали; set: не важен.
        setWhatIfAnchorFrame(safeIdx);
        setWhatIfAnchorTms(tMs);
      }
      setWhatIfPast((p) => [...p, cur].slice(-49));
      setWhatIfFuture([]);
      whatIfEditsRef.current = clamped;
      setWhatIfEdits(clamped);
    },
    [frame, rawFrames, safeIdx, whatIfAnchorFrame, whatIfScope],
  );

  const undoWhatIf = useCallback(() => {
    if (whatIfPast.length === 0) return;
    const current = whatIfEditsRef.current;
    const prev = whatIfPast[whatIfPast.length - 1];
    setWhatIfPast((p) => p.slice(0, -1));
    setWhatIfFuture((f) => [current, ...f].slice(0, 50));
    whatIfEditsRef.current = prev;
    setWhatIfEdits(prev);
  }, [whatIfPast]);

  const redoWhatIf = useCallback(() => {
    if (whatIfFuture.length === 0) return;
    const current = whatIfEditsRef.current;
    const next = whatIfFuture[0];
    setWhatIfFuture((f) => f.slice(1));
    setWhatIfPast((p) => [...p, current].slice(-49));
    whatIfEditsRef.current = next;
    setWhatIfEdits(next);
  }, [whatIfFuture]);

  const resetWhatIf = useCallback(() => {
    const base = emptyVideoWhatIfEdits();
    whatIfEditsRef.current = base;
    setWhatIfEdits(base);
    setWhatIfPast([]);
    setWhatIfFuture([]);
    setWhatIfAnchorFrame(null);
    setWhatIfAnchorTms(null);
    setWhatIfCueStatus('');
  }, []);

  // Новый разбор/демо/ручная правка меняют трек (result) — слой What-If и якорь сбрасываем,
  // чтобы правки от прошлого ролика не применялись к чужому PTS/кадру молча.
  // useLayoutEffect — сброс до отрисовки кадра (без одного кадра со старыми правками на новом треке).
  const lastWhatIfResultRef = useRef<typeof result>(null);
  useLayoutEffect(() => {
    if (!result) return;
    if (lastWhatIfResultRef.current === result) return;
    lastWhatIfResultRef.current = result;
    resetWhatIf();
  }, [result, resetWhatIf]);

  const changeWhatIfScope = useCallback(
    (nextScope: WhatIfScope) => {
      setWhatIfScope(nextScope);
      const tMs = frame?.tMs ?? rawFrames[safeIdx]?.tMs ?? 0;
      if (nextScope === 'frame' || whatIfAnchorFrame === null) {
        setWhatIfAnchorFrame(safeIdx);
        setWhatIfAnchorTms(tMs);
      }
    },
    [frame, rawFrames, safeIdx, whatIfAnchorFrame],
  );

  const applyWhatIfPresetById = useCallback(
    (presetId: string) => {
      commitWhatIfEdits(applyWhatIfPreset(whatIfEditsRef.current, presetId));
    },
    [commitWhatIfEdits],
  );

  const nudgeWhatIf = useCallback(
    (param: WhatIfEditNumericKey, delta: number) => {
      if (!Number.isFinite(delta)) return;
      const cur = whatIfEditsRef.current;
      const value = Number.isFinite(cur[param]) ? cur[param] : 0;
      const next: VideoWhatIfEdits = { ...cur };
      (next as unknown as Record<WhatIfEditNumericKey, number>)[param] = value + delta;
      commitWhatIfEdits(next);
    },
    [commitWhatIfEdits],
  );

  const handleWhatIfJointDrag = useCallback(
    (joint: 'elbow' | 'knee' | 'hip', _side: 'L' | 'R', deltaDeg: number) => {
      if (!Number.isFinite(deltaDeg) || Math.abs(deltaDeg) < 0.05) return;
      const key: WhatIfEditNumericKey =
        joint === 'elbow' ? 'elbowFlexDeg' : joint === 'knee' ? 'kneeFlexDeg' : 'hipFlexDeg';
      const cur = whatIfEditsRef.current;
      const next: VideoWhatIfEdits = { ...cur };
      (next as unknown as Record<WhatIfEditNumericKey, number>)[key] = cur[key] + deltaDeg;
      commitWhatIfEdits(next);
    },
    [commitWhatIfEdits],
  );

  const exportWhatIfJson = useCallback(async () => {
    if (!whatIfResult) return;
    const tMs = frame?.tMs ?? rawFrames[safeIdx]?.tMs ?? 0;
    const filename = `biomech-whatif-${exercise.slug}.json`;
    try {
      const json = buildWhatIfTargetCueJson({
        edits: whatIfEditsRef.current,
        scope: whatIfScope,
        anchorFrameIndex: whatIfAnchorFrame ?? safeIdx,
        anchorTMs: whatIfAnchorTms ?? tMs,
        exerciseSlug: exercise.slug,
        result: whatIfResult,
      });
      const ok = await shareBiomechFile(filename, json, 'application/json');
      setWhatIfCueStatus(
        ok
          ? L(`JSON ориентира сохранён: ${filename}`, `Target-cue JSON saved: ${filename}`)
          : L(
              `Не удалось сохранить ${filename} — проверьте доступ к файлам/Share.`,
              `Failed to save ${filename} — check file/Share access.`,
            ),
      );
    } catch {
      setWhatIfCueStatus(
        L(
          `Не удалось сохранить ${filename} — проверьте доступ к файлам/Share.`,
          `Failed to save ${filename} — check file/Share access.`,
        ),
      );
    }
  }, [L, exercise.slug, frame, rawFrames, safeIdx, whatIfAnchorFrame, whatIfAnchorTms, whatIfResult, whatIfScope]);

  const saveWhatIfCue = useCallback(() => {
    if (!whatIfResult) return;
    const tMs = frame?.tMs ?? rawFrames[safeIdx]?.tMs ?? 0;
    try {
      if (typeof localStorage === 'undefined') {
        setWhatIfCueStatus(
          L(
            'Не удалось сохранить ориентир: localStorage недоступен.',
            'Failed to save the target cue: localStorage is unavailable.',
          ),
        );
        return;
      }
      const ts = Date.now();
      const existing = readStoredWhatIfCues();
      const record: WhatIfCueRecord = {
        id: `cue-${ts}-${existing.length + 1}`,
        ts,
        exerciseSlug: exercise.slug,
        scope: whatIfScope,
        anchorFrameIndex: whatIfAnchorFrame ?? safeIdx,
        anchorTMs: whatIfAnchorTms ?? tMs,
        edits: clampVideoWhatIfEdits(whatIfEditsRef.current),
        summaryRu: whatIfResult.summaryRu,
      };
      const next = [record, ...existing].slice(0, 20);
      localStorage.setItem(WHATIF_CUES_STORAGE_KEY, JSON.stringify(next));
      setWhatIfCueStatus(L(`Ориентир сохранён (${next.length})`, `Target cue saved (${next.length})`));
    } catch {
      setWhatIfCueStatus(
        L(
          'Не удалось сохранить ориентир: localStorage недоступен.',
          'Failed to save the target cue: localStorage is unavailable.',
        ),
      );
    }
  }, [L, exercise.slug, frame, rawFrames, safeIdx, whatIfAnchorFrame, whatIfAnchorTms, whatIfResult, whatIfScope]);

  const topBundles = frame
    ? Object.entries(frame.activations)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
    : [];
  const attemptsPreview =
    result && result.vbt.estimated1RMKg > 0 ? planCompetitionAttempts(result.vbt.estimated1RMKg) : null;
  const simFrame = useMemo(() => {
    if (!frame) return null;
    try {
      return simulateExercise({
        exercise,
        anthropometry,
        phasePct: Math.max(0, Math.min(100, frame.phasePct)),
        loadKg,
        discipline,
      });
    } catch {
      return null;
    }
  }, [anthropometry, discipline, exercise, frame, loadKg]);

  const isSynthetic = origin === 'demo';
  const worldFrameCount = useMemo(
    () => rawFrames.filter((f) => f.worldLandmarks && f.worldLandmarks.length >= 33).length,
    [rawFrames],
  );

  const validityStats = useMemo(() => {
    if (!result) return { valid: 0, low: 0, na: 0, total: 0 };
    let valid = 0;
    let low = 0;
    let na = 0;
    for (const v of Object.values(result.validity)) {
      if (v === 'VALID') valid += 1;
      else if (v === 'LOW_PRECISION') low += 1;
      else na += 1;
    }
    return { valid, low, na, total: valid + low + na };
  }, [result]);

  // Повторы: 4-фазная модель + тайминги + чек-лист профиля. Источник — ТЕКУЩИЙ result
  // (после ручной правки кадра applyManualCorrectionWithFrames пересчитывает repAnalysis заново);
  // для старых/мок-результатов без поля — честный пересчёт из result.vbt/frames/planeView.
  const repAnalysis = useMemo<RepSetAnalysis | null>(() => {
    if (!result) return null;
    if (result.repAnalysis) return result.repAnalysis;
    if (!result.vbt || !Array.isArray(result.frames)) return null;
    try {
      return analyzeReps({
        vbt: result.vbt,
        frames: result.frames,
        profileId: exercise.slug,
        exerciseSlug: exercise.slug,
        planeView: result.planeView,
        cameraAzimuthDeg: result.cameraAzimuthDeg,
      });
    } catch {
      return null;
    }
  }, [result, exercise.slug]);
  const repAtFrame = useMemo(() => {
    if (!repAnalysis || !frame) return null;
    return locateRepAtTime(repAnalysis, frame.tMs);
  }, [repAnalysis, frame]);

  // Дефекты, привязанные к ближайшему кадру (для HUD сцены и подсветки таймлайна).
  const defectsByFrame = useMemo(() => {
    if (!result) return [] as Array<Array<CvAnalysisResult['defects'][number]>>;
    const t0 = result.frames.length ? result.frames[0].tMs : 0;
    const buckets: Array<Array<CvAnalysisResult['defects'][number]>> = result.frames.map(() => []);
    for (const d of result.defects) {
      let idx = -1;
      let best = Infinity;
      if (d.timestampMs != null) {
        const target = t0 + d.timestampMs;
        result.frames.forEach((f, i) => {
          const diff = Math.abs(f.tMs - target);
          if (diff < best) {
            best = diff;
            idx = i;
          }
        });
      } else if (d.phasePct != null) {
        result.frames.forEach((f, i) => {
          const diff = Math.abs(f.phasePct - d.phasePct!);
          if (diff < best) {
            best = diff;
            idx = i;
          }
        });
      }
      if (idx >= 0) buckets[idx].push(d);
    }
    return buckets;
  }, [result]);
  const activeDefects = defectsByFrame[safeIdx] ?? [];

  // Маркеры таймлайна: дефекты, повторы (низ) и фазы повтора (эксцентрика/концентрика) из VBT.
  const timelineModel = useMemo(() => {
    if (!result || result.frames.length === 0) {
      return {
        durationMs: 1,
        defects: [] as Array<{ pct: number; code: string; severity: 'warning' | 'danger' }>,
        reps: [] as Array<{ pct: number; startPct: number; endPct: number }>,
      };
    }
    const t0 = result.frames[0].tMs;
    const lastT = result.frames[result.frames.length - 1].tMs;
    const durationMs = result.durationMs > 0 ? result.durationMs : Math.max(1, lastT - t0);
    const clampPct = (p: number) => Math.max(0, Math.min(100, Number.isFinite(p) ? p : 0));
    const defects = result.defects.map((d) => ({
      pct: clampPct(d.timestampMs != null ? (d.timestampMs / durationMs) * 100 : (d.phasePct ?? 0)),
      code: d.code,
      severity: d.severity,
    }));
    const reps = result.vbt.reps.map((r) => ({
      pct: clampPct(((r.bottomMs - t0) / durationMs) * 100),
      startPct: clampPct(((r.startMs - t0) / durationMs) * 100),
      endPct: clampPct(((r.endMs - t0) / durationMs) * 100),
    }));
    return { durationMs, defects, reps };
  }, [result]);

  const seekToFrame = useCallback(
    (idx: number) => {
      if (!result || result.frames.length === 0) return;
      const clamped = Math.max(0, Math.min(result.frames.length - 1, idx));
      setFrameIdx(clamped);
      const v = videoRef.current;
      const raw = rawFrames[clamped];
      if (v && raw && origin === 'file') {
        try {
          v.currentTime = raw.tMs / 1000;
        } catch {
          /* ignore */
        }
      }
    },
    [origin, rawFrames, result],
  );

  const jumpToDefect = useCallback(
    (d: CvAnalysisResult['defects'][number]) => {
      if (!result) return;
      const idx = d.phasePct != null ? result.frames.findIndex((f) => f.phasePct >= (d.phasePct as number)) : -1;
      setFrameIdx(idx >= 0 ? idx : 0);
      setStatusMsg(`${translateDefectMessage(d.message, locale)} → ${translateDefectCue(d.cue, locale)}`);
      const v = videoRef.current;
      if (v && d.timestampMs != null && result.frames.length > 0) {
        try {
          // d.timestampMs отсчитывается от первого кадра разбора (fr.tMs - t0 в cv-pipeline),
          // а currentTime <video> — абсолютный PTS ролика, поэтому прибавляем PTS первого кадра.
          const t0Ms = result.frames[0]?.tMs ?? 0;
          v.currentTime = (t0Ms + d.timestampMs) / 1000;
        } catch {
          /* ignore */
        }
      }
    },
    [locale, result],
  );

  const selectNextRep = useCallback(() => {
    if (!result) return;
    const idx = Math.min(result.vbt.reps.length - 1, Math.max(0, selectedRep + 1));
    setSelectedRep(idx);
    const rep = result.vbt.reps[idx];
    if (rep) {
      const fi = result.frames.findIndex((f) => f.tMs >= rep.bottomMs);
      if (fi >= 0) setFrameIdx(fi);
    }
  }, [result, selectedRep]);

  /** Выбор повтора в карточке «Повторы: чек-лист и тайминги» (синхронизирует кадр с нижней точкой повтора). */
  const selectRepAt = useCallback(
    (index: number) => {
      if (!result) return;
      const last = Math.max(0, result.vbt.reps.length - 1);
      const idx = Math.max(0, Math.min(last, index));
      setSelectedRep(idx);
      const rep = result.vbt.reps[idx];
      if (rep) {
        const fi = result.frames.findIndex((f) => f.tMs >= rep.bottomMs);
        if (fi >= 0) setFrameIdx(fi);
      }
    },
    [result],
  );

  const onTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = VIDEO_TABS.findIndex((t) => t.id === activeTab);
    if (currentIndex < 0) return;
    let next = currentIndex;
    if (e.key === 'ArrowRight') next = (currentIndex + 1) % VIDEO_TABS.length;
    else if (e.key === 'ArrowLeft') next = (currentIndex - 1 + VIDEO_TABS.length) % VIDEO_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = VIDEO_TABS.length - 1;
    else return;
    e.preventDefault();
    setActiveTab(VIDEO_TABS[next].id);
    const el = tabRefs.current[next];
    if (el) el.focus();
  };

  const panelProps = (id: InspectorTab) =>
    ({
      role: 'tabpanel' as const,
      id: `${baseId}-panel-${id}`,
      'aria-labelledby': `${baseId}-tab-${id}`,
      hidden: activeTab !== id,
      tabIndex: 0,
      className: 'bv-panel',
      'data-testid': `biomech-video-tabpanel-${id}`,
    }) as const;

  const cursorPct = frameCount > 1 ? (safeIdx / (frameCount - 1)) * 100 : 0;
  const lastLiveRep = liveReps.length ? liveReps[liveReps.length - 1] : null;
  // Описательные метрики полного тела: только при наличии результата анализа (иначе null → карточка скрыта).
  const fullBodySummary = result?.fullBodyMetrics ?? null;

  return (
    <section
      className="bv-studio"
      data-testid="biomech-video-panel"
      aria-label={L('Моё видео · Биомеханический видеоразбор (скрининг, не диагноз)')}
    >
      {/* ── Шапка: хлебные крошки, заголовок упражнения, чипы, тулбар ── */}
      <header className="bv-head">
        <div className="bv-head-main">
          <div className="bv-crumbs">
            <span className="bv-crumb-icon" aria-hidden="true">
              ▶
            </span>
            <span className="bv-crumb">{L('МОЁ ВИДЕО')}</span>
            <span className="bv-crumb-sep" aria-hidden="true">
              /
            </span>
            <span className="bv-crumb bv-crumb--alt">{L('БИОМЕХАНИЧЕСКИЙ РАЗБОР')}</span>
          </div>
          <h2 className="bv-title">{exerciseDisplayName(locale, exercise)}</h2>
          <div className="bv-chips" aria-label={L('Параметры CV-анализа')}>
            <span className="bv-chip bv-chip--cyan">On-device CV</span>
            <span className="bv-chip">MediaPipe Pose</span>
            <span className="bv-chip">{L('33 точки')}</span>
            <span className="bv-chip">PTS/VFR</span>
            <span className="bv-chip bv-chip--green">Offline</span>
            {worldFrameCount > 0 && (
              <span className="bv-chip bv-chip--amber">
                3D world_landmarks {worldFrameCount}/{rawFrames.length}
              </span>
            )}
          </div>
        </div>

        <div className="bv-toolbar" role="group" aria-label={L('Источник видео и демо-треки')}>
          <div className="bv-tool-row">
            <label className="bv-btn bv-file-btn">
              {L('📹 Выбрать MP4/MOV')}
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/*"
                data-testid="biomech-video-file"
                className="bv-file-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (videoUrl) URL.revokeObjectURL(videoUrl);
                  setVideoUrl(URL.createObjectURL(f));
                  setFileName(f.name);
                  setResult(null);
                  setOrigin('file');
                  setRawFrames([]);
                  setPlaying(false);
                  setStatusMsg(
                    L(
                      `Загружено: ${f.name}. Нажмите «Анализировать видео» (офлайн, на устройстве).`,
                      `Loaded: ${f.name}. Press “Analyze video” (offline, on-device).`,
                    ),
                  );
                  try {
                    // Сброс input.value: повторный выбор того же файла снова триггерит change.
                    e.target.value = '';
                  } catch {
                    /* сброс input.value не критичен */
                  }
                }}
              />
            </label>
            <button
              type="button"
              className="bv-btn bv-btn--amber"
              disabled={!videoUrl || busy}
              onClick={runFileAnalysis}
              data-testid="biomech-video-analyze"
            >
              {L('▶ Анализировать видео')}
            </button>
          </div>
          <div className="bv-tool-row">
            <span className="bv-tool-label">{L('Демо')}</span>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: эталонный присед')}
              onClick={() => runDemo('ideal')}
              data-testid="biomech-video-demo-ideal"
            >
              {L('Эталон')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: Butt Wink')}
              onClick={() => runDemo('butt_wink')}
              data-testid="biomech-video-demo-wink"
            >
              Butt Wink
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: фронтальный вальгус')}
              onClick={() => runDemo('frontal')}
              data-testid="biomech-video-demo-frontal"
            >
              {L('Вальгус')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: жим лёжа с паузой')}
              onClick={() => runDemo('bench_pause')}
              data-testid="biomech-video-demo-bench"
            >
              {L('Жим · пауза')}
            </button>
          </div>
          <div className="bv-tool-row">
            <label className="bv-inline-field">
              <span className="bv-field-label">{L('Вес, кг')}</span>
              <input
                type="number"
                className="bv-number"
                value={loadKg}
                min={0}
                max={500}
                onChange={(e) => setLoadKg(Math.max(0, Number(e.target.value) || 0))}
                aria-label={L('Рабочий вес кг')}
              />
            </label>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Сменить упражнение')}
              onClick={() =>
                onExerciseChange(
                  visibleExercises[
                    (visibleExercises.findIndex((e) => e.slug === exercise.slug) + 1) % visibleExercises.length
                  ]?.slug ?? exercise.slug,
                )
              }
            >
              {L('⟳ Следующее упражнение')}
            </button>
          </div>
        </div>
      </header>

      <div className="bv-statusbar">
        <div className="bv-status" data-testid="biomech-video-status" role="status" aria-live="polite">
          {statusMsg || L('Готово к разбору: выберите MP4/MOV или запустите демо-трек (on-device, офлайн).')}
        </div>
      </div>

      {/* ── Рабочая сетка: сцена + инспектор ── */}
      <div className="bv-workspace">
        <BiomechanicsVideoStage
          videoUrl={videoUrl}
          fileName={fileName}
          videoRef={videoRef}
          result={result}
          rawFrames={rawFrames}
          frameIdx={safeIdx}
          frame={frame}
          activeDefects={activeDefects}
          validity={validityStats}
          synthetic={isSynthetic}
          busy={busy}
          progress={progress}
          nudgeX={nudgeX}
          nudgeY={nudgeY}
          onRunDemo={runDemo}
          whatIf={
            result && rawFrames.length > 0
              ? {
                  active: whatIfActive,
                  editedPose: whatIfResult?.editedPose ?? null,
                  ghostPose: whatIfResult?.factPose ?? null,
                  onJointDrag: handleWhatIfJointDrag,
                }
              : undefined
          }
          repPhase={repAtFrame?.phase ?? null}
          repScore={repAtFrame ? repAtFrame.rep.score : null}
          repIndex={repAtFrame ? repAtFrame.rep.repIndex + 1 : null}
          repCount={repAnalysis ? repAnalysis.reps.length : null}
          speedMps={frame && Number.isFinite(frame.barVyMps) ? Math.abs(frame.barVyMps) : null}
        />

        <aside className="bv-inspector" aria-label={L('Инспектор видеоразбора')}>
          <div className="bv-insp-head">
            <div>
              <div className="bv-kicker">{L('Инспектор разбора')}</div>
              <div className="bv-insp-title">
                {result && frame
                  ? L(
                      `${result.planeView} · дефектов: ${result.defects.length} · повторов: ${result.vbt.reps.length}`,
                      `${result.planeView} · defects: ${result.defects.length} · reps: ${result.vbt.reps.length}`,
                    )
                  : L('Ожидание анализа')}
              </div>
            </div>
            {result && (
              <div className={`bv-insp-score ${scoreClass(result.score.total)}`} data-testid="biomech-video-insp-score">
                <span>{Math.round(result.score.total)}</span>
                <em>{result.score.grade}</em>
              </div>
            )}
          </div>

          <div className="bv-tabs" role="tablist" aria-label={L('Разделы видеоразбора')} onKeyDown={onTabKeyDown}>
            {tabs.map((t, i) => {
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`${baseId}-tab-${t.id}`}
                  aria-selected={isActive}
                  aria-controls={`${baseId}-panel-${t.id}`}
                  tabIndex={isActive ? 0 : -1}
                  data-testid={`biomech-video-tab-${t.id}`}
                  className={isActive ? 'bv-tab bv-tab--active' : 'bv-tab'}
                  onClick={() => setActiveTab(t.id)}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="bv-panels">
            {/* ── Оценка ── */}
            <div {...panelProps('score')}>
              {result && frame ? (
                <div data-testid="biomech-video-result" className="bv-panel-inner">
                  <div className="bv-verdict-head">
                    <div className="bv-verdict-main">
                      <div className="bv-kicker">{L('Вердикт тренера')}</div>
                      <div className="bv-verdict-line bv-verdict-line--plus">
                        ✓ {translateCoachVerdict(result.verdict, locale).plus}
                      </div>
                      <div className="bv-verdict-line bv-verdict-line--loss">
                        ! {translateCoachVerdict(result.verdict, locale).loss}
                      </div>
                      <div className="bv-verdict-line bv-verdict-line--cue">
                        → {translateCoachVerdict(result.verdict, locale).cue}
                      </div>
                    </div>
                    <div className="bv-score-xl" data-testid="biomech-video-score">
                      <div className={`bv-score-xl-num ${scoreClass(result.score.total)}`}>
                        {Math.round(result.score.total)}
                      </div>
                      <div className="bv-score-xl-sub">
                        {L('оценка', 'score')} · {result.score.grade}
                      </div>
                    </div>
                  </div>

                  <div className="bv-components">
                    {Object.entries(result.score.components).map(([k, v]) => (
                      <ScoreBar key={k} label={COMP_LABEL[k] ? L(COMP_LABEL[k]) : k} value={v} />
                    ))}
                  </div>

                  <div className="bv-meta-grid">
                    <div className="bv-meta">
                      <span>{L('Ракурс')}</span>
                      <b>
                        {result.planeView} · {L('азимут')} {result.cameraAzimuthDeg}°
                      </b>
                    </div>
                    <div className="bv-meta">
                      <span>{L('Калибровка')}</span>
                      <b>{videoCalibrationNoteEn(locale, result.calibration.note)}</b>
                    </div>
                    <div className="bv-meta">
                      <span>PTS/VFR</span>
                      <b>
                        {result.meanFps} fps · median dt {result.medianFrameDtMs} {L('мс')}
                      </b>
                    </div>
                    <div className="bv-meta">
                      <span>{L('Окклюзия')}</span>
                      <b>
                        {result.occlusion.occludedFrames}/{result.occlusion.totalFrames} {L('кадров')}
                      </b>
                    </div>
                    <div className="bv-meta">
                      <span>Subject Lock</span>
                      <b>
                        {result.subjectLock.mode === 'roi'
                          ? result.subjectLock.locked
                            ? L('активен')
                            : L('потерян')
                          : L('один атлет')}
                      </b>
                    </div>
                    <div className="bv-meta">
                      <span>L/R · CoP</span>
                      <b>
                        {L('асимметрия')} {result.bilateral.maxAsymmetryPct}% · {L('«носок»')}{' '}
                        {result.cop.toeDiveWarning ? L('риск') : L('норма')}
                      </b>
                    </div>
                  </div>

                  {fullBodySummary && <FullBodyMetricsCard summary={fullBodySummary} />}

                  {result.warnings.length > 0 && (
                    <div className="bv-warn-list">
                      {result.warnings.map((w, i) => (
                        <div key={i} className="bv-warn">
                          ⚠ {translateCvWarning(locale, w)}
                        </div>
                      ))}
                    </div>
                  )}

                  {result.safeZone && (
                    <div
                      data-testid="biomech-video-safezone"
                      className={`bv-safezone ${result.safeZone.passed ? 'bv-safezone--ok' : 'bv-safezone--warn'}`}
                    >
                      <div>{translateSafeZone(result.safeZone, locale).message}</div>
                      {translateSafeZone(result.safeZone, locale)
                        .flags.slice(0, 3)
                        .map((fl, i) => (
                          <div key={`sf${i}`}>⚠ {fl.message}</div>
                        ))}
                      {translateSafeZone(result.safeZone, locale)
                        .advice.slice(0, 2)
                        .map((a, i) => (
                          <div key={`sa${i}`}>→ {a}</div>
                        ))}
                    </div>
                  )}

                  <div className="bv-brief">
                    <div className="bv-brief-title">{L('VBT кратко')}</div>
                    <div className="bv-brief-grid">
                      <Metric label="MCV" value={`${result.vbt.meanConcentricVelocityMps} ${L('м/с')}`} />
                      <Metric label="Velocity Loss" value={`${result.vbt.velocityLossPct}%`} />
                      <Metric label="RIR" value={String(result.vbt.rirEstimate)} />
                      <Metric label={L('1ПМ дня')} value={`${result.vbt.estimated1RMKg} ${L('кг')}`} />
                    </div>
                  </div>

                  {repAnalysis && (
                    <RepAnalysisCard analysis={repAnalysis} selectedRep={selectedRep} onSelectRep={selectRepAt} />
                  )}
                </div>
              ) : (
                <div className="bv-empty">
                  {L(
                    'Результат появится после анализа: выберите MP4/MOV и нажмите «Анализировать видео» или запустите демо-трек в шапке / на сцене.',
                    'The result will appear after analysis: choose an MP4/MOV and press “Analyze video”, or run a demo track in the header / on the stage.',
                  )}
                </div>
              )}
            </div>

            {/* ── Дефекты ── */}
            <div {...panelProps('defects')}>
              {result ? (
                result.defects.length === 0 ? (
                  <div className="bv-empty" data-testid="biomech-video-defects-empty">
                    {L(
                      'Явных дефектов не найдено — по текущим скрининговым эвристикам срабатываний нет.',
                      'No explicit defects found — current screening heuristics produced no triggers.',
                    )}
                  </div>
                ) : (
                  <div className="bv-defect-list">
                    {result.defects.map((d, i) => (
                      <button
                        key={`${d.code}-${i}`}
                        type="button"
                        data-testid={`biomech-defect-${d.code}`}
                        className={`bv-defect ${d.severity === 'danger' ? 'bv-defect--danger' : 'bv-defect--warning'}`}
                        onClick={() => jumpToDefect(d)}
                      >
                        <span className="bv-defect-top">
                          <span className="bv-defect-code">{d.code}</span>
                          <span className="bv-defect-sev">{d.severity === 'danger' ? 'danger' : 'warning'}</span>
                        </span>
                        <span className="bv-defect-msg">{translateDefectMessage(d.message, locale)}</span>
                        <span className="bv-defect-cue">→ {translateDefectCue(d.cue, locale)}</span>
                        <span className="bv-defect-meta">
                          {d.phasePct != null
                            ? L(`фаза ${Math.round(d.phasePct)}%`, `phase ${Math.round(d.phasePct)}%`)
                            : L('фаза —', 'phase —')}
                          {d.timestampMs != null
                            ? ` · +${Math.round(d.timestampMs)} ${L('мс от начала разбора', 'ms from analysis start')}`
                            : ''}
                          {d.segment ? ` · ${L('слой', 'layer')} ${d.segment}` : ''} · {L('значение', 'value')}{' '}
                          {d.value} {L('при пороге', 'at threshold')} {d.threshold}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <div className="bv-empty">
                  {L(
                    'Дефекты появятся после анализа видео или демо-трека.',
                    'Defects will appear after video or demo-track analysis.',
                  )}
                </div>
              )}
            </div>

            {/* ── Метрики ── */}
            <div {...panelProps('metrics')}>
              {result && frame ? (
                <div className="bv-panel-inner">
                  <div className="bv-card">
                    <div className="bv-card-title">{L('VBT и темп')}</div>
                    <div className="bv-metrics-grid">
                      <Metric label="MCV" value={`${result.vbt.meanConcentricVelocityMps} ${L('м/с')}`} />
                      <Metric label="PCV" value={`${result.vbt.peakConcentricVelocityMps} ${L('м/с')}`} />
                      <Metric label="Velocity Loss" value={`${result.vbt.velocityLossPct}%`} />
                      <Metric label="RIR" value={String(result.vbt.rirEstimate)} />
                      <Metric label={L('1ПМ дня')} value={`${result.vbt.estimated1RMKg} ${L('кг')}`} />
                      <Metric label={L('Повторы')} value={String(result.vbt.reps.length)} />
                      <Metric label={L('Темп')} value={result.vbt.tempoLabel} />
                      <Metric label={L('Дрейф макс')} value={`${result.vbt.barDriftMaxCm} ${L('см')}`} />
                      <Metric label={L('Мощность пик')} value={`${result.vbt.peakPowerW} ${L('Вт')}`} />
                    </div>
                    {attemptsPreview && (
                      <div className="bv-note" data-testid="biomech-attempts-preview">
                        {L('План соревновательных попыток', 'Competition attempt plan')} ({L('1ПМ дня')} ≈{' '}
                        {attemptsPreview.oneRmDayKg} {L('кг')}, 90/96/101%):{' '}
                        <b>
                          {attemptsPreview.attemptsKg.join(' / ')} {L('кг')}
                        </b>{' '}
                        · {L('профиль', 'profile')}{' '}
                        {discipline === 'POWERLIFTING' ? L('ПЛ') : discipline === 'WEIGHTLIFTING' ? L('ТА') : L('ББ')}
                      </div>
                    )}
                    <button
                      type="button"
                      className="bv-btn bv-btn--ghost bv-mt"
                      onClick={selectNextRep}
                      data-testid="biomech-next-rep"
                    >
                      {L('Следующий повтор')} ({selectedRep + 1}/{result.vbt.reps.length || 1})
                    </button>
                  </div>

                  <div className="bv-card">
                    <div className="bv-card-title">
                      {L('Кадр')} {safeIdx + 1}/{result.frames.length} · PTS {frame.tMs} {L('мс')}
                    </div>
                    <div className="bv-metrics-grid">
                      <Metric label={L('Колено')} value={degText(frame.angles.KNEE)} />
                      <Metric label={L('ТБС')} value={degText(frame.angles.HIP)} />
                      <Metric label={L('Голеностоп')} value={degText(frame.angles.ANKLE)} />
                      <Metric label={L('L4–L5 момент')} value={`${fmtNum(frame.dynamics.l4l5.momentNm)} ${L('Н·м')}`} />
                      <Metric label={L('L4–L5 сдвиг')} value={`${fmtNum(frame.dynamics.l4l5.shearN)} ${L('Н')}`} />
                      <Metric label="PFJ" value={`${fmtNum(frame.dynamics.knee.pfjN)} ${L('Н')}`} />
                      <Metric
                        label={L('Гриф')}
                        value={`${frame.barXCm.toFixed(1)} / ${frame.barYCm.toFixed(1)} ${L('см')}`}
                      />
                      <Metric label={L('Скорость')} value={`${frame.barVyMps.toFixed(2)} ${L('м/с')}`} />
                      <Metric
                        label={L('Вальгус / пятка')}
                        value={`${frame.kneeValgusDeg}° / ${frame.heelLiftCm} ${L('см')}`}
                      />
                    </div>
                    <div className="bv-sub">{L('Активация пучков (кадр):')}</div>
                    <div className="bv-act-list">
                      {topBundles.map(([id, a]) => {
                        const def = getBundleDef(id);
                        const bundleName = locale === 'en' ? def?.nameLatin || def?.nameRu || id : (def?.nameRu ?? id);
                        return (
                          <div key={id} className="bv-act-row">
                            <span className="bv-act-name">{bundleName}</span>
                            <div className="bv-bar">
                              <span
                                className="bv-bar-fill"
                                style={{ width: `${Math.round(a * 100)}%`, background: activationColor(a) }}
                              />
                            </div>
                            <span className="bv-act-pct">{Math.round(a * 100)}%</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bv-card">
                    <div className="bv-card-title">{L('CoP, асимметрия и распределение нагрузки')}</div>
                    <div className="bv-kv">
                      <div>
                        <dt>{L('CoP вдоль стопы')}</dt>
                        <dd>
                          {result.cop.alongFootPct.toFixed(0)}% · {L('пятка')} {result.cop.heelLoadPct.toFixed(0)}% /{' '}
                          {L('носок')} {result.cop.toeLoadPct.toFixed(0)}%
                        </dd>
                      </div>
                      <div>
                        <dt>{L('Клевок на носки')}</dt>
                        <dd>{result.cop.toeDiveWarning ? L('риск (скрининг)') : L('норма')}</dd>
                      </div>
                      <div>
                        <dt>{L('L/R асимметрия')}</dt>
                        <dd>
                          {L('макс')} {result.bilateral.maxAsymmetryPct}% · {L('средняя')}{' '}
                          {result.bilateral.meanAsymmetryPct}%
                        </dd>
                      </div>
                      <div>
                        <dt>{L('Сдвиг таза / наклон грифа')}</dt>
                        <dd>
                          {result.bilateral.lateralShiftMaxCm} {L('см')} / {result.bilateral.barTiltMaxDeg}°
                        </dd>
                      </div>
                      <div>
                        <dt>{L('Распределение нагрузки')}</dt>
                        <dd>
                          L {result.bilateral.loadSplit.leftPct}% · R {result.bilateral.loadSplit.rightPct}%
                        </dd>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="bv-btn bv-btn--ghost"
                    onClick={() => exportReport('csv')}
                    data-testid="biomech-metrics-export-csv"
                  >
                    {L('⬇ CSV-телеметрия (кадры)')}
                  </button>
                </div>
              ) : (
                <div className="bv-empty">
                  {L(
                    'Метрики VBT, углы, моменты и CoP появятся после анализа.',
                    'VBT metrics, angles, moments and CoP will appear after analysis.',
                  )}
                </div>
              )}
            </div>

            {/* ── 3D Split-Screen ── */}
            <div {...panelProps('scene3d')}>
              {result && frame ? (
                <div className="bv-panel-inner">
                  <div className="bv-card">
                    <div className="bv-card-title">{L('Split-Screen · 3D модель синхронно с фазой кадра')}</div>
                    <div className="bv-3d-box">
                      {simFrame && !liveActive && active && activeTab === 'scene3d' ? (
                        <Biomechanics3DView
                          simulation={simFrame}
                          equipment={{ barPosition: 'HIGH_BAR' }}
                          renderMode="COMBINED_3D_FORCES"
                          layerDepth={2}
                          showForces
                          showTrajectory={false}
                          showGhost={false}
                          cameraPreset={result.planeView === 'FRONTAL' ? 'FRONTAL' : 'SAGITTAL_LEFT'}
                          retarget={frame.retarget ?? null}
                          active={active && !liveActive && activeTab === 'scene3d'}
                          height={320}
                        />
                      ) : liveActive ? (
                        <div className="bv-note bv-note--amber">
                          {L(
                            'Live Power Guard: 3D-сцена приостановлена на время живой съёмки (активен лёгкий 2D-HUD).',
                            'Live Power Guard: the 3D scene is paused during the live capture (light 2D HUD active).',
                          )}
                        </div>
                      ) : (
                        <div className="bv-empty" data-testid="biomech-video-3d-note">
                          {L(
                            '3D-сцена недоступна для этого кадра: симуляция не построена или вкладка скрыта. Числовые метрики и сцена разбора остаются доступны.',
                            '3D scene is unavailable for this frame: the simulation was not built or the tab is hidden. Numeric metrics and the analysis scene remain available.',
                          )}
                        </div>
                      )}
                      <div className="bv-note">
                        {L('Фаза кадра')} {frame.phasePct.toFixed(0)}% ·{' '}
                        {frame.retarget
                          ? L(
                              'поза 3D-модели построена кватернионным ретаргетингом world_landmarks (ROM Clamping + SLERP, 17 костей)',
                              '3D model pose built by quaternion retargeting of world_landmarks (ROM Clamping + SLERP, 17 bones)',
                            )
                          : L(
                              'поза 3D-модели синхронизирована по фазе кадра (world_landmarks не переданы)',
                              '3D model pose synced by frame phase (world_landmarks not provided)',
                            )}
                        {L(
                          '; вращение 360°, зум и тап по пучкам доступны.',
                          '; 360° rotation, zoom and bundle tap are available.',
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bv-empty">
                  {L(
                    '3D Split-Screen с ретаргетингом world_landmarks появится после анализа.',
                    '3D Split-Screen with world_landmarks retargeting will appear after analysis.',
                  )}
                </div>
              )}
            </div>

            {/* ── Правка техники (What-If): факт → правка ── */}
            <div {...panelProps('whatif')}>
              {result && whatIfResult ? (
                <BiomechanicsVideoWhatIfPanel
                  result={whatIfResult}
                  edits={whatIfEdits}
                  scope={whatIfScope}
                  onScope={changeWhatIfScope}
                  onChange={commitWhatIfEdits}
                  onUndo={undoWhatIf}
                  onRedo={redoWhatIf}
                  onReset={resetWhatIf}
                  canUndo={whatIfPast.length > 0}
                  canRedo={whatIfFuture.length > 0}
                  onPreset={applyWhatIfPresetById}
                  onNudge={nudgeWhatIf}
                  onExportJson={exportWhatIfJson}
                  onSaveCue={saveWhatIfCue}
                  cueStatus={whatIfCueStatus}
                  showAllMuscles={whatIfShowAll}
                  onToggleAll={() => setWhatIfShowAll((v) => !v)}
                  frameIndex={safeIdx}
                  totalFrames={frameCount}
                  exerciseName={exerciseDisplayName(locale, exercise)}
                />
              ) : (
                <div className="bv-empty" data-testid="biomech-video-whatif-empty">
                  {L(
                    'Правка техники (What-If) появится после анализа видео или демо-трека: фактические 33 точки кадра станут основой слоя «Факт → Правка», оригинальный трек не изменяется.',
                    'What-If technique editing will appear after video or demo-track analysis: the actual 33 frame points become the base of the “Fact → Edit” layer, the original track is not modified.',
                  )}
                </div>
              )}
            </div>

            {/* ── Данные: ручная правка, дневник, экспорт ── */}
            <div {...panelProps('data')}>
              {result && frame ? (
                <div className="bv-panel-inner">
                  <div className="bv-card">
                    <div className="bv-card-title">{L('Ручная микрокоррекция (Kinovea-уровень)')}</div>
                    <div className="bv-card-sub">
                      {L(
                        'Сдвиньте точку грифа на критическом кадре — моменты, Heatmap и вердикт пересчитаются.',
                        'Drag the bar point on the critical frame — moments, heatmap and verdict are recalculated.',
                      )}
                    </div>
                    <div className="bv-nudge-row">
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => setNudgeX((v) => v - 5)}
                        aria-label={L('Сдвиг грифа влево')}
                      >
                        ← 5px
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => setNudgeX((v) => v + 5)}
                        aria-label={L('Сдвиг грифа вправо')}
                      >
                        5px →
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => setNudgeY((v) => v - 5)}
                        aria-label={L('Сдвиг грифа вверх')}
                      >
                        ↑ 5px
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => setNudgeY((v) => v + 5)}
                        aria-label={L('Сдвиг грифа вниз')}
                      >
                        ↓ 5px
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--amber"
                        onClick={applyCorrection}
                        data-testid="biomech-apply-correction"
                      >
                        {L('Применить правку')} ({nudgeX >= 0 ? '+' : ''}
                        {nudgeX}, {nudgeY >= 0 ? '+' : ''}
                        {nudgeY}) px
                      </button>
                    </div>
                    <div className="bv-card-sub">
                      {L('Кадр правки')}: {safeIdx + 1}/{result.frames.length} · PTS {frame.tMs} {L('мс')}
                    </div>
                    {result.frames.some((f) => f.manualEdited) && (
                      <div className="bv-note">
                        {L(
                          `Правки применены к ${result.frames.filter((f) => f.manualEdited).length} кадр(ам) · frameTimestampsMode PTS_VFR.`,
                          `Edits applied to ${result.frames.filter((f) => f.manualEdited).length} frame(s) · frameTimestampsMode PTS_VFR.`,
                        )}
                      </div>
                    )}
                  </div>

                  <div className="bv-card">
                    <div className="bv-card-title">{L('Дневник и экспорт (локально, офлайн)')}</div>
                    <div className="bv-btn-grid">
                      <button
                        type="button"
                        className="bv-btn bv-btn--save"
                        onClick={saveToDiary}
                        data-testid="biomech-video-save"
                      >
                        {L('💾 В дневник биомеханики')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('csv')}
                        data-testid="biomech-export-csv"
                      >
                        {L('CSV телеметрия')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('json')}
                        data-testid="biomech-export-json"
                      >
                        {L('JSON телеметрия')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('svg')}
                        data-testid="biomech-export-svg"
                      >
                        {L('SVG отчёт')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('pdf')}
                        data-testid="biomech-export-pdf"
                      >
                        {L('PDF отчёт')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('png')}
                        data-testid="biomech-export-png"
                      >
                        {L('PNG инфографика')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={exportBurnInVideo}
                        disabled={burning}
                        data-testid="biomech-export-video"
                      >
                        {burning ? L('⏳ Запись burn-in…') : L('Видео burn-in (локально)')}
                      </button>
                    </div>
                    <div className="bv-card-sub">
                      {L(
                        'Экспорт формирует файлы на устройстве (Share / локальное хранилище); видео не выгружается в сеть.',
                        'Export builds files on the device (Share / local storage); video is not uploaded to the network.',
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bv-empty">
                  {L(
                    'Ручная правка, сохранение в дневник и экспорт станут доступны после анализа.',
                    'Manual editing, saving to the diary and export become available after analysis.',
                  )}
                </div>
              )}
            </div>
          </div>

          {exportMsg && (
            <div className="bv-export-msg" data-testid="biomech-video-export-msg" role="status">
              {exportMsg}
            </div>
          )}
        </aside>
      </div>

      {/* ── Таймлайн-транспорт ── */}
      <div className="bv-timeline" data-testid="biomech-video-timeline" aria-label={L('Таймлайн разбора по кадрам')}>
        <div className="bv-tl-top">
          <div>
            <div className="bv-kicker">{L('Таймлайн разбора')}</div>
            <div className="bv-tl-current" data-testid="biomech-video-frame-info">
              {result && frame ? (
                <>
                  {L('Кадр')} {safeIdx + 1} / {frameCount}
                  <span className="bv-tl-time">
                    {' '}
                    · PTS {frame.tMs} {L('мс')} · {frame.phasePct.toFixed(0)}% {L('фазы')}
                  </span>
                </>
              ) : (
                L('Кадры не загружены')
              )}
            </div>
          </div>
          {reducedMotion && (
            <span className="bv-reduced-note" data-testid="biomech-video-reduced-note">
              {L('prefers-reduced-motion: автоплей отключён, шаг по кадру')}
            </span>
          )}
        </div>

        <div className="bv-tl-controls">
          <button
            type="button"
            className="bv-btn bv-btn--play"
            onClick={() => setPlaying((p) => !p)}
            disabled={!result || frameCount <= 1}
            aria-pressed={playing}
            aria-label={playing ? L('Пауза') : L('Воспроизвести')}
            data-testid="biomech-video-play"
          >
            {playing ? L('⏸ Пауза') : L('▶ Воспроизвести')}
          </button>
          <div className="bv-tl-steps" role="group" aria-label={L('Шаг по кадрам')}>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              onClick={() => seekToFrame(safeIdx - 1)}
              disabled={!result || safeIdx <= 0}
              data-testid="biomech-video-prev"
              aria-label={L('Предыдущий кадр')}
            >
              −1 {L('кадр')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              onClick={() => seekToFrame(safeIdx + 1)}
              disabled={!result || safeIdx >= frameCount - 1}
              data-testid="biomech-video-next"
              aria-label={L('Следующий кадр')}
            >
              +1 {L('кадр')}
            </button>
          </div>
          <div className="bv-tl-slider-wrap">
            <input
              type="range"
              min={0}
              max={Math.max(0, frameCount - 1)}
              step={1}
              value={safeIdx}
              disabled={!result || frameCount <= 1}
              onChange={(e) => seekToFrame(Number(e.target.value))}
              className="bv-range"
              aria-label={L('Кадр телеметрии')}
              data-testid="biomech-video-timeline-slider"
            />
          </div>
        </div>

        <div className="bv-tl-track" aria-hidden="true" data-testid="biomech-timeline-markers">
          {timelineModel.reps.map((r, i) => (
            <React.Fragment key={`rep-${i}`}>
              <span
                className="bv-tl-band bv-tl-band--ecc"
                data-marker="phase-ecc"
                style={{ left: `${r.startPct}%`, width: `${Math.max(0, r.pct - r.startPct)}%` }}
              />
              <span
                className="bv-tl-band bv-tl-band--con"
                data-marker="phase-con"
                style={{ left: `${r.pct}%`, width: `${Math.max(0, r.endPct - r.pct)}%` }}
              />
              <span className="bv-tl-mark bv-tl-mark--rep" data-marker="rep" style={{ left: `${r.pct}%` }} />
            </React.Fragment>
          ))}
          {timelineModel.defects.map((d, i) => (
            <span
              key={`d-${i}`}
              className={`bv-tl-mark ${d.severity === 'danger' ? 'bv-tl-mark--danger' : 'bv-tl-mark--warning'}`}
              data-marker="defect"
              data-code={d.code}
              style={{ left: `${d.pct}%` }}
            />
          ))}
          {result && frame && frameCount > 1 && (
            <span className="bv-tl-cursor" data-testid="biomech-timeline-cursor" style={{ left: `${cursorPct}%` }} />
          )}
        </div>

        <div className="bv-tl-legend" aria-label={L('Обозначения таймлайна')}>
          <span className="bv-legend-item">
            <i className="bv-swatch bv-swatch--ecc" aria-hidden="true" />
            {L('эксцентрика')}
          </span>
          <span className="bv-legend-item">
            <i className="bv-swatch bv-swatch--con" aria-hidden="true" />
            {L('концентрика')}
          </span>
          <span className="bv-legend-item">
            <i className="bv-swatch bv-swatch--rep" aria-hidden="true" />
            {L('низ повтора')}
          </span>
          <span className="bv-legend-item">
            <i className="bv-swatch bv-swatch--defect" aria-hidden="true" />
            {L('дефект')}
          </span>
          {result && (
            <span className="bv-legend-item bv-legend-item--meta">
              {L('повторов:', 'reps:')} {result.vbt.reps.length} · {L('дефектов:', 'defects:')} {result.defects.length}
            </span>
          )}
          {result && (nudgeX !== 0 || nudgeY !== 0) && (
            <span className="bv-legend-item bv-legend-item--amber">
              {L('правка грифа', 'bar edit')}: {nudgeX >= 0 ? '+' : ''}
              {nudgeX}, {nudgeY >= 0 ? '+' : ''}
              {nudgeY} px ({L('вкладка «Данные»', '“Data” tab')})
            </span>
          )}
        </div>

        <div className="bv-tl-metrics">
          {result && frame ? (
            <>
              <Metric label={L('Колено')} value={degText(frame.angles.KNEE)} testId="biomech-frame-knee" />
              <Metric label={L('ТБС')} value={degText(frame.angles.HIP)} testId="biomech-frame-hip" />
              <Metric label={L('Голеностоп')} value={degText(frame.angles.ANKLE)} testId="biomech-frame-ankle" />
              <Metric
                label={L('L4–L5 момент')}
                value={`${fmtNum(frame.dynamics.l4l5.momentNm)} ${L('Н·м')}`}
                testId="biomech-frame-moment"
              />
              <Metric
                label={L('Скорость грифа')}
                value={`${fmtNum(frame.barVyMps, 2)} ${L('м/с')}`}
                testId="biomech-frame-velocity"
              />
              <Metric
                label={L('Вальгус / пятка')}
                value={`${fmtNum(frame.kneeValgusDeg, 1)}° / ${fmtNum(frame.heelLiftCm, 1)} ${L('см')}`}
                testId="biomech-frame-valgus"
              />
            </>
          ) : (
            <>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('Колено')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('ТБС')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('Голеностоп')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('L4–L5 момент')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('Скорость грифа')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('Вальгус / пятка')}</div>
                <div className="bv-metric-value">—</div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── Вторичные панели: Side+Front (360°) и Live VBT ── */}
      <div className="bv-secondary">
        <div className="bv-card" data-testid="biomech-dual-card">
          <div className="bv-card-head">
            <div className="bv-kicker">{L('Вторая проекция Side + Front (360°)')}</div>
            <span className="bv-chip">analyzeDualProjection</span>
          </div>
          <div className="bv-card-sub">
            {L(
              'Прикрепите второе видео (вид спереди/сзади) к тому же подходу: движок объединит дефекты, валидность метрик и итоговый балл.',
              'Attach a second video (front/back view) to the same set: the engine merges defects, metric validity and the final score.',
            )}
          </div>
          <div className="bv-row" style={{ marginTop: 8 }}>
            <label className="bv-btn bv-file-btn">
              {L('🎥 Второе видео (спереди)')}
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/*"
                data-testid="biomech-video-file-front"
                className="bv-file-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (frontUrl) URL.revokeObjectURL(frontUrl);
                  setFrontUrl(URL.createObjectURL(f));
                  setFrontFileName(f.name);
                  setFrontResult(null);
                  setDualSummary(null);
                  setDualMsg(
                    L(
                      `Второе видео: ${f.name}. Нажмите «Анализировать 2-ю проекцию».`,
                      `Second video: ${f.name}. Press “Analyze 2nd projection”.`,
                    ),
                  );
                  try {
                    // Сброс input.value: повторный выбор того же файла снова триггерит change.
                    e.target.value = '';
                  } catch {
                    /* сброс input.value не критичен */
                  }
                }}
              />
            </label>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              disabled={!frontUrl || busy || !result}
              onClick={runFrontAnalysis}
              data-testid="biomech-dual-analyze"
            >
              {L('🧭 Анализировать 2-ю проекцию')}
            </button>
            {frontUrl && (
              <video
                ref={frontVideoRef}
                src={frontUrl}
                controls
                playsInline
                muted
                className="bv-front-video"
                aria-label={L(
                  `Вторая проекция ${frontFileName || 'видео'}`,
                  `Second projection ${frontFileName || 'video'}`,
                )}
              />
            )}
          </div>
          {dualMsg && (
            <div className="bv-dual-msg" data-testid="biomech-dual-msg">
              {dualMsg}
            </div>
          )}
          {dualSummary && (
            <div className="bv-dual-summary" data-testid="biomech-dual-summary">
              <div className="bv-dual-summary-title">{videoDualSummaryEn(locale, dualSummary.summary)}</div>
              <div className="bv-dual-validity">
                {[
                  ['Butt Wink', dualSummary.validity.buttWink],
                  ['Knee Valgus', dualSummary.validity.kneeValgus],
                  [L('L4–L5 моменты'), dualSummary.validity.l4l5Moment],
                  ['Bar Loop', dualSummary.validity.barLoop],
                  [L('Асимметрия'), dualSummary.validity.bilateralAsymmetry],
                  ['combined360', dualSummary.validity.combined360],
                ].map(([label, value]) => (
                  <span key={label} className={validityClass(String(value))}>
                    {label}: {value}
                  </span>
                ))}
              </div>
              {dualSummary.defects.length > 0 && (
                <div className="bv-dual-defects">
                  {L('Объединённые дефекты:')} {dualSummary.defects.map((d) => `${d.code} (${d.severity})`).join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bv-card" data-testid="biomech-live-card">
          <div className="bv-card-head">
            <div className="bv-kicker">{L('Live VBT · камера и аудио-биофидбек')}</div>
            <span className="bv-chip">Thermal Guard · Light HUD</span>
          </div>
          <div className="bv-card-sub">
            {L(
              'Живая съёмка: Pose Landmarker 30 FPS (троттлинг 20 FPS при нагреве/просадке), 3D-сцена приостановлена (Light HUD), поверх кадра — чёткий оверлей: скелет 14 пар, углы суставов, ось и линия грифа по запястьям. Голосовые подсказки концентрической скорости и отсечка Velocity Loss. Полностью на устройстве.',
              'Live capture: Pose Landmarker at 30 FPS (throttled to 20 FPS on heat/drop), 3D scene paused (Light HUD), a crisp overlay over the frame: 14-pair skeleton, joint angles, bar axis and line by the wrists. Voice cues for concentric speed and Velocity Loss cutoff. Fully on-device.',
            )}
          </div>
          <div className="bv-row" style={{ marginTop: 8 }}>
            <button
              type="button"
              className={liveActive ? 'bv-btn bv-btn--stop' : 'bv-btn bv-btn--save'}
              onClick={liveActive ? stopLive : startLive}
              data-testid="biomech-live-toggle"
            >
              {liveActive ? L('⏹ Остановить Live') : L('🎥 Live VBT (камера)')}
            </button>
            <span className="bv-live-guard">
              {liveGuard
                ? L(
                    `Guard: ${liveGuard.inferenceFps} FPS · 3D ${liveGuard.render3dActive ? 'вкл' : 'пауза'} · ${liveGuard.reason}`,
                    `Guard: ${liveGuard.inferenceFps} FPS · 3D ${liveGuard.render3dActive ? 'on' : 'paused'} · ${videoGuardReasonEn(locale, liveGuard.reason)}`,
                  )
                : L('Guard: ожидание сессии')}
            </span>
          </div>
          {liveMsg && (
            <div className="bv-live-msg" data-testid="biomech-live-msg">
              {liveMsg}
            </div>
          )}
          <video ref={liveVideoRef} playsInline muted style={{ display: 'none' }} />
          <canvas
            ref={liveCanvasRef}
            width={960}
            height={540}
            className="bv-live-canvas"
            data-testid="biomech-live-canvas"
            role="img"
            aria-label={L('Live VBT: кадр камеры с чётким оверлеем скелета, углов и оси грифа')}
            style={{ display: liveActive ? 'block' : 'none' }}
          />
          {liveActive && (
            <div className="bv-live-hud" data-testid="biomech-live-hud" role="status" aria-live="polite">
              <div className="bv-live-hud__grid">
                <div className="bv-live-hud__cell">
                  <span className="bv-live-hud__k">{L('Скорость')}</span>
                  <b className="bv-live-hud__v" data-testid="biomech-live-speed">
                    {liveInfo.vyMps.toFixed(2)} {L('м/с')}
                  </b>
                </div>
                <div className="bv-live-hud__cell">
                  <span className="bv-live-hud__k">{L('Повтор')}</span>
                  <b className="bv-live-hud__v">{liveReps.length === 0 ? '—' : liveReps.length}</b>
                </div>
                <div className="bv-live-hud__cell">
                  <span className="bv-live-hud__k">MCV</span>
                  <b className="bv-live-hud__v">{lastLiveRep ? `${lastLiveRep.mcvMps.toFixed(2)} ${L('м/с')}` : '—'}</b>
                </div>
                <div className="bv-live-hud__cell">
                  <span className="bv-live-hud__k">ROM</span>
                  <b className="bv-live-hud__v">{lastLiveRep ? `${lastLiveRep.romCm.toFixed(0)} ${L('см')}` : '—'}</b>
                </div>
              </div>
              <div
                className={liveInfo.stop ? 'bv-live-hud__cue bv-live-hud__cue--stop' : 'bv-live-hud__cue'}
                data-testid="biomech-live-cue"
              >
                {liveInfo.cue ||
                  (liveInfo.stop
                    ? L('ОТСЕЧКА: достигнут порог Velocity Loss')
                    : L('Концентрическая скорость озвучивается в наушники'))}
              </div>
              <div className="bv-live-hud__meta">
                {liveInfo.fps} FPS · thermal {liveInfo.thermal} · latency {liveInfo.latencyMs} {L('мс')} ·{' '}
                {L('повторы:', 'reps:')}{' '}
                {liveReps.length === 0 ? '—' : liveReps.map((r) => `${r.mcvMps.toFixed(2)} ${L('м/с')}`).join(' · ')}
              </div>
            </div>
          )}
        </div>
      </div>

      <footer className="bv-footer">
        <div className="bv-footer-note" data-testid="biomech-video-disclaimer">
          {L(
            'Скрининг по позе и CV-эвристикам (вальгус, отрыв пятки, Butt Wink, CoP, асимметрия) — модельная оценка, не диагноз и не медицинская рекомендация. При боли или травме остановитесь и обратитесь к врачу. Видео и расчёт остаются на устройстве (офлайн, без выгрузки).',
            'Screening by pose and CV heuristics (valgus, heel lift, Butt Wink, CoP, asymmetry) is a model estimate, not a diagnosis and not medical advice. If you feel pain or have an injury, stop and consult a doctor. Video and computation stay on the device (offline, no upload).',
          )}
        </div>
      </footer>
    </section>
  );
};

/**
 * Компактная карточка «Полное тело · описательные измерения (без вердикта)»:
 * среднее и максимум модуля по 6 показателям (1 знак, °; «н/д» при null) + честная подпись.
 * Никаких порогов/вердиктов, WebGL/canvas не требует.
 */
const FullBodyMetricsCard: React.FC<{ summary: CvFullBodySummary }> = ({ summary }) => {
  const { locale, L } = useBiomechT();
  return (
    <div className="bv-card bv-fullbody" data-testid="biomech-cv-full-body">
      <div className="bv-card-title">{L('Полное тело · описательные измерения (без вердикта)')}</div>
      <div
        className="bv-fb-grid"
        role="table"
        aria-label={L('Среднее и максимум модуля угла по 2D-точкам MediaPipe, градусы')}
      >
        <div className="bv-fb-row bv-fb-row--head" role="row">
          <span role="columnheader">{L('Метрика')}</span>
          <span role="columnheader">{L('сред.')}</span>
          <span role="columnheader">{L('макс.')}</span>
        </div>
        {FULL_BODY_ROWS.map(({ key, label }) => {
          const mean = summary.meanAbs[key];
          const max = summary.maxAbs[key];
          return (
            <div className="bv-fb-row" role="row" key={key} data-testid={`biomech-cv-fb-${key}`}>
              <span className="bv-fb-label" role="rowheader">
                {L(label)}
              </span>
              <span className={mean == null ? 'bv-fb-val bv-fb-val--na' : 'bv-fb-val'} role="cell">
                {L(fullBodyDegText(mean))}
              </span>
              <span className={max == null ? 'bv-fb-val bv-fb-val--na' : 'bv-fb-val'} role="cell">
                {L(fullBodyDegText(max))}
              </span>
            </div>
          );
        })}
      </div>
      <div className="bv-note" data-testid="biomech-cv-full-body-note">
        {cvFullBodyNoteEn(locale, summary.noteRu)}
      </div>
    </div>
  );
};

/**
 * Карточка «Повторы: чек-лист и тайминги» (docs/2, дополнение к вердикту/дефектам/What-If/метрикам).
 * Ничего не заменяет и не скрывает: выбор повтора, балл/статус, фазы, тайминги, чек-лист правил профиля,
 * главная повторяющаяся ошибка и cue, честный дисклеймер; без профиля — тайминги + `biomech-rep-no-profile`.
 */
const RepAnalysisCard: React.FC<{
  analysis: RepSetAnalysis;
  selectedRep: number;
  onSelectRep: (index: number) => void;
}> = ({ analysis, selectedRep, onSelectRep }) => {
  const { locale, L } = useBiomechT();
  const reps = analysis.reps;
  const safeSel = reps.length ? Math.max(0, Math.min(reps.length - 1, selectedRep)) : 0;
  const rep: RepAnalysis | null = reps.length ? reps[safeSel] : null;
  const profileTitle = locale === 'en' ? analysis.titleEn : analysis.titleRu;
  const anchorLabel = locale === 'en' ? analysis.anchorPoint.labelEn : analysis.anchorPoint.labelRu;
  const noteText = locale === 'en' ? analysis.noteEn : analysis.noteRu;

  return (
    <div
      className="bv-card bv-rep-card"
      data-testid="biomech-rep-analysis"
      data-profile={analysis.profileId}
      data-reps={reps.length}
    >
      <div className="bv-card-title">{L('Повторы: чек-лист и тайминги', 'Reps: checklist and timings')}</div>
      <div className="bv-rep-identify" data-testid="biomech-rep-identify">
        {L('Профиль', 'Profile')}: <b>{profileTitle}</b> · {analysis.cameraAngle} · {L('опора', 'anchor')}:{' '}
        {anchorLabel}
      </div>

      {reps.length === 0 ? (
        <div className="bv-empty" data-testid="biomech-rep-empty">
          {L(
            'Повторы не распознаны — фазы, тайминги и чек-лист недоступны.',
            'No reps detected — phases, timings and checklist are unavailable.',
          )}
        </div>
      ) : (
        <>
          <div
            className="bv-rep-select"
            role="group"
            aria-label={L('Выбор повтора', 'Select rep')}
            data-testid="biomech-rep-select"
          >
            {reps.map((r, i) => (
              <button
                key={r.repIndex}
                type="button"
                className={i === safeSel ? 'bv-rep-select-btn bv-rep-select-btn--active' : 'bv-rep-select-btn'}
                aria-pressed={i === safeSel}
                data-testid={`biomech-rep-select-${r.repIndex}`}
                onClick={() => onSelectRep(i)}
              >
                {L(`Повтор ${r.repIndex + 1}`, `Rep ${r.repIndex + 1}`)}
                {r.score != null ? ` · ${r.score}` : ''}
              </button>
            ))}
          </div>

          {analysis.averageScore != null && (
            <div className="bv-rep-average" data-testid="biomech-rep-average">
              {L('Средний балл подхода', 'Set average score')}: <b>{analysis.averageScore}/100</b> ·{' '}
              {repScoreStatusText(analysis.overallStatus, locale)}
            </div>
          )}

          {rep && (
            <>
              <div className="bv-rep-current">
                <span className="bv-rep-current-rep">
                  {L(`Повтор ${rep.repIndex + 1}/${reps.length}`, `Rep ${rep.repIndex + 1}/${reps.length}`)}
                </span>
                <span className={`bv-rep-score bv-rep-score--${rep.status}`} data-testid="biomech-rep-score">
                  {rep.score != null ? `${rep.score}/100` : L('балл н/д', 'score n/a')}
                </span>
                <span className={`bv-rep-status bv-rep-status--${rep.status}`} data-testid="biomech-rep-status">
                  {repScoreStatusIcon(rep.status)} {repScoreStatusText(rep.status, locale)}
                </span>
              </div>

              <div className="bv-rep-phases" data-testid="biomech-rep-phases">
                {rep.phases.map((p) => (
                  <span key={p.phase} className={`bv-rep-phase bv-rep-phase--${p.phase}`}>
                    {locale === 'en' ? REP_PHASE_LABEL_EN[p.phase] : REP_PHASE_LABEL_RU[p.phase]} ·{' '}
                    {fmtRepSeconds(p.durationMs, locale)} {L('с', 's')}
                  </span>
                ))}
              </div>

              <div className="bv-rep-timings" data-testid="biomech-rep-timings">
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-pull">
                  <span>{L('Время подъёма', 'Pull time')}</span>
                  <b>
                    {fmtRepSeconds(rep.timings.pullMs, locale)} {L('с', 's')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-lowering">
                  <span>{L('Время опускания', 'Lowering time')}</span>
                  <b>
                    {fmtRepSeconds(rep.timings.loweringMs, locale)} {L('с', 's')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-peak">
                  <span>{L('Пиковая скорость', 'Peak speed')}</span>
                  <b>
                    {fmtRepSpeed(rep.timings.peakSpeedMps, locale)} {L('м/с', 'm/s')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-avg-up">
                  <span>{L('Средняя скорость подъёма', 'Avg speed up')}</span>
                  <b>
                    {fmtRepSpeed(rep.timings.avgSpeedUpMps, locale)} {L('м/с', 'm/s')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-squeeze">
                  <span>{L('Фиксация вверху', 'Squeeze at the top')}</span>
                  <b>
                    {fmtRepSeconds(rep.timings.squeezeMs, locale)} {L('с', 's')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-vs-rep1">
                  <span>{L('Пиковая скорость к повтору 1', 'Peak speed vs rep 1')}</span>
                  <b>
                    {rep.timings.peakSpeedVsRep1Pct != null ? fmtRepPct(rep.timings.peakSpeedVsRep1Pct, locale) : '—'}
                  </b>
                </div>
              </div>

              {(rep.cueRu || rep.cueEn) && (
                <div className="bv-rep-cue" data-testid="biomech-rep-cue">
                  → {locale === 'en' ? (rep.cueEn ?? rep.cueRu) : (rep.cueRu ?? rep.cueEn)}
                </div>
              )}

              {rep.checks.length === 0 ? (
                <div className="bv-rep-noprofile" data-testid="biomech-rep-no-profile">
                  {analysis.profileId === 'generic'
                    ? L(
                        'Чек-лист недоступен: для упражнения не задан профиль повторов (пороги не выдумываются).',
                        'Checklist unavailable: no rep profile is set for this exercise (thresholds are not invented).',
                      )
                    : L(
                        'Чек-лист недоступен: в профиле упражнения нет правил (пороги не выдумываются).',
                        'Checklist unavailable: the exercise profile has no rules (thresholds are not invented).',
                      )}
                </div>
              ) : (
                <div className="bv-rep-checklist" data-testid="biomech-rep-checklist">
                  {rep.checks.map((c) => (
                    <div
                      key={c.ruleId}
                      className={`bv-rep-check bv-rep-check--${c.status}`}
                      data-testid={`biomech-rep-check-${c.ruleId}`}
                    >
                      <span className="bv-rep-check-label">{locale === 'en' ? c.labelEn : c.labelRu}</span>
                      <span className="bv-rep-check-fact">
                        {locale === 'en' ? c.actualTextEn : c.actualTextRu} · {L('цель', 'target')}:{' '}
                        {locale === 'en' ? c.targetTextEn : c.targetTextRu}
                      </span>
                      <span className={`bv-rep-check-status bv-rep-check-status--${c.status}`}>
                        {repCheckStatusIcon(c.status)} {repCheckStatusText(c.status, locale)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {analysis.mainError && (
                <div className="bv-rep-main-error" data-testid="biomech-rep-main-error">
                  <b>{L('Главная повторяющаяся ошибка', 'Main recurring error')}:</b>{' '}
                  {locale === 'en' ? analysis.mainError.labelEn : analysis.mainError.labelRu} (×
                  {analysis.mainError.count}) · {locale === 'en' ? analysis.mainError.cueEn : analysis.mainError.cueRu}
                </div>
              )}
            </>
          )}

          <div className="bv-note bv-rep-note" data-testid="biomech-rep-note">
            {noteText}
          </div>
        </>
      )}
    </div>
  );
};

const ScoreBar: React.FC<{ label: string; value: number }> = ({ label, value }) => {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <div className="bv-comp">
      <div className="bv-comp-head">
        <span>{label}</span>
        <b>{Math.round(pct)}</b>
      </div>
      <div className="bv-bar">
        <span className={`bv-bar-fill ${compClass(pct)}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

const Metric: React.FC<{ label: string; value: string; testId?: string }> = ({ label, value, testId }) => (
  <div className="bv-metric" data-testid={testId}>
    <div className="bv-metric-label">{label}</div>
    <div className="bv-metric-value">{value}</div>
  </div>
);

export default BiomechanicsVideoPanel;
