import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  MEDIAPIPE_VERSION,
  getMediapipeAssetPaths,
  resolveMediapipeAssets,
  resetMediapipeAssetCache,
} from '../mediapipe-assets';

describe('mediapipe-assets', () => {
  beforeEach(() => {
    resetMediapipeAssetCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses installed @mediapipe/tasks-vision version for CDN fallback', () => {
    const cdn = getMediapipeAssetPaths('cdn');
    expect(cdn.source).toBe('cdn');
    expect(cdn.wasmPath).toContain(`@${MEDIAPIPE_VERSION}/wasm`);
    expect(cdn.modelPath).toContain('pose_landmarker_lite.task');
  });

  it('resolves local paths against document.baseURI without leading-slash hardcode', () => {
    const local = getMediapipeAssetPaths('local');
    expect(local.source).toBe('local');
    expect(local.wasmPath).toContain('mediapipe/wasm');
    expect(local.modelPath).toContain('mediapipe/pose_landmarker_lite.task');
  });

  it('returns explicit hint directly (main -> worker passthrough)', async () => {
    const hint = {
      wasmPath: 'https://app.local/mediapipe/wasm',
      modelPath: 'https://app.local/mediapipe/pose_landmarker_lite.task',
      source: 'local' as const,
    };
    const res = await resolveMediapipeAssets(hint);
    expect(res).toEqual(hint);
  });

  it('falls back to CDN when local server returns SPA text/html', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
      })),
    );
    const res = await resolveMediapipeAssets();
    expect(res.source).toBe('cdn');
  });

  it('uses local assets when GET Range probe returns valid non-HTML content', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      headers: { get: () => 'application/octet-stream' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await resolveMediapipeAssets();
    expect(res.source).toBe('local');
    // Must not use HEAD (broken in Capacitor/TG WebView).
    for (const call of fetchMock.mock.calls) {
      expect((call as any[])[1]?.method).toBe('GET');
    }
  });
});
