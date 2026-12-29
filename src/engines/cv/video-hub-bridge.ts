/**
 * video-hub-bridge.ts — единая шина связи между объединённой Видео-студией в «Биомеханике»
 * (`biomechanics_lab`, секция «Моё видео»; deep-link `video_lab_hub` перенаправляет сюда)
 * и всеми диагностическими хабами (ПЛ, VBT, ТА, ББ, Стронгмен, Армрестлинг, Армлифтинг, Ортопедия).
 *
 * Контракт:
 *  - все хабы открывают ОДИН видео-инструмент через `openVideoLabHub(ctx)`;
 *  - результаты анализа публикуются через `publishVideoHubResult(res)`:
 *    1) в `he_video_hub_latest_v1` (по видам спорта + `_last`),
 *    2) в `he_cv_reports` (для обратной совместимости с VBTCalcTab / LiftMasterCard),
 *    3) через события `he-video-hub-result` и `he-intel-updated`;
 *  - прямые патчеры безопасно дописывают измеренные метрики в ключи профильных хабов.
 */
import { dispatchTrainingOpenTab } from '../../ui/screens/TrainingScreen_parts/training-open-tab';

export type VideoHubSport = 'pl' | 'vbt' | 'wl' | 'bb' | 'sm' | 'arm' | 'armlift' | 'ortho';

export interface VideoHubOpenContext {
  sport: VideoHubSport;
  lift?: string;
  view?: 'front' | 'side';
  exercise?: string;
  returnTab?: string;
  returnLabel?: string;
  title?: string;
}

export interface VideoHubSyncedResult {
  ts: number;
  sport: VideoHubSport;
  lift: string;
  measured: boolean;
  score?: number | null;
  grade?: string | null;
  barVelocity?: number | null;
  meanConcentricMs?: number | null;
  velocityLossPct?: number | null;
  repVelocities?: number[];
  romCm?: number | null;
  barXLoopCm?: number | null;
  barXDriftCm?: number | null;
  elbowAvgDeg?: number | null;
  gripRatio?: number | null;
  bridge?: boolean | null;
  kneeMinDeg?: number | null;
  maxBarTiltDeg?: number | null;
  stickingKneeDeg?: number | null;
  stickingElbowDeg?: number | null;
  stickingPhase?: string | null;
  barPoints?: Array<{ t: number; x: number; y: number }>;
  bbView?: 'front' | 'side';
  bbSummary?: unknown;
  armPoseSummary?: unknown;
  armCycles?: Array<{ vMax: number }>;
  smAngleRows?: string[];
  wristDeg?: number | null;
  notParallel?: boolean | null;
  note?: string;
}

export const VIDEO_HUB_CONTEXT_KEY = 'he_video_hub_context_v1';
export const VIDEO_HUB_LATEST_KEY = 'he_video_hub_latest_v1';
export const VIDEO_HUB_RESULT_EVENT = 'he-video-hub-result';
export const VIDEO_HUB_CONTEXT_EVENT = 'he-video-hub-context';
const LEGACY_CV_HISTORY_KEY = 'he_cv_reports';

function safeReadJson<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota/private mode */
  }
}

function safeDispatch(name: string, detail?: unknown): void {
  try {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(detail !== undefined ? new CustomEvent(name, { detail }) : new Event(name));
  } catch {
    /* ignore SSR */
  }
}

/** Сохраняет контекст запуска и открывает единый хаб `video_lab_hub`. */
export function openVideoLabHub(ctx: VideoHubOpenContext): void {
  safeWriteJson(VIDEO_HUB_CONTEXT_KEY, ctx);
  safeDispatch(VIDEO_HUB_CONTEXT_EVENT, ctx);
  dispatchTrainingOpenTab({ tab: 'video_lab_hub' });
}

/** Читает контекст без удаления. */
export function peekVideoHubContext(): VideoHubOpenContext | null {
  const ctx = safeReadJson<VideoHubOpenContext>(VIDEO_HUB_CONTEXT_KEY);
  return ctx && typeof ctx === 'object' && typeof ctx.sport === 'string' ? ctx : null;
}

/** Читает и удаляет одноразовый контекст перехода в видео-хаб. */
export function consumeVideoHubContext(): VideoHubOpenContext | null {
  const ctx = peekVideoHubContext();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(VIDEO_HUB_CONTEXT_KEY);
  } catch {
    /* ignore */
  }
  return ctx;
}

/** Публикует результат видео-разбора во все хабы и совместимый журнал `he_cv_reports`. */
export function publishVideoHubResult(input: Omit<VideoHubSyncedResult, 'ts'> & { ts?: number }): void {
  const res: VideoHubSyncedResult = {
    ...input,
    ts: typeof input.ts === 'number' && Number.isFinite(input.ts) ? input.ts : Date.now(),
  };
  const store = safeReadJson<Record<string, VideoHubSyncedResult>>(VIDEO_HUB_LATEST_KEY) || {};
  store[res.sport] = res;
  store._last = res;
  safeWriteJson(VIDEO_HUB_LATEST_KEY, store);

  if (res.measured) {
    const legacy = safeReadJson<unknown[]>(LEGACY_CV_HISTORY_KEY);
    const list = Array.isArray(legacy) ? legacy : [];
    list.unshift({
      ts: res.ts,
      lift: res.lift,
      fileName: `video-hub-${res.sport}`,
      result: {
        elbowAvgDeg: res.elbowAvgDeg ?? 0,
        gripRatio: res.gripRatio ?? 0,
        barVelocity: res.barVelocity ?? null,
        bridge: res.bridge ?? null,
        barXLoopCm: res.barXLoopCm ?? null,
        barXDriftCm: res.barXDriftCm ?? null,
        stickingKneeDeg: res.stickingKneeDeg ?? null,
        stickingElbowDeg: res.stickingElbowDeg ?? null,
        stickingPhase: res.stickingPhase ?? null,
        ...(res.barPoints && res.barPoints.length >= 2 ? { barPoints: res.barPoints } : {}),
        measured: true,
        note: res.note || `Видео-лаборатория PRO (${res.sport})`,
      },
    });
    safeWriteJson(LEGACY_CV_HISTORY_KEY, list.slice(0, 20));
  }

  safeDispatch(VIDEO_HUB_RESULT_EVENT, res);
  safeDispatch('he-intel-updated');
}

/** Читает последний синхронизированный результат по виду спорта (или общий `_last`). */
export function readLatestVideoHubResult(sport?: VideoHubSport): VideoHubSyncedResult | null {
  const store = safeReadJson<Record<string, VideoHubSyncedResult>>(VIDEO_HUB_LATEST_KEY);
  if (!store || typeof store !== 'object') return null;
  const entry = sport ? store[sport] : store._last;
  return entry && typeof entry === 'object' && typeof entry.ts === 'number' ? entry : null;
}

/** Записывает разбор OHS-позы напрямую в `he_bb_diagnostics_hub_v1`. */
export function applyVideoToBbHub(
  view: 'front' | 'side',
  summary: unknown,
  applyPatch?: Record<string, unknown>,
): void {
  const key = 'he_bb_diagnostics_hub_v1';
  const cur = safeReadJson<Record<string, any>>(key) || {};
  const poseResults = { ...(cur.poseResults || {}), [view]: summary };
  const poseApplied = {
    ...(cur.poseApplied || {}),
    [view]: Boolean(applyPatch && Object.keys(applyPatch).length > 0),
  };
  const next: Record<string, any> = {
    ...cur,
    poseView: view,
    poseResults,
    poseApplied,
    screenTouched: true,
    ...(applyPatch || {}),
  };
  safeWriteJson(key, next);
  safeDispatch('he-intel-updated');
}

/** Записывает метрики трекинга штанги напрямую в `he_wl_diagnostics_hub_v1`. */
export function applyVideoToWlHub(patch: { xLoopCm?: string; yMaxCm?: string; peakVelMs?: string }): void {
  const key = 'he_wl_diagnostics_hub_v1';
  const cur = safeReadJson<Record<string, any>>(key) || {};
  const next = {
    ...cur,
    ...(patch.xLoopCm !== undefined ? { xLoopCm: patch.xLoopCm } : {}),
    ...(patch.yMaxCm !== undefined ? { yMaxCm: patch.yMaxCm } : {}),
    ...(patch.peakVelMs !== undefined ? { peakVelMs: patch.peakVelMs } : {}),
  };
  safeWriteJson(key, next);
  safeDispatch('he-intel-updated');
}

/** Дописывает строки углов (и опционально качание) в `he_strongman_diagnostics_hub_v1`. */
export function applyVideoToStrongmanHub(rows: string[], swayCm?: number | null): void {
  const key = 'he_strongman_diagnostics_hub_v1';
  const cur = safeReadJson<Record<string, any>>(key) || {};
  const prevCsv = typeof cur.poseCsv === 'string' && cur.poseCsv.trim() ? `${cur.poseCsv.trim()}\n` : '';
  const added = rows.filter((r) => typeof r === 'string' && r.trim().length > 0).join('\n');
  const next: Record<string, any> = {
    ...cur,
    ...(added ? { poseCsv: `${prevCsv}${added}` } : {}),
    ...(swayCm != null && Number.isFinite(swayCm) ? { swayCm: String(swayCm) } : {}),
  };
  safeWriteJson(key, next);
  safeDispatch('he-intel-updated');
}

/** Записывает сводку углов армрестлинга в `he_arm_diagnostics_hub_v4`. */
export function applyVideoToArmHub(poseSummary: unknown): void {
  const key = 'he_arm_diagnostics_hub_v4';
  const cur = safeReadJson<Record<string, any>>(key) || {};
  safeWriteJson(key, { ...cur, poseSummary });
  safeDispatch('he-intel-updated');
}

/** Записывает угол запястья и параллельность снаряда в `he_armlifting_diag2_v1`. */
export function applyVideoToArmliftingHub(patch: { videoWristDeg?: string; videoParallelBad?: boolean }): void {
  const key = 'he_armlifting_diag2_v1';
  const cur = safeReadJson<Record<string, any>>(key) || {};
  const next = {
    ...cur,
    ...(patch.videoWristDeg !== undefined ? { videoWristDeg: patch.videoWristDeg } : {}),
    ...(patch.videoParallelBad !== undefined ? { videoParallelBad: patch.videoParallelBad } : {}),
  };
  safeWriteJson(key, next);
  safeDispatch('he-intel-updated');
}
