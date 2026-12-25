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

const POSE_EXPORT_JSON_FILENAME = 'biomech-pose-result.json';
const POSE_EXPORT_CSV_FILENAME = 'biomech-pose-result.csv';
const POSE_DISCLAIMER_RU = 'Скрининговая оценка позы, не судейская оценка и не медицинская диагностика/рекомендация.';
const POSE_DISCLAIMER_SUB_RU =
  'При боли или травме остановитесь и обратитесь к врачу. Фото обрабатывается локально на устройстве и не отправляется в сеть.';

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

function buildPoseExportJson(result: BodybuildingPoseResult): string {
  return JSON.stringify(buildPoseExportPayload(result), null, 2);
}

function escapeCsvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function csvNumber(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

function buildPoseExportCsv(result: BodybuildingPoseResult): string {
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

type StatusTone = 'info' | 'busy' | 'error' | 'ok';

interface StatusState {
  text: string;
  tone: StatusTone;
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

const INITIAL_STATUS: StatusState = {
  tone: 'info',
  text: 'Загрузите фото, демо-кадр или включите камеру — распознавание идёт локально на устройстве.',
};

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

function buildVerdictPlate(result: BodybuildingPoseResult | null, busy: boolean, status: StatusState): VerdictPlate {
  if (!result) {
    if (busy) {
      return {
        tone: 'idle',
        kicker: 'РАСПОЗНАВАНИЕ',
        headline: 'Анализ кадра…',
        lead: 'MediaPipe Pose ищет 33 точки на устройстве.',
      };
    }
    if (status.tone === 'error') {
      return {
        tone: 'no_person',
        kicker: 'ВЕРДИКТ НЕ ВЫНЕСЕН',
        headline: 'Результат не получен',
        lead: status.text,
      };
    }
    return {
      tone: 'idle',
      kicker: 'ОЖИДАЕТ КАДР',
      headline: 'Загрузите фото или включите камеру',
      lead: 'Выберите файл, демо-кадр или камеру — разбор появится здесь.',
    };
  }
  if (result.verdict === 'good') {
    return {
      tone: 'good',
      kicker: 'ВЕРДИКТ · ОРИЕНТИРЫ ВЫПОЛНЕНЫ',
      headline: result.headlineRu,
      lead: result.summaryRu,
    };
  }
  if (result.verdict === 'fix') {
    return { tone: 'fix', kicker: 'ВЕРДИКТ · ПРОВЕРЬТЕ УГЛЫ', headline: result.headlineRu, lead: result.summaryRu };
  }
  if (result.verdict === 'neutral') {
    return {
      tone: 'neutral',
      kicker:
        result.poseId === 'free'
          ? 'СВОБОДНАЯ ПОЗА · БЕЗ ВЕРДИКТА'
          : `${POSE_DEFINITIONS[result.poseId]?.labelRu ?? 'ПОЗА'} · БЕЗ ВЕРДИКТА`,
      headline: result.headlineRu,
      lead: result.summaryRu,
    };
  }
  return { tone: 'no_person', kicker: 'ВЕРДИКТ НЕ ВЫНЕСЕН', headline: result.headlineRu, lead: result.summaryRu };
}

export function BiomechanicsPosesPanel({ active = true }: BiomechanicsPosesPanelProps) {
  const fileInputId = useId();

  const [poseId, setPoseId] = useState<BodybuildingPoseId>('double_biceps_front');
  const [landmarks, setLandmarks] = useState<PoseLandmarkLike[] | null>(null);
  const [stage, setStage] = useState<StageSource | null>(null);
  const [status, setStatus] = useState<StatusState>(INITIAL_STATUS);
  const [busy, setBusy] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<StageSource | null>(null);
  const imgUrlRef = useRef<string | null>(null);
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
      } catch {
        /* освобождение blob-URL не должно ронять панель */
      }
    }
  }, []);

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
      setStatus({ tone: 'info', text: 'Камера остановлена: секция скрыта.' });
    }
  }, [active, cleanupCameraResources]);

  const runLandmarker = useCallback(async (source: HTMLCanvasElement, seq: number) => {
    if (seqRef.current !== seq || !mountedRef.current) return;
    setBusy(true);
    try {
      const lm = (await getPoseLandmarker()) as PoseDetectorLike | null;
      if (seqRef.current !== seq || !mountedRef.current) return;
      if (!lm) {
        setLandmarks(null);
        setBusy(false);
        setStatus({
          tone: 'error',
          text: 'Модель MediaPipe Pose недоступна: локальные WASM/модель не загрузились. Анализ остановлен без выдуманного результата.',
        });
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
        setStatus({
          tone: 'info',
          text: `Человек не найден на кадре: поза не распознана. Вердикт не выносится — загрузите фото в полный рост, ${poseViewHintRu(poseIdRef.current)}, при ровном свете.`,
        });
        return;
      }
      setLandmarks(mapRawLandmarks(raw));
      setBusy(false);
      setStatus({ tone: 'ok', text: 'Поза распознана: 33 точки MediaPipe Pose (on-device).' });
    } catch {
      if (seqRef.current !== seq || !mountedRef.current) return;
      setLandmarks(null);
      setBusy(false);
      setStatus({
        tone: 'error',
        text: `Не удалось распознать позу на кадре. Попробуйте другое фото: полный рост, ${poseViewHintRu(poseIdRef.current)}, ровный свет.`,
      });
    }
  }, []);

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
    async (url: string, loadingTextRu: string) => {
      const seq = ++seqRef.current;
      setBusy(true);
      setLandmarks(null);
      setStatus({ tone: 'busy', text: loadingTextRu });
      let img: HTMLImageElement;
      try {
        img = await loadImageElement(url);
      } catch {
        if (seqRef.current !== seq || !mountedRef.current) return;
        stageRef.current = null;
        setStage(null);
        setLandmarks(null);
        setBusy(false);
        setStatus({
          tone: 'error',
          text: 'Не удалось открыть изображение. Выберите файл JPG/PNG/WebP или используйте демо-кадр.',
        });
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
    [detectFromImage],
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
        setStatus({
          tone: 'error',
          text: 'Не удалось прочитать файл в этом окружении (URL.createObjectURL недоступен). Попробуйте другое фото.',
        });
        return;
      }
      imgUrlRef.current = url;
      void applyImageUrl(url, 'Загрузка фото и распознавание позы (MediaPipe Pose, on-device)…');
      try {
        event.target.value = '';
      } catch {
        /* сброс input.value не критичен */
      }
    },
    [applyImageUrl, cleanupCameraResources, releaseBlobUrl],
  );

  const onDemoClick = useCallback(() => {
    if (cameraOnRef.current || cameraStartingRef.current) {
      cleanupCameraResources();
      setCameraOn(false);
    }
    releaseBlobUrl();
    void applyImageUrl(POSES_DEMO_URL, 'Загрузка демо-кадра и распознавание позы (MediaPipe Pose, on-device)…');
  }, [applyImageUrl, cleanupCameraResources, releaseBlobUrl]);

  const onStartCamera = useCallback(async () => {
    if (cameraOnRef.current || !activeRef.current) return;
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md || typeof md.getUserMedia !== 'function') {
      setStatus({
        tone: 'error',
        text: 'Камера недоступна в этом окружении: нужен браузер или WebView с getUserMedia и разрешением на камеру. Фото и демо-кадр работают офлайн.',
      });
      return;
    }
    // Токен сессии + флаг pending ставятся ДО await: повторный клик/фото/демо/скрытие/размонт
    // инвалидируют предыдущий pending, и его поток при резолве сразу останавливается.
    const token = cameraSessionRef.current + 1;
    cameraSessionRef.current = token;
    cameraStartingRef.current = true;
    setStatus({ tone: 'busy', text: 'Запрос доступа к камере…' });
    let stream: MediaStream;
    try {
      stream = await md.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    } catch {
      if (cameraSessionRef.current !== token || !mountedRef.current) return;
      cameraStartingRef.current = false;
      if (!activeRef.current) return;
      setStatus({
        tone: 'error',
        text: 'Камера недоступна: доступ не предоставлен или на устройстве нет камеры. Фото и демо-кадр работают офлайн.',
      });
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
      setStatus({ tone: 'error', text: 'Не удалось инициализировать предпросмотр камеры.' });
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
    setStatus({
      tone: 'info',
      text: 'Камера включена (предпросмотр на устройстве). Нажмите «Снять кадр», чтобы разобрать позу.',
    });
  }, [cleanupCameraResources, startCameraLoop]);

  const onStopCamera = useCallback(() => {
    cleanupCameraResources();
    setCameraOn(false);
    setStatus({ tone: 'info', text: 'Камера выключена. Можно загрузить фото, демо-кадр или включить камеру снова.' });
  }, [cleanupCameraResources]);

  const onCapture = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !cameraOnRef.current) {
      setStatus({ tone: 'error', text: 'Камера не активна — включите камеру, чтобы снять кадр.' });
      return;
    }
    const vw = video.videoWidth || 0;
    const vh = video.videoHeight || 0;
    if (!(vw > 0) || !(vh > 0)) {
      setStatus({
        tone: 'error',
        text: 'Кадр с камеры ещё не готов — подождите секунду и нажмите «Снять кадр» снова.',
      });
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
    setStatus({ tone: 'busy', text: 'Распознавание позы на кадре с камеры (MediaPipe Pose, on-device)…' });
    await runLandmarker(frame, seq);
  }, [cleanupCameraResources, runLandmarker]);

  const onSelectPose = useCallback((id: BodybuildingPoseId) => {
    setPoseId(id);
  }, []);

  const onExport = useCallback(
    async (format: 'json' | 'csv') => {
      if (!result) return;
      const isJson = format === 'json';
      const filename = isJson ? POSE_EXPORT_JSON_FILENAME : POSE_EXPORT_CSV_FILENAME;
      const mime = isJson ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
      let text: string;
      try {
        text = isJson ? buildPoseExportJson(result) : buildPoseExportCsv(result);
      } catch {
        setStatus({
          tone: 'error',
          text: `Не удалось сформировать файл ${filename}: ошибка сериализации результата.`,
        });
        return;
      }

      // APK (Capacitor WebView): <a download> может молча не сохранить файл — идём через
      // существующий мост apk-share (Filesystem Documents + системный Share), без сети.
      if (isNativeApp()) {
        setStatus({ tone: 'busy', text: `Сохранение ${filename} (APK: Документы/Share)…` });
        try {
          const outcome = await saveTextFileApk(filename, text, mime);
          if (!mountedRef.current) return;
          if (outcome === 'saved' || outcome === 'shared' || outcome === 'copied') {
            setStatus({ tone: 'ok', text: `Файл ${filename} передан/сохранён (APK), без сети.` });
          } else {
            setStatus({
              tone: 'error',
              text: `Не удалось сохранить файл ${filename} (APK): хранилище или системный Share недоступны.`,
            });
          }
        } catch {
          if (!mountedRef.current) return;
          setStatus({
            tone: 'error',
            text: `Не удалось сохранить файл ${filename} (APK): хранилище или системный Share недоступны.`,
          });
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
          setStatus({
            tone: 'error',
            text: `Не удалось сформировать файл ${filename}: Blob/URL.createObjectURL недоступны в этом окружении.`,
          });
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
        setStatus({ tone: 'ok', text: `Скачивание ${filename} начато локально (без сети).` });
      } catch {
        setStatus({
          tone: 'error',
          text: `Не удалось сформировать файл ${filename}: Blob/URL.createObjectURL недоступны в этом окружении.`,
        });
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
    [result],
  );

  const poseDef = POSE_DEFINITIONS[poseId];
  const viewHintRu = poseViewHintRu(poseId);
  const plate = buildVerdictPlate(result, busy, status);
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
    pushChip('leftElbow', 'Локоть Л', 13, result.angles.leftElbow, 'bp-angle-chip--left', 'elbow_left');
    pushChip('rightElbow', 'Локоть П', 14, result.angles.rightElbow, 'bp-angle-chip--right', 'elbow_right');
    pushChip('leftShoulder', 'Плечо Л', 11, result.angles.leftShoulder, 'bp-angle-chip--below-left', 'shoulder_left');
    pushChip(
      'rightShoulder',
      'Плечо П',
      12,
      result.angles.rightShoulder,
      'bp-angle-chip--below-right',
      'shoulder_right',
    );
    return chips;
  }, [landmarks, result, stageRect]);

  const fmt = (v: number | null | undefined) => formatPoseAngleRu(v);

  return (
    <section className="bp-panel" data-testid="biomech-poses-panel" aria-label="Разбор позы бодибилдинга">
      <header className="bp-head">
        <div className="bp-head-main">
          <span className="bp-crumb-icon" aria-hidden="true">
            ◎
          </span>
          <div className="bp-head-text">
            <div className="bp-kicker">ПОЗЫ · БОДИБИЛДИНГ</div>
            <h3 className="bp-title">Разбор позы</h3>
            <p className="bp-subtitle">
              Оценка позы по 33 точкам MediaPipe Pose: углы, симметрия L/R и подсказки — локально на устройстве.
            </p>
          </div>
        </div>
        <ul className="bp-chips" aria-label="Особенности инструмента">
          <li className="bp-chip bp-chip--cyan">on-device</li>
          <li className="bp-chip">MediaPipe Pose 33 точки</li>
          <li className="bp-chip bp-chip--green">офлайн</li>
        </ul>
      </header>

      <div className="bp-tabs" role="group" aria-label="Выбор позы">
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
              <span className="bp-tab-label">{def.labelRu}</span>
              <span className="bp-tab-kind">
                {def.kind === 'reference'
                  ? 'ориентиры'
                  : def.kind === 'measure'
                    ? 'измерения · без вердикта'
                    : 'без вердикта'}
              </span>
            </button>
          );
        })}
      </div>
      <p className="bp-pose-note" data-testid="bp-pose-note">
        {poseDef.referenceNoteRu}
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
              aria-label="Кадр для разбора позы: фото или кадр камеры с наложенным скелетом MediaPipe Pose и углами"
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
                <p className="bp-stage-empty-title">Загрузите фото или включите камеру</p>
                <p className="bp-stage-empty-sub">
                  Кадр в полный рост, {viewHintRu}, руки видны полностью, ровный свет. Обработка — на устройстве.
                </p>
              </div>
            )}
            <video ref={videoRef} className="bp-video" playsInline muted aria-hidden="true" tabIndex={-1} />
          </div>

          <div className="bp-stage-foot">
            <span className="bp-stage-foot-item">Скелет MediaPipe Pose · 33 точки</span>
            <span className="bp-stage-foot-item">Скрининг, не судейство</span>
          </div>
        </div>

        <aside className="bp-inspector" aria-label="Инспектор позы">
          <div className="bp-card bp-controls">
            <div className="bp-card-head">
              <span className="bp-kicker">ИСТОЧНИК КАДРА</span>
              <span className="bp-card-sub">Фото не покидает устройство</span>
            </div>
            <div className="bp-source-actions">
              <input
                id={fileInputId}
                data-testid="bp-file"
                className="bp-file-input"
                type="file"
                accept="image/*"
                aria-label="Выбрать фото для разбора позы"
                onChange={onFileChange}
              />
              <label htmlFor={fileInputId} className="bp-btn bp-btn--primary bp-btn--file">
                Загрузить фото
              </label>
              <button
                type="button"
                className="bp-btn"
                data-testid="bp-camera"
                aria-pressed={cameraOn}
                onClick={cameraOn ? onStopCamera : () => void onStartCamera()}
              >
                {cameraOn ? 'Остановить камеру' : 'Камера'}
              </button>
              {cameraOn && (
                <button
                  type="button"
                  className="bp-btn bp-btn--primary"
                  data-testid="bp-capture"
                  onClick={() => void onCapture()}
                >
                  Снять кадр
                </button>
              )}
              <button type="button" className="bp-btn bp-btn--ghost" data-testid="bp-demo" onClick={onDemoClick}>
                Демо-кадр
              </button>
            </div>
            <p
              className={`bp-status bp-status--${status.tone}`}
              data-testid="bp-status"
              role="status"
              aria-live="polite"
            >
              {status.text}
            </p>
          </div>

          <div className="bp-card bp-export" data-testid="bp-export">
            <div className="bp-card-head">
              <span className="bp-kicker">ЭКСПОРТ РЕЗУЛЬТАТА</span>
              <span className="bp-card-sub">Локально, без сети · JSON/CSV с кириллицей</span>
            </div>
            <div className="bp-export-actions">
              <button
                type="button"
                className="bp-btn"
                data-testid="bp-export-json"
                disabled={!result}
                onClick={() => void onExport('json')}
              >
                Экспорт JSON
              </button>
              <button
                type="button"
                className="bp-btn"
                data-testid="bp-export-csv"
                disabled={!result}
                onClick={() => void onExport('csv')}
              >
                Экспорт CSV
              </button>
            </div>
            {!result && <p className="bp-card-empty">Экспорт станет доступен после распознавания кадра.</p>}
          </div>

          {result && poseDef.kind === 'reference' && result.criteria.length > 0 && (
            <div className="bp-card" data-testid="bp-criteria">
              <div className="bp-card-head">
                <span className="bp-kicker">КРИТЕРИИ · {poseDef.labelRu.toUpperCase()}</span>
                <span className="bp-card-sub">
                  {poseDef.id === 'double_biceps_back'
                    ? 'Пороги перенесены с переднего ракурса прототипа — не судейская оценка'
                    : 'Ориентиры референсного прототипа — не судейские нормы'}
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
                        <span className="bp-criterion-label">{c.labelRu}</span>
                        <span className="bp-criterion-value">{fmt(c.valueDeg)}</span>
                      </div>
                      <div className="bp-criterion-req">
                        Ориентир: {c.requiredRu} · {SEVERITY_WORD_RU[c.severity]}
                      </div>
                      <div className="bp-criterion-note">{c.noteRu}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result && result.poseId === 'free' && (
            <div className="bp-card bp-free-card" data-testid="bp-free-note">
              <span className="bp-kicker">СВОБОДНАЯ ПОЗА</span>
              <p className="bp-free-title">Свободная поза: измерения без вердикта</p>
              <p className="bp-card-sub">
                Вердикт «хорошо/исправить» не выносится; доступные углы и разница L/R показаны ниже.
              </p>
            </div>
          )}

          {result && poseDef.kind === 'measure' && result.verdict === 'neutral' && (
            <div className="bp-card bp-free-card bp-measure-card" data-testid="bp-measure-note">
              <span className="bp-kicker">ИЗМЕРЕНИЯ БЕЗ ВЕРДИКТА</span>
              <p className="bp-free-title">«{poseDef.labelRu}»: измерения без вердикта</p>
              <p className="bp-card-sub">
                Ориентиры не калиброваны; только измерения, без оценки. Доступные углы и разница L/R показаны ниже;
                вердикт «хорошо/исправить» не выносится.
              </p>
            </div>
          )}

          {result && result.poseId === 'free' && result.criteria.length > 0 && (
            <div className="bp-card" data-testid="bp-criteria">
              <div className="bp-card-head">
                <span className="bp-kicker">ИЗМЕРЕНИЯ · СВОБОДНАЯ ПОЗА</span>
                <span className="bp-card-sub">Без оценки и без порогов</span>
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
                        <span className="bp-criterion-label">{c.labelRu}</span>
                        <span className="bp-criterion-value">{fmt(c.valueDeg)}</span>
                      </div>
                      <div className="bp-criterion-req">{c.requiredRu}</div>
                      <div className="bp-criterion-note">{c.noteRu}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="bp-card" data-testid="bp-angles">
            <div className="bp-card-head">
              <span className="bp-kicker">УГЛЫ И СИММЕТРИЯ L/R</span>
              <span className="bp-card-sub">Δ — разница лево/право; ≤15° — эвристика приложения, не норматив</span>
            </div>
            <table className="bp-table">
              <thead>
                <tr>
                  <th scope="col">Угол</th>
                  <th scope="col">Лево</th>
                  <th scope="col">Право</th>
                  <th scope="col">Δ L/R</th>
                </tr>
              </thead>
              <tbody>
                <tr data-testid="bp-angle-row-elbow">
                  <th scope="row">
                    Локоть <span className="bp-th-sub">плечо–локоть–запястье</span>
                  </th>
                  <td>{fmt(result?.angles.leftElbow)}</td>
                  <td>{fmt(result?.angles.rightElbow)}</td>
                  <td>{fmt(result?.symmetry.elbowDelta)}</td>
                </tr>
                <tr data-testid="bp-angle-row-shoulder">
                  <th scope="row">
                    Плечо <span className="bp-th-sub">локоть–плечо–плечо</span>
                  </th>
                  <td>{fmt(result?.angles.leftShoulder)}</td>
                  <td>{fmt(result?.angles.rightShoulder)}</td>
                  <td>{fmt(result?.symmetry.shoulderDelta)}</td>
                </tr>
                {showLegRows && (
                  <>
                    <tr data-testid="bp-angle-row-knee">
                      <th scope="row">
                        Колено <span className="bp-th-sub">бедро–колено–лодыжка</span>
                      </th>
                      <td>{fmt(result?.angles.leftKnee)}</td>
                      <td>{fmt(result?.angles.rightKnee)}</td>
                      <td>{fmt(result?.symmetry.kneeDelta)}</td>
                    </tr>
                    <tr data-testid="bp-angle-row-hip">
                      <th scope="row">
                        ТБС <span className="bp-th-sub">плечо–бедро–колено</span>
                      </th>
                      <td>{fmt(result?.angles.leftHip)}</td>
                      <td>{fmt(result?.angles.rightHip)}</td>
                      <td>{fmt(result?.symmetry.hipDelta)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
            {!result && <p className="bp-card-empty">Углы появятся после распознавания кадра.</p>}
          </div>

          {result && result.warningsRu.length > 0 && (
            <div className="bp-card bp-warnings" data-testid="bp-warnings">
              <span className="bp-kicker bp-kicker--warn">ПРЕДУПРЕЖДЕНИЯ</span>
              <ul className="bp-bullets">
                {result.warningsRu.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {result && (
            <div className="bp-card" data-testid="bp-tips">
              <span className="bp-kicker">ПОДСКАЗКИ</span>
              <ul className="bp-bullets bp-bullets--tips">
                {result.tipsRu.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>
          )}

          {!result && (
            <div className="bp-card" data-testid="bp-howto">
              <span className="bp-kicker">КАК СНЯТЬ КАДР</span>
              <ul className="bp-bullets">
                <li>Полный рост, {viewHintRu}, камера примерно на уровне груди.</li>
                <li>Плечи, локти и запястья полностью в кадре, без обрезки по краям.</li>
                <li>Ровный свет без жёстких теней; фон не сливается с телом.</li>
              </ul>
            </div>
          )}
        </aside>
      </div>

      <footer className="bp-footer">
        <div className="bp-disclaimer" data-testid="bp-disclaimer" role="note">
          <p className="bp-disclaimer-main">
            Скрининговая оценка позы, не судейская оценка и не медицинская диагностика/рекомендация.
          </p>
          <p className="bp-disclaimer-sub">
            При боли или травме остановитесь и обратитесь к врачу. Фото обрабатывается локально на устройстве и не
            отправляется в сеть.
          </p>
        </div>
        <p className="bp-source" data-testid="bp-source-note">
          {BODYBUILDING_POSES_SOURCE_NOTE}
        </p>
      </footer>
    </section>
  );
}

export default BiomechanicsPosesPanel;
