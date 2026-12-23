/**
 * mediapipe-assets.ts — централизованный резолвер ассетов MediaPipe PoseLandmarker.
 *
 * Повторяет безопасный паттерн `ocr-assets.ts`:
 * - резолвит пути относительно `import.meta.env.BASE_URL` и `document.baseURI` / `location.href`
 *   (работает в Vite dev, `dist/`, Capacitor Android/iOS, Telegram Mini App и ES-воркере);
 * - в Capacitor Native доверяет локально упакованным файлам из `public/mediapipe/`;
 * - в Web/TG проверяет доступность через `GET Range: bytes=0-0` (без `HEAD`, который
 *   ломается в Capacitor/TG WebView) и отбрасывает SPA-фолбэк `text/html`;
 * - версия CDN совпадает с установленным `@mediapipe/tasks-vision@1.0.1`.
 */

import { isCapacitorNative } from '../../core/app-platform';

export const MEDIAPIPE_VERSION = '1.0.1';

export interface MediapipeAssetPaths {
  wasmPath: string;
  modelPath: string;
  source: 'local' | 'cdn';
}

const CDN_WASM_PATH = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const CDN_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

function appAssetPath(path: string): string {
  const base =
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.BASE_URL) || './';
  const normalizedBase = String(base).replace(/\/$/, '');
  const cleanPath = path.replace(/^\//, '');
  const relative = normalizedBase ? `${normalizedBase}/${cleanPath}` : cleanPath;

  const baseUri =
    (typeof globalThis !== 'undefined' &&
      (globalThis as any).document &&
      typeof (globalThis as any).document.baseURI === 'string' &&
      (globalThis as any).document.baseURI) ||
    (typeof globalThis !== 'undefined' &&
      (globalThis as any).location &&
      typeof (globalThis as any).location.href === 'string' &&
      (globalThis as any).location.href) ||
    '';

  if (!baseUri) return relative;
  try {
    return new URL(relative, baseUri).href;
  } catch {
    return relative;
  }
}

export function getMediapipeAssetPaths(prefer: 'local' | 'cdn' = 'local'): MediapipeAssetPaths {
  if (prefer === 'cdn') {
    return {
      wasmPath: CDN_WASM_PATH,
      modelPath: CDN_MODEL_PATH,
      source: 'cdn',
    };
  }
  return {
    wasmPath: appAssetPath('mediapipe/wasm'),
    modelPath: appAssetPath('mediapipe/pose_landmarker_lite.task'),
    source: 'local',
  };
}

/**
 * Проверяет, что локальный файл реально отдаётся (не 404 и не SPA index.html).
 * Не использует `HEAD`, чтобы не падать в Android/Telegram WebView.
 */
export async function probeLocalMediapipeAsset(url: string): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return false;
    return true;
  } catch {
    return false;
  }
}

let cachedResolution: Promise<MediapipeAssetPaths> | null = null;

export function resetMediapipeAssetCache(): void {
  cachedResolution = null;
}

/**
 * Выбирает оптимальные пути (локальный бандл → CDN fallback).
 * Если передан `hint`, возвращает его напрямую (удобно для передачи путей из main в worker).
 */
export async function resolveMediapipeAssets(
  hint?: Partial<MediapipeAssetPaths>,
): Promise<MediapipeAssetPaths> {
  if (hint?.wasmPath && hint?.modelPath) {
    return {
      wasmPath: hint.wasmPath,
      modelPath: hint.modelPath,
      source: hint.source ?? 'local',
    };
  }
  if (cachedResolution) return cachedResolution;

  cachedResolution = (async (): Promise<MediapipeAssetPaths> => {
    const local = getMediapipeAssetPaths('local');
    // В нативном Capacitor APK (main thread) локальные ассеты упакованы в бандл.
    if (typeof window !== 'undefined' && isCapacitorNative()) {
      return local;
    }
    const [hasWasm, hasModel] = await Promise.all([
      probeLocalMediapipeAsset(`${local.wasmPath}/vision_wasm_module_internal.js`),
      probeLocalMediapipeAsset(local.modelPath),
    ]);
    if (hasWasm && hasModel) {
      return local;
    }
    return getMediapipeAssetPaths('cdn');
  })();

  try {
    return await cachedResolution;
  } catch {
    cachedResolution = null;
    return getMediapipeAssetPaths('cdn');
  }
}
