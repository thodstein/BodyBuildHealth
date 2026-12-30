/**
 * BiomechanicsPosesPanel.tsx — инструмент «Позы» в «Биомеханика-лаборатории».
 *
 * Референсный dark-blueprint (как Motion Studio): остаётся тёмным в light/dark/amoled,
 * scoped CSS `.bp-*`, без внешних URL/шрифтов/картинок кроме локального демо-кадра.
 *
 * Поток: пользователь выбирает файл / демо-кадр / камеру → кадр рисуется на <canvas>
 * (4:3, blueprint-сетка) → on-device MediaPipe Pose (getPoseLandmarker из cv/pose-engine)
 * находит 33 точки → чистый движок `evaluateBodybuildingPose` считает углы, симметрию L/R,
 * критерии и вердикт → сцена показывает скелет и подписи углов, инспектор — критерии,
 * таблицу углов, подсказки. Без модели/точек — честное сообщение, без выдуманного вердикта.
 *
 * Границы: скрининговая оценка позы, не судейская оценка и не медицинская
 * диагностика/рекомендация. Ориентиры двойного бицепса спереди взяты из референсного
 * прототипа (см. BODYBUILDING_POSES_SOURCE_NOTE), для двойного бицепса сзади пороги
 * перенесены с переднего ракурса прототипа на задний (эвристика, не судейская оценка).
 * Позы-измерения (side_chest, triceps_side, lat_spread_front, lat_spread_back, abs_thigh,
 * most_muscular) и «Свободная поза» показывают измерения без вердикта: их ориентиры не
 * калиброваны. Порог симметрии ≤15° — эвристика приложения. Экспорт JSON/CSV формируется
 * локально, без сети: в APK (Capacitor) — через saveTextFileApk (Документы + системный Share),
 * на web — Blob + временная ссылка с отложенным revokeObjectURL. Детерминированно: без
 * случайных величин, времени и отладочного вывода.
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { getPoseLandmarker, nextPoseTimestampMs } from '../../../engines/cv/pose-engine';
import {
  BODYBUILDING_POSES_SOURCE_NOTE,
  POSE_DEFINITIONS,
  POSE_IDS,
  POSE_VISIBILITY_MIN,
  evaluateBodybuildingPose,
  formatPoseAngleRu,
  poseViewHintRu,
  type BodybuildingPoseId,
  type BodybuildingPoseResult,
  type PoseCriterionSeverity,
  type PoseLandmarkLike,
} from '../../../engines/biomechanics/poses';
import { isNativeApp } from '../../../core/app-platform';
import { saveTextFileApk } from '../../../core/apk-share';
import { useBiomechT, type Locale } from './BiomechanicsI18n';
import { poseEn } from './biomechanics-poses-en';
import './BiomechanicsPosesPanel.css';

export interface BiomechanicsPosesPanelProps {
  /** Скрытая секция может остановить камеру (по умолчанию true). */
  active?: boolean;
}

/** Логические размеры сцены (canvas + SVG-скелет в одном viewBox, 4:3). */
const STAGE_W = 960;
const STAGE_H = 720;

const DEMO_POSE_REL_PATH = 'biomechanics/poses/demo_double_biceps.jpg';

function assetUrl(relPath: string): string {
  const base = (import.meta.env && import.meta.env.BASE_URL) || '/';
  return `${base.replace(/\/?$/, '/')}${relPath.replace(/^\//, '')}`;
}

/** Локальный демо-кадр из public/biomechanics/poses (без внешних URL). */
export const POSES_DEMO_URL = assetUrl(DEMO_POSE_REL_PATH);

const SKELETON_SEGMENTS: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

const SKELETON_DOT_IDS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

const SEVERITY_ICON: Record<PoseCriterionSeverity, string> = {
  ok: '✅',
  warn: '⚠️',
  fail: '❌',
  info: 'ℹ️',
};

const SEVERITY_WORD_RU: Record<PoseCriterionSeverity, string> = {
  ok: 'выполнено',
  warn: 'предупреждение',
  fail: 'не выполнено',
  info: 'измерение',
};

const SEVERITY_WORD_EN: Record<PoseCriterionSeverity, string> = {
  ok: 'passed',
  warn: 'warning',
  fail: 'failed',
  info: 'measurement',
};

const POSE_EXPORT_JSON_FILENAME = 'biomech-pose-result.json';
const POSE_EXPORT_CSV_FILENAME = 'biomech-pose-result.csv';
const POSE_HISTORY_KEY = 'he_biomech_poses_history_v1';
const POSE_HISTORY_MAX = 20;

interface PoseHistoryEntry {
  id: string;
  seq: number;
  poseId: BodybuildingPoseId;
  verdict: BodybuildingPoseResult['verdict'];
  angles: BodybuildingPoseResult['angles'];
  symmetry: BodybuildingPoseResult['symmetry'];
}

function loadPoseHistory(): PoseHistoryEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(POSE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PoseHistoryEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as PoseHistoryEntry).id === 'string' &&
        typeof (item as PoseHistoryEntry).seq === 'number' &&
        typeof (item as PoseHistoryEntry).poseId === 'string',
    );
  } catch (err) {
    void err;
    return [];
  }
}

function savePoseHistory(entries: PoseHistoryEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(POSE_HISTORY_KEY, JSON.stringify(entries.slice(0, POSE_HISTORY_MAX)));
  } catch (err) {
    void err;
  }
}
const POSE_DISCLAIMER_RU = 'Скрининговая оценка позы, не судейская оценка и не медицинская диагностика/рекомендация.';
const POSE_DISCLAIMER_SUB_RU =
  'При боли или травме остановитесь и обратитесь к врачу. Фото обрабатывается локально на устройстве и не отправляется в сеть.';
const POSE_DISCLAIMER_EN = 'Screening pose assessment, not a judging score and not medical diagnosis/advice.';
const POSE_DISCLAIMER_SUB_EN =
  'If you feel pain or have an injury, stop and consult a doctor. The photo is processed locally on the device and is not sent to the network.';

interface PoseExportPayload {
  poseId: BodybuildingPoseId;
  poseLabelRu: string;
  personFound: boolean;
  visibilityOk: boolean;
  verdict: BodybuildingPoseResult['verdict'];
  headlineRu: string;
  summaryRu: string;
  angles: BodybuildingPoseResult['angles'];
  symmetry: BodybuildingPoseResult['symmetry'];
  criteria: BodybuildingPoseResult['criteria'];
  warningsRu: string[];
  tipsRu: string[];
  sourceNoteRu: string;
  disclaimerRu: string;
  disclaimerSubRu: string;
}

interface PoseExportPayloadEn {
  locale: 'en';
  poseId: BodybuildingPoseId;
  poseLabel: string;
  personFound: boolean;
  visibilityOk: boolean;
  verdict: BodybuildingPoseResult['verdict'];
  headline: string;
  summary: string;
  angles: BodybuildingPoseResult['angles'];
  symmetry: BodybuildingPoseResult['symmetry'];
  criteria: Array<{
    id: string;
    label: string;
    valueDeg: number | null;
    required: string;
    severity: PoseCriterionSeverity;
    passed: boolean;
    note: string;
  }>;
  warnings: string[];
  tips: string[];
  sourceNote: string;
  disclaimer: string;
  disclaimerSub: string;
}

function buildPoseExportPayload(result: BodybuildingPoseResult): PoseExportPayload {
  return {
    poseId: result.poseId,
    poseLabelRu: POSE_DEFINITIONS[result.poseId]?.labelRu ?? result.poseId,
    personFound: result.personFound,
    visibilityOk: result.visibilityOk,
    verdict: result.verdict,
    headlineRu: result.headlineRu,
    summaryRu: result.summaryRu,
    angles: result.angles,
    symmetry: result.symmetry,
    criteria: result.criteria,
    warningsRu: result.warningsRu,
    tipsRu: result.tipsRu,
    sourceNoteRu: BODYBUILDING_POSES_SOURCE_NOTE,
    disclaimerRu: POSE_DISCLAIMER_RU,
    disclaimerSubRu: POSE_DISCLAIMER_SUB_RU,
  };
}

/** EN-экспорт: те же измерения/порядок, что в RU, но ключи и значения на английском без кириллицы. */
function buildPoseExportPayloadEn(result: BodybuildingPoseResult): PoseExportPayloadEn {
  return {
    locale: 'en',
    poseId: result.poseId,
    poseLabel: poseEn('en', POSE_DEFINITIONS[result.poseId]?.labelRu ?? result.poseId),
    personFound: result.personFound,
    visibilityOk: result.visibilityOk,
    verdict: result.verdict,
    headline: poseEn('en', result.headlineRu),
    summary: poseEn('en', result.summaryRu),
    angles: result.angles,
    symmetry: result.symmetry,
    criteria: result.criteria.map((c) => ({
      id: c.id,
      label: poseEn('en', c.labelRu),
      valueDeg: c.valueDeg,
      required: poseEn('en', c.requiredRu),
      severity: c.severity,
      passed: c.passed,
      note: poseEn('en', c.noteRu),
    })),
    warnings: result.warningsRu.map((w) => poseEn('en', w)),
    tips: result.tipsRu.map((t) => poseEn('en', t)),
    sourceNote: poseEn('en', BODYBUILDING_POSES_SOURCE_NOTE),
    disclaimer: POSE_DISCLAIMER_EN,
    disclaimerSub: POSE_DISCLAIMER_SUB_EN,
  };
}

function buildPoseExportJson(result: BodybuildingPoseResult, locale: Locale = 'ru'): string {
  const payload = locale === 'en' ? buildPoseExportPayloadEn(result) : buildPoseExportPayload(result);
  return JSON.stringify(payload, null, 2);
}

function escapeCsvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function csvNumber(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

function buildPoseExportCsvRu(result: BodybuildingPoseResult): string {
  const payload = buildPoseExportPayload(result);
  const rows: string[][] = [
    ['раздел', 'параметр', 'значение'],
    ['поза', 'poseId', payload.poseId],
    ['поза', 'labelRu', payload.poseLabelRu],
    ['результат', 'personFound', String(payload.personFound)],
    ['результат', 'visibilityOk', String(payload.visibilityOk)],
    ['результат', 'verdict', payload.verdict],
    ['результат', 'headlineRu', payload.headlineRu],
    ['результат', 'summaryRu', payload.summaryRu],
    ['угол', 'leftElbow', csvNumber(payload.angles.leftElbow)],
    ['угол', 'rightElbow', csvNumber(payload.angles.rightElbow)],
    ['угол', 'leftShoulder', csvNumber(payload.angles.leftShoulder)],
    ['угол', 'rightShoulder', csvNumber(payload.angles.rightShoulder)],
    ['угол', 'leftKnee', csvNumber(payload.angles.leftKnee)],
    ['угол', 'rightKnee', csvNumber(payload.angles.rightKnee)],
    ['угол', 'leftHip', csvNumber(payload.angles.leftHip)],
    ['угол', 'rightHip', csvNumber(payload.angles.rightHip)],
    ['симметрия', 'elbowDelta', csvNumber(payload.symmetry.elbowDelta)],
    ['симметрия', 'shoulderDelta', csvNumber(payload.symmetry.shoulderDelta)],
    ['симметрия', 'kneeDelta', csvNumber(payload.symmetry.kneeDelta)],
    ['симметрия', 'hipDelta', csvNumber(payload.symmetry.hipDelta)],
  ];
  for (const c of payload.criteria) {
    const valueText = c.valueDeg === null ? '—' : `${csvNumber(c.valueDeg)}°`;
    rows.push([
      'критерий',
      c.id,
      `${c.labelRu} | ${valueText} | ${c.requiredRu} | ${c.severity} | ${c.passed ? 'выполнено' : 'не выполнено'} | ${c.noteRu}`,
    ]);
  }
  payload.warningsRu.forEach((w, i) => rows.push(['предупреждение', String(i + 1), w]));
  payload.tipsRu.forEach((t, i) => rows.push(['подсказка', String(i + 1), t]));
  rows.push(['источник', 'sourceNoteRu', payload.sourceNoteRu]);
  rows.push(['дисклеймер', 'disclaimerRu', payload.disclaimerRu]);
  rows.push(['дисклеймер', 'disclaimerSubRu', payload.disclaimerSubRu]);
  return `\uFEFF${rows.map((fields) => fields.map(escapeCsvField).join(',')).join('\r\n')}\r\n`;
}

function buildPoseExportCsvEn(result: BodybuildingPoseResult): string {
  const payload = buildPoseExportPayloadEn(result);
  const rows: string[][] = [
    ['section', 'parameter', 'value'],
    ['pose', 'poseId', payload.poseId],
    ['pose', 'label', payload.poseLabel],
    ['result', 'personFound', String(payload.personFound)],
    ['result', 'visibilityOk', String(payload.visibilityOk)],
    ['result', 'verdict', payload.verdict],
    ['result', 'headline', payload.headline],
    ['result', 'summary', payload.summary],
    ['angle', 'leftElbow', csvNumber(payload.angles.leftElbow)],
    ['angle', 'rightElbow', csvNumber(payload.angles.rightElbow)],
    ['angle', 'leftShoulder', csvNumber(payload.angles.leftShoulder)],
    ['angle', 'rightShoulder', csvNumber(payload.angles.rightShoulder)],
    ['angle', 'leftKnee', csvNumber(payload.angles.leftKnee)],
    ['angle', 'rightKnee', csvNumber(payload.angles.rightKnee)],
    ['angle', 'leftHip', csvNumber(payload.angles.leftHip)],
    ['angle', 'rightHip', csvNumber(payload.angles.rightHip)],
    ['symmetry', 'elbowDelta', csvNumber(payload.symmetry.elbowDelta)],
    ['symmetry', 'shoulderDelta', csvNumber(payload.symmetry.shoulderDelta)],
    ['symmetry', 'kneeDelta', csvNumber(payload.symmetry.kneeDelta)],
    ['symmetry', 'hipDelta', csvNumber(payload.symmetry.hipDelta)],
  ];
  for (const c of payload.criteria) {
    const valueText = c.valueDeg === null ? '—' : `${csvNumber(c.valueDeg)}°`;
    rows.push([
      'criterion',
      c.id,
      `${c.label} | ${valueText} | ${c.required} | ${c.severity} | ${c.passed ? 'passed' : 'failed'} | ${c.note}`,
    ]);
  }
  payload.warnings.forEach((w, i) => rows.push(['warning', String(i + 1), w]));
  payload.tips.forEach((t, i) => rows.push(['tip', String(i + 1), t]));
  rows.push(['source', 'sourceNote', payload.sourceNote]);
  rows.push(['disclaimer', 'disclaimer', payload.disclaimer]);
  rows.push(['disclaimer', 'disclaimerSub', payload.disclaimerSub]);
  return `\uFEFF${rows.map((fields) => fields.map(escapeCsvField).join(',')).join('\r\n')}\r\n`;
}

function buildPoseExportCsv(result: BodybuildingPoseResult, locale: Locale = 'ru'): string {
  return locale === 'en' ? buildPoseExportCsvEn(result) : buildPoseExportCsvRu(result);
}

type StatusTone = 'info' | 'busy' | 'error' | 'ok';

interface StatusState {
  text: string;
  tone: StatusTone;
}

/** Статус хранит обе локали: переключение RU/EN обновляет уже показанное сообщение. */
interface StatusEntry {
  tone: StatusTone;
  ru: string;
  en: string;
}

interface StageSource {
  image: HTMLImageElement | HTMLCanvasElement;
  w: number;
  h: number;
}

interface RectBox {
  ox: number;
  oy: number;
  dw: number;
  dh: number;
}

interface RawDetectResult {
  landmarks?: unknown[];
  poseLandmarks?: unknown[];
}

interface PoseDetectorLike {
  detect?: (input: HTMLCanvasElement) => RawDetectResult | Promise<RawDetectResult>;
  detectForVideo?: (input: HTMLCanvasElement, ts: number) => RawDetectResult | Promise<RawDetectResult>;
}

const INITIAL_STATUS_RU = 'Загрузите фото, демо-кадр или включите камеру — распознавание идёт локально на устройстве.';
const INITIAL_STATUS_EN =
  'Upload a photo, use the demo frame or turn on the camera — recognition runs locally on-device.';

function containRect(srcW: number, srcH: number): RectBox {
  if (!(srcW > 0) || !(srcH > 0)) return { ox: 0, oy: 0, dw: STAGE_W, dh: STAGE_H };
  const scale = Math.min(STAGE_W / srcW, STAGE_H / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  return { ox: (STAGE_W - dw) / 2, oy: (STAGE_H - dh) / 2, dw, dh };
}

function isLandmarkVisible(point: PoseLandmarkLike | undefined | null): point is PoseLandmarkLike {
  if (!point || typeof point !== 'object') return false;
  if (typeof point.x !== 'number' || typeof point.y !== 'number') return false;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  const vis = point.visibility;
  if (vis === undefined || vis === null) return true;
  return typeof vis === 'number' && Number.isFinite(vis) && vis >= POSE_VISIBILITY_MIN;
}

function mapRawLandmarks(raw: unknown[]): PoseLandmarkLike[] {
  return raw.map((item) => {
    const l = (item ?? {}) as Record<string, unknown>;
    const x = typeof l.x === 'number' ? l.x : NaN;
    const y = typeof l.y === 'number' ? l.y : NaN;
    const z = typeof l.z === 'number' ? l.z : undefined;
    const visibility = typeof l.visibility === 'number' ? l.visibility : undefined;
    return { x, y, z, visibility };
  });
}

function stopStreamTracks(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((t) => t.stop());
  } catch {
    /* остановка треков — best-effort */
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('Image is unavailable'));
      return;
    }
    const img = new Image();
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (ok) resolve(img);
      else reject(new Error('image load failed'));
    };
    timer = setTimeout(() => finish(false), 10000);
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    try {
      img.src = src;
    } catch {
      finish(false);
    }
  });
}

interface VerdictPlate {
  tone: 'idle' | 'good' | 'fix' | 'neutral' | 'no_person';
  kicker: string;
  headline: string;
  lead: string;
}

function buildVerdictPlate(
  result: BodybuildingPoseResult | null,
  busy: boolean,
  status: StatusState,
  locale: Locale,
  L: (ru: string, en?: string) => string,
): VerdictPlate {
  if (!result) {
    if (busy) {
      return {
        tone: 'idle',
        kicker: L('РАСПОЗНАВАНИЕ', 'RECOGNITION'),
        headline: L('Анализ кадра…', 'Analyzing frame…'),
        lead: L('MediaPipe Pose ищет 33 точки на устройстве.', 'MediaPipe Pose is locating 33 points on-device.'),
      };
    }
    if (status.tone === 'error') {
      return {
        tone: 'no_person',
        kicker: L('ВЕРДИКТ НЕ ВЫНЕСЕН', 'NO VERDICT'),
        headline: L('Результат не получен', 'No result'),
        lead: status.text,
      };
    }
    return {
      tone: 'idle',
      kicker: L('ОЖИДАЕТ КАДР', 'AWAITING FRAME'),
      headline: L('Загрузите фото или включите камеру', 'Upload a photo or turn on the camera'),
      lead: L(
        'Выберите файл, демо-кадр или камеру — разбор появится здесь.',
        'Choose a file, the demo frame or the camera — the analysis will appear here.',
      ),
    };
  }
  if (result.verdict === 'good') {
    return {
      tone: 'good',
      kicker: L('ВЕРДИКТ · ОРИЕНТИРЫ ВЫПОЛНЕНЫ', 'VERDICT · REFERENCES MET'),
      headline: poseEn(locale, result.headlineRu),
      lead: poseEn(locale, result.summaryRu),
    };
  }
  if (result.verdict === 'fix') {
    return {
      tone: 'fix',
      kicker: L('ВЕРДИКТ · ПРОВЕРЬТЕ УГЛЫ', 'VERDICT · CHECK THE ANGLES'),
      headline: poseEn(locale, result.headlineRu),
      lead: poseEn(locale, result.summaryRu),
    };
  }
  if (result.verdict === 'neutral') {
    const labelRu = POSE_DEFINITIONS[result.poseId]?.labelRu ?? 'ПОЗА';
    return {
      tone: 'neutral',
      kicker:
        result.poseId === 'free'
          ? L('СВОБОДНАЯ ПОЗА · БЕЗ ВЕРДИКТА', 'FREE POSE · NO VERDICT')
          : L(`${labelRu} · БЕЗ ВЕРДИКТА`, `${labelRu === 'ПОЗА' ? 'POSE' : poseEn('en', labelRu)} · NO VERDICT`),
      headline: poseEn(locale, result.headlineRu),
      lead: poseEn(locale, result.summaryRu),
    };
  }
  return {
    tone: 'no_person',
    kicker: L('ВЕРДИКТ НЕ ВЫНЕСЕН', 'NO VERDICT'),
    headline: poseEn(locale, result.headlineRu),
    lead: poseEn(locale, result.summaryRu),
  };
}

export function BiomechanicsPosesPanel({ active = true }: BiomechanicsPosesPanelProps) {
  const { locale, L } = useBiomechT();
  const fileInputId = useId();
  const videoFileInputId = useId();

  const [poseId, setPoseId] = useState<BodybuildingPoseId>('double_biceps_front');
  const [landmarks, setLandmarks] = useState<PoseLandmarkLike[] | null>(null);
  const [stage, setStage] = useState<StageSource | null>(null);
  const [status, setStatus] = useState<StatusEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [videoPickerUrl, setVideoPickerUrl] = useState<string | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState(0);
  const [videoTimeSec, setVideoTimeSec] = useState(0);
  const [poseHistory, setPoseHistory] = useState<PoseHistoryEntry[]>(() => loadPoseHistory());
  const [compareEntryId, setCompareEntryId] = useState<string | null>(null);

  const showStatus = useCallback((tone: StatusTone, ru: string, en: string) => {
    setStatus({ tone, ru, en });
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pickerVideoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<StageSource | null>(null);
  const imgUrlRef = useRef<string | null>(null);
  const pickerUrlRef = useRef<string | null>(null);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  const activeRef = useRef(active);
  const cameraOnRef = useRef(false);
  const cameraStartingRef = useRef(false);
  const cameraSessionRef = useRef(0);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraRafRef = useRef<number | null>(null);
  const poseIdRef = useRef<BodybuildingPoseId>(poseId);

  activeRef.current = active;
  poseIdRef.current = poseId;

  // Углы считаются в пиксельном пространстве кадра (x*w, y*h): размеры берём у фактического
  // источника (live-кадр canvas / фото / демо — naturalWidth×naturalHeight), чтобы неквадратный
  // кадр (1280×778) не искажал углы и вердикт; скелет/подписи ниже используют тот же containRect.
  const result = useMemo<BodybuildingPoseResult | null>(
    () =>
      landmarks === null
        ? null
        : evaluateBodybuildingPose(poseId, landmarks, stage ? { width: stage.w, height: stage.h } : undefined),
    [poseId, landmarks, stage],
  );

  const releaseBlobUrl = useCallback(() => {
    const url = imgUrlRef.current;
    imgUrlRef.current = null;
    if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(url);
      } catch (err) {
        void err;
      }
    }
  }, []);

  const closeVideoPicker = useCallback(() => {
    const vUrl = pickerUrlRef.current;
    pickerUrlRef.current = null;
    if (vUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(vUrl);
      } catch (err) {
        void err;
      }
    }
    setVideoPickerUrl(null);
    setVideoDurationSec(0);
    setVideoTimeSec(0);
  }, []);

  useEffect(() => {
    return () => {
      closeVideoPicker();
    };
  }, [closeVideoPicker]);

  const cleanupCameraResources = useCallback(() => {
    // Инвалидируем все pending-запуски камеры: их getUserMedia-промисы при резолве
    // увидят несовпадение токена и остановят собственные треки.
    cameraSessionRef.current += 1;
    cameraStartingRef.current = false;
    cameraOnRef.current = false;
    if (cameraRafRef.current !== null) {
      try {
        cancelAnimationFrame(cameraRafRef.current);
      } catch {
        /* rAF может отсутствовать в окружении */
      }
      cameraRafRef.current = null;
    }
    const stream = cameraStreamRef.current;
    cameraStreamRef.current = null;
    stopStreamTracks(stream);
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {
        /* видео может быть ещё не готово */
      }
      try {
        (video as unknown as { srcObject: MediaStream | null }).srcObject = null;
      } catch {
        /* srcObject недоступен в jsdom */
      }
    }
  }, []);

  const drawStage = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    try {
      ctx.save();
      ctx.fillStyle = '#050b16';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.10)';
      ctx.beginPath();
      for (let x = 0; x <= STAGE_W; x += 48) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, STAGE_H);
      }
      for (let y = 0; y <= STAGE_H; y += 48) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(STAGE_W, y + 0.5);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.26)';
      ctx.beginPath();
      ctx.moveTo(STAGE_W / 2 + 0.5, 0);
      ctx.lineTo(STAGE_W / 2 + 0.5, STAGE_H);
      ctx.moveTo(0, STAGE_H / 2 + 0.5);
      ctx.lineTo(STAGE_W, STAGE_H / 2 + 0.5);
      ctx.stroke();

      const video = videoRef.current;
      let source: CanvasImageSource | null = null;
      let sw = 0;
      let sh = 0;
      if (cameraOnRef.current && video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        source = video;
        sw = video.videoWidth;
        sh = video.videoHeight;
      } else if (stageRef.current) {
        source = stageRef.current.image as CanvasImageSource;
        sw = stageRef.current.w;
        sh = stageRef.current.h;
      }
      if (source && sw > 0 && sh > 0) {
        const r = containRect(sw, sh);
        ctx.drawImage(source, r.ox, r.oy, r.dw, r.dh);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(r.ox + 1, r.oy + 1, Math.max(1, r.dw - 2), Math.max(1, r.dh - 2));
      }
      ctx.restore();
    } catch {
      /* отрисовка сцены не должна ронять панель */
    }
  }, []);

  const startCameraLoop = useCallback(() => {
    const tick = () => {
      if (!cameraOnRef.current) return;
      drawStage();
      try {
        cameraRafRef.current = requestAnimationFrame(tick);
      } catch {
        cameraRafRef.current = null;
      }
    };
    try {
      cameraRafRef.current = requestAnimationFrame(tick);
    } catch {
      cameraRafRef.current = null;
    }
  }, [drawStage]);

  useEffect(() => {
    drawStage();
  }, [stage, cameraOn, drawStage]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      seqRef.current += 1;
      cleanupCameraResources();
      releaseBlobUrl();
    };
  }, [cleanupCameraResources, releaseBlobUrl]);

  useEffect(() => {
    if (active) return;
    if (cameraOnRef.current || cameraStartingRef.current) {
      cleanupCameraResources();
      setCameraOn(false);
      showStatus('info', 'Камера остановлена: секция скрыта.', 'Camera stopped: section hidden.');
    }
  }, [active, cleanupCameraResources, showStatus]);

  const runLandmarker = useCallback(
    async (source: HTMLCanvasElement, seq: number) => {
      if (seqRef.current !== seq || !mountedRef.current) return;
      setBusy(true);
      try {
        const lm = (await getPoseLandmarker()) as PoseDetectorLike | null;
        if (seqRef.current !== seq || !mountedRef.current) return;
        if (!lm) {
          setLandmarks(null);
          setBusy(false);
          showStatus(
            'error',
            'Модель MediaPipe Pose недоступна: локальные WASM/модель не загрузились. Анализ остановлен без выдуманного результата.',
            'MediaPipe Pose model is unavailable: the local WASM/model failed to load. Analysis stopped without a fabricated result.',
          );
          return;
        }
        let res: RawDetectResult | null = null;
        // Штатный PoseLandmarker приложения создан в runningMode='VIDEO' — сначала detectForVideo с монотонным PTS.
        // detect() (IMAGE-режим) пробуем только как fallback, если detectForVideo нет/не сработал.
        if (typeof lm.detectForVideo === 'function') {
          try {
            res = await lm.detectForVideo(source, nextPoseTimestampMs());
          } catch (videoErr) {
            if (typeof lm.detect === 'function') res = await lm.detect(source);
            else throw videoErr;
          }
        } else if (typeof lm.detect === 'function') {
          res = await lm.detect(source);
        } else {
          res = null;
        }
        if (seqRef.current !== seq || !mountedRef.current) return;
        const raw = res?.landmarks?.[0] ?? res?.poseLandmarks?.[0];
        if (!Array.isArray(raw)) {
          setLandmarks([]);
          setBusy(false);
          const hintRu = poseViewHintRu(poseIdRef.current);
          showStatus(
            'info',
            `Человек не найден на кадре: поза не распознана. Вердикт не выносится — загрузите фото в полный рост, ${hintRu}, при ровном свете.`,
            `Person not detected in the frame: pose not recognized. No verdict is made — upload a full-body photo, ${poseEn('en', hintRu)}, in even lighting.`,
          );
          return;
        }
        setLandmarks(mapRawLandmarks(raw));
        setBusy(false);
        showStatus(
          'ok',
          'Поза распознана: 33 точки MediaPipe Pose (on-device).',
          'Pose recognized: 33 MediaPipe Pose points (on-device).',
        );
      } catch {
        if (seqRef.current !== seq || !mountedRef.current) return;
        setLandmarks(null);
        setBusy(false);
        const hintRu = poseViewHintRu(poseIdRef.current);
        showStatus(
          'error',
          `Не удалось распознать позу на кадре. Попробуйте другое фото: полный рост, ${hintRu}, ровный свет.`,
          `Could not recognize the pose in the frame. Try another photo: full body, ${poseEn('en', hintRu)}, even lighting.`,
        );
      }
    },
    [showStatus],
  );

  const detectFromImage = useCallback(
    async (img: HTMLImageElement, seq: number) => {
      const iw = img.naturalWidth || img.width || STAGE_W;
      const ih = img.naturalHeight || img.height || STAGE_H;
      const work = document.createElement('canvas');
      const scale = Math.min(1, 720 / Math.max(1, iw, ih));
      work.width = Math.max(1, Math.round(iw * scale));
      work.height = Math.max(1, Math.round(ih * scale));
      try {
        const wctx = work.getContext('2d');
        if (wctx) wctx.drawImage(img, 0, 0, work.width, work.height);
      } catch {
        /* 2D-контекст может отсутствовать (jsdom/ограниченный WebView) — landmarker получает canvas как есть */
      }
      await runLandmarker(work, seq);
    },
    [runLandmarker],
  );

  const applyImageUrl = useCallback(
    async (url: string, loadingRu: string, loadingEn: string) => {
      const seq = ++seqRef.current;
      setBusy(true);
      setLandmarks(null);
      showStatus('busy', loadingRu, loadingEn);
      let img: HTMLImageElement;
      try {
        img = await loadImageElement(url);
      } catch {
        if (seqRef.current !== seq || !mountedRef.current) return;
        stageRef.current = null;
        setStage(null);
        setLandmarks(null);
        setBusy(false);
        showStatus(
          'error',
          'Не удалось открыть изображение. Выберите файл JPG/PNG/WebP или используйте демо-кадр.',
          'Could not open the image. Choose a JPG/PNG/WebP file or use the demo frame.',
        );
        return;
      }
      if (seqRef.current !== seq || !mountedRef.current) return;
      const w = img.naturalWidth || img.width || STAGE_W;
      const h = img.naturalHeight || img.height || STAGE_H;
      const nextStage: StageSource = { image: img, w, h };
      stageRef.current = nextStage;
      setStage(nextStage);
      await detectFromImage(img, seq);
    },
    [detectFromImage, showStatus],
  );

  const onFileChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (cameraOnRef.current || cameraStartingRef.current) {
        cleanupCameraResources();
        setCameraOn(false);
      }
      releaseBlobUrl();
      let url = '';
      try {
        url = URL.createObjectURL(file);
      } catch {
        showStatus(
          'error',
          'Не удалось прочитать файл в этом окружении (URL.createObjectURL недоступен). Попробуйте другое фото.',
          'Could not read the file in this environment (URL.createObjectURL is unavailable). Try another photo.',
        );
        return;
      }
      imgUrlRef.current = url;
      void applyImageUrl(
        url,
        'Загрузка фото и распознавание позы (MediaPipe Pose, on-device)…',
        'Loading the photo and recognizing the pose (MediaPipe Pose, on-device)…',
      );
      try {
        event.target.value = '';
      } catch {
        /* сброс input.value не критичен */
      }
    },
    [applyImageUrl, cleanupCameraResources, releaseBlobUrl, showStatus],
  );

  const onDemoClick = useCallback(() => {
    if (cameraOnRef.current || cameraStartingRef.current) {
      cleanupCameraResources();
      setCameraOn(false);
    }
    releaseBlobUrl();
    void applyImageUrl(
      POSES_DEMO_URL,
      'Загрузка демо-кадра и распознавание позы (MediaPipe Pose, on-device)…',
      'Loading the demo frame and recognizing the pose (MediaPipe Pose, on-device)…',
    );
  }, [applyImageUrl, cleanupCameraResources, releaseBlobUrl]);

  const onStartCamera = useCallback(async () => {
    if (cameraOnRef.current || !activeRef.current) return;
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md || typeof md.getUserMedia !== 'function') {
      showStatus(
        'error',
        'Камера недоступна в этом окружении: нужен браузер или WebView с getUserMedia и разрешением на камеру. Фото и демо-кадр работают офлайн.',
        'Camera is unavailable in this environment: a browser or WebView with getUserMedia and camera permission is required. Photos and the demo frame work offline.',
      );
      return;
    }
    // Токен сессии + флаг pending ставятся ДО await: повторный клик/фото/демо/скрытие/размонт
    // инвалидируют предыдущий pending, и его поток при резолве сразу останавливается.
    const token = cameraSessionRef.current + 1;
    cameraSessionRef.current = token;
    cameraStartingRef.current = true;
    showStatus('busy', 'Запрос доступа к камере…', 'Requesting camera access…');
    let stream: MediaStream;
    try {
      stream = await md.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    } catch {
      if (cameraSessionRef.current !== token || !mountedRef.current) return;
      cameraStartingRef.current = false;
      if (!activeRef.current) return;
      showStatus(
        'error',
        'Камера недоступна: доступ не предоставлен или на устройстве нет камеры. Фото и демо-кадр работают офлайн.',
        'Camera unavailable: access was not granted or the device has no camera. Photos and the demo frame work offline.',
      );
      return;
    }
    if (cameraSessionRef.current !== token || !mountedRef.current || !activeRef.current) {
      if (cameraSessionRef.current === token) cameraStartingRef.current = false;
      stopStreamTracks(stream);
      return;
    }
    cameraStartingRef.current = false;
    cameraStreamRef.current = stream;
    cameraOnRef.current = true;
    setCameraOn(true);
    seqRef.current += 1;
    setLandmarks(null);
    setBusy(false);
    const video = videoRef.current;
    if (!video) {
      cleanupCameraResources();
      setCameraOn(false);
      showStatus(
        'error',
        'Не удалось инициализировать предпросмотр камеры.',
        'Could not initialize the camera preview.',
      );
      return;
    }
    try {
      (video as unknown as { srcObject: MediaStream | null }).srcObject = stream;
      video.muted = true;
      await video.play();
    } catch {
      /* автоплей может быть заблокирован — предпросмотр появится после касания */
    }
    if (cameraSessionRef.current !== token || !mountedRef.current || !activeRef.current || !cameraOnRef.current) {
      stopStreamTracks(stream);
      return;
    }
    startCameraLoop();
    showStatus(
      'info',
      'Камера включена (предпросмотр на устройстве). Нажмите «Снять кадр», чтобы разобрать позу.',
      'Camera is on (preview on-device). Press “Capture frame” to analyze the pose.',
    );
  }, [cleanupCameraResources, startCameraLoop, showStatus]);

  const onStopCamera = useCallback(() => {
    cleanupCameraResources();
    setCameraOn(false);
    showStatus(
      'info',
      'Камера выключена. Можно загрузить фото, демо-кадр или включить камеру снова.',
      'Camera is off. You can upload a photo, use the demo frame or turn the camera on again.',
    );
  }, [cleanupCameraResources, showStatus]);

  const onCapture = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !cameraOnRef.current) {
      showStatus(
        'error',
        'Камера не активна — включите камеру, чтобы снять кадр.',
        'Camera is not active — turn on the camera to capture a frame.',
      );
      return;
    }
    const vw = video.videoWidth || 0;
    const vh = video.videoHeight || 0;
    if (!(vw > 0) || !(vh > 0)) {
      showStatus(
        'error',
        'Кадр с камеры ещё не готов — подождите секунду и нажмите «Снять кадр» снова.',
        'The camera frame is not ready yet — wait a second and press “Capture frame” again.',
      );
      return;
    }
    const frame = document.createElement('canvas');
    frame.width = vw;
    frame.height = vh;
    try {
      const fctx = frame.getContext('2d');
      if (fctx) fctx.drawImage(video, 0, 0, vw, vh);
    } catch {
      /* ignore */
    }
    cleanupCameraResources();
    setCameraOn(false);
    const seq = ++seqRef.current;
    const nextStage: StageSource = { image: frame, w: vw, h: vh };
    stageRef.current = nextStage;
    setStage(nextStage);
    setLandmarks(null);
    showStatus(
      'busy',
      'Распознавание позы на кадре с камеры (MediaPipe Pose, on-device)…',
      'Recognizing the pose in the camera frame (MediaPipe Pose, on-device)…',
    );
    await runLandmarker(frame, seq);
  }, [cleanupCameraResources, runLandmarker, showStatus]);

  const onSelectPose = useCallback((id: BodybuildingPoseId) => {
    setPoseId(id);
  }, []);

  const onVideoFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      cleanupCameraResources();
      setCameraOn(false);
      closeVideoPicker();
      if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        showStatus(
          'error',
          'URL.createObjectURL недоступен в этом окружении для выбора кадра из видео.',
          'URL.createObjectURL is unavailable in this environment for extracting a video frame.',
        );
        return;
      }
      const nextUrl = URL.createObjectURL(file);
      pickerUrlRef.current = nextUrl;
      setVideoPickerUrl(nextUrl);
      setVideoDurationSec(0);
      setVideoTimeSec(0);
      showStatus(
        'info',
        'Видео загружено локально. Передвиньте ползунок на нужную позу и нажмите «Разобрать этот кадр».',
        'Video loaded locally. Scrub to the desired pose and press “Analyze this frame”.',
      );
    },
    [cleanupCameraResources, closeVideoPicker, showStatus],
  );

  const onCaptureVideoFrame = useCallback(async () => {
    const v = pickerVideoRef.current;
    if (!v) return;
    const vw = v.videoWidth || 0;
    const vh = v.videoHeight || 0;
    if (!(vw > 0) || !(vh > 0)) {
      showStatus(
        'error',
        'Кадр видео ещё не декодирован — подождите секунду или сдвиньте ползунок и повторите.',
        'The video frame is not decoded yet — wait a moment or scrub the slider and try again.',
      );
      return;
    }
    const frame = document.createElement('canvas');
    frame.width = vw;
    frame.height = vh;
    try {
      const fctx = frame.getContext('2d');
      if (fctx) fctx.drawImage(v, 0, 0, vw, vh);
    } catch (err) {
      void err;
    }
    const seq = ++seqRef.current;
    const nextStage: StageSource = { image: frame, w: vw, h: vh };
    stageRef.current = nextStage;
    setStage(nextStage);
    setLandmarks(null);
    showStatus(
      'busy',
      'Распознавание позы на выбранном кадре видео (MediaPipe Pose, on-device)…',
      'Recognizing the pose on the selected video frame (MediaPipe Pose, on-device)…',
    );
    await runLandmarker(frame, seq);
  }, [runLandmarker, showStatus]);

  const onExport = useCallback(
    async (format: 'json' | 'csv') => {
      if (!result) return;
      const isJson = format === 'json';
      const filename = isJson ? POSE_EXPORT_JSON_FILENAME : POSE_EXPORT_CSV_FILENAME;
      const mime = isJson ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
      let text: string;
      try {
        text = isJson ? buildPoseExportJson(result, locale) : buildPoseExportCsv(result, locale);
      } catch {
        showStatus(
          'error',
          `Не удалось сформировать файл ${filename}: ошибка сериализации результата.`,
          `Could not build file ${filename}: result serialization error.`,
        );
        return;
      }

      // APK (Capacitor WebView): <a download> может молча не сохранить файл — идём через
      // существующий мост apk-share (Filesystem Documents + системный Share), без сети.
      if (isNativeApp()) {
        showStatus(
          'busy',
          `Сохранение ${filename} (APK: Документы/Share)…`,
          `Saving ${filename} (APK: Documents/Share)…`,
        );
        try {
          const outcome = await saveTextFileApk(filename, text, mime);
          if (!mountedRef.current) return;
          if (outcome === 'saved' || outcome === 'shared' || outcome === 'copied') {
            showStatus(
              'ok',
              `Файл ${filename} передан/сохранён (APK), без сети.`,
              `File ${filename} transferred/saved (APK), offline.`,
            );
          } else {
            showStatus(
              'error',
              `Не удалось сохранить файл ${filename} (APK): хранилище или системный Share недоступны.`,
              `Could not save file ${filename} (APK): storage or system Share is unavailable.`,
            );
          }
        } catch {
          if (!mountedRef.current) return;
          showStatus(
            'error',
            `Не удалось сохранить файл ${filename} (APK): хранилище или системный Share недоступны.`,
            `Could not save file ${filename} (APK): storage or system Share is unavailable.`,
          );
        }
        return;
      }

      // Web/Telegram: классический <a download>; revokeObjectURL отложен, чтобы не оборвать
      // скачивание до того, как WebView заберёт Blob.
      let url: string | null = null;
      let anchor: HTMLAnchorElement | null = null;
      try {
        if (
          typeof Blob === 'undefined' ||
          typeof URL === 'undefined' ||
          typeof URL.createObjectURL !== 'function' ||
          typeof document === 'undefined'
        ) {
          showStatus(
            'error',
            `Не удалось сформировать файл ${filename}: Blob/URL.createObjectURL недоступны в этом окружении.`,
            `Could not build file ${filename}: Blob/URL.createObjectURL are unavailable in this environment.`,
          );
          return;
        }
        const blob = new Blob([text], { type: mime });
        url = URL.createObjectURL(blob);
        anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.rel = 'noopener';
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        showStatus(
          'ok',
          `Скачивание ${filename} начато локально (без сети).`,
          `Download of ${filename} started locally (offline).`,
        );
      } catch {
        showStatus(
          'error',
          `Не удалось сформировать файл ${filename}: Blob/URL.createObjectURL недоступны в этом окружении.`,
          `Could not build file ${filename}: Blob/URL.createObjectURL are unavailable in this environment.`,
        );
      } finally {
        if (anchor && anchor.parentNode) {
          try {
            anchor.parentNode.removeChild(anchor);
          } catch {
            /* удаление временной ссылки не должно ронять панель */
          }
        }
        if (url !== null) {
          const urlToRevoke = url;
          setTimeout(() => {
            try {
              if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
                URL.revokeObjectURL(urlToRevoke);
              }
            } catch {
              /* освобождение blob-URL не должно ронять панель */
            }
          }, 0);
        }
      }
    },
    [result, showStatus, locale],
  );

  const poseDef = POSE_DEFINITIONS[poseId];
  const viewHintRu = poseViewHintRu(poseId);
  const displayStatus: StatusState = status
    ? { tone: status.tone, text: locale === 'en' ? status.en : status.ru }
    : { tone: 'info', text: locale === 'en' ? INITIAL_STATUS_EN : INITIAL_STATUS_RU };
  const plate = buildVerdictPlate(result, busy, displayStatus, locale, L);
  const showLegRows = poseId === 'free' || poseDef.kind === 'measure';

  const stageRect: RectBox = stage ? containRect(stage.w, stage.h) : containRect(4, 3);

  const skeleton = useMemo(() => {
    if (!landmarks || landmarks.length === 0) return null;
    const toStage = (p: PoseLandmarkLike) => ({
      x: stageRect.ox + p.x * stageRect.dw,
      y: stageRect.oy + p.y * stageRect.dh,
    });
    const lines: Array<{ key: string; x1: number; y1: number; x2: number; y2: number }> = [];
    for (let i = 0; i < SKELETON_SEGMENTS.length; i++) {
      const [a, b] = SKELETON_SEGMENTS[i];
      const pa = landmarks[a];
      const pb = landmarks[b];
      if (!isLandmarkVisible(pa) || !isLandmarkVisible(pb)) continue;
      const A = toStage(pa);
      const B = toStage(pb);
      lines.push({ key: `seg-${i}`, x1: A.x, y1: A.y, x2: B.x, y2: B.y });
    }
    const dots: Array<{ key: string; cx: number; cy: number }> = [];
    for (const id of SKELETON_DOT_IDS) {
      const p = landmarks[id];
      if (!isLandmarkVisible(p)) continue;
      const P = toStage(p);
      dots.push({ key: `dot-${id}`, cx: P.x, cy: P.y });
    }
    return { lines, dots };
  }, [landmarks, stageRect]);

  const angleChips = useMemo(() => {
    if (!landmarks || !result)
      return [] as Array<{
        key: string;
        labelRu: string;
        valueText: string;
        leftPct: number;
        topPct: number;
        className: string;
        testId: string;
      }>;
    const chips: Array<{
      key: string;
      labelRu: string;
      valueText: string;
      leftPct: number;
      topPct: number;
      className: string;
      testId: string;
    }> = [];
    const isRef = POSE_DEFINITIONS[result.poseId]?.kind === 'reference';
    const pushChip = (
      key: 'leftElbow' | 'rightElbow' | 'leftShoulder' | 'rightShoulder',
      labelRu: string,
      idx: number,
      value: number | null,
      sideClass: string,
      critId: string,
    ) => {
      if (value === null || !Number.isFinite(value)) return;
      const p = landmarks[idx];
      if (!isLandmarkVisible(p)) return;
      const x = stageRect.ox + p.x * stageRect.dw;
      const y = stageRect.oy + p.y * stageRect.dh;
      const sev = result.criteria.find((c) => c.id === (isRef ? critId : `free_${critId}`))?.severity ?? 'info';
      chips.push({
        key,
        labelRu,
        valueText: formatPoseAngleRu(value),
        leftPct: Math.max(0, Math.min(100, (x / STAGE_W) * 100)),
        topPct: Math.max(0, Math.min(100, (y / STAGE_H) * 100)),
        className: `bp-angle-chip ${sideClass} bp-angle-chip--${sev}`,
        testId: `bp-angle-label-${key}`,
      });
    };
    pushChip('leftElbow', L('Локоть Л', 'Elbow L'), 13, result.angles.leftElbow, 'bp-angle-chip--left', 'elbow_left');
    pushChip(
      'rightElbow',
      L('Локоть П', 'Elbow R'),
      14,
      result.angles.rightElbow,
      'bp-angle-chip--right',
      'elbow_right',
    );
    pushChip(
      'leftShoulder',
      L('Плечо Л', 'Shoulder L'),
      11,
      result.angles.leftShoulder,
      'bp-angle-chip--below-left',
      'shoulder_left',
    );
    pushChip(
      'rightShoulder',
      L('Плечо П', 'Shoulder R'),
      12,
      result.angles.rightShoulder,
      'bp-angle-chip--below-right',
      'shoulder_right',
    );
    return chips;
  }, [landmarks, result, stageRect, L]);

  const fmt = (v: number | null | undefined) => formatPoseAngleRu(v);

  return (
    <section
      className="bp-panel"
      data-testid="biomech-poses-panel"
      aria-label={L('Разбор позы бодибилдинга', 'Bodybuilding pose analysis')}
    >
      <header className="bp-head">
        <div className="bp-head-main">
          <span className="bp-crumb-icon" aria-hidden="true">
            ◎
          </span>
          <div className="bp-head-text">
            <div className="bp-kicker">{L('ПОЗЫ · БОДИБИЛДИНГ', 'POSES · BODYBUILDING')}</div>
            <h3 className="bp-title">{L('Разбор позы', 'Pose analysis')}</h3>
            <p className="bp-subtitle">
              {L(
                'Оценка позы по 33 точкам MediaPipe Pose: углы, симметрия L/R и подсказки — локально на устройстве.',
                'Pose assessment from 33 MediaPipe Pose points: angles, L/R symmetry and tips — locally on-device.',
              )}
            </p>
          </div>
        </div>
        <ul className="bp-chips" aria-label={L('Особенности инструмента', 'Tool features')}>
          <li className="bp-chip bp-chip--cyan">on-device</li>
          <li className="bp-chip">{L('MediaPipe Pose 33 точки', 'MediaPipe Pose 33 points')}</li>
          <li className="bp-chip bp-chip--green">{L('офлайн', 'offline')}</li>
        </ul>
      </header>

      <div className="bp-tabs" role="group" aria-label={L('Выбор позы', 'Pose selection')}>
        {POSE_IDS.map((id) => {
          const def = POSE_DEFINITIONS[id];
          const isActive = poseId === id;
          return (
            <button
              key={id}
              type="button"
              className={`bp-tab${isActive ? ' bp-tab--active' : ''}`}
              data-testid={`bp-pose-${id}`}
              aria-pressed={isActive}
              onClick={() => onSelectPose(id)}
            >
              <span className="bp-tab-label">{poseEn(locale, def.labelRu)}</span>
              <span className="bp-tab-kind">
                {def.kind === 'reference'
                  ? L('ориентиры', 'references')
                  : def.kind === 'measure'
                    ? L('измерения · без вердикта', 'measurements · no verdict')
                    : L('без вердикта', 'no verdict')}
              </span>
            </button>
          );
        })}
      </div>
      <p className="bp-pose-note" data-testid="bp-pose-note">
        {poseEn(locale, poseDef.referenceNoteRu)}
      </p>

      <div className="bp-workspace">
        <div className="bp-stage">
          <div
            className={`bp-verdict bp-verdict--${plate.tone}`}
            data-testid="bp-verdict"
            data-verdict={result ? result.verdict : 'idle'}
          >
            <span className="bp-verdict-kicker">{plate.kicker}</span>
            <strong className="bp-verdict-headline">{plate.headline}</strong>
            <span className="bp-verdict-lead">{plate.lead}</span>
          </div>

          <div className="bp-stage-canvas-wrap">
            <canvas
              ref={canvasRef}
              className="bp-canvas"
              width={STAGE_W}
              height={STAGE_H}
              role="img"
              aria-label={L(
                'Кадр для разбора позы: фото или кадр камеры с наложенным скелетом MediaPipe Pose и углами',
                'Frame for pose analysis: a photo or camera frame with the MediaPipe Pose skeleton and angles overlaid',
              )}
            />
            {skeleton && (
              <svg
                className="bp-skeleton"
                data-testid="bp-skeleton"
                viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
                aria-hidden="true"
                focusable="false"
              >
                {skeleton.lines.map((line) => (
                  <line key={line.key} className="bp-sk-line" x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
                ))}
                {skeleton.dots.map((dot) => (
                  <circle key={dot.key} className="bp-sk-dot" cx={dot.cx} cy={dot.cy} r={9} />
                ))}
              </svg>
            )}
            {angleChips.length > 0 && (
              <div className="bp-angle-layer" aria-hidden="true">
                {angleChips.map((chip) => (
                  <span
                    key={chip.key}
                    className={chip.className}
                    data-testid={chip.testId}
                    style={{ left: `${chip.leftPct.toFixed(2)}%`, top: `${chip.topPct.toFixed(2)}%` }}
                  >
                    {chip.labelRu} {chip.valueText}
                  </span>
                ))}
              </div>
            )}
            {!stage && !cameraOn && (
              <div className="bp-stage-empty" data-testid="bp-stage-empty">
                <span className="bp-stage-empty-mark" aria-hidden="true">
                  [ + ]
                </span>
                <p className="bp-stage-empty-title">
                  {L('Загрузите фото или включите камеру', 'Upload a photo or turn on the camera')}
                </p>
                <p className="bp-stage-empty-sub">
                  {L(
                    `Кадр в полный рост, ${viewHintRu}, руки видны полностью, ровный свет. Обработка — на устройстве.`,
                    `Full-body frame, ${poseEn('en', viewHintRu)}, arms fully visible, even lighting. Processing is on-device.`,
                  )}
                </p>
              </div>
            )}
            <video ref={videoRef} className="bp-video" playsInline muted aria-hidden="true" tabIndex={-1} />
          </div>

          <div className="bp-stage-foot">
            <span className="bp-stage-foot-item">
              {L('Скелет MediaPipe Pose · 33 точки', 'MediaPipe Pose skeleton · 33 points')}
            </span>
            <span className="bp-stage-foot-item">{L('Скрининг, не судейство', 'Screening, not judging')}</span>
          </div>
        </div>

        <aside className="bp-inspector" aria-label={L('Инспектор позы', 'Pose inspector')}>
          <div className="bp-card bp-controls">
            <div className="bp-card-head">
              <span className="bp-kicker">{L('ИСТОЧНИК КАДРА', 'FRAME SOURCE')}</span>
              <span className="bp-card-sub">{L('Фото не покидает устройство', 'Photo never leaves the device')}</span>
            </div>
            <div className="bp-source-actions">
              <input
                id={fileInputId}
                data-testid="bp-file"
                className="bp-file-input"
                type="file"
                accept="image/*"
                aria-label={L('Выбрать фото для разбора позы', 'Choose a photo for pose analysis')}
                onChange={onFileChange}
              />
              <label htmlFor={fileInputId} className="bp-btn bp-btn--primary bp-btn--file">
                {L('Загрузить фото', 'Upload photo')}
              </label>
              <input
                id={videoFileInputId}
                data-testid="bp-video-file"
                className="bp-file-input"
                type="file"
                accept="video/mp4,video/quicktime,video/*"
                aria-label={L('Выбрать видео для извлечения кадра позы', 'Choose a video to extract a pose frame')}
                onChange={onVideoFileChange}
              />
              <label htmlFor={videoFileInputId} className="bp-btn bp-btn--file">
                {L('Кадр из видео', 'Frame from video')}
              </label>
              <button
                type="button"
                className="bp-btn"
                data-testid="bp-camera"
                aria-pressed={cameraOn}
                onClick={cameraOn ? onStopCamera : () => void onStartCamera()}
              >
                {cameraOn ? L('Остановить камеру', 'Stop camera') : L('Камера', 'Camera')}
              </button>
              {cameraOn && (
                <button
                  type="button"
                  className="bp-btn bp-btn--primary"
                  data-testid="bp-capture"
                  onClick={() => void onCapture()}
                >
                  {L('Снять кадр', 'Capture frame')}
                </button>
              )}
              <button type="button" className="bp-btn bp-btn--ghost" data-testid="bp-demo" onClick={onDemoClick}>
                {L('Демо-кадр', 'Demo frame')}
              </button>
            </div>
            <p
              className={`bp-status bp-status--${displayStatus.tone}`}
              data-testid="bp-status"
              role="status"
              aria-live="polite"
            >
              {displayStatus.text}
            </p>
            {videoPickerUrl && (
              <div className="bp-video-picker" data-testid="bp-video-picker">
                <video
                  ref={pickerVideoRef}
                  src={videoPickerUrl}
                  className="bp-video-picker-el"
                  playsInline
                  muted
                  preload="auto"
                  onLoadedMetadata={(ev) => {
                    const dur = ev.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) setVideoDurationSec(dur);
                  }}
                  onTimeUpdate={(ev) => {
                    const ct = ev.currentTarget.currentTime;
                    if (Number.isFinite(ct)) setVideoTimeSec(ct);
                  }}
                />
                <div className="bp-video-picker-row">
                  <span className="bp-video-picker-time">
                    {videoTimeSec.toFixed(2)} {L('с', 's')} / {videoDurationSec.toFixed(2)} {L('с', 's')}
                  </span>
                </div>
                <input
                  type="range"
                  className="bp-video-scrubber"
                  data-testid="bp-video-scrubber"
                  aria-label={L('Выбор кадра видео по времени', 'Scrub video frame by time')}
                  min={0}
                  max={Math.max(0.1, videoDurationSec)}
                  step={0.05}
                  value={Math.min(videoTimeSec, Math.max(0.1, videoDurationSec))}
                  onChange={(ev) => {
                    const nextT = Number(ev.target.value);
                    setVideoTimeSec(nextT);
                    if (pickerVideoRef.current) {
                      try {
                        pickerVideoRef.current.currentTime = nextT;
                      } catch (err) {
                        void err;
                      }
                    }
                  }}
                />
                <div className="bp-video-picker-actions">
                  <button
                    type="button"
                    className="bp-btn bp-btn--primary"
                    data-testid="bp-video-capture"
                    onClick={() => void onCaptureVideoFrame()}
                  >
                    {L('Разобрать этот кадр', 'Analyze this frame')}
                  </button>
                  <button type="button" className="bp-btn" data-testid="bp-video-close" onClick={closeVideoPicker}>
                    {L('Закрыть видео', 'Close video')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="bp-card bp-export" data-testid="bp-export">
            <div className="bp-card-head">
              <span className="bp-kicker">{L('ЭКСПОРТ РЕЗУЛЬТАТА', 'RESULT EXPORT')}</span>
              <span className="bp-card-sub">
                {L('Локально, без сети · JSON/CSV с кириллицей', 'Locally, offline · JSON/CSV in English')}
              </span>
            </div>
            <div className="bp-export-actions">
              <button
                type="button"
                className="bp-btn"
                data-testid="bp-export-json"
                disabled={!result}
                onClick={() => void onExport('json')}
              >
                {L('Экспорт JSON', 'Export JSON')}
              </button>
              <button
                type="button"
                className="bp-btn"
                data-testid="bp-export-csv"
                disabled={!result}
                onClick={() => void onExport('csv')}
              >
                {L('Экспорт CSV', 'Export CSV')}
              </button>
              <button
                type="button"
                className="bp-btn"
                data-testid="bp-history-save"
                disabled={!result || !result.personFound}
                onClick={() => {
                  if (!result || !result.personFound) return;
                  const maxSeq = poseHistory.reduce((m, e) => (e.seq > m ? e.seq : m), 0);
                  const nextSeq = maxSeq + 1;
                  const entry: PoseHistoryEntry = {
                    id: `pose_snap_${nextSeq}`,
                    seq: nextSeq,
                    poseId: result.poseId,
                    verdict: result.verdict,
                    angles: result.angles,
                    symmetry: result.symmetry,
                  };
                  const next = [entry, ...poseHistory].slice(0, POSE_HISTORY_MAX);
                  setPoseHistory(next);
                  savePoseHistory(next);
                  showStatus('ok', `Снимок #${nextSeq} сохранён в историю.`, `Snapshot #${nextSeq} saved to history.`);
                }}
              >
                {L('Сохранить в историю', 'Save to history')}
              </button>
            </div>
            {!result && (
              <p className="bp-card-empty">
                {L(
                  'Экспорт станет доступен после распознавания кадра.',
                  'Export becomes available after the frame is recognized.',
                )}
              </p>
            )}
          </div>

          <div className="bp-card bp-history" data-testid="bp-history">
            <div className="bp-card-head">
              <span className="bp-kicker">
                {L('ИСТОРИЯ ПОЗ', 'POSE HISTORY')} ({poseHistory.length})
              </span>
              <span className="bp-card-sub">
                {L(
                  'Локально, до 20 снимков · сравнение До/После',
                  'Offline, up to 20 snapshots · Before/After compare',
                )}
              </span>
            </div>
            {poseHistory.length === 0 ? (
              <p className="bp-card-empty">{L('Пока нет сохранённых снимков поз.', 'No saved pose snapshots yet.')}</p>
            ) : (
              <ul className="bp-history-list">
                {poseHistory.map((entry) => {
                  const def = POSE_DEFINITIONS[entry.poseId];
                  const activeCompare = compareEntryId === entry.id;
                  return (
                    <li key={entry.id} className="bp-history-item" data-testid={`bp-history-item-${entry.id}`}>
                      <div className="bp-history-meta">
                        <b>
                          #{entry.seq} · {poseEn(locale, def?.labelRu ?? entry.poseId)}
                        </b>
                        <span className="bp-history-sub">
                          {entry.verdict} · {L('Δ локти', 'Δ elbows')} {fmt(entry.symmetry.elbowDelta)} ·{' '}
                          {L('Δ плечи', 'Δ shoulders')} {fmt(entry.symmetry.shoulderDelta)}
                        </span>
                      </div>
                      <div className="bp-history-actions">
                        <button
                          type="button"
                          className={`bp-btn${activeCompare ? ' bp-btn--active' : ''}`}
                          data-testid={`bp-history-compare-${entry.id}`}
                          aria-pressed={activeCompare}
                          onClick={() => setCompareEntryId(activeCompare ? null : entry.id)}
                        >
                          {L('Сравнить', 'Compare')}
                        </button>
                        <button
                          type="button"
                          className="bp-btn"
                          data-testid={`bp-history-delete-${entry.id}`}
                          onClick={() => {
                            const next = poseHistory.filter((item) => item.id !== entry.id);
                            setPoseHistory(next);
                            savePoseHistory(next);
                            if (compareEntryId === entry.id) setCompareEntryId(null);
                          }}
                        >
                          {L('Удалить', 'Delete')}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {(() => {
              const refEntry = compareEntryId ? (poseHistory.find((e) => e.id === compareEntryId) ?? null) : null;
              if (!refEntry || !result) return null;
              const diffCell = (label: string, before: number | null | undefined, after: number | null | undefined) => {
                if (typeof before !== 'number' || typeof after !== 'number') {
                  return (
                    <div key={label} className="bp-history-diff-cell">
                      <span>{label}</span>
                      <b>—</b>
                    </div>
                  );
                }
                const delta = Math.round((after - before) * 10) / 10;
                const cls = delta < 0 ? 'bp-diff-good' : delta > 0 ? 'bp-diff-warn' : '';
                return (
                  <div key={label} className={`bp-history-diff-cell ${cls}`}>
                    <span>{label}</span>
                    <b>
                      {before.toFixed(1)}° → {after.toFixed(1)}° ({delta > 0 ? '+' : ''}
                      {delta.toFixed(1)}°)
                    </b>
                  </div>
                );
              };
              return (
                <div className="bp-history-diff" data-testid="bp-history-diff">
                  <div className="bp-history-diff-title">
                    {L(
                      `Сравнение До (#${refEntry.seq}) → После (текущая поза)`,
                      `Compare Before (#${refEntry.seq}) → After (current pose)`,
                    )}
                  </div>
                  <div className="bp-history-diff-grid">
                    {diffCell(L('Локоть Δ', 'Elbow Δ'), refEntry.symmetry.elbowDelta, result.symmetry.elbowDelta)}
                    {diffCell(
                      L('Плечо Δ', 'Shoulder Δ'),
                      refEntry.symmetry.shoulderDelta,
                      result.symmetry.shoulderDelta,
                    )}
                    {diffCell(L('Колено Δ', 'Knee Δ'), refEntry.symmetry.kneeDelta, result.symmetry.kneeDelta)}
                    {diffCell(L('ТБС Δ', 'Hip Δ'), refEntry.symmetry.hipDelta, result.symmetry.hipDelta)}
                  </div>
                </div>
              );
            })()}
          </div>

          {result && poseDef.kind === 'reference' && result.criteria.length > 0 && (
            <div className="bp-card" data-testid="bp-criteria">
              <div className="bp-card-head">
                <span className="bp-kicker">
                  {L('КРИТЕРИИ', 'CRITERIA')} · {poseEn(locale, poseDef.labelRu).toUpperCase()}
                </span>
                <span className="bp-card-sub">
                  {poseDef.id === 'double_biceps_back'
                    ? L(
                        'Пороги перенесены с переднего ракурса прототипа — не судейская оценка',
                        'Thresholds transferred from the prototype front view — not a judging score',
                      )
                    : L(
                        'Ориентиры референсного прототипа — не судейские нормы',
                        'Reference prototype targets — not judging standards',
                      )}
                </span>
              </div>
              <ul className="bp-criteria-list">
                {result.criteria.map((c) => (
                  <li
                    key={c.id}
                    className={`bp-criterion bp-criterion--${c.severity}`}
                    data-testid={`bp-criterion-${c.id}`}
                    data-severity={c.severity}
                  >
                    <span className="bp-criterion-icon" aria-hidden="true">
                      {SEVERITY_ICON[c.severity]}
                    </span>
                    <div className="bp-criterion-body">
                      <div className="bp-criterion-top">
                        <span className="bp-criterion-label">{poseEn(locale, c.labelRu)}</span>
                        <span className="bp-criterion-value">{fmt(c.valueDeg)}</span>
                      </div>
                      <div className="bp-criterion-req">
                        {L('Ориентир:', 'Reference:')} {poseEn(locale, c.requiredRu)} ·{' '}
                        {L(SEVERITY_WORD_RU[c.severity], SEVERITY_WORD_EN[c.severity])}
                      </div>
                      <div className="bp-criterion-note">{poseEn(locale, c.noteRu)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result && result.poseId === 'free' && (
            <div className="bp-card bp-free-card" data-testid="bp-free-note">
              <span className="bp-kicker">{L('СВОБОДНАЯ ПОЗА', 'FREE POSE')}</span>
              <p className="bp-free-title">
                {L('Свободная поза: измерения без вердикта', 'Free pose: measurements without a verdict')}
              </p>
              <p className="bp-card-sub">
                {L(
                  'Вердикт «хорошо/исправить» не выносится; доступные углы и разница L/R показаны ниже.',
                  'No “good/fix” verdict is made; available angles and the L/R difference are shown below.',
                )}
              </p>
            </div>
          )}

          {result && poseDef.kind === 'measure' && result.verdict === 'neutral' && (
            <div className="bp-card bp-free-card bp-measure-card" data-testid="bp-measure-note">
              <span className="bp-kicker">{L('ИЗМЕРЕНИЯ БЕЗ ВЕРДИКТА', 'MEASUREMENTS WITHOUT A VERDICT')}</span>
              <p className="bp-free-title">
                {L(
                  `«${poseDef.labelRu}»: измерения без вердикта`,
                  `“${poseEn('en', poseDef.labelRu)}”: measurements without a verdict`,
                )}
              </p>
              <p className="bp-card-sub">
                {L(
                  'Ориентиры не калиброваны; только измерения, без оценки. Доступные углы и разница L/R показаны ниже; вердикт «хорошо/исправить» не выносится.',
                  'References are not calibrated; measurements only, no scoring. Available angles and the L/R difference are shown below; no “good/fix” verdict is made.',
                )}
              </p>
            </div>
          )}

          {result && result.poseId === 'free' && result.criteria.length > 0 && (
            <div className="bp-card" data-testid="bp-criteria">
              <div className="bp-card-head">
                <span className="bp-kicker">{L('ИЗМЕРЕНИЯ · СВОБОДНАЯ ПОЗА', 'MEASUREMENTS · FREE POSE')}</span>
                <span className="bp-card-sub">{L('Без оценки и без порогов', 'No scoring and no thresholds')}</span>
              </div>
              <ul className="bp-criteria-list">
                {result.criteria.map((c) => (
                  <li
                    key={c.id}
                    className={`bp-criterion bp-criterion--${c.severity}`}
                    data-testid={`bp-criterion-${c.id}`}
                    data-severity={c.severity}
                  >
                    <span className="bp-criterion-icon" aria-hidden="true">
                      {SEVERITY_ICON[c.severity]}
                    </span>
                    <div className="bp-criterion-body">
                      <div className="bp-criterion-top">
                        <span className="bp-criterion-label">{poseEn(locale, c.labelRu)}</span>
                        <span className="bp-criterion-value">{fmt(c.valueDeg)}</span>
                      </div>
                      <div className="bp-criterion-req">{poseEn(locale, c.requiredRu)}</div>
                      <div className="bp-criterion-note">{poseEn(locale, c.noteRu)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="bp-card" data-testid="bp-angles">
            <div className="bp-card-head">
              <span className="bp-kicker">{L('УГЛЫ И СИММЕТРИЯ L/R', 'ANGLES AND L/R SYMMETRY')}</span>
              <span className="bp-card-sub">
                {L(
                  'Δ — разница лево/право; ≤15° — эвристика приложения, не норматив',
                  'Δ — left/right difference; ≤15° is an app heuristic, not a standard',
                )}
              </span>
            </div>
            <table className="bp-table">
              <thead>
                <tr>
                  <th scope="col">{L('Угол', 'Angle')}</th>
                  <th scope="col">{L('Лево', 'Left')}</th>
                  <th scope="col">{L('Право', 'Right')}</th>
                  <th scope="col">Δ L/R</th>
                </tr>
              </thead>
              <tbody>
                <tr data-testid="bp-angle-row-elbow">
                  <th scope="row">
                    {L('Локоть', 'Elbow')}{' '}
                    <span className="bp-th-sub">{L('плечо–локоть–запястье', 'shoulder–elbow–wrist')}</span>
                  </th>
                  <td>{fmt(result?.angles.leftElbow)}</td>
                  <td>{fmt(result?.angles.rightElbow)}</td>
                  <td>{fmt(result?.symmetry.elbowDelta)}</td>
                </tr>
                <tr data-testid="bp-angle-row-shoulder">
                  <th scope="row">
                    {L('Плечо', 'Shoulder')}{' '}
                    <span className="bp-th-sub">{L('локоть–плечо–плечо', 'elbow–shoulder–shoulder')}</span>
                  </th>
                  <td>{fmt(result?.angles.leftShoulder)}</td>
                  <td>{fmt(result?.angles.rightShoulder)}</td>
                  <td>{fmt(result?.symmetry.shoulderDelta)}</td>
                </tr>
                {showLegRows && (
                  <>
                    <tr data-testid="bp-angle-row-knee">
                      <th scope="row">
                        {L('Колено', 'Knee')}{' '}
                        <span className="bp-th-sub">{L('бедро–колено–лодыжка', 'hip–knee–ankle')}</span>
                      </th>
                      <td>{fmt(result?.angles.leftKnee)}</td>
                      <td>{fmt(result?.angles.rightKnee)}</td>
                      <td>{fmt(result?.symmetry.kneeDelta)}</td>
                    </tr>
                    <tr data-testid="bp-angle-row-hip">
                      <th scope="row">
                        {L('ТБС', 'Hip')}{' '}
                        <span className="bp-th-sub">{L('плечо–бедро–колено', 'shoulder–hip–knee')}</span>
                      </th>
                      <td>{fmt(result?.angles.leftHip)}</td>
                      <td>{fmt(result?.angles.rightHip)}</td>
                      <td>{fmt(result?.symmetry.hipDelta)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
            {!result && (
              <p className="bp-card-empty">
                {L('Углы появятся после распознавания кадра.', 'Angles will appear after the frame is recognized.')}
              </p>
            )}
          </div>

          {result && result.warningsRu.length > 0 && (
            <div className="bp-card bp-warnings" data-testid="bp-warnings">
              <span className="bp-kicker bp-kicker--warn">{L('ПРЕДУПРЕЖДЕНИЯ', 'WARNINGS')}</span>
              <ul className="bp-bullets">
                {result.warningsRu.map((w, i) => (
                  <li key={i}>{poseEn(locale, w)}</li>
                ))}
              </ul>
            </div>
          )}

          {result && (
            <div className="bp-card" data-testid="bp-tips">
              <span className="bp-kicker">{L('ПОДСКАЗКИ', 'TIPS')}</span>
              <ul className="bp-bullets bp-bullets--tips">
                {result.tipsRu.map((t, i) => (
                  <li key={i}>{poseEn(locale, t)}</li>
                ))}
              </ul>
            </div>
          )}

          {!result && (
            <div className="bp-card" data-testid="bp-howto">
              <span className="bp-kicker">{L('КАК СНЯТЬ КАДР', 'HOW TO CAPTURE A FRAME')}</span>
              <ul className="bp-bullets">
                <li>
                  {L(
                    `Полный рост, ${viewHintRu}, камера примерно на уровне груди.`,
                    `Full body, ${poseEn('en', viewHintRu)}, camera approximately at chest level.`,
                  )}
                </li>
                <li>
                  {L(
                    'Плечи, локти и запястья полностью в кадре, без обрезки по краям.',
                    'Shoulders, elbows and wrists fully in frame, not cropped at the edges.',
                  )}
                </li>
                <li>
                  {L(
                    'Ровный свет без жёстких теней; фон не сливается с телом.',
                    'Even lighting without harsh shadows; the background does not blend with the body.',
                  )}
                </li>
              </ul>
            </div>
          )}
        </aside>
      </div>

      <footer className="bp-footer">
        <div className="bp-disclaimer" data-testid="bp-disclaimer" role="note">
          <p className="bp-disclaimer-main">{L(POSE_DISCLAIMER_RU, POSE_DISCLAIMER_EN)}</p>
          <p className="bp-disclaimer-sub">{L(POSE_DISCLAIMER_SUB_RU, POSE_DISCLAIMER_SUB_EN)}</p>
        </div>
        <p className="bp-source" data-testid="bp-source-note">
          {poseEn(locale, BODYBUILDING_POSES_SOURCE_NOTE)}
        </p>
      </footer>
    </section>
  );
}

export default BiomechanicsPosesPanel;
