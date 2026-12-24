/**
 * video-session-store.ts — лёгкое локальное хранилище видео-разборов для сравнения
 * (ghost-оверлей прошлой/PR-сессии) и экспорта CSV (Kinovea / Excel).
 *
 * Видеофайлы НЕ хранятся (только компактная траектория до 40 точек + метрики + оценка),
 * поэтому история мгновенно грузится и не забивает квоту localStorage на Android WebView.
 */
import type { Lift } from '../lms/weakpoint-pl';
import type { AnalyzedVideoFrame, PoseMetrics } from './pose-engine';
import type { TechnicalScorecard } from './video-fault-detector';

export const VIDEO_PRO_SESSIONS_KEY = 'he_video_pro_sessions_v1';
const MAX_SESSIONS = 30;
const MAX_TRAIL_POINTS = 40;

export interface VideoProSession {
  id: string;
  ts: number;
  lift: Lift;
  label?: string;
  weightKg?: number | null;
  note?: string;
  score: number;
  grade: TechnicalScorecard['grade'];
  vmax: number | null;
  vMean: number | null;
  xLoopCm: number | null;
  romCm: number | null;
  velocityLossPct: number | null;
  repsCount: number;
  kneeMinDeg: number | null;
  elbowAvgDeg: number | null;
  topFaults: string[];
  /** Нормализованные координаты (0..1) для ghost-наложения поверх видео. */
  trail: Array<{ x: number; y: number }>;
}

export interface SessionComparison {
  velocityDeltaPct: number | null;
  xLoopDeltaCm: number | null;
  romDeltaCm: number | null;
  scoreDelta: number;
  lines: string[];
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function downsampleTrail(frames: AnalyzedVideoFrame[], maxPts = MAX_TRAIL_POINTS): Array<{ x: number; y: number }> {
  const valid = frames.filter((f) => f.barSmooth || f.barNorm);
  if (!valid.length) return [];
  if (valid.length <= maxPts) {
    return valid.map((f) => {
      const b = (f.barSmooth || f.barNorm)!;
      return { x: Math.round(b.x * 1000) / 1000, y: Math.round(b.y * 1000) / 1000 };
    });
  }
  const step = (valid.length - 1) / (maxPts - 1);
  return Array.from({ length: maxPts }, (_, i) => {
    const b = (valid[Math.round(i * step)].barSmooth || valid[Math.round(i * step)].barNorm)!;
    return { x: Math.round(b.x * 1000) / 1000, y: Math.round(b.y * 1000) / 1000 };
  });
}

export function loadVideoSessions(lift?: Lift): VideoProSession[] {
  const st = getStorage();
  if (!st) return [];
  try {
    const raw = JSON.parse(st.getItem(VIDEO_PRO_SESSIONS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const items = raw.filter(
      (s): s is VideoProSession =>
        Boolean(s && typeof s === 'object' && typeof (s as VideoProSession).id === 'string' && typeof (s as VideoProSession).ts === 'number'),
    );
    return lift ? items.filter((s) => s.lift === lift) : items;
  } catch {
    return [];
  }
}

export function saveVideoSession(input: {
  lift: Lift;
  metrics: PoseMetrics;
  scorecard: TechnicalScorecard;
  label?: string;
  weightKg?: number | null;
  note?: string;
}): VideoProSession {
  const entry: VideoProSession = {
    id: `vs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ts: Date.now(),
    lift: input.lift,
    label: input.label,
    weightKg: input.weightKg ?? null,
    note: input.note,
    score: input.scorecard.score,
    grade: input.scorecard.grade,
    vmax: input.metrics.barVelocity ?? null,
    vMean: input.metrics.meanConcentricMs ?? null,
    xLoopCm: input.metrics.barXLoopCm ?? null,
    romCm: input.metrics.romCm ?? null,
    velocityLossPct: input.metrics.velocityLossPct ?? null,
    repsCount: input.metrics.reps?.length ?? 0,
    kneeMinDeg: input.metrics.kneeMinDeg ?? null,
    elbowAvgDeg: input.metrics.elbowAvgDeg ?? null,
    topFaults: input.scorecard.faults.slice(0, 3).map((f) => f.title),
    trail: downsampleTrail(input.metrics.frames ?? []),
  };
  const st = getStorage();
  if (st) {
    try {
      const existing = loadVideoSessions();
      const next = [entry, ...existing].slice(0, MAX_SESSIONS);
      st.setItem(VIDEO_PRO_SESSIONS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  return entry;
}

export function updateVideoSessionWeight(id: string, weightKg: number | null): void {
  const st = getStorage();
  if (!st) return;
  try {
    const items = loadVideoSessions();
    const idx = items.findIndex((s) => s.id === id);
    if (idx === -1) return;
    items[idx] = { ...items[idx], weightKg };
    st.setItem(VIDEO_PRO_SESSIONS_KEY, JSON.stringify(items));
  } catch {
    /* ignore */
  }
}

export function updateVideoSessionNote(id: string, note: string): void {
  const st = getStorage();
  if (!st) return;
  try {
    const items = loadVideoSessions();
    const idx = items.findIndex((s) => s.id === id);
    if (idx === -1) return;
    items[idx] = { ...items[idx], note };
    st.setItem(VIDEO_PRO_SESSIONS_KEY, JSON.stringify(items));
  } catch {
    /* ignore */
  }
}

export function deleteVideoSession(id: string): void {
  const st = getStorage();
  if (!st) return;
  try {
    const next = loadVideoSessions().filter((s) => s.id !== id);
    st.setItem(VIDEO_PRO_SESSIONS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export function compareVideoSessions(
  current: Pick<VideoProSession, 'vmax' | 'xLoopCm' | 'romCm' | 'score'>,
  baseline: Pick<VideoProSession, 'vmax' | 'xLoopCm' | 'romCm' | 'score'>,
): SessionComparison {
  const velocityDeltaPct =
    current.vmax != null && baseline.vmax != null && baseline.vmax > 0.05
      ? Math.round(((current.vmax - baseline.vmax) / baseline.vmax) * 100)
      : null;
  const xLoopDeltaCm =
    current.xLoopCm != null && baseline.xLoopCm != null
      ? Math.round((current.xLoopCm - baseline.xLoopCm) * 10) / 10
      : null;
  const romDeltaCm =
    current.romCm != null && baseline.romCm != null
      ? Math.round((current.romCm - baseline.romCm) * 10) / 10
      : null;
  const scoreDelta = Math.round(current.score - baseline.score);

  const sign = (n: number) => (n > 0 ? '+' : '');
  const lines: string[] = [];
  if (velocityDeltaPct != null) lines.push(`vmax ${sign(velocityDeltaPct)}${velocityDeltaPct}%`);
  if (xLoopDeltaCm != null) lines.push(`xLoop ${sign(xLoopDeltaCm)}${xLoopDeltaCm} см`);
  if (romDeltaCm != null) lines.push(`ROM ${sign(romDeltaCm)}${romDeltaCm} см`);
  lines.push(`Оценка ${sign(scoreDelta)}${scoreDelta}`);

  return { velocityDeltaPct, xLoopDeltaCm, romDeltaCm, scoreDelta, lines };
}

/** Экспорт покадровых метрик в CSV (совместим с Kinovea / Excel / Google Sheets). */
export function buildFrameSeriesCsv(
  frames: AnalyzedVideoFrame[],
  videoSize: { w: number; h: number },
  cmPerPx = 0.25,
): string {
  const header = 't_s,x_cm,y_cm,velocity_ms,phase,knee_deg,hip_deg,trunk_deg,elbow_deg,ankle_deg,accel_ms2,bar_tilt_deg,com_x,com_y';
  const rows = frames.map((f) => {
    const b = f.barSmooth ?? f.barNorm;
    const xCm = b ? (b.x * videoSize.w * cmPerPx).toFixed(2) : '';
    const yCm = b ? ((1 - b.y) * videoSize.h * cmPerPx).toFixed(2) : '';
    const v = f.velocityMs != null ? f.velocityMs.toFixed(3) : '';
    return [
      f.t.toFixed(3),
      xCm,
      yCm,
      v,
      f.phase,
      f.kneeDeg != null ? f.kneeDeg.toFixed(1) : '',
      f.hipDeg != null ? f.hipDeg.toFixed(1) : '',
      f.trunkDeg != null ? f.trunkDeg.toFixed(1) : '',
      f.elbowDeg != null ? f.elbowDeg.toFixed(1) : '',
      f.ankleDeg != null ? f.ankleDeg.toFixed(1) : '',
      f.accelMs2 != null ? f.accelMs2.toFixed(2) : '',
      f.barTiltDeg != null ? f.barTiltDeg.toFixed(1) : '',
      f.comNorm ? f.comNorm.x.toFixed(3) : '',
      f.comNorm ? f.comNorm.y.toFixed(3) : '',
    ].join(',');
  });
  return [header, ...rows].join('\n');
}
