/**
 * poses.ts — оценка бодибилдинг-поз по 2D-лендмаркам MediaPipe Pose (33 точки).
 *
 * Чистый детерминированный слой без DOM/React/сети: получает массив точек и ID позы,
 * возвращает углы, симметрию L/R, критерии с русскими пояснениями и вердикт.
 *
 * Источник ориентиров двойного бицепса спереди — референсный прототип
 * BODYBUILDING-POSES-DETECTION (guilhermegobbo): угол локтя 60–110°,
 * угол плеча ≥140°. Это ориентиры для скрининга, а не судейские нормы и не
 * медицинские нормативы. Для двойного бицепса сзади те же пороги перенесены
 * с переднего ракурса прототипа на задний и помечены как эвристика (не
 * судейская оценка). Позы-измерения (side_chest, triceps_side, lat_spread_front,
 * lat_spread_back, abs_thigh, most_muscular) возвращают только измерения без
 * вердикта: их ориентиры не калиброваны. Порог симметрии L/R ≤15° — скрининговая
 * эвристика приложения, не норматив. Модуль не ставит диагнозов и не назначает лечение.
 */
export type ReferencePoseId = 'double_biceps_front' | 'double_biceps_back';
export type MeasurePoseId =
  'side_chest' | 'triceps_side' | 'lat_spread_front' | 'lat_spread_back' | 'abs_thigh' | 'most_muscular';
export type BodybuildingPoseId = ReferencePoseId | MeasurePoseId | 'free';

/** Точка MediaPipe Pose (33 точки, индексы 11/12 плечи, 13/14 локти, 15/16 запястья, 23/24 бёдра, 25/26 колени, 27/28 лодыжки). */
export interface PoseLandmarkLike {
  x: number;
  y: number;
  visibility?: number;
  z?: number;
}

export type PoseCriterionSeverity = 'ok' | 'warn' | 'fail' | 'info';

/**
 * Размеры/аспект кадра, в котором MediaPipe Pose вернул нормализованные координаты
 * (x ∈ [0,1] по ширине, y ∈ [0,1] по высоте). Используются только для перевода в
 * пиксельное пространство при расчёте углов; x*w и y*h эквивалентны x*(w/h) и y.
 * Без размеров считается квадратный кадр 1:1 (обратная совместимость).
 */
export interface PoseFrameSize {
  /** Ширина кадра в пикселях (> 0). */
  width?: number;
  /** Высота кадра в пикселях (> 0). */
  height?: number;
  /** Альтернатива width/height: соотношение сторон кадра width/height (> 0). */
  aspect?: number;
}

export type BodybuildingPoseVerdict = 'good' | 'fix' | 'neutral' | 'no_person';

export interface PoseCriterion {
  id: string;
  labelRu: string;
  /** Измеренное значение, ° (для симметрии — абсолютная разница L/R); null — не рассчитано. */
  valueDeg: number | null;
  requiredRu: string;
  passed: boolean;
  severity: PoseCriterionSeverity;
  noteRu: string;
}

export interface PoseAngles {
  leftElbow: number | null;
  rightElbow: number | null;
  leftShoulder: number | null;
  rightShoulder: number | null;
  leftKnee: number | null;
  rightKnee: number | null;
  leftHip: number | null;
  rightHip: number | null;
}

export interface PoseSymmetry {
  elbowDelta: number | null;
  shoulderDelta: number | null;
  kneeDelta: number | null;
  hipDelta: number | null;
}

export interface BodybuildingPoseResult {
  /** true — оценка состоялась и вердикт положительный (для free/measure — измерения получены). */
  ok: boolean;
  personFound: boolean;
  poseId: BodybuildingPoseId;
  angles: PoseAngles;
  symmetry: PoseSymmetry;
  criteria: PoseCriterion[];
  verdict: BodybuildingPoseVerdict;
  headlineRu: string;
  summaryRu: string;
  tipsRu: string[];
  visibilityOk: boolean;
  warningsRu: string[];
}

export interface PoseDefinition {
  id: BodybuildingPoseId;
  labelRu: string;
  shortRu: string;
  kind: 'reference' | 'measure' | 'free';
  descriptionRu: string;
  referenceNoteRu: string;
  criteriaSummaryRu: string[];
  /** Честный ракурс съёмки для этой позы (подсказки/пустая сцена/no_person, без выдуманных порогов). */
  viewHintRu: string;
}

/** Минимальная уверенность видимости ключевой точки MediaPipe (как в pose-engine/видео-панели). */
export const POSE_VISIBILITY_MIN = 0.5;

/**
 * Ориентиры двойного бицепса спереди из референсного прототипа (не судейские нормы)
 * и скрининговая эвристика симметрии приложения (не норматив).
 */
export const DOUBLE_BICEPS_FRONT_REFERENCE = {
  elbowMinDeg: 60,
  elbowMaxDeg: 110,
  shoulderMinDeg: 140,
  /** Скрининговая эвристика приложения: |left − right| ≤ 15°. */
  symmetryMaxDeltaDeg: 15,
  visibilityMin: POSE_VISIBILITY_MIN,
} as const;

export const BODYBUILDING_POSES_SOURCE_NOTE =
  'Ориентиры двойного бицепса спереди взяты из референсного прототипа BODYBUILDING-POSES-DETECTION (guilhermegobbo): это ориентиры для скрининга, не судейские нормы и не медицинские нормативы. Для двойного бицепса сзади те же пороги перенесены с переднего ракурса прототипа на задний — это эвристика, не судейская оценка. Остальные позы — измерения без калиброванных ориентиров и без вердикта. Порог симметрии L/R ≤15° — скрининговая эвристика приложения, не норматив.';

export const POSE_IDS: readonly BodybuildingPoseId[] = [
  'double_biceps_front',
  'double_biceps_back',
  'side_chest',
  'triceps_side',
  'lat_spread_front',
  'lat_spread_back',
  'abs_thigh',
  'most_muscular',
  'free',
];

const MEASURE_REFERENCE_NOTE_RU = 'Ориентиры не калиброваны; только измерения, без оценки.';

const MEASURE_CRITERIA_SUMMARY_RU: string[] = [
  'Доступные углы: локти, плечи, колени, ТБС',
  'Разница L/R — информационно, без порога',
  'Вердикт «хорошо/исправить» не выносится',
];

export const POSE_DEFINITIONS: Record<BodybuildingPoseId, PoseDefinition> = {
  double_biceps_front: {
    id: 'double_biceps_front',
    labelRu: 'Двойной бицепс спереди',
    shortRu: 'Двойной бицепс',
    kind: 'reference',
    viewHintRu: 'спереди (или произвольный ракурс, где видны точки)',
    descriptionRu: 'Фронтальная поза: локти согнуты, плечи раскрыты, левая и правая стороны сравниваются по симметрии.',
    referenceNoteRu: 'Ориентиры из референсного прототипа (не судейские нормы и не медицинские нормативы).',
    criteriaSummaryRu: [
      'Угол локтя (плечо–локоть–запястье): 60–110°',
      'Угол плеча (локоть–плечо–плечо): ≥140°',
      'Симметрия L/R (разница): ≤15° — скрининговая эвристика приложения',
    ],
  },
  double_biceps_back: {
    id: 'double_biceps_back',
    labelRu: 'Двойной бицепс сзади',
    shortRu: 'Двойной бицепс сзади',
    kind: 'reference',
    viewHintRu: 'сзади',
    descriptionRu:
      'Задняя поза: локти согнуты, плечи раскрыты; пороги-ориентиры перенесены с переднего ракурса прототипа на задний, это не судейская оценка.',
    referenceNoteRu:
      'Пороги перенесены с переднего ракурса прототипа на задний: ориентиры для скрининга, не судейская оценка и не медицинские нормативы.',
    criteriaSummaryRu: [
      'Угол локтя (плечо–локоть–запястье): 60–110° — порог перенесён с переднего ракурса прототипа',
      'Угол плеча (локоть–плечо–плечо): ≥140° — порог перенесён с переднего ракурса прототипа',
      'Симметрия L/R (разница): ≤15° — скрининговая эвристика приложения',
      'Не судейская оценка: пороги не калиброваны под задний ракурс',
    ],
  },
  side_chest: {
    id: 'side_chest',
    labelRu: 'Боковая грудь',
    shortRu: 'Боковая грудь',
    kind: 'measure',
    viewHintRu: 'сбоку',
    descriptionRu:
      'Поза «Боковая грудь»: боковой ракурс, измеряются видимые углы рук, коленей и ТБС и разница L/R; вердикт не выносится.',
    referenceNoteRu: MEASURE_REFERENCE_NOTE_RU,
    criteriaSummaryRu: [...MEASURE_CRITERIA_SUMMARY_RU],
  },
  triceps_side: {
    id: 'triceps_side',
    labelRu: 'Трицепс сбоку',
    shortRu: 'Трицепс сбоку',
    kind: 'measure',
    viewHintRu: 'сбоку',
    descriptionRu:
      'Поза «Трицепс сбоку»: боковой ракурс с отведённой рукой, измеряются видимые углы и разница L/R; вердикт не выносится.',
    referenceNoteRu: MEASURE_REFERENCE_NOTE_RU,
    criteriaSummaryRu: [...MEASURE_CRITERIA_SUMMARY_RU],
  },
  lat_spread_front: {
    id: 'lat_spread_front',
    labelRu: 'Широчайшие спереди',
    shortRu: 'Широчайшие спереди',
    kind: 'measure',
    viewHintRu: 'спереди',
    descriptionRu:
      'Поза «Широчайшие спереди»: фронтальный ракурс с раскрытыми руками, измеряются видимые углы и разница L/R; вердикт не выносится.',
    referenceNoteRu: MEASURE_REFERENCE_NOTE_RU,
    criteriaSummaryRu: [...MEASURE_CRITERIA_SUMMARY_RU],
  },
  lat_spread_back: {
    id: 'lat_spread_back',
    labelRu: 'Широчайшие сзади',
    shortRu: 'Широчайшие сзади',
    kind: 'measure',
    viewHintRu: 'сзади',
    descriptionRu:
      'Поза «Широчайшие сзади»: задний ракурс с раскрытыми руками, измеряются видимые углы и разница L/R; вердикт не выносится.',
    referenceNoteRu: MEASURE_REFERENCE_NOTE_RU,
    criteriaSummaryRu: [...MEASURE_CRITERIA_SUMMARY_RU],
  },
  abs_thigh: {
    id: 'abs_thigh',
    labelRu: 'Пресс и бедро',
    shortRu: 'Пресс и бедро',
    kind: 'measure',
    viewHintRu: 'спереди (или произвольный ракурс, где видны точки)',
    descriptionRu:
      'Поза «Пресс и бедро»: фронтальный ракурс, измеряются видимые углы рук, коленей и ТБС и разница L/R; вердикт не выносится.',
    referenceNoteRu: MEASURE_REFERENCE_NOTE_RU,
    criteriaSummaryRu: [...MEASURE_CRITERIA_SUMMARY_RU],
  },
  most_muscular: {
    id: 'most_muscular',
    labelRu: 'Самая мускулистая',
    shortRu: 'Самая мускулистая',
    kind: 'measure',
    viewHintRu: 'спереди (или произвольный ракурс, где видны точки)',
    descriptionRu:
      'Поза «Самая мускулистая»: произвольный ракурс, измеряются видимые углы и разница L/R; вердикт не выносится.',
    referenceNoteRu: MEASURE_REFERENCE_NOTE_RU,
    criteriaSummaryRu: [...MEASURE_CRITERIA_SUMMARY_RU],
  },
  free: {
    id: 'free',
    labelRu: 'Свободная поза',
    shortRu: 'Свободная',
    kind: 'free',
    viewHintRu: 'произвольный ракурс',
    descriptionRu: 'Любая поза: измеряются доступные углы и разница L/R, вердикт «хорошо/исправить» не выносится.',
    referenceNoteRu:
      'Свободная поза: измерения без вердикта; ориентиры не заданы — выберите «Двойной бицепс спереди» для проверки.',
    criteriaSummaryRu: [
      'Доступные углы: локти, плечи, колени, ТБС',
      'Разница L/R — информационно, без порога',
      'Вердикт «хорошо/исправить» не выносится',
    ],
  },
};

/** Честная подсказка ракурса съёмки по ID позы (не всегда «спереди»). */
export function poseViewHintRu(poseId: BodybuildingPoseId): string {
  return POSE_DEFINITIONS[poseId]?.viewHintRu ?? 'произвольный ракурс';
}

/** Индексы MediaPipe Pose (33 точки). */
const LM = {
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

const POINT_NAMES_RU: Record<number, string> = {
  [LM.leftShoulder]: 'левое плечо',
  [LM.rightShoulder]: 'правое плечо',
  [LM.leftElbow]: 'левый локоть',
  [LM.rightElbow]: 'правый локоть',
  [LM.leftWrist]: 'левое запястье',
  [LM.rightWrist]: 'правое запястье',
  [LM.leftHip]: 'левое бедро',
  [LM.rightHip]: 'правое бедро',
  [LM.leftKnee]: 'левое колено',
  [LM.rightKnee]: 'правое колено',
  [LM.leftAnkle]: 'левая лодыжка',
  [LM.rightAnkle]: 'правая лодыжка',
};

const ARM_KEY_IDS = [
  LM.leftShoulder,
  LM.rightShoulder,
  LM.leftElbow,
  LM.rightElbow,
  LM.leftWrist,
  LM.rightWrist,
] as const;

const FREE_POINT_IDS = [
  ...ARM_KEY_IDS,
  LM.leftHip,
  LM.rightHip,
  LM.leftKnee,
  LM.rightKnee,
  LM.leftAnkle,
  LM.rightAnkle,
] as const;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function isFinitePoint(point: PoseLandmarkLike | null | undefined): point is PoseLandmarkLike {
  return Boolean(
    point &&
    typeof point === 'object' &&
    typeof point.x === 'number' &&
    typeof point.y === 'number' &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y),
  );
}

/**
 * Видимость точки: отсутствующее поле visibility считается видимым (как в задании),
 * NaN/значение ниже порога — невидимым.
 */
function isVisiblePoint(
  point: PoseLandmarkLike | null | undefined,
  minVisibility: number = POSE_VISIBILITY_MIN,
): point is PoseLandmarkLike {
  if (!isFinitePoint(point)) return false;
  const vis = point.visibility;
  if (vis === undefined || vis === null) return true;
  return typeof vis === 'number' && Number.isFinite(vis) && vis >= minVisibility;
}

/**
 * Соотношение сторон кадра width/height (> 0). Без валидных размеров — 1 (квадрат),
 * чтобы вызовы без размеров оставались обратно совместимыми.
 */
function resolveFrameAspect(frame?: PoseFrameSize | number | null): number {
  if (typeof frame === 'number') {
    return Number.isFinite(frame) && frame > 0 ? frame : 1;
  }
  if (!frame || typeof frame !== 'object') return 1;
  const { width, height, aspect } = frame;
  if (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  ) {
    return width / height;
  }
  if (typeof aspect === 'number' && Number.isFinite(aspect) && aspect > 0) return aspect;
  return 1;
}

/**
 * Угол ∠ABC в градусах (0..180) через atan2(|a×b|, a·b).
 * Координаты MediaPipe нормализованы по разным осям (x — по ширине, y — по высоте),
 * поэтому углы считаются в пиксельном/масштабированном пространстве (x*w, y*h;
 * эквивалентно x*(w/h), y). Опциональный frame задаёт размеры/аспект кадра;
 * по умолчанию 1:1.
 * Возвращает NaN для отсутствующих/нечисловых координат и вырожденных (нулевых) векторов —
 * вызывающий код трактует NaN как «угол не рассчитан»; исключений не бросает.
 */
export function angleDeg(
  a: PoseLandmarkLike | null | undefined,
  b: PoseLandmarkLike | null | undefined,
  c: PoseLandmarkLike | null | undefined,
  frame?: PoseFrameSize | number | null,
): number {
  if (!isFinitePoint(a) || !isFinitePoint(b) || !isFinitePoint(c)) return NaN;
  const aspect = resolveFrameAspect(frame);
  const ux = (a.x - b.x) * aspect;
  const uy = a.y - b.y;
  const vx = (c.x - b.x) * aspect;
  const vy = c.y - b.y;
  if ((ux === 0 && uy === 0) || (vx === 0 && vy === 0)) return NaN;
  const cross = ux * vy - uy * vx;
  const dot = ux * vx + uy * vy;
  const deg = (Math.atan2(Math.abs(cross), dot) * 180) / Math.PI;
  return round1(Math.max(0, Math.min(180, deg)));
}

/** Форматирование угла для русского UI: «90.0°» или «—» (округление до 0.1). */
export function formatPoseAngleRu(valueDeg: number | null | undefined): string {
  if (valueDeg === null || valueDeg === undefined || !Number.isFinite(valueDeg)) return '—';
  return `${round1(valueDeg).toFixed(1)}°`;
}

interface Triangle {
  a: number;
  b: number;
  c: number;
}

function visibleAngle(
  points: Array<PoseLandmarkLike | undefined>,
  tri: Triangle,
  minVisibility: number,
  frame?: PoseFrameSize | number | null,
): number | null {
  const a = points[tri.a];
  const b = points[tri.b];
  const c = points[tri.c];
  if (!isVisiblePoint(a, minVisibility) || !isVisiblePoint(b, minVisibility) || !isVisiblePoint(c, minVisibility)) {
    return null;
  }
  const deg = angleDeg(a, b, c, frame);
  return Number.isFinite(deg) ? round1(deg) : null;
}

function deltaDeg(left: number | null, right: number | null): number | null {
  if (left === null || right === null || !Number.isFinite(left) || !Number.isFinite(right)) return null;
  return round1(Math.abs(left - right));
}

function asPointList(landmarks: unknown): Array<PoseLandmarkLike | undefined> {
  if (!Array.isArray(landmarks)) return [];
  return landmarks as Array<PoseLandmarkLike | undefined>;
}

function missingNames(points: Array<PoseLandmarkLike | undefined>, ids: readonly number[], minVisibility: number) {
  return ids
    .filter((id) => !isVisiblePoint(points[id], minVisibility))
    .map((id) => POINT_NAMES_RU[id] ?? `точка ${id}`);
}

function emptyResult(
  poseId: BodybuildingPoseId,
  points: Array<PoseLandmarkLike | undefined>,
  visibilityOk: boolean,
  warningsRu: string[],
  viewHintRu: string = poseViewHintRu(poseId),
): BodybuildingPoseResult {
  const noArms = ARM_KEY_IDS.every((id) => !isVisiblePoint(points[id]));
  const summaryRu = noArms
    ? `Человек не найден на кадре: ключевые точки (плечи, локти, запястья) не распознаны или не видны. Вердикт не выносится — загрузите фото в полный рост, ${viewHintRu}, при ровном свете.`
    : `Человек не найден на кадре: часть ключевых точек (плечи, локти, запястья) не видна достаточно уверенно. Вердикт не выносится — загрузите фото в полный рост, ${viewHintRu}, при ровном свете.`;
  return {
    ok: false,
    personFound: false,
    poseId,
    angles: {
      leftElbow: null,
      rightElbow: null,
      leftShoulder: null,
      rightShoulder: null,
      leftKnee: null,
      rightKnee: null,
      leftHip: null,
      rightHip: null,
    },
    symmetry: { elbowDelta: null, shoulderDelta: null, kneeDelta: null, hipDelta: null },
    criteria: [],
    verdict: 'no_person',
    headlineRu: 'Нет человека',
    summaryRu,
    tipsRu: [
      `Загрузите фото в полный рост, ${viewHintRu}, при ровном свете.`,
      'Убедитесь, что плечи, локти и запястья не обрезаны краем кадра и видны полностью.',
    ],
    visibilityOk,
    warningsRu,
  };
}

// ── Двойной бицепс (спереди — референс прототипа; сзади — пороги перенесены) ──

function evaluateDoubleBicepsReference(
  poseId: ReferencePoseId,
  points: Array<PoseLandmarkLike | undefined>,
  frame?: PoseFrameSize | number | null,
): BodybuildingPoseResult {
  const { elbowMinDeg, elbowMaxDeg, shoulderMinDeg, symmetryMaxDeltaDeg, visibilityMin } =
    DOUBLE_BICEPS_FRONT_REFERENCE;
  const isBack = poseId === 'double_biceps_back';
  const viewRu = isBack ? 'сзади' : 'спереди';
  const transferredRu = isBack ? ', перенесён с переднего ракурса на задний' : '';
  const notJudgingRu = isBack ? '; не судейская оценка' : '';
  const transferSummaryRu = isBack
    ? ' (пороги перенесены с переднего ракурса прототипа на задний; не судейская оценка)'
    : '';

  const missing = missingNames(points, ARM_KEY_IDS, visibilityMin);
  const visibilityOk = missing.length === 0;

  if (!visibilityOk) {
    const anyPoint = ARM_KEY_IDS.some((id) => isFinitePoint(points[id]));
    const warningsRu = anyPoint
      ? [`Не видны или отсутствуют ключевые точки: ${missing.join(', ')} (порог visibility ≥ ${visibilityMin}).`]
      : ['Точки позы не найдены: человек не распознан на кадре.'];
    return emptyResult(poseId, points, false, warningsRu, poseViewHintRu(poseId));
  }

  const angles: PoseAngles = {
    leftElbow: visibleAngle(points, { a: LM.leftShoulder, b: LM.leftElbow, c: LM.leftWrist }, visibilityMin, frame),
    rightElbow: visibleAngle(points, { a: LM.rightShoulder, b: LM.rightElbow, c: LM.rightWrist }, visibilityMin, frame),
    leftShoulder: visibleAngle(
      points,
      { a: LM.leftElbow, b: LM.leftShoulder, c: LM.rightShoulder },
      visibilityMin,
      frame,
    ),
    rightShoulder: visibleAngle(
      points,
      { a: LM.rightElbow, b: LM.rightShoulder, c: LM.leftShoulder },
      visibilityMin,
      frame,
    ),
    leftKnee: null,
    rightKnee: null,
    leftHip: null,
    rightHip: null,
  };

  const symmetry: PoseSymmetry = {
    elbowDelta: deltaDeg(angles.leftElbow, angles.rightElbow),
    shoulderDelta: deltaDeg(angles.leftShoulder, angles.rightShoulder),
    kneeDelta: null,
    hipDelta: null,
  };

  const elbowRequiredRu = `${elbowMinDeg}–${elbowMaxDeg}° (ориентир прототипа${transferredRu}${notJudgingRu})`;
  const shoulderRequiredRu = `≥${shoulderMinDeg}° (ориентир прототипа${transferredRu}${notJudgingRu})`;
  const symmetryRequiredRu = `≤${symmetryMaxDeltaDeg}° (скрининговая эвристика приложения)`;

  const elbowCriterion = (
    id: string,
    labelRu: string,
    value: number | null,
    sideRu: 'слева' | 'справа',
  ): PoseCriterion => {
    if (value === null) {
      return {
        id,
        labelRu,
        valueDeg: null,
        requiredRu: elbowRequiredRu,
        passed: false,
        severity: 'fail',
        noteRu: `Угол локтя ${sideRu} не рассчитан: точки вырождены или не видны.`,
      };
    }
    const passed = value >= elbowMinDeg && value <= elbowMaxDeg;
    let noteRu = `Угол локтя ${sideRu} в ориентире ${elbowMinDeg}–${elbowMaxDeg}°.`;
    if (!passed) {
      noteRu =
        value < elbowMinDeg
          ? `Локоть ${sideRu} слишком согнут: ${formatPoseAngleRu(value)} < ${elbowMinDeg}° — немного разогните руку к диапазону ${elbowMinDeg}–${elbowMaxDeg}°.`
          : `Локоть ${sideRu} слишком разогнут: ${formatPoseAngleRu(value)} > ${elbowMaxDeg}° — согните руку к диапазону ${elbowMinDeg}–${elbowMaxDeg}°.`;
    }
    return {
      id,
      labelRu,
      valueDeg: value,
      requiredRu: elbowRequiredRu,
      passed,
      severity: passed ? 'ok' : 'fail',
      noteRu,
    };
  };

  const shoulderCriterion = (
    id: string,
    labelRu: string,
    value: number | null,
    sideRu: 'слева' | 'справа',
  ): PoseCriterion => {
    if (value === null) {
      return {
        id,
        labelRu,
        valueDeg: null,
        requiredRu: shoulderRequiredRu,
        passed: false,
        severity: 'fail',
        noteRu: `Угол плеча ${sideRu} не рассчитан: точки вырождены или не видны.`,
      };
    }
    const passed = value >= shoulderMinDeg;
    const noteRu = passed
      ? `Угол плеча ${sideRu} в ориентире ≥${shoulderMinDeg}°.`
      : `Плечо ${sideRu} раскрыто недостаточно: ${formatPoseAngleRu(value)} < ${shoulderMinDeg}° — поднимите и отведите локоть, чтобы увеличить угол до ${shoulderMinDeg}° и выше.`;
    return {
      id,
      labelRu,
      valueDeg: value,
      requiredRu: shoulderRequiredRu,
      passed,
      severity: passed ? 'ok' : 'fail',
      noteRu,
    };
  };

  const symmetryCriterion = (id: string, labelRu: string, value: number | null, partRu: string): PoseCriterion => {
    if (value === null) {
      return {
        id,
        labelRu,
        valueDeg: null,
        requiredRu: symmetryRequiredRu,
        passed: false,
        severity: 'warn',
        noteRu: `Недостаточно данных для сравнения ${partRu} слева и справа.`,
      };
    }
    const passed = value <= symmetryMaxDeltaDeg;
    const noteRu = passed
      ? `Разница ${partRu} L/R ${formatPoseAngleRu(value)} — в пределах скрининговой эвристики ≤${symmetryMaxDeltaDeg}°.`
      : `Разница ${partRu} L/R ${formatPoseAngleRu(value)} больше ${symmetryMaxDeltaDeg}° — проверьте симметрию положения рук (скрининговая эвристика приложения, не норматив).`;
    return {
      id,
      labelRu,
      valueDeg: value,
      requiredRu: symmetryRequiredRu,
      passed,
      severity: passed ? 'ok' : 'warn',
      noteRu,
    };
  };

  const angleCriteria: PoseCriterion[] = [
    elbowCriterion('elbow_left', 'Угол локтя слева (плечо–локоть–запястье)', angles.leftElbow, 'слева'),
    elbowCriterion('elbow_right', 'Угол локтя справа (плечо–локоть–запястье)', angles.rightElbow, 'справа'),
    shoulderCriterion('shoulder_left', 'Угол плеча слева (локоть–плечо–плечо)', angles.leftShoulder, 'слева'),
    shoulderCriterion('shoulder_right', 'Угол плеча справа (локоть–плечо–плечо)', angles.rightShoulder, 'справа'),
  ];

  const symmetryCriteria: PoseCriterion[] = [
    symmetryCriterion('symmetry_elbow', 'Симметрия локтей L/R (разница)', symmetry.elbowDelta, 'локтей'),
    symmetryCriterion('symmetry_shoulder', 'Симметрия плеч L/R (разница)', symmetry.shoulderDelta, 'плеч'),
  ];

  const criteria = [...angleCriteria, ...symmetryCriteria];
  const failedAngles = angleCriteria.filter((c) => !c.passed);
  const symmetryExceeded =
    symmetry.elbowDelta !== null && symmetry.elbowDelta > symmetryMaxDeltaDeg
      ? true
      : symmetry.shoulderDelta !== null && symmetry.shoulderDelta > symmetryMaxDeltaDeg;
  const allAnglesPassed = failedAngles.length === 0;

  const warningsRu: string[] = [];
  const tipsRu: string[] = [];

  for (const c of failedAngles) {
    if (c.id === 'elbow_left' || c.id === 'elbow_right') {
      const sideRu = c.id === 'elbow_left' ? 'слева' : 'справа';
      if (c.valueDeg === null) {
        tipsRu.push(`Угол не рассчитан — проверьте кадр и видимость точек (локоть ${sideRu}).`);
      } else if (c.valueDeg < elbowMinDeg) {
        tipsRu.push(
          `Разогните руку ${sideRu}: угол локтя ${formatPoseAngleRu(c.valueDeg)} меньше ${elbowMinDeg}° (нужно ${elbowMinDeg}–${elbowMaxDeg}°).`,
        );
      } else {
        tipsRu.push(
          `Согните руку ${sideRu}: угол локтя ${formatPoseAngleRu(c.valueDeg)} больше ${elbowMaxDeg}° (нужно ${elbowMinDeg}–${elbowMaxDeg}°).`,
        );
      }
    } else {
      const sideRu = c.id === 'shoulder_left' ? 'слева' : 'справа';
      if (c.valueDeg === null) {
        tipsRu.push(`Угол не рассчитан — проверьте кадр и видимость точек (плечо ${sideRu}).`);
      } else {
        tipsRu.push(
          `Раскройте плечо ${sideRu}: угол ${formatPoseAngleRu(c.valueDeg)} меньше ${shoulderMinDeg}° — поднимите локоть к уровню плеча.`,
        );
      }
    }
  }

  if (symmetryExceeded) {
    const parts: string[] = [];
    if (symmetry.elbowDelta !== null && symmetry.elbowDelta > symmetryMaxDeltaDeg) {
      parts.push(`локти Δ ${formatPoseAngleRu(symmetry.elbowDelta)}`);
    }
    if (symmetry.shoulderDelta !== null && symmetry.shoulderDelta > symmetryMaxDeltaDeg) {
      parts.push(`плечи Δ ${formatPoseAngleRu(symmetry.shoulderDelta)}`);
    }
    warningsRu.push(
      `Симметрия L/R выходит за ${symmetryMaxDeltaDeg}° (${parts.join(', ')}) — скрининговая эвристика приложения, не норматив.`,
    );
    tipsRu.push(`Выровняйте левую и правую стороны: разница больше ${symmetryMaxDeltaDeg}° (скрининговая эвристика).`);
  }

  let verdict: BodybuildingPoseVerdict;
  let headlineRu: string;
  let summaryRu: string;

  if (allAnglesPassed && !symmetryExceeded) {
    verdict = 'good';
    headlineRu = 'Хорошо';
    summaryRu = `Ориентиры двойного бицепса ${viewRu} выполнены${transferSummaryRu}: локти ${formatPoseAngleRu(angles.leftElbow)} и ${formatPoseAngleRu(angles.rightElbow)} (${elbowMinDeg}–${elbowMaxDeg}°), плечи ${formatPoseAngleRu(angles.leftShoulder)} и ${formatPoseAngleRu(angles.rightShoulder)} (≥${shoulderMinDeg}°), разница L/R ≤${symmetryMaxDeltaDeg}° (скрининговая эвристика приложения).`;
    tipsRu.push('Ориентиры выполнены — сравните кадр с эталоном и проверьте симметрию на следующем фото.');
  } else if (allAnglesPassed && symmetryExceeded) {
    // Базовые ориентиры референса (углы) выполнены; симметрия — наша скрининговая эвристика,
    // поэтому она не отменяет зелёный вердикт, а показывается как warn-критерий/предупреждение.
    verdict = 'good';
    headlineRu = 'Хорошо · проверьте симметрию';
    const parts: string[] = [];
    if (symmetry.elbowDelta !== null && symmetry.elbowDelta > symmetryMaxDeltaDeg) {
      parts.push(`локти Δ ${formatPoseAngleRu(symmetry.elbowDelta)}`);
    }
    if (symmetry.shoulderDelta !== null && symmetry.shoulderDelta > symmetryMaxDeltaDeg) {
      parts.push(`плечи Δ ${formatPoseAngleRu(symmetry.shoulderDelta)}`);
    }
    summaryRu = `Углы локтей и плеч в ориентирах${transferSummaryRu}, но симметрия L/R выходит за ${symmetryMaxDeltaDeg}° (${parts.join(', ')}). Проверьте симметрию положения рук — это скрининговая эвристика приложения, не норматив.`;
  } else {
    verdict = 'fix';
    headlineRu = 'Проверьте углы';
    const failedText = failedAngles
      .map((c) => `${c.labelRu.replace(/\s*\(.*\)\s*$/, '')}: ${formatPoseAngleRu(c.valueDeg)} (нужно ${c.requiredRu})`)
      .join('; ');
    summaryRu = `Есть отклонения от ориентиров${transferSummaryRu}: ${failedText}.${symmetryExceeded ? ' Также превышена симметрия L/R (скрининговая эвристика).' : ''}`;
  }

  if (verdict !== 'good') {
    tipsRu.push('Снимите кадр ещё раз после коррекции и сравните углы и симметрию.');
  }
  if (tipsRu.length === 0) {
    tipsRu.push(`Проверьте кадр в полный рост ${viewRu} при ровном свете — так углы определяются точнее.`);
  }

  return {
    ok: verdict === 'good',
    personFound: true,
    poseId,
    angles,
    symmetry,
    criteria,
    verdict,
    headlineRu,
    summaryRu,
    tipsRu,
    visibilityOk: true,
    warningsRu,
  };
}

// ── Свободная поза ────────────────────────────────────────────────────────

function evaluateFreePose(
  points: Array<PoseLandmarkLike | undefined>,
  frame?: PoseFrameSize | number | null,
): BodybuildingPoseResult {
  const visibilityMin = POSE_VISIBILITY_MIN;
  const visibleBodyPoints = FREE_POINT_IDS.some((id) => isVisiblePoint(points[id], visibilityMin));

  if (!visibleBodyPoints) {
    const anyBodyPoint = FREE_POINT_IDS.some((id) => isFinitePoint(points[id]));
    const warningsRu = anyBodyPoint
      ? [`Не видны ключевые точки тела (порог visibility ≥ ${visibilityMin}).`]
      : ['Точки позы не найдены: человек не распознан на кадре.'];
    return emptyResult('free', points, false, warningsRu);
  }

  const angles: PoseAngles = {
    leftElbow: visibleAngle(points, { a: LM.leftShoulder, b: LM.leftElbow, c: LM.leftWrist }, visibilityMin, frame),
    rightElbow: visibleAngle(points, { a: LM.rightShoulder, b: LM.rightElbow, c: LM.rightWrist }, visibilityMin, frame),
    leftShoulder: visibleAngle(
      points,
      { a: LM.leftElbow, b: LM.leftShoulder, c: LM.rightShoulder },
      visibilityMin,
      frame,
    ),
    rightShoulder: visibleAngle(
      points,
      { a: LM.rightElbow, b: LM.rightShoulder, c: LM.leftShoulder },
      visibilityMin,
      frame,
    ),
    leftKnee: visibleAngle(points, { a: LM.leftHip, b: LM.leftKnee, c: LM.leftAnkle }, visibilityMin, frame),
    rightKnee: visibleAngle(points, { a: LM.rightHip, b: LM.rightKnee, c: LM.rightAnkle }, visibilityMin, frame),
    leftHip: visibleAngle(points, { a: LM.leftShoulder, b: LM.leftHip, c: LM.leftKnee }, visibilityMin, frame),
    rightHip: visibleAngle(points, { a: LM.rightShoulder, b: LM.rightHip, c: LM.rightKnee }, visibilityMin, frame),
  };

  const symmetry: PoseSymmetry = {
    elbowDelta: deltaDeg(angles.leftElbow, angles.rightElbow),
    shoulderDelta: deltaDeg(angles.leftShoulder, angles.rightShoulder),
    kneeDelta: deltaDeg(angles.leftKnee, angles.rightKnee),
    hipDelta: deltaDeg(angles.leftHip, angles.rightHip),
  };

  const availableValues = Object.values(angles).filter((v): v is number => v !== null && Number.isFinite(v));
  if (availableValues.length === 0) {
    return emptyResult('free', points, false, [
      `Точки видны, но углы не рассчитаны: пары точек вырождены (совпадают) или скрыты (порог visibility ≥ ${visibilityMin}).`,
    ]);
  }

  const armsReady =
    angles.leftElbow !== null &&
    angles.rightElbow !== null &&
    angles.leftShoulder !== null &&
    angles.rightShoulder !== null;
  const legsReady =
    angles.leftKnee !== null && angles.rightKnee !== null && angles.leftHip !== null && angles.rightHip !== null;
  const visibilityOk = armsReady && legsReady;

  const warningsRu: string[] = [];
  if (!armsReady) {
    warningsRu.push(
      `Точки рук видны не полностью — часть углов рук не рассчитана (нужно visibility ≥ ${visibilityMin} для плеч, локтей и запястий).`,
    );
  }
  if (!legsReady) {
    warningsRu.push(
      `Точки ног видны не полностью — часть углов ног не рассчитана (нужно visibility ≥ ${visibilityMin} для бёдер, коленей и лодыжек).`,
    );
  }

  const criteria: PoseCriterion[] = [];
  const infoRequiredRu = 'Без ориентира: свободная поза';
  const infoNoteRu = 'Измерение без оценки: выберите позу «Двойной бицепс спереди» для проверки по ориентирам.';
  const addAngleInfo = (id: string, labelRu: string, value: number | null) => {
    if (value === null) return;
    criteria.push({
      id,
      labelRu,
      valueDeg: value,
      requiredRu: infoRequiredRu,
      passed: true,
      severity: 'info',
      noteRu: infoNoteRu,
    });
  };
  addAngleInfo('free_elbow_left', 'Угол локтя слева (плечо–локоть–запястье)', angles.leftElbow);
  addAngleInfo('free_elbow_right', 'Угол локтя справа (плечо–локоть–запястье)', angles.rightElbow);
  addAngleInfo('free_shoulder_left', 'Угол плеча слева (локоть–плечо–плечо)', angles.leftShoulder);
  addAngleInfo('free_shoulder_right', 'Угол плеча справа (локоть–плечо–плечо)', angles.rightShoulder);
  addAngleInfo('free_knee_left', 'Угол колена слева (бедро–колено–лодыжка)', angles.leftKnee);
  addAngleInfo('free_knee_right', 'Угол колена справа (бедро–колено–лодыжка)', angles.rightKnee);
  addAngleInfo('free_hip_left', 'Угол ТБС слева (плечо–бедро–колено)', angles.leftHip);
  addAngleInfo('free_hip_right', 'Угол ТБС справа (плечо–бедро–колено)', angles.rightHip);

  const infoSymmetryRequiredRu = 'Без порога: свободная поза';
  const addSymmetryInfo = (id: string, labelRu: string, value: number | null) => {
    if (value === null) return;
    criteria.push({
      id,
      labelRu,
      valueDeg: value,
      requiredRu: infoSymmetryRequiredRu,
      passed: true,
      severity: 'info',
      noteRu: 'Разница L/R измерена; в свободной позе вердикт и порог не применяются.',
    });
  };
  addSymmetryInfo('free_symmetry_elbow', 'Симметрия локтей L/R (разница)', symmetry.elbowDelta);
  addSymmetryInfo('free_symmetry_shoulder', 'Симметрия плеч L/R (разница)', symmetry.shoulderDelta);
  addSymmetryInfo('free_symmetry_knee', 'Симметрия коленей L/R (разница)', symmetry.kneeDelta);
  addSymmetryInfo('free_symmetry_hip', 'Симметрия ТБС L/R (разница)', symmetry.hipDelta);

  return {
    ok: true,
    personFound: true,
    poseId: 'free',
    angles,
    symmetry,
    criteria,
    verdict: 'neutral',
    headlineRu: 'Измерения без вердикта',
    summaryRu: `Свободная поза: измерения без вердикта. Рассчитано углов: ${availableValues.length} из 8 (локти, плечи, колени, ТБС); разница L/R показана в таблице. Выберите позу «Двойной бицепс спереди» для проверки по ориентирам.`,
    tipsRu: [
      'Выберите «Двойной бицепс спереди» для проверки по ориентирам прототипа.',
      'Свободная поза показывает только измерения — вердикт «хорошо/исправить» не выносится.',
      `Снимите в полный рост, ${poseViewHintRu('free')}, при ровном свете, чтобы все ключевые точки были видны.`,
    ],
    visibilityOk,
    warningsRu,
  };
}

// ── Позы-измерения (без вердикта и без калиброванных ориентиров) ──────────

function measureFullBodyAngles(
  points: Array<PoseLandmarkLike | undefined>,
  visibilityMin: number,
  frame?: PoseFrameSize | number | null,
): { angles: PoseAngles; symmetry: PoseSymmetry } {
  const angles: PoseAngles = {
    leftElbow: visibleAngle(points, { a: LM.leftShoulder, b: LM.leftElbow, c: LM.leftWrist }, visibilityMin, frame),
    rightElbow: visibleAngle(points, { a: LM.rightShoulder, b: LM.rightElbow, c: LM.rightWrist }, visibilityMin, frame),
    leftShoulder: visibleAngle(
      points,
      { a: LM.leftElbow, b: LM.leftShoulder, c: LM.rightShoulder },
      visibilityMin,
      frame,
    ),
    rightShoulder: visibleAngle(
      points,
      { a: LM.rightElbow, b: LM.rightShoulder, c: LM.leftShoulder },
      visibilityMin,
      frame,
    ),
    leftKnee: visibleAngle(points, { a: LM.leftHip, b: LM.leftKnee, c: LM.leftAnkle }, visibilityMin, frame),
    rightKnee: visibleAngle(points, { a: LM.rightHip, b: LM.rightKnee, c: LM.rightAnkle }, visibilityMin, frame),
    leftHip: visibleAngle(points, { a: LM.leftShoulder, b: LM.leftHip, c: LM.leftKnee }, visibilityMin, frame),
    rightHip: visibleAngle(points, { a: LM.rightShoulder, b: LM.rightHip, c: LM.rightKnee }, visibilityMin, frame),
  };
  const symmetry: PoseSymmetry = {
    elbowDelta: deltaDeg(angles.leftElbow, angles.rightElbow),
    shoulderDelta: deltaDeg(angles.leftShoulder, angles.rightShoulder),
    kneeDelta: deltaDeg(angles.leftKnee, angles.rightKnee),
    hipDelta: deltaDeg(angles.leftHip, angles.rightHip),
  };
  return { angles, symmetry };
}

function evaluateMeasurePose(
  poseId: MeasurePoseId,
  points: Array<PoseLandmarkLike | undefined>,
  frame?: PoseFrameSize | number | null,
): BodybuildingPoseResult {
  const visibilityMin = POSE_VISIBILITY_MIN;
  const def = POSE_DEFINITIONS[poseId];
  const visibleBodyPoints = FREE_POINT_IDS.some((id) => isVisiblePoint(points[id], visibilityMin));

  if (!visibleBodyPoints) {
    const anyBodyPoint = FREE_POINT_IDS.some((id) => isFinitePoint(points[id]));
    const warningsRu = anyBodyPoint
      ? [`Не видны ключевые точки тела (порог visibility ≥ ${visibilityMin}).`]
      : ['Точки позы не найдены: человек не распознан на кадре.'];
    return emptyResult(poseId, points, false, warningsRu, poseViewHintRu(poseId));
  }

  const { angles, symmetry } = measureFullBodyAngles(points, visibilityMin, frame);

  const availableValues = Object.values(angles).filter((v): v is number => v !== null && Number.isFinite(v));
  if (availableValues.length === 0) {
    return emptyResult(
      poseId,
      points,
      false,
      [
        `Точки видны, но углы не рассчитаны: пары точек вырождены (совпадают) или скрыты (порог visibility ≥ ${visibilityMin}).`,
      ],
      poseViewHintRu(poseId),
    );
  }

  const armsReady =
    angles.leftElbow !== null &&
    angles.rightElbow !== null &&
    angles.leftShoulder !== null &&
    angles.rightShoulder !== null;
  const legsReady =
    angles.leftKnee !== null && angles.rightKnee !== null && angles.leftHip !== null && angles.rightHip !== null;
  const visibilityOk = armsReady && legsReady;

  const warningsRu: string[] = [];
  if (!armsReady) {
    warningsRu.push(
      `Точки рук видны не полностью — часть углов рук не рассчитана (нужно visibility ≥ ${visibilityMin} для плеч, локтей и запястий).`,
    );
  }
  if (!legsReady) {
    warningsRu.push(
      `Точки ног видны не полностью — часть углов ног не рассчитана (нужно visibility ≥ ${visibilityMin} для бёдер, коленей и лодыжек).`,
    );
  }

  // Симметрия — только информационный ориентир-эвристика; на вердикт (neutral) не влияет.
  const symmetryMaxDeltaDeg = DOUBLE_BICEPS_FRONT_REFERENCE.symmetryMaxDeltaDeg;
  const symmetryParts: string[] = [];
  if (symmetry.elbowDelta !== null && symmetry.elbowDelta > symmetryMaxDeltaDeg) {
    symmetryParts.push(`локти Δ ${formatPoseAngleRu(symmetry.elbowDelta)}`);
  }
  if (symmetry.shoulderDelta !== null && symmetry.shoulderDelta > symmetryMaxDeltaDeg) {
    symmetryParts.push(`плечи Δ ${formatPoseAngleRu(symmetry.shoulderDelta)}`);
  }
  if (symmetry.kneeDelta !== null && symmetry.kneeDelta > symmetryMaxDeltaDeg) {
    symmetryParts.push(`колени Δ ${formatPoseAngleRu(symmetry.kneeDelta)}`);
  }
  if (symmetry.hipDelta !== null && symmetry.hipDelta > symmetryMaxDeltaDeg) {
    symmetryParts.push(`ТБС Δ ${formatPoseAngleRu(symmetry.hipDelta)}`);
  }
  if (symmetryParts.length > 0) {
    warningsRu.push(
      `Разница L/R больше ${symmetryMaxDeltaDeg}° (${symmetryParts.join(', ')}) — скрининговая эвристика приложения, не норматив; вердикт не выносится.`,
    );
  }

  return {
    ok: true,
    personFound: true,
    poseId,
    angles,
    symmetry,
    criteria: [],
    verdict: 'neutral',
    headlineRu: 'Измерения позы (без вердикта)',
    summaryRu: `Поза «${def.labelRu}». Ориентиры не калиброваны; только измерения, без оценки. Рассчитано углов: ${availableValues.length} из 8 (локти, плечи, колени, ТБС); разница L/R показана в таблице. Порог симметрии ≤${symmetryMaxDeltaDeg}° — скрининговая эвристика приложения, не вердикт и не норматив.`,
    tipsRu: [
      `Поза «${def.labelRu}»: ориентиры не калиброваны — показываются только измерения, без вердикта «хорошо/исправить».`,
      `Снимите кадр в полный рост, ${poseViewHintRu(poseId)}, при ровном свете, чтобы все ключевые точки были видны.`,
      'Для проверки по ориентирам прототипа выберите «Двойной бицепс спереди» или «Двойной бицепс сзади» (пороги перенесены с переднего ракурса).',
    ],
    visibilityOk,
    warningsRu,
  };
}

/**
 * Оценка позы по 2D-лендмаркам MediaPipe Pose (33 точки, нормализованные координаты).
 * Третий аргумент — фактические размеры/аспект кадра (width/height или aspect):
 * углы считаются в пиксельном пространстве (x*w, y*h), чтобы не искажаться на
 * неквадратном кадре (1280×778, 16:9 и т.п.); без него — квадрат 1:1 (обратная совместимость).
 * Чистая функция: не бросает исключений на пустых/битых данных, не использует случайность/время.
 * Двойной бицепс спереди/сзади — ориентиры прототипа (сзади пороги перенесены с переднего
 * ракурса); free и measure-позы — измерения без вердикта (neutral).
 */
export function evaluateBodybuildingPose(
  poseId: BodybuildingPoseId,
  landmarks: PoseLandmarkLike[] | null | undefined,
  frame?: PoseFrameSize | number | null,
): BodybuildingPoseResult {
  const points = asPointList(landmarks);
  const aspect = resolveFrameAspect(frame);
  if (poseId === 'double_biceps_front' || poseId === 'double_biceps_back') {
    return evaluateDoubleBicepsReference(poseId, points, aspect);
  }
  if (poseId === 'free') return evaluateFreePose(points, aspect);
  if (Object.prototype.hasOwnProperty.call(POSE_DEFINITIONS, poseId)) {
    return evaluateMeasurePose(poseId, points, aspect);
  }
  return evaluateFreePose(points, aspect);
}
