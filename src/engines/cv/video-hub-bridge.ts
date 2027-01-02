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
import type { TrackQuality } from '../biomechanics/vbt';

export type VideoHubSport = 'pl' | 'vbt' | 'wl' | 'bb' | 'sm' | 'arm' | 'armlift' | 'ortho';

/** V-02/V-04: метод скоростной оценки e1RM (LVP-регрессия / одиночная по LOAD_VELOCITY_PROFILE / нет данных). */
export type VideoHubE1rmMethod = 'LVP' | 'VELOCITY_SINGLE' | 'NONE';
/** V-04: пригодность Velocity Loss для решений (quality-gate трекинга V-01: detectionRate ≥ 0.7). */
export type VideoHubVlQuality = 'ok' | 'low' | 'unknown';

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
  /** V-02/V-04: MPV сета (средняя пропульсивная скорость до торможения), м/с. */
  mpvMps?: number | null;
  /** V-02/V-04: e1RM разбора (скоростная оценка, если формульная не передана отдельно). */
  e1rmKg?: number | null;
  /** V-02/V-04: метод e1RM (`LVP`/`VELOCITY_SINGLE`/`NONE`). */
  e1rmMethod?: VideoHubE1rmMethod;
  /** V-02: скоростная оценка 1ПМ рядом с формульной e1rmKg (не перетирает её). */
  e1rmVelocityKg?: number | null;
  /** V-02: метод скоростной оценки 1ПМ. */
  e1rmVelocityMethod?: VideoHubE1rmMethod;
  /** V-02: r² LVP-регрессии (только `LVP`), иначе null. */
  e1rmVelocityR2?: number | null;
  /** V-01/V-04: quality-gate трекинга/калибровки из `CvAnalysisResult.trackQuality`. */
  trackQuality?: TrackQuality;
  /**
   * V-04: темп первого повтора `lower-stretch-pull-squeeze` в секундах (`1.6-0.3-0.8-0.4`);
   * fallback — tempoLabel первого VBT-повтора (`экс - пауза - конц`, с). null — нет данных.
   */
  tempoLabel?: string | null;
  /** V-04: Velocity Loss по MCV (primary, первый→последний повтор), %. */
  vlByMcvPct?: number | null;
  /** V-04: Velocity Loss по пиковой скорости (отдельно от primary), %. */
  vlByPeakPct?: number | null;
  /** V-04: пригодность VL для решений по качеству трекинга. */
  vlQuality?: VideoHubVlQuality;
}

/**
 * V-02/V-04: минимальный структурный срез `CvAnalysisResult` для вывода VBT-полей хаба
 * (без импорта тяжёлого CV-пайплайна; совместим с фактическим результатом `analyzeVideoSamples`).
 */
export interface VideoHubCvAnalysisLike {
  vbt?: {
    mpvMps?: number;
    mpvFirstMps?: number;
    meanConcentricVelocityMps?: number;
    peakConcentricVelocityMps?: number;
    velocityLossPct?: number;
    estimated1RMKg?: number;
    estimateMethod?: VideoHubE1rmMethod;
    estimateR2?: number | null;
    trackQuality?: TrackQuality;
    reps?: ReadonlyArray<{
      mcvMps?: number;
      pcvMps?: number;
      mpvMps?: number;
      tempoLabel?: string;
      unanalyzed?: boolean;
    }>;
  };
  oneRmEstimateKg?: number;
  oneRmEstimateMethod?: VideoHubE1rmMethod;
  trackQuality?: TrackQuality;
  repAnalysis?: {
    reps?: ReadonlyArray<{
      tempoLabel?: string;
      phases?: ReadonlyArray<{ phase: string; durationMs: number }>;
      timings?: { avgSpeedUpMps?: number; peakSpeedMps?: number };
    }>;
    fatigueSummary?: {
      vlByMcvPct?: number;
      vlByPeakPct?: number;
      maxAvgVelocityLossPct?: number;
      maxVelocityLossPct?: number;
    };
  };
}

/** V-01/V-04: порог detectionRate для пригодности Velocity Loss (тот же quality-gate, что в cv-pipeline). */
export const VIDEO_HUB_VL_MIN_DETECTION_RATE = 0.7;

function finiteNonNeg(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function finitePositive(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

function round1p(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2p(v: number): number {
  return Math.round(v * 100) / 100;
}

/** V-04: качество VL по `trackQuality.detectionRate` (нет данных → `unknown`). */
export function vlQualityFromTrackQuality(tq: Partial<TrackQuality> | null | undefined): VideoHubVlQuality {
  if (!tq || typeof tq.detectionRate !== 'number' || !Number.isFinite(tq.detectionRate)) return 'unknown';
  return tq.detectionRate >= VIDEO_HUB_VL_MIN_DETECTION_RATE ? 'ok' : 'low';
}

function normalizeTrackQuality(tq: unknown): TrackQuality | undefined {
  if (!tq || typeof tq !== 'object') return undefined;
  const t = tq as Partial<TrackQuality>;
  if (typeof t.detectionRate !== 'number' || !Number.isFinite(t.detectionRate)) return undefined;
  return {
    detectionRate: t.detectionRate,
    occludedPct: finiteNonNeg(t.occludedPct) ?? 0,
    meanConfidence: finiteNonNeg(t.meanConfidence) ?? 0,
    spreadPct: typeof t.spreadPct === 'number' && Number.isFinite(t.spreadPct) ? t.spreadPct : null,
    sourceMix: t.sourceMix && typeof t.sourceMix === 'object' ? { ...t.sourceMix } : {},
    gapCount: finiteNonNeg(t.gapCount) ?? 0,
  };
}

function tempoFromPhases(phases: ReadonlyArray<{ phase: string; durationMs: number }>): string | null {
  if (!Array.isArray(phases) || phases.length === 0) return null;
  const sec = (phase: string): string => {
    const span = phases.find((p) => p && p.phase === phase);
    const ms = span && Number.isFinite(span.durationMs) ? Math.max(0, span.durationMs) : 0;
    return (ms / 1000).toFixed(1);
  };
  return `${sec('lower')}-${sec('stretch')}-${sec('pull')}-${sec('squeeze')}`;
}

/**
 * V-02/V-04: вывод VBT-полей хаба из CV-разбора (чистая детерминированная функция, вход не мутирует).
 * Нет данных → честные `null`/`undefined`; e1rmVelocity* заполняются всегда рядом с формульным e1rmKg.
 */
export function deriveVideoHubVbtFields(cv: VideoHubCvAnalysisLike): Partial<VideoHubSyncedResult> {
  const out: Partial<VideoHubSyncedResult> = {};
  const vbt = cv.vbt;
  const tq = normalizeTrackQuality(cv.trackQuality ?? vbt?.trackQuality);

  // MPV: сет → первый повтор → среднее по валидным повторам.
  let mpv = finiteNonNeg(vbt?.mpvMps);
  if (mpv == null) mpv = finiteNonNeg(vbt?.mpvFirstMps);
  if (mpv == null && Array.isArray(vbt?.reps) && vbt.reps.length) {
    const vals = vbt.reps
      .filter((r) => r && !r.unanalyzed && finiteNonNeg(r.mpvMps) != null)
      .map((r) => r.mpvMps as number);
    if (vals.length) mpv = vals.reduce((s, v) => s + v, 0) / vals.length;
  }
  out.mpvMps = mpv != null ? round2p(mpv) : null;

  // Скоростная e1RM: приоритет — VbtSummary (учитывает slug → LOAD_VELOCITY_PROFILE), затем oneRmEstimateKg.
  let velE1rm = finitePositive(vbt?.estimated1RMKg);
  let velMethod: VideoHubE1rmMethod = 'NONE';
  let velR2: number | null = null;
  if (velE1rm != null) {
    velMethod =
      vbt?.estimateMethod === 'LVP' || vbt?.estimateMethod === 'VELOCITY_SINGLE' ? vbt.estimateMethod : 'NONE';
    const r2 = finiteNonNeg(vbt?.estimateR2);
    velR2 = velMethod === 'LVP' && r2 != null && r2 <= 1 ? Math.round(r2 * 1000) / 1000 : null;
  } else {
    velE1rm = finitePositive(cv.oneRmEstimateKg);
    if (velE1rm != null) {
      velMethod =
        cv.oneRmEstimateMethod === 'LVP' || cv.oneRmEstimateMethod === 'VELOCITY_SINGLE'
          ? cv.oneRmEstimateMethod
          : 'NONE';
    }
  }
  out.e1rmVelocityKg = velE1rm != null ? round1p(velE1rm) : null;
  out.e1rmVelocityMethod = velMethod;
  out.e1rmVelocityR2 = velR2;
  // e1rmKg/e1rmMethod: по умолчанию — скоростная оценка; явный формульный e1rmKg вызывает перезапись при merge.
  out.e1rmKg = out.e1rmVelocityKg;
  out.e1rmMethod = velMethod;

  // Tempo: 4-фазный из repAnalysis → tempoLabel повтора → VBT tempoLabel (экс-пауза-конц).
  let tempo: string | null = null;
  const raRep = cv.repAnalysis?.reps?.[0];
  if (raRep) {
    if (typeof raRep.tempoLabel === 'string' && raRep.tempoLabel.trim()) tempo = raRep.tempoLabel.trim();
    else if (Array.isArray(raRep.phases)) tempo = tempoFromPhases(raRep.phases);
  }
  if (!tempo) {
    const vRep = Array.isArray(vbt?.reps) ? vbt.reps[0] : undefined;
    if (vRep && typeof vRep.tempoLabel === 'string' && vRep.tempoLabel.trim()) tempo = vRep.tempoLabel.trim();
  }
  out.tempoLabel = tempo;

  // Velocity Loss: primary — по MCV (VBT-канон first→last), отдельно — по пиковой скорости.
  const fs = cv.repAnalysis?.fatigueSummary;
  let vlMcv = finiteNonNeg(vbt?.velocityLossPct);
  if (vlMcv == null) {
    const raVl = finiteNonNeg(fs?.vlByMcvPct);
    if (raVl != null) vlMcv = raVl;
    else {
      const maxAvg = finiteNonNeg(fs?.maxAvgVelocityLossPct);
      if (maxAvg != null) vlMcv = maxAvg;
    }
  }
  if (vlMcv == null && Array.isArray(cv.repAnalysis?.reps) && cv.repAnalysis.reps.length >= 2) {
    const first = finiteNonNeg(cv.repAnalysis.reps[0]?.timings?.avgSpeedUpMps) ?? 0;
    const last = finiteNonNeg(cv.repAnalysis.reps[cv.repAnalysis.reps.length - 1]?.timings?.avgSpeedUpMps) ?? 0;
    if (first > 0 && last > 0) vlMcv = Math.max(0, ((first - last) / first) * 100);
  }
  out.vlByMcvPct = vlMcv != null ? round1p(vlMcv) : null;

  let vlPeak: number | null = finiteNonNeg(fs?.vlByPeakPct);
  if (vlPeak == null) vlPeak = finiteNonNeg(fs?.maxVelocityLossPct);
  if (vlPeak == null && Array.isArray(cv.repAnalysis?.reps) && cv.repAnalysis.reps.length >= 2) {
    const first = finiteNonNeg(cv.repAnalysis.reps[0]?.timings?.peakSpeedMps) ?? 0;
    const last = finiteNonNeg(cv.repAnalysis.reps[cv.repAnalysis.reps.length - 1]?.timings?.peakSpeedMps) ?? 0;
    if (first > 0 && last > 0) vlPeak = Math.max(0, ((first - last) / first) * 100);
  }
  out.vlByPeakPct = vlPeak != null ? round1p(vlPeak) : null;

  if (tq) out.trackQuality = tq;
  out.vlQuality = vlQualityFromTrackQuality(tq);
  return out;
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

/**
 * Публикует результат видео-разбора во все хабы и совместимый журнал `he_cv_reports`.
 * V-02/V-04: если передан `cvAnalysis` (полный CvAnalysisResult), из него выводятся MPV, скоростная
 * e1RM (метод/r²), VL по MCV и по пику, темп и `trackQuality`; явные поля входа имеют приоритет.
 * Формульный `e1rmKg` вызывающего не перетирается — скоростная оценка ложится в `e1rmVelocity*`.
 */
export function publishVideoHubResult(
  input: Omit<VideoHubSyncedResult, 'ts'> & { ts?: number; cvAnalysis?: VideoHubCvAnalysisLike },
): void {
  const { cvAnalysis, ts, ...rest } = input;
  const derived = cvAnalysis ? deriveVideoHubVbtFields(cvAnalysis) : {};
  const res: VideoHubSyncedResult = {
    ...derived,
    ...rest,
    ts: typeof ts === 'number' && Number.isFinite(ts) ? ts : Date.now(),
  };
  // Формульный e1rmKg без явного метода не должен получать скоростной метод от derived.
  const hasExplicitFormulaE1rm = finitePositive(rest.e1rmKg) != null && rest.e1rmMethod === undefined;
  if (hasExplicitFormulaE1rm) delete res.e1rmMethod;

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
        ...(res.mpvMps != null ? { mpvMps: res.mpvMps } : {}),
        ...(res.e1rmKg != null ? { e1rmKg: res.e1rmKg } : {}),
        ...(res.e1rmMethod ? { e1rmMethod: res.e1rmMethod } : {}),
        ...(res.e1rmVelocityKg != null ? { e1rmVelocityKg: res.e1rmVelocityKg } : {}),
        ...(res.e1rmVelocityMethod ? { e1rmVelocityMethod: res.e1rmVelocityMethod } : {}),
        ...(res.e1rmVelocityR2 != null ? { e1rmVelocityR2: res.e1rmVelocityR2 } : {}),
        ...(res.tempoLabel ? { tempoLabel: res.tempoLabel } : {}),
        ...(res.vlByMcvPct != null ? { vlByMcvPct: res.vlByMcvPct } : {}),
        ...(res.vlByPeakPct != null ? { vlByPeakPct: res.vlByPeakPct } : {}),
        ...(res.trackQuality ? { trackQuality: res.trackQuality } : {}),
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
