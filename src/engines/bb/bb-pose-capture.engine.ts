/**
 * bb-pose-capture.engine.ts — BB-G-05: кадры видео → лендмарки BlazePose → сводка метрик.
 *
 * Использует единый `getPoseLandmarker()` + `nextPoseTimestampMs()` из `cv/pose-engine`
 * и безопасный `sampleVideoFrames()` из `cv/video-frame-sampler`:
 * - нет коллизий timestamp с другими хабами;
 * - нет искажения пропорций 9:16;
 * - нет передачи сырого HTMLVideoElement в WebView hardware texture.
 */
import { getPoseLandmarker, nextPoseTimestampMs } from '../cv/pose-engine';
import { sampleVideoFrames, waitForVideoMetadata } from '../cv/video-frame-sampler';
import {
  summarizeBbPose,
  type BbPoseLandmark,
  type BbPoseSummary,
  type BbPoseView,
} from './bb-pose-metrics.engine';

/** Детектор: элемент + метка времени (мс, монотонно растёт) → 33 лендмарка или null. */
export type BbPoseDetector = (el: HTMLVideoElement | HTMLCanvasElement, tsMs: number) => BbPoseLandmark[] | null;

/** Загружает модель. `null` — модель/ассеты недоступны (офлайн, нет WASM). */
export async function createBbPoseDetector(): Promise<BbPoseDetector | null> {
  try {
    const lm = await getPoseLandmarker();
    if (!lm) return null;
    return (el, tsMs) => {
      try {
        const res = lm.detectForVideo(el as any, nextPoseTimestampMs(tsMs));
        const p = res?.landmarks?.[0];
        return Array.isArray(p) && p.length >= 33 ? (p as BbPoseLandmark[]) : null;
      } catch {
        return null;
      }
    };
  } catch {
    return null;
  }
}

export interface BbPoseAnalyzeOptions {
  detect?: BbPoseDetector;
  frames?: BbPoseLandmark[][];
  maxFrames?: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

export interface BbPoseDetailedResult {
  status: 'ok' | 'noModel' | 'badVideo';
  summary: BbPoseSummary | null;
  frames: BbPoseLandmark[][];
  frameTimes: number[];
  videoSize: { w: number; h: number };
}

/**
 * Детальный разбор с возвратом покадровых лендмарков и таймкодов (для `<canvas>`-оверлея).
 * Разделяет `'noModel'` и `'badVideo'`, чтобы UI не вводил пользователя в заблуждение.
 */
export async function analyzeBbPoseVideoDetailed(
  video: HTMLVideoElement,
  view: BbPoseView,
  opts: BbPoseAnalyzeOptions = {},
): Promise<BbPoseDetailedResult> {
  if (opts.frames?.length) {
    opts.onProgress?.(100);
    return {
      status: 'ok',
      summary: summarizeBbPose(opts.frames, view),
      frames: opts.frames,
      frameTimes: opts.frames.map((_, i) => i * 0.2),
      videoSize: { w: video.videoWidth || 640, h: video.videoHeight || 480 },
    };
  }

  const ready = await waitForVideoMetadata(video);
  const duration = Number(video.duration);
  if (!ready || !Number.isFinite(duration) || duration <= 0) {
    return { status: 'badVideo', summary: null, frames: [], frameTimes: [], videoSize: { w: 0, h: 0 } };
  }

  const detect = opts.detect ?? (await createBbPoseDetector());
  if (!detect) {
    return { status: 'noModel', summary: null, frames: [], frameTimes: [], videoSize: { w: 0, h: 0 } };
  }

  const frames: BbPoseLandmark[][] = [];
  const frameTimes: number[] = [];
  let videoSize = { w: video.videoWidth || 640, h: video.videoHeight || 480 };

  const sampled = await sampleVideoFrames(
    video,
    ({ t, width, height, canvas }) => {
      videoSize = { w: width, h: height };
      const tsMs = nextPoseTimestampMs();
      const lm = detect(canvas, tsMs);
      frames.push(lm ?? []);
      frameTimes.push(t);
    },
    {
      maxDim: 640,
      targetFps: Math.max(3, Math.min(8, (opts.maxFrames ?? 48) / Math.max(1, duration))),
      maxFrames: opts.maxFrames ?? 48,
      minFrames: 8,
      onProgress: opts.onProgress,
      signal: opts.signal,
    },
  );

  // Fallback для jsdom/офлайн-тестов, где 2D canvas недоступен, а детектор передан явно.
  if (sampled.sampled === 0 && opts.detect) {
    const count = Math.min(opts.maxFrames ?? 32, Math.max(8, Math.round(duration * 3)));
    for (let i = 0; i < count; i++) {
      const t = (duration * (i + 0.5)) / count;
      try { video.currentTime = t; } catch { /* ignore */ }
      const tsMs = nextPoseTimestampMs();
      const lm = detect(video, tsMs);
      frames.push(lm ?? []);
      frameTimes.push(t);
      opts.onProgress?.(Math.round(((i + 1) / count) * 100));
    }
  }

  return {
    status: 'ok',
    summary: summarizeBbPose(frames.length ? frames : [[]], view),
    frames,
    frameTimes,
    videoSize,
  };
}

/** Обратно совместимая обёртка для существующих вызовов и тестов. */
export async function analyzeBbPoseVideo(
  video: HTMLVideoElement,
  view: BbPoseView,
  opts: BbPoseAnalyzeOptions = {},
): Promise<BbPoseSummary | null> {
  const res = await analyzeBbPoseVideoDetailed(video, view, opts);
  return res.summary;
}

/** Полный разбор по уже собранным кадрам (live-камера: кадры копятся в UI). */
export function analyzeBbPoseFrames(frames: BbPoseLandmark[][], view: BbPoseView): BbPoseSummary {
  return summarizeBbPose(frames, view);
}

/** Гиды съёмки — те же требования, что в VIDEO_GUIDE, но по ракурсам и с «почему». */
export const BB_POSE_VIDEO_GUIDE: Record<
  BbPoseView,
  {
    title: string;
    cam: string;
    dist: string;
    height: string;
    markers: string[];
    bad: string[];
  }
> = {
  front: {
    title: 'Присед с руками вверх — строго спереди',
    cam: 'Фронтально на уровне таза, телефон ровно (без наклона)',
    dist: '2.5–3.5 м, весь силуэт от кистей до стоп',
    height: 'Уровень таза (штатив/полка); без рук в движении',
    markers: ['Колени над 2–3 пальцем', 'Таз горизонтально', 'Плечи не перекошены', 'Палка/руки над стопой'],
    bad: ['Съёмка сбоку или сверху', 'Обрезаны стопы/кисти', 'Широкий угол вплотную'],
  },
  side: {
    title: 'Присед с руками вверх — строго сбоку',
    cam: 'Строго сбоку, перпендикулярно направлению взгляда',
    dist: '2.5–3.5 м, весь силуэт + стопа целиком',
    height: 'Уровень таза (≈0.8–0.9 м)',
    markers: ['Стопа целиком (пятка и носок) в кадре', 'Колено и таз видны', 'Кисти над головой в кадре'],
    bad: ['Поворот 3/4 — глубина завышается', 'Стопа обрезана — подъём пятки не считается', 'Тёмный зал/засветка — модель теряет точки'],
  },
};

/** Сообщения состояний — одна формулировка для карточки и тоста. */
export const BB_POSE_STATUS_RU = {
  noModel:
    'Модель позы не загрузилась (нет ассетов / офлайн). Разбор недоступен — работает ручной OHS-скрининг и гониометр.',
  badVideo: 'Не удалось прочитать видео (нет длительности). Попробуйте другой файл или переснимите.',
  noPose:
    'Поза не распознана: нужен весь силуэт от кистей до стоп, ровный свет и чистый ракурс. Переснимите по инструкции выше.',
  lowQuality: 'Мало кадров с позой — результат черновой. Переснимите 5 повторов в полный рост.',
  busy: 'Разбор видео…',
} as const;
