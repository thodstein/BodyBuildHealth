/**
 * BiomechanicsVideoStage.tsx — сцена видеоразбора «Моё видео» (dark blueprint, пара к Motion Studio):
 *  - реальный ролик MP4/MOV (<video controls>) + SVG-оверлей скелета 33 точек и грифа по текущему кадру;
 *  - синтетическое демо: SVG-сцена по rawFrames[frameIdx] (скелет, линия/маркер грифа, траектория грифа);
 *  - HUD: кадр/PTS, плоскость, валидность, оценка, дефекты текущего кадра;
 *  - пустое состояние без выдуманных цифр; честная подпись, если для кадра нет landmark-данных.
 *
 * Только данные результата CV-пайплайна (result/rawFrames), без внешних URL/шрифтов/картинок.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CvAnalysisResult, CvFrameInput, CvTelemetryFrame } from '../../../engines/biomechanics/cv-pipeline';
import type { RepPhaseName } from '../../../engines/biomechanics/cv-rep-analysis';
import type { DetectedDefect } from '../../../engines/biomechanics/scoring';
import type { WhatIfPosePoint } from '../../../engines/biomechanics/video-whatif';
import { computeOverlayAngles } from './BiomechanicsVideoOverlay';
import { useBiomechT } from './BiomechanicsI18n';

export type VideoDemoVariant = 'ideal' | 'butt_wink' | 'frontal' | 'bench_pause';

/** Суставы, доступные для drag-правки на сцене (сгибание/разгибание, + = сгибание). */
export type WhatIfJointDragKind = 'elbow' | 'knee' | 'hip';

export interface VideoWhatIfStageProps {
  active: boolean;
  /** Правленая поза (нормированные 0..1 координаты MediaPipe 33 точки) из computeVideoWhatIf. */
  editedPose: WhatIfPosePoint[] | null;
  /** Призрак фактической позы (OriginalTrack) для сравнения «Факт → Правка». */
  ghostPose: WhatIfPosePoint[] | null;
  /**
   * Колбэк drag-хэндла: дельта сгибания в градусах, + = сгибание (угол сустава уменьшился),
   * − = разгибание. Правка движка bilateral (применяется к обеим сторонам).
   */
  onJointDrag?: (joint: WhatIfJointDragKind, side: 'L' | 'R', deltaDeg: number) => void;
}

export interface BiomechanicsVideoStageProps {
  videoUrl: string | null;
  fileName: string;
  videoRef: React.RefObject<HTMLVideoElement>;
  result: CvAnalysisResult | null;
  rawFrames: CvFrameInput[];
  frameIdx: number;
  frame: CvTelemetryFrame | null;
  activeDefects: DetectedDefect[];
  validity: { valid: number; low: number; na: number; total: number };
  synthetic: boolean;
  busy: boolean;
  progress: number;
  nudgeX: number;
  nudgeY: number;
  onRunDemo: (variant: VideoDemoVariant) => void;
  /** Video What-If: призрак факта, правленая поза и перетаскиваемые хэндлы (опционально). */
  whatIf?: VideoWhatIfStageProps;
  /**
   * HUD повтора (docs/2, опционально): фаза текущего повтора, балл повтора 0–100, номер/число
   * повторов и текущая скорость. Без этих props HUD выводится байт-в-байт как раньше.
   */
  repPhase?: RepPhaseName | null;
  repScore?: number | null;
  repIndex?: number | null;
  repCount?: number | null;
  speedMps?: number | null;
}

const SCENE_W = 640;
const SCENE_H = 360;

/** Пары MediaPipe Pose (33 точки) для скелета; лицо/кисти — минимальный контур. */
const POSE_LINKS: Array<[number, number]> = [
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
  [27, 29],
  [29, 31],
  [28, 30],
  [30, 32],
  [27, 31],
  [28, 32],
  [15, 17],
  [15, 19],
  [15, 21],
  [16, 18],
  [16, 20],
  [16, 22],
];

/** Ключевые суставы (плечи/локти/запястья/ТБС/колени/голеностопы) — акцентные маркеры. */
const KEY_JOINTS = new Set([11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]);

/** Подписи фаз повтора (EN — коды спеки: stretch / pull / squeeze / lower). */
const REP_PHASE_LABEL_RU: Record<RepPhaseName, string> = {
  stretch: 'растяжение',
  pull: 'тяга',
  squeeze: 'фиксация',
  lower: 'опускание',
};

const EMPTY_DEMOS: Array<{ variant: VideoDemoVariant; suffix: string; label: string; labelEn: string }> = [
  { variant: 'ideal', suffix: 'ideal', label: 'Эталонный присед', labelEn: 'Reference squat' },
  { variant: 'butt_wink', suffix: 'wink', label: 'Butt Wink', labelEn: 'Butt Wink' },
  { variant: 'frontal', suffix: 'frontal', label: 'Фронтальный вальгус', labelEn: 'Frontal knee valgus' },
  { variant: 'bench_pause', suffix: 'bench', label: 'Жим с паузой', labelEn: 'Paused bench press' },
];

function scoreClass(total: number): string {
  if (total >= 80) return 'bv-score-pill--good';
  if (total >= 65) return 'bv-score-pill--mid';
  return 'bv-score-pill--low';
}

function degText(v: unknown): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v)}°` : '—';
}

function numText(v: unknown, digits = 2): string {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '—';
}

interface SceneGeometry {
  links: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  dots: Array<{ i: number; x: number; y: number; key: boolean }>;
  /** Подписи углов в тёмных капсулах (значения °, та же формула, что в CV-пайплайне). */
  angleLabels: Array<{ key: string; text: string; bx: number; by: number; bw: number }>;
  bar: { x: number; y: number } | null;
  barShift: { x: number; y: number } | null;
  trail: string;
  trailPoints: number;
  floorY: number | null;
}

const clampScene = (v: number, lo: number, hi: number): number => (hi < lo ? lo : Math.min(hi, Math.max(lo, v)));

/** Хэндлы суставов What-If: точка сустава B и соседние точки A/C для угла A–B–C. */
const WHATIF_HANDLES: ReadonlyArray<{
  joint: WhatIfJointDragKind;
  side: 'L' | 'R';
  jointIdx: number;
  aIdx: number;
  cIdx: number;
  label: string;
  labelEn: string;
}> = [
  { joint: 'elbow', side: 'L', jointIdx: 13, aIdx: 11, cIdx: 15, label: 'Локоть левый', labelEn: 'Left elbow' },
  { joint: 'elbow', side: 'R', jointIdx: 14, aIdx: 12, cIdx: 16, label: 'Локоть правый', labelEn: 'Right elbow' },
  { joint: 'knee', side: 'L', jointIdx: 25, aIdx: 23, cIdx: 27, label: 'Колено левое', labelEn: 'Left knee' },
  { joint: 'knee', side: 'R', jointIdx: 26, aIdx: 24, cIdx: 28, label: 'Колено правое', labelEn: 'Right knee' },
  { joint: 'hip', side: 'L', jointIdx: 23, aIdx: 11, cIdx: 25, label: 'ТБС левое', labelEn: 'Left hip' },
  { joint: 'hip', side: 'R', jointIdx: 24, aIdx: 12, cIdx: 26, label: 'ТБС правое', labelEn: 'Right hip' },
];

function angleAtDeg(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (n1 < 1e-9 || n2 < 1e-9) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (n1 * n2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Размеры кадра для What-If — те же fallback, что передаёт панель в computeVideoWhatIf. */
function whatIfFrameDims(raw: CvFrameInput | undefined): { fw: number; fh: number } {
  return {
    fw: raw && raw.width > 0 ? raw.width : 360,
    fh: raw && raw.height > 0 ? raw.height : 640,
  };
}

/** Нормированная точка (0..1) позы What-If → координаты SVG-сцены (contain-fit кадра в viewBox). */
function whatIfPointToScene(
  pose: WhatIfPosePoint[] | null | undefined,
  idx: number,
  fw: number,
  fh: number,
): { x: number; y: number } | null {
  const p = pose && pose.length >= 33 ? pose[idx] : undefined;
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if ((p.visibility ?? 1) < 0.5) return null;
  const scale = Math.min(SCENE_W / fw, SCENE_H / fh);
  const offX = (SCENE_W - fw * scale) / 2;
  const offY = (SCENE_H - fh * scale) / 2;
  return { x: offX + p.x * fw * scale, y: offY + p.y * fh * scale };
}

/** Координаты указателя (clientX/Y) → координаты viewBox SVG с учётом contain-fit (xMidYMid meet). */
function clientToSceneCoords(svg: SVGSVGElement | null, clientX: number, clientY: number): { x: number; y: number } {
  let left = 0;
  let top = 0;
  let rw = 0;
  let rh = 0;
  try {
    const rect = svg?.getBoundingClientRect?.();
    if (rect) {
      left = rect.left;
      top = rect.top;
      rw = rect.width;
      rh = rect.height;
    }
  } catch {
    /* геометрия недоступна (jsdom) — координаты 1:1 с viewBox */
  }
  const vw = rw > 0 ? rw : SCENE_W;
  const vh = rh > 0 ? rh : SCENE_H;
  const scale = Math.min(vw / SCENE_W, vh / SCENE_H) || 1;
  const offX = (vw - SCENE_W * scale) / 2;
  const offY = (vh - SCENE_H * scale) / 2;
  const cx = Number.isFinite(clientX) ? clientX : 0;
  const cy = Number.isFinite(clientY) ? clientY : 0;
  return { x: (cx - left - offX) / scale, y: (cy - top - offY) / scale };
}

interface WhatIfScenePt {
  x: number;
  y: number;
  vis: boolean;
}

interface WhatIfSceneGeometry {
  ghostLinks: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  editedLinks: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  handles: Array<{ key: string; joint: WhatIfJointDragKind; side: 'L' | 'R'; x: number; y: number; label: string }>;
}

export const BiomechanicsVideoStage: React.FC<BiomechanicsVideoStageProps> = ({
  videoUrl,
  fileName,
  videoRef,
  result,
  rawFrames,
  frameIdx,
  frame,
  activeDefects,
  validity,
  synthetic,
  busy,
  progress,
  nudgeX,
  nudgeY,
  onRunDemo,
  whatIf,
  repPhase = null,
  repScore = null,
  repIndex = null,
  repCount = null,
  speedMps = null,
}) => {
  const { locale, L } = useBiomechT();
  const raw = rawFrames[frameIdx];
  const landmarks = raw?.landmarks;
  const hasLandmarks = !!landmarks && landmarks.length >= 33 && landmarks.some((l) => (l.visibility ?? 0) >= 0.5);
  const showVideo = !!videoUrl && !synthetic;
  const showEmpty = !result && !videoUrl;
  const frameCount = result ? result.frames.length : 0;

  const scene: SceneGeometry | null = useMemo(() => {
    if (!raw) return null;
    const fw = raw.width > 0 ? raw.width : SCENE_W;
    const fh = raw.height > 0 ? raw.height : SCENE_H;
    // Contain-fit кадра в viewBox 640×360: координаты кадра сохраняют пропорции (letterbox по краям).
    const scale = Math.min(SCENE_W / fw, SCENE_H / fh);
    const offX = (SCENE_W - fw * scale) / 2;
    const offY = (SCENE_H - fh * scale) / 2;
    const xOf = (x: number) => offX + x * fw * scale;
    const yOf = (y: number) => offY + y * fh * scale;

    const lms = raw.landmarks ?? [];
    const pts = lms.length >= 33 ? lms.map((p) => ({ x: xOf(p.x), y: yOf(p.y), vis: (p.visibility ?? 1) >= 0.5 })) : [];
    const links: SceneGeometry['links'] = [];
    if (pts.length >= 33) {
      for (const [a, b] of POSE_LINKS) {
        const p1 = pts[a];
        const p2 = pts[b];
        if (p1 && p2 && p1.vis && p2.vis) links.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
      }
    }
    const dots: SceneGeometry['dots'] = [];
    pts.forEach((p, i) => {
      if (p.vis) dots.push({ i, x: p.x, y: p.y, key: KEY_JOINTS.has(i) });
    });

    // Подписи углов (колено/ТБС/голеностоп/локоть) с тёмной подложкой и защитой от наложения.
    const angleLabels: SceneGeometry['angleLabels'] = [];
    if (pts.length >= 33 && raw.landmarks) {
      const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
      for (const a of computeOverlayAngles(raw.landmarks, fw, fh, locale)) {
        const p = pts[a.jointIndex];
        if (!p || !p.vis) continue;
        const bw = Math.round(a.label.length * 6.8 + 14);
        const bh = 20;
        const preferLeft = p.x > SCENE_W * 0.55;
        const bx = clampScene(Math.round(p.x + (preferLeft ? -bw - 10 : 10)), 4, SCENE_W - bw - 4);
        let by = clampScene(Math.round(p.y - bh - 8), 4, SCENE_H - bh - 4);
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const hit = placed.some(
            (q) => !(bx + bw + 3 <= q.x || q.x + q.w + 3 <= bx || by + bh + 3 <= q.y || q.y + q.h + 3 <= by),
          );
          if (!hit) break;
          by = clampScene(by - bh - 4, 4, SCENE_H - bh - 4);
        }
        placed.push({ x: bx, y: by, w: bw, h: bh });
        angleLabels.push({ key: `${a.key}-${a.side}`, text: a.label, bx, by, bw });
      }
    }

    let bar: SceneGeometry['bar'] = null;
    let barShift: SceneGeometry['barShift'] = null;
    const barPx = raw.barPx;
    if (barPx && Number.isFinite(barPx.x) && Number.isFinite(barPx.y)) {
      bar = { x: xOf(barPx.x), y: yOf(barPx.y) };
      const sx = (nudgeX || 0) * scale;
      const sy = (nudgeY || 0) * scale;
      if (sx !== 0 || sy !== 0) barShift = { x: bar.x + sx, y: bar.y + sy };
    }

    // Траектория грифа по кадрам (только для кадров с barPx — без выдумок).
    let trail = '';
    let trailPoints = 0;
    for (let i = 0; i < rawFrames.length; i += 1) {
      const b = rawFrames[i]?.barPx;
      if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      trail += `${trail ? ' L' : 'M'}${xOf(b.x).toFixed(1)} ${yOf(b.y).toFixed(1)}`;
      trailPoints += 1;
    }

    // Линия пола — по самым низким видимым точкам стоп/голеностопов кадра.
    let floorY: number | null = null;
    for (const idx of [27, 28, 29, 30, 31, 32]) {
      const p = pts[idx];
      if (p && p.vis) floorY = floorY == null ? p.y : Math.max(floorY, p.y);
    }
    if (floorY != null) floorY = Math.min(SCENE_H - 4, floorY + 5);

    return { links, dots, angleLabels, bar, barShift, trail, trailPoints, floorY };
  }, [raw, rawFrames, nudgeX, nudgeY, locale]);

  const repPhaseLabel = repPhase ? L(REP_PHASE_LABEL_RU[repPhase], repPhase) : null;
  const repScoreValue = typeof repScore === 'number' && Number.isFinite(repScore) ? repScore : null;
  const speedValue = typeof speedMps === 'number' && Number.isFinite(speedMps) ? speedMps : null;
  const showRepHud = !!repPhaseLabel || repScoreValue != null || speedValue != null;
  const speedText =
    speedValue != null ? `${speedValue.toFixed(2).replace('.', locale === 'ru' ? ',' : '.')} ${L('м/с', 'm/s')}` : '';

  const hasScene = !!scene && (hasLandmarks || !!scene.bar);
  // SVG сцены реально смонтирован (зависимость эффекта замера ширины: при result=null и повторном
  // анализе узел пересоздаётся, а hasScene не меняется — наблюдатель обязан переподключиться).
  const svgReady = !!(result && frame && scene && hasScene);

  // ── Video What-If: призрак факта, правленая поза и drag-хэндлы суставов ──
  const svgRef = useRef<SVGSVGElement | null>(null);
  const whatIfDragRef = useRef<{ joint: WhatIfJointDragKind; side: 'L' | 'R'; pointerId?: number } | null>(null);
  const [whatIfDragKey, setWhatIfDragKey] = useState<string | null>(null);
  // Ширина сцены в CSS px: радиус зоны попадания хэндла считаем от неё (на телефоне ≥44 CSS px, viewBox 640×360).
  const [stageWidth, setStageWidth] = useState(0);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const measure = () => setStageWidth(el.clientWidth || 0);
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [svgReady]);
  const whatIfHitR = stageWidth > 0 ? Math.max(28, Math.min(46, Math.ceil((22 * SCENE_W) / stageWidth))) : 28;

  // Сброс drag при уходе с активной What-If-сцены и при отпускании указателя вне хэндла (без «залипшего» drag).
  useEffect(() => {
    const endDrag = () => {
      if (!whatIfDragRef.current) return;
      whatIfDragRef.current = null;
      setWhatIfDragKey(null);
    };
    if (!whatIf?.active) {
      endDrag();
      return undefined;
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, [whatIf?.active]);

  const whatIfGeom = useMemo<WhatIfSceneGeometry | null>(() => {
    if (!whatIf || !whatIf.active || !raw) return null;
    const { fw, fh } = whatIfFrameDims(raw);
    const scale = Math.min(SCENE_W / fw, SCENE_H / fh);
    const offX = (SCENE_W - fw * scale) / 2;
    const offY = (SCENE_H - fh * scale) / 2;
    const mapPose = (pose: WhatIfPosePoint[] | null): WhatIfScenePt[] => {
      if (!pose || pose.length < 33) return [];
      const out: WhatIfScenePt[] = [];
      for (let i = 0; i < 33; i += 1) {
        const p = pose[i];
        const ok = !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= 0.5;
        out.push(
          ok && p ? { x: offX + p.x * fw * scale, y: offY + p.y * fh * scale, vis: true } : { x: 0, y: 0, vis: false },
        );
      }
      return out;
    };
    const linksOf = (pts: WhatIfScenePt[]): WhatIfSceneGeometry['ghostLinks'] => {
      const links: WhatIfSceneGeometry['ghostLinks'] = [];
      if (pts.length < 33) return links;
      for (const [a, b] of POSE_LINKS) {
        const p1 = pts[a];
        const p2 = pts[b];
        if (p1 && p2 && p1.vis && p2.vis) links.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
      }
      return links;
    };
    const editedPts = mapPose(whatIf.editedPose);
    const ghostPts = mapPose(whatIf.ghostPose);
    const handlePts = editedPts.some((p) => p.vis) ? editedPts : ghostPts;
    const handles: WhatIfSceneGeometry['handles'] = [];
    if (handlePts.length >= 33) {
      for (const h of WHATIF_HANDLES) {
        const p = handlePts[h.jointIdx];
        if (p && p.vis) {
          handles.push({
            key: `${h.joint}-${h.side}`,
            joint: h.joint,
            side: h.side,
            x: p.x,
            y: p.y,
            label: L(h.label, h.labelEn),
          });
        }
      }
    }
    const ghostLinks = linksOf(ghostPts);
    const editedLinks = linksOf(editedPts);
    if (ghostLinks.length === 0 && editedLinks.length === 0 && handles.length === 0) return null;
    return { ghostLinks, editedLinks, handles };
  }, [whatIf, raw, L]);

  const whatIfPosePoints = (): WhatIfPosePoint[] | null => {
    if (!whatIf?.active) return null;
    if (whatIf.editedPose && whatIf.editedPose.length >= 33) return whatIf.editedPose;
    if (whatIf.ghostPose && whatIf.ghostPose.length >= 33) return whatIf.ghostPose;
    return null;
  };

  const onWhatIfHandleDown = (joint: WhatIfJointDragKind, side: 'L' | 'R', e: React.PointerEvent<SVGElement>) => {
    if (!whatIf?.active) return;
    // Правый/средний клик мыши не начинает drag (контекстное меню/перетаскивание — не наша правка).
    if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;
    const pose = whatIfPosePoints();
    const h = WHATIF_HANDLES.find((x) => x.joint === joint && x.side === side);
    if (!pose || !h) return;
    const { fw, fh } = whatIfFrameDims(raw);
    const a = whatIfPointToScene(pose, h.aIdx, fw, fh);
    const b = whatIfPointToScene(pose, h.jointIdx, fw, fh);
    const c = whatIfPointToScene(pose, h.cIdx, fw, fh);
    if (!a || !b || !c) return;
    whatIfDragRef.current = { joint, side, pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined };
    setWhatIfDragKey(`${joint}-${side}`);
    try {
      // Фокус на хэндле — после drag клавиатура (←/→/Enter) продолжает работать с тем же суставом.
      (e.currentTarget as SVGElement).focus?.();
    } catch {
      /* focus недоступен (jsdom) */
    }
    try {
      const target = e.currentTarget as SVGElement & { setPointerCapture?: (id: number) => void };
      if (typeof target.setPointerCapture === 'function' && typeof e.pointerId === 'number') {
        target.setPointerCapture(e.pointerId);
      }
    } catch {
      /* pointer capture недоступен (jsdom) — drag продолжается событиями на хэндле */
    }
    e.preventDefault();
  };

  const onWhatIfHandleMove = (e: React.PointerEvent<SVGElement>) => {
    const drag = whatIfDragRef.current;
    if (!drag || !whatIf?.active || !whatIf.onJointDrag) return;
    // Отпущенная кнопка мыши (pointerType=mouse, buttons === 0) — drag завершён (touch/pen — по pointerup/cancel).
    if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) {
      whatIfDragRef.current = null;
      setWhatIfDragKey(null);
      return;
    }
    if (drag.pointerId !== undefined && typeof e.pointerId === 'number' && e.pointerId !== drag.pointerId) return;
    const pose = whatIfPosePoints();
    const h = WHATIF_HANDLES.find((x) => x.joint === drag.joint && x.side === drag.side);
    if (!pose || !h) return;
    const { fw, fh } = whatIfFrameDims(raw);
    const a = whatIfPointToScene(pose, h.aIdx, fw, fh);
    const b = whatIfPointToScene(pose, h.jointIdx, fw, fh);
    const c = whatIfPointToScene(pose, h.cIdx, fw, fh);
    if (!a || !b || !c) return;
    const pointer = clientToSceneCoords(svgRef.current, e.clientX, e.clientY);
    const currentAngle = angleAtDeg(a, b, c);
    // Указатель задаёт желаемое положение сустава: угол A–pointer–C. Уменьшение угла = сгибание (+).
    const desiredAngle = angleAtDeg(a, pointer, c);
    let delta = currentAngle - desiredAngle;
    if (!Number.isFinite(delta)) return;
    delta = Math.max(-45, Math.min(45, delta));
    delta = Math.round(delta * 10) / 10;
    if (Math.abs(delta) < 0.2) return;
    whatIf.onJointDrag(drag.joint, drag.side, delta);
    e.preventDefault();
  };

  const onWhatIfHandleUp = (e: React.PointerEvent<SVGElement>) => {
    if (!whatIfDragRef.current) return;
    whatIfDragRef.current = null;
    setWhatIfDragKey(null);
    try {
      const target = e.currentTarget as SVGElement & { releasePointerCapture?: (id: number) => void };
      if (typeof target.releasePointerCapture === 'function' && typeof e.pointerId === 'number') {
        target.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* pointer capture недоступен */
    }
  };

  const onWhatIfHandleKey = (joint: WhatIfJointDragKind, side: 'L' | 'R', e: React.KeyboardEvent<SVGElement>) => {
    if (!whatIf?.active || !whatIf.onJointDrag) return;
    const step =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown'
        ? -2
        : e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar'
          ? 2
          : 0;
    if (step === 0) return;
    e.preventDefault();
    // Клавиатура: ←/↓ — разгибание (−2°), →/↑ и Enter/Space — сгибание (+2°), доступно с Tab.
    whatIf.onJointDrag(joint, side, step);
  };

  return (
    <div
      className="bv-stage"
      data-testid="biomech-video-stage"
      data-state={result ? 'ready' : 'idle'}
      data-synthetic={synthetic ? 'true' : 'false'}
      data-frame-index={frameIdx}
      data-pose={hasLandmarks ? 'true' : 'false'}
    >
      <div className="bv-stage-head">
        <div className="bv-stage-id">
          <div className="bv-kicker">
            {L('Сцена разбора', 'Analysis scene')} ·{' '}
            {synthetic
              ? L('синтетический трек', 'synthetic track')
              : showVideo
                ? L('видео MP4/MOV', 'MP4/MOV video')
                : videoUrl
                  ? L('видео загружено', 'video loaded')
                  : L('ожидание видео', 'awaiting video')}
          </div>
          <div className="bv-stage-sub">
            {result && frame
              ? L(
                  `${result.planeView} · ${frameCount} кадров · ${result.meanFps} fps (PTS/VFR)`,
                  `${result.planeView} · ${frameCount} ${frameCount === 1 ? 'frame' : 'frames'} · ${result.meanFps} fps (PTS/VFR)`,
                )
              : videoUrl
                ? L(
                    `${fileName || 'ролик'} · нажмите «Анализировать видео» (on-device)`,
                    `${fileName || 'clip'} · press “Analyze video” (on-device)`,
                  )
                : L(
                    'On-device CV · MediaPipe Pose 33 точки · без выгрузки видео',
                    'On-device CV · MediaPipe Pose 33 points · no video upload',
                  )}
          </div>
        </div>
        <div className="bv-stage-badges">
          {result && (
            <span className={`bv-score-pill ${scoreClass(result.score.total)}`} data-testid="biomech-video-hud-score">
              {L(
                `Оценка ${Math.round(result.score.total)} · ${result.score.grade}`,
                `Score ${Math.round(result.score.total)} · ${result.score.grade}`,
              )}
            </span>
          )}
          {result && frame && (
            <span className="bv-chip bv-chip--cyan">
              {L(`Валидность ${validity.valid}/${validity.total}`, `Validity ${validity.valid}/${validity.total}`)}
            </span>
          )}
        </div>
      </div>

      <div
        className={showEmpty ? 'bv-viewport bv-viewport--empty' : 'bv-viewport'}
        data-testid="biomech-video-viewport"
      >
        <span className="bv-corner bv-corner--tl" aria-hidden="true" />
        <span className="bv-corner bv-corner--tr" aria-hidden="true" />
        <span className="bv-corner bv-corner--bl" aria-hidden="true" />
        <span className="bv-corner bv-corner--br" aria-hidden="true" />

        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            playsInline
            muted
            preload="metadata"
            className="bv-video"
            data-testid="biomech-video-element"
            hidden={!showVideo}
            aria-label={L(`Видео ${fileName || 'ролик'}`, `Video ${fileName || 'clip'}`)}
          />
        )}

        {/* В What-If внутри SVG живут интерактивные кнопки-хэндлы: role="img" скрыл бы их от скринридера. */}
        {svgReady && (
          <svg
            ref={svgRef}
            className="bv-overlay"
            viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}
            preserveAspectRatio="xMidYMid meet"
            role={whatIf?.active ? 'group' : 'img'}
            aria-label={L(
              `Сцена видеоразбора: кадр ${frameIdx + 1} из ${frameCount}, плоскость ${result.planeView}${
                whatIf?.active ? ', интерактивные хэндлы суставов' : ''
              }`,
              `Analysis scene: frame ${frameIdx + 1} of ${frameCount}, view ${result.planeView}${
                whatIf?.active ? ', interactive joint handles' : ''
              }`,
            )}
            data-testid="biomech-scene-svg"
          >
            {scene.floorY != null && (
              <line className="bv-scene-ground" x1={24} y1={scene.floorY} x2={SCENE_W - 24} y2={scene.floorY} />
            )}
            {scene.trailPoints >= 2 && <path className="bv-scene-trail" d={scene.trail} />}
            {hasLandmarks && (
              <g data-testid="biomech-scene-skeleton" className="bv-scene-skeleton">
                {scene.links.map((l, i) => (
                  <line
                    key={`lu${i}`}
                    className="bv-scene-bone-under"
                    x1={l.x1.toFixed(1)}
                    y1={l.y1.toFixed(1)}
                    x2={l.x2.toFixed(1)}
                    y2={l.y2.toFixed(1)}
                  />
                ))}
                {scene.links.map((l, i) => (
                  <line
                    key={`l${i}`}
                    className="bv-scene-bone"
                    x1={l.x1.toFixed(1)}
                    y1={l.y1.toFixed(1)}
                    x2={l.x2.toFixed(1)}
                    y2={l.y2.toFixed(1)}
                  />
                ))}
                {scene.dots.map((p) => (
                  <circle
                    key={`ph${p.i}`}
                    className="bv-scene-joint-halo"
                    cx={p.x.toFixed(1)}
                    cy={p.y.toFixed(1)}
                    r={p.key ? 6.4 : 4.2}
                  />
                ))}
                {scene.dots.map((p) => (
                  <circle
                    key={`p${p.i}`}
                    className={p.key ? 'bv-scene-joint bv-scene-joint--key' : 'bv-scene-joint'}
                    cx={p.x.toFixed(1)}
                    cy={p.y.toFixed(1)}
                    r={p.key ? 4.1 : 2.7}
                  />
                ))}
              </g>
            )}
            {hasLandmarks && scene.angleLabels.length > 0 && (
              <g data-testid="biomech-scene-angles" className="bv-scene-angles">
                {scene.angleLabels.map((a) => (
                  <g
                    key={a.key}
                    className="bv-scene-angle"
                    transform={`translate(${a.bx.toFixed(1)} ${a.by.toFixed(1)})`}
                  >
                    <rect className="bv-scene-angle-box" width={a.bw.toFixed(1)} height={20} rx={5} />
                    <text
                      className="bv-scene-angle-text"
                      x={(a.bw / 2).toFixed(1)}
                      y={13.6}
                      textAnchor="middle"
                      fontSize={11}
                    >
                      {a.text}
                    </text>
                  </g>
                ))}
              </g>
            )}
            {scene.bar && (
              <g data-testid="biomech-scene-bar" className="bv-scene-bar">
                <line
                  className="bv-scene-bar-line"
                  x1={(scene.bar.x - 52).toFixed(1)}
                  y1={scene.bar.y.toFixed(1)}
                  x2={(scene.bar.x + 52).toFixed(1)}
                  y2={scene.bar.y.toFixed(1)}
                />
                <circle className="bv-scene-bar-dot" cx={scene.bar.x.toFixed(1)} cy={scene.bar.y.toFixed(1)} r={7} />
                <circle className="bv-scene-bar-core" cx={scene.bar.x.toFixed(1)} cy={scene.bar.y.toFixed(1)} r={2.6} />
                {scene.barShift && (
                  <>
                    <line
                      className="bv-scene-bar-shift-line"
                      x1={scene.bar.x.toFixed(1)}
                      y1={scene.bar.y.toFixed(1)}
                      x2={scene.barShift.x.toFixed(1)}
                      y2={scene.barShift.y.toFixed(1)}
                    />
                    <circle
                      className="bv-scene-bar-shift"
                      cx={scene.barShift.x.toFixed(1)}
                      cy={scene.barShift.y.toFixed(1)}
                      r={6}
                    />
                  </>
                )}
              </g>
            )}
            {whatIfGeom && (
              <g className="bv-scene-whatif" data-testid="biomech-scene-whatif">
                {whatIfGeom.ghostLinks.length > 0 && (
                  <g className="bv-scene-whatif-ghost" data-testid="whatif-ghost-pose" aria-hidden="true">
                    {whatIfGeom.ghostLinks.map((l, i) => (
                      <line
                        key={`wg${i}`}
                        x1={l.x1.toFixed(1)}
                        y1={l.y1.toFixed(1)}
                        x2={l.x2.toFixed(1)}
                        y2={l.y2.toFixed(1)}
                      />
                    ))}
                  </g>
                )}
                {whatIfGeom.editedLinks.length > 0 && (
                  <g className="bv-scene-whatif-edited" data-testid="whatif-edited-pose">
                    {whatIfGeom.editedLinks.map((l, i) => (
                      <line
                        key={`we${i}`}
                        x1={l.x1.toFixed(1)}
                        y1={l.y1.toFixed(1)}
                        x2={l.x2.toFixed(1)}
                        y2={l.y2.toFixed(1)}
                      />
                    ))}
                  </g>
                )}
                {whatIfGeom.handles.length > 0 && (
                  <g className="bv-scene-whatif-handles" data-testid="whatif-handles">
                    {whatIfGeom.handles.map((h) => (
                      <g
                        key={h.key}
                        role="button"
                        tabIndex={0}
                        aria-label={L(
                          `${h.label}: потяните хэндл или нажмите ←/→ (±2°) либо Enter/Space (+2°), чтобы изменить угол (факт → правка)`,
                          `${h.label}: drag the handle or press ←/→ (±2°) or Enter/Space (+2°) to change the angle (fact → edit)`,
                        )}
                        style={{ cursor: 'grab', touchAction: 'none', pointerEvents: 'all' }}
                        onPointerDown={(e) => onWhatIfHandleDown(h.joint, h.side, e)}
                        onPointerMove={onWhatIfHandleMove}
                        onPointerUp={onWhatIfHandleUp}
                        onPointerCancel={onWhatIfHandleUp}
                        onKeyDown={(e) => onWhatIfHandleKey(h.joint, h.side, e)}
                      >
                        <title>
                          {L(
                            `${h.label}: потяните, чтобы изменить угол (факт → правка); клавиши ←/→ — ±2°, Enter/Space — +2°`,
                            `${h.label}: drag to change the angle (fact → edit); keys ←/→ — ±2°, Enter/Space — +2°`,
                          )}
                        </title>
                        <circle
                          className="bv-scene-whatif-handle-hit"
                          data-whatif-hit={h.key}
                          cx={h.x.toFixed(1)}
                          cy={h.y.toFixed(1)}
                          r={whatIfHitR}
                          fill="transparent"
                        />
                        <circle
                          className={
                            whatIfDragKey === h.key
                              ? 'bv-scene-whatif-handle bv-scene-whatif-handle--drag'
                              : 'bv-scene-whatif-handle'
                          }
                          data-testid={`whatif-handle-${h.joint}-${h.side}`}
                          data-whatif-joint={h.joint}
                          data-whatif-side={h.side}
                          cx={h.x.toFixed(1)}
                          cy={h.y.toFixed(1)}
                          r={10}
                        />
                      </g>
                    ))}
                  </g>
                )}
              </g>
            )}
          </svg>
        )}

        {result && frame && !hasScene && (
          <div className="bv-scene-honest" data-testid="biomech-scene-no-landmarks">
            <div className="bv-scene-honest-title">
              {L('Для кадра нет landmark-данных', 'No landmark data for this frame')}
            </div>
            <div className="bv-scene-honest-text">
              {L(
                'Скелет и гриф не рисуются, чтобы не подменять позу выдумкой. Числовые метрики кадра остаются в HUD и таймлайне.',
                'Skeleton and bar are not drawn so the pose is not replaced with an invention. Numeric frame metrics remain in the HUD and timeline.',
              )}
            </div>
          </div>
        )}

        {result && frame && (
          <div className="bv-hud" data-testid="biomech-video-hud">
            <div className="bv-hud-row">
              <span className="bv-hud-k">{L('Кадр', 'Frame')}</span>
              <span>
                {frameIdx + 1}/{frameCount} · PTS {frame.tMs} {L('мс', 'ms')}
              </span>
            </div>
            <div className="bv-hud-row">
              <span className="bv-hud-k">{L('Плоскость', 'Plane')}</span>
              <span>
                {result.planeView} · {L('валидность', 'validity')} {validity.valid}/{validity.total}
                {validity.low > 0 ? ` · low-precision ${validity.low}` : ''}
                {validity.na > 0 ? ` · N/A ${validity.na}` : ''}
              </span>
            </div>
            <div className="bv-hud-row">
              <span className="bv-hud-k">{L('Оценка', 'Score')}</span>
              <span>
                {Math.round(result.score.total)}/100 · {result.score.grade}
                {frame.occluded ? L(' · окклюзия', ' · occlusion') : ''}
                {frame.manualEdited ? L(' · ручная правка', ' · manual edit') : ''}
              </span>
            </div>
            {showRepHud && (
              <div className="bv-hud-row bv-rep-hud-row">
                {repPhaseLabel && (
                  <span className="bv-rep-hud-chip" data-testid="biomech-video-hud-rep-phase">
                    {L(`Фаза: ${repPhaseLabel}`, `Phase: ${repPhaseLabel}`)}
                  </span>
                )}
                {repScoreValue != null && (
                  <span className="bv-rep-hud-chip bv-rep-hud-chip--score" data-testid="biomech-video-hud-rep-score">
                    {repIndex != null && repCount != null
                      ? `${L(`Повтор ${repIndex}/${repCount}`, `Rep ${repIndex}/${repCount}`)} · `
                      : ''}
                    {Math.round(repScoreValue)}/100
                  </span>
                )}
                {speedValue != null && (
                  <span className="bv-rep-hud-chip" data-testid="biomech-video-hud-rep-speed">
                    {speedText}
                  </span>
                )}
              </div>
            )}
            <div className="bv-hud-defects">
              {activeDefects.length > 0 ? (
                activeDefects.map((d, i) => (
                  <span
                    key={`${d.code}-${i}`}
                    className={`bv-tag ${d.severity === 'danger' ? 'bv-tag--danger' : 'bv-tag--amber'}`}
                  >
                    {d.code}
                  </span>
                ))
              ) : (
                <span className="bv-tag bv-tag--ok">{L('дефектов на кадре нет', 'no defects on this frame')}</span>
              )}
            </div>
          </div>
        )}

        {synthetic && result && (
          <div className="bv-synth-badge" data-testid="biomech-video-synthetic-note">
            {L('Синтетическое демо (не реальное видео)', 'Synthetic demo (not a real video)')}
          </div>
        )}

        {videoUrl && !result && (
          <div className="bv-video-hint" data-testid="biomech-video-ready-hint">
            {L(
              `Видео загружено: ${fileName || 'ролик'} · нажмите «Анализировать видео» (on-device, офлайн)`,
              `Video loaded: ${fileName || 'clip'} · press “Analyze video” (on-device, offline)`,
            )}
          </div>
        )}

        {showEmpty && (
          <div className="bv-stage-empty" data-testid="biomech-video-stage-empty">
            <div className="bv-empty-icon" aria-hidden="true">
              ▶
            </div>
            <div className="bv-kicker">{L('Сцена ожидает видео', 'Scene awaits video')}</div>
            <div className="bv-empty-title">
              {L('Загрузите MP4/MOV или запустите демо', 'Load an MP4/MOV or run a demo')}
            </div>
            <div className="bv-empty-text">
              {L(
                'Анализ идёт on-device: MediaPipe Pose 33 точки, PTS/VFR, скелет, углы, моменты, дефекты и VBT. Видео не выгружается в сеть.',
                'Analysis runs on-device: MediaPipe Pose 33 points, PTS/VFR, skeleton, angles, moments, defects and VBT. Video is not uploaded to the network.',
              )}
            </div>
            <div className="bv-empty-demos" role="group" aria-label={L('Демо-треки разбора', 'Analysis demo tracks')}>
              {EMPTY_DEMOS.map((d) => (
                <button
                  key={d.variant}
                  type="button"
                  className="bv-btn bv-btn--ghost"
                  data-testid={`biomech-video-empty-demo-${d.suffix}`}
                  disabled={busy}
                  onClick={() => onRunDemo(d.variant)}
                >
                  {L(d.label, d.labelEn)}
                </button>
              ))}
            </div>
            <div className="bv-empty-note">
              {L(
                'Демо — синтетические треки (без внешних видео), честно помечаются в сцене.',
                'Demos are synthetic tracks (no external videos), honestly labeled in the scene.',
              )}
            </div>
          </div>
        )}

        {busy && (
          <div className="bv-stage-progress" role="status" aria-live="polite">
            <div className="bv-stage-progress-head">
              {L(`Анализ on-device… ${Math.round(progress)}%`, `On-device analysis… ${Math.round(progress)}%`)}
            </div>
            <div className="bv-progress">
              <div className="bv-progress-fill" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
            </div>
            <div className="bv-stage-progress-sub">Pose Landmarker GPU → CPU/XNNPACK fallback · PTS/VFR</div>
          </div>
        )}
      </div>

      <div className="bv-stage-foot">
        {result && frame ? (
          <>
            <div className="bv-foot-metrics">
              <span className="bv-foot-chip">
                {L('Колено', 'Knee')} <b>{degText(frame.angles.KNEE)}</b>
              </span>
              <span className="bv-foot-chip">
                {L('ТБС', 'Hip')} <b>{degText(frame.angles.HIP)}</b>
              </span>
              <span className="bv-foot-chip">
                {L('Голеностоп', 'Ankle')} <b>{degText(frame.angles.ANKLE)}</b>
              </span>
              <span className="bv-foot-chip">
                {L('Гриф', 'Bar')}{' '}
                <b>
                  {numText(frame.barVyMps)} {L('м/с', 'm/s')}
                </b>
              </span>
            </div>
            <div className="bv-stage-note">
              {synthetic
                ? L(
                    'Демо-трек: скелет и гриф построены по кадрам синтетики; перематывайте таймлайн или нажмите «Воспроизвести».',
                    'Demo track: skeleton and bar are built from synthetic frames; scrub the timeline or press “Play”.',
                  )
                : hasScene
                  ? L(
                      'Оверлей: скелет 33 точки и гриф по данным текущего кадра; перемотка синхронизирует видео.',
                      'Overlay: 33-point skeleton and bar from the current frame; scrubbing syncs the video.',
                    )
                  : L(
                      'Оверлей недоступен для кадра — показаны только числовые метрики.',
                      'Overlay is unavailable for this frame — only numeric metrics are shown.',
                    )}
            </div>
          </>
        ) : (
          <div className="bv-stage-note">
            {busy
              ? L('Идёт анализ видео на устройстве…', 'Analyzing video on device…')
              : videoUrl
                ? L(
                    'Видео загружено — нажмите «Анализировать видео» (on-device, офлайн).',
                    'Video loaded — press “Analyze video” (on-device, offline).',
                  )
                : L(
                    'Выберите файл или демо-трек — сцена покажет скелет, углы и дефекты текущего кадра.',
                    'Choose a file or demo track — the scene will show the skeleton, angles and defects of the current frame.',
                  )}
          </div>
        )}
      </div>
    </div>
  );
};

export default BiomechanicsVideoStage;
