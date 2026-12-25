/**
 * video-capture.ts — он-девайс выборка кадров видео через MediaPipe Pose Landmarker
 * с сохранением и 2D landmarks, и 3D world_landmarks (метры) для кватернионного
 * ретаргетинга Split-Screen 3D (ТЗ 5.4). Полностью локально, без сети.
 */
import { getPoseLandmarker, nextPoseTimestampMs } from '../cv/pose-engine';
import { sampleVideoFrames, waitForVideoMetadata } from '../cv/video-frame-sampler';
import type { CvFrameInput } from './cv-pipeline';
import type { PoseLandmark } from './types';

type RawLandmark = { x?: number; y?: number; z?: number; visibility?: number; presence?: number };

export function mapRawLandmarks(raw: RawLandmark[] | null | undefined, fallbackVisibility = 0.9): PoseLandmark[] {
  const out: PoseLandmark[] = [];
  for (let i = 0; i < 33; i++) {
    const l = raw?.[i];
    if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) {
      out.push({ x: 0, y: 0, z: 0, visibility: 0, presence: 0 });
      continue;
    }
    out.push({
      x: l.x as number,
      y: l.y as number,
      z: Number.isFinite(l.z) ? (l.z as number) : 0,
      visibility: Number.isFinite(l.visibility) ? (l.visibility as number) : fallbackVisibility,
      presence: Number.isFinite(l.presence) ? (l.presence as number) : fallbackVisibility,
    });
  }
  return out;
}

export interface SampledPoseVideo {
  frames: CvFrameInput[];
  width: number;
  height: number;
  sampled: number;
  total: number;
}

/**
 * Семплирует видео (maxDim 640, ~15 FPS, до 180 кадров) и возвращает кадры
 * с landmarks + world_landmarks (3D, метры) + временем `t` видео (мс).
 * Таймстемпы MediaPipe монотонны через nextPoseTimestampMs.
 */
export async function sampleVideoWithWorldLandmarks(
  video: HTMLVideoElement,
  opts?: {
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
    targetFps?: number;
    maxFrames?: number;
    maxDim?: number;
  },
): Promise<SampledPoseVideo> {
  const ready = await waitForVideoMetadata(video);
  if (!ready) return { frames: [], width: 0, height: 0, sampled: 0, total: 0 };
  const landmarker = await getPoseLandmarker();
  if (!landmarker) return { frames: [], width: 0, height: 0, sampled: 0, total: 0 };
  const frames: CvFrameInput[] = [];
  let vw = 0;
  let vh = 0;
  const summary = await sampleVideoFrames(
    video,
    ({ t, width, height, canvas }) => {
      vw = width;
      vh = height;
      let res: any = null;
      try {
        res = landmarker.detectForVideo(canvas, nextPoseTimestampMs());
      } catch {
        res = null;
      }
      const lmks = res?.landmarks?.[0];
      if (!lmks || lmks.length < 33) return;
      const world = res?.worldLandmarks?.[0];
      const landmarks = mapRawLandmarks(lmks);
      const worldLandmarks = world && world.length >= 33 ? mapRawLandmarks(world) : undefined;
      frames.push({
        tMs: Math.round(t * 1000),
        width,
        height,
        landmarks,
        worldLandmarks,
      });
    },
    {
      maxDim: opts?.maxDim ?? 640,
      targetFps: opts?.targetFps ?? 15,
      maxFrames: opts?.maxFrames ?? 180,
      onProgress: opts?.onProgress,
      signal: opts?.signal,
    },
  );
  return { frames, width: vw, height: vh, sampled: summary.sampled, total: summary.total };
}
