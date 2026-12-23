/**
 * pose-worker.ts — ES WebWorker для BlazePose (MediaPipe Tasks Vision).
 *
 * Исправления:
 * - использует локальные ассеты (`resolveMediapipeAssets`) с приоритетом `public/mediapipe/`;
 * - передаёт `useModule = true` во второй аргумент `FilesetResolver.forVisionTasks(wasmPath, true)`
 *   (обязательно для ES-module воркеров `worker: { format: 'es' }`);
 * - делает fallback делегата `GPU` → `CPU`;
 * - сбрасывает `initializing = null` при ошибке (разрешает повтор);
 * - гарантирует строго монотонный целый timestamp в `detectForVideo`.
 */
import { resolveMediapipeAssets, type MediapipeAssetPaths } from './mediapipe-assets';

let landmarker: any = null;
let initializing: Promise<any> | null = null;
let lastWorkerTsMs = 0;

function nextWorkerTs(raw?: number): number {
  const candidate = Number.isFinite(raw) ? Math.round(raw as number) : Math.round(performance.now());
  lastWorkerTsMs = Math.max(lastWorkerTsMs + 1, candidate);
  return lastWorkerTsMs;
}

async function ensureLandmarker(hint?: Partial<MediapipeAssetPaths>): Promise<any> {
  if (landmarker) return landmarker;
  if (initializing) return initializing;

  initializing = (async () => {
    try {
      const vision: any = await import('@mediapipe/tasks-vision');
      const { PoseLandmarker, FilesetResolver } = vision;
      const assets = await resolveMediapipeAssets(hint);
      const fileset = await FilesetResolver.forVisionTasks(assets.wasmPath, true);

      const baseOpts = {
        runningMode: 'VIDEO' as const,
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };

      try {
        landmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: assets.modelPath, delegate: 'GPU' },
          ...baseOpts,
        });
      } catch {
        landmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: assets.modelPath, delegate: 'CPU' },
          ...baseOpts,
        });
      }
      return landmarker;
    } catch (e: any) {
      initializing = null;
      throw new Error(e?.message || String(e));
    }
  })();

  return initializing;
}

self.onmessage = async (e: MessageEvent) => {
  const data = e.data as any;
  if (data?.type === 'init') {
    try {
      await ensureLandmarker({
        wasmPath: data.wasmPath,
        modelPath: data.modelPath,
        source: data.source,
      });
      (self as any).postMessage({ type: 'ready' });
    } catch (err: any) {
      (self as any).postMessage({ type: 'error', message: err?.message || String(err) });
    }
    return;
  }
  if (data?.type === 'detect') {
    const { id, imageData, timestamp } = data;
    try {
      const lm = await ensureLandmarker();
      if (!lm) throw new Error('landmarker not ready');
      const ts = nextWorkerTs(timestamp);
      const result = lm.detectForVideo(imageData, ts);
      const landmarks = result?.landmarks?.[0] ?? null;
      (self as any).postMessage({ type: 'result', id, landmarks });
    } catch (err: any) {
      (self as any).postMessage({ type: 'result', id, landmarks: null, error: err?.message || String(err) });
    }
  }
};
