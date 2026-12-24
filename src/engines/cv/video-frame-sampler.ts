/**
 * video-frame-sampler.ts — единый безопасный семплер кадров из HTMLVideoElement.
 *
 * Заменяет 4 дублирующих seek-цикла (pose-engine, bb-pose-capture, arm-hub-tabs1,
 * arm-video-tracker). Решает:
 * - сохранение реального aspect ratio (9:16 больше не сплющивается в 320×240);
 * - зависание на `t = 0`, когда `video.currentTime === 0`;
 * - утечку слушателей `seeked` по таймауту;
 * - чтение устаревшего кадра (`readyState < 2` или несовпавший `currentTime`);
 * - освобождение аппаратного декодера (`releaseVideoElement`).
 */

export interface SampledVideoFrame {
  index: number;
  t: number;
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

export interface SampleVideoOptions {
  /** Максимум по длинной стороне (по умолчанию 640px). */
  maxDim?: number;
  /** Целевая частота выборки, кадров/с (по умолчанию 15 для коротких клипов). */
  targetFps?: number;
  /** Жёсткий лимит кадров для защиты ОЗУ на мобильных WebView. */
  maxFrames?: number;
  /** Минимум кадров, если видео валидно. */
  minFrames?: number;
  /** Начало окна анализа, сек. */
  startTime?: number;
  /** Конец окна анализа, сек. */
  endTime?: number;
  /** Таймаут ожидания одного seek, мс. */
  seekTimeoutMs?: number;
  /** Колбэк прогресса 0..100. */
  onProgress?: (pct: number) => void;
  /** Возможность отмены (например, пользователь закрыл модалку). */
  signal?: AbortSignal;
}

/** Рассчитывает размеры канваса с сохранением естественных пропорций видео. */
export function fitVideoDimensions(
  videoWidth: number,
  videoHeight: number,
  maxDim = 640,
): { width: number; height: number } {
  const vw = Number.isFinite(videoWidth) && videoWidth > 0 ? videoWidth : 640;
  const vh = Number.isFinite(videoHeight) && videoHeight > 0 ? videoHeight : 480;
  const longest = Math.max(vw, vh);
  const scale = longest > maxDim ? maxDim / longest : 1;
  // Чётные размеры лучше перевариваются видеокодеками и WASM.
  const width = Math.max(2, Math.round((vw * scale) / 2) * 2);
  const height = Math.max(2, Math.round((vh * scale) / 2) * 2);
  return { width, height };
}

/** Ожидает `loadedmetadata` (и валидный `duration > 0`), не зависая навсегда. */
export async function waitForVideoMetadata(
  video: HTMLVideoElement,
  timeoutMs = 6000,
): Promise<boolean> {
  if (Number.isFinite(video.duration) && video.duration > 0) {
    return true;
  }
  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('loadeddata', onMeta);
      video.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onMeta = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) finish(true);
    };
    const onErr = () => finish(false);
    const timer = setTimeout(() => {
      finish(Number.isFinite(video.duration) && video.duration > 0);
    }, timeoutMs);
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('loadeddata', onMeta);
    video.addEventListener('error', onErr);
  });
}

/** Надёжный seek к времени `targetTime` (сек) с проверкой `currentTime` и очисткой слушателя. */
export async function seekVideoTo(
  video: HTMLVideoElement,
  targetTime: number,
  timeoutMs = 600,
): Promise<boolean> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetTime;
  const clamped = Math.max(0, Math.min(Math.max(0, duration - 0.005), targetTime));

  if (Math.abs((video.currentTime || 0) - clamped) < 0.01 && video.readyState >= 2) {
    return true;
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    const onSeeked = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(video.readyState >= 2 || Math.abs((video.currentTime || 0) - clamped) < 0.2);
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(false);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      // Считаем валидным только если видео реально сдвинулось к цели и кадр готов.
      resolve(video.readyState >= 2 && Math.abs((video.currentTime || 0) - clamped) < 0.25);
    }, timeoutMs);

    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    try {
      video.currentTime = clamped;
    } catch {
      if (!settled) {
        settled = true;
        cleanup();
        resolve(false);
      }
    }
  });
}

/** Вычисляет равномерную сетку таймкодов (сек) с адаптивной частотой выборки. */
export function buildSampleTimes(
  duration: number,
  opts: Pick<SampleVideoOptions, 'targetFps' | 'maxFrames' | 'minFrames' | 'startTime' | 'endTime'> = {},
): number[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const t0 = Math.max(0, Math.min(duration, opts.startTime ?? 0));
  const t1 = opts.endTime != null && opts.endTime > t0 + 0.05 ? Math.min(duration, opts.endTime) : duration;
  const span = t1 - t0;
  if (span <= 0) return [];
  const targetFps = opts.targetFps ?? (span <= 12 ? 15 : 8);
  const maxFrames = Math.min(180, Math.max(8, opts.maxFrames ?? 120));
  const minFrames = Math.min(maxFrames, Math.max(2, opts.minFrames ?? 8));
  const count = Math.min(maxFrames, Math.max(minFrames, Math.round(span * targetFps)));
  const times: number[] = [];
  for (let i = 0; i < count; i++) {
    times.push(t0 + (span * (i + 0.5)) / count);
  }
  return times;
}

/**
 * Последовательно прогоняет кадры видео через один переиспользуемый offscreen canvas
 * с сохранением пропорций и вызывает `onFrame` на каждом валидном кадре.
 */
export async function sampleVideoFrames(
  video: HTMLVideoElement,
  onFrame: (frame: SampledVideoFrame) => Promise<void> | void,
  opts: SampleVideoOptions = {},
): Promise<{ width: number; height: number; sampled: number; total: number }> {
  const ready = await waitForVideoMetadata(video);
  const duration = Number(video.duration);
  if (!ready || !Number.isFinite(duration) || duration <= 0) {
    return { width: 0, height: 0, sampled: 0, total: 0 };
  }

  const { width, height } = fitVideoDimensions(video.videoWidth, video.videoHeight, opts.maxDim ?? 640);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { width, height, sampled: 0, total: 0 };
  }

  const times = buildSampleTimes(duration, opts);
  const prevPaused = video.paused;
  const prevTime = video.currentTime;
  if (!prevPaused) {
    try { video.pause(); } catch { /* ignore */ }
  }

  let sampled = 0;
  for (let i = 0; i < times.length; i++) {
    if (opts.signal?.aborted) break;
    const t = times[i];
    // eslint-disable-next-line no-await-in-loop
    const ok = await seekVideoTo(video, t, opts.seekTimeoutMs ?? 600);
    if (!ok) {
      opts.onProgress?.(Math.round(((i + 1) / times.length) * 100));
      continue;
    }
    try {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(video, 0, 0, width, height);
      sampled++;
      // eslint-disable-next-line no-await-in-loop
      await onFrame({ index: i, t, width, height, canvas, ctx });
    } catch {
      // Отдельный битый кадр не ломает весь разбор.
    }
    opts.onProgress?.(Math.round(((i + 1) / times.length) * 100));
  }

  // Возвращаем видео к началу (или сохранённому кадру), чтобы плеер не застрял в конце.
  try {
    if (Number.isFinite(prevTime) && prevTime >= 0 && prevTime < duration) {
      video.currentTime = prevTime;
    } else {
      video.currentTime = 0;
    }
  } catch { /* ignore */ }

  return { width, height, sampled, total: times.length };
}

/** Корректно освобождает аппаратный видео-декодер в Android/iOS WebView. */
export function releaseVideoElement(video: HTMLVideoElement | null | undefined): void {
  if (!video) return;
  try { video.pause(); } catch { /* ignore */ }
  try { video.srcObject = null; } catch { /* ignore */ }
  try {
    video.removeAttribute('src');
    video.load();
  } catch { /* ignore */ }
}
