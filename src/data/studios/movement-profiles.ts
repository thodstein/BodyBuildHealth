/**
 * movement-profiles.ts — профили 5 режимов раздела «Движение» (JT W10, OpenCap-подход).
 *
 * Только данные: фазы повтора, метрики, эвристики приложения (не медицинские нормы),
 * подсказки по съёмке. Расчёты — в `src/engines/studios/movement-analysis.engine.ts`.
 * Пороги — эвристики приложения (помечаются в UI как «эвристика»), не диагноз.
 */
export type MovementModeId = 'squat' | 'single_leg_squat' | 'gait' | 'jump' | 'free';

export type MovementMetricId =
  | 'reps'
  | 'rom'
  | 'kneeFlexion'
  | 'hipFlexion'
  | 'trunkLean'
  | 'ankleDorsiflexion'
  | 'kneeSymmetry'
  | 'pelvicTilt'
  | 'kneeValgusTrend'
  | 'tempo'
  | 'steps'
  | 'cadence'
  | 'landingFlexion';

export interface MovementPhaseDef {
  id: 'up' | 'eccentric' | 'bottom' | 'concentric' | 'contact' | 'swing';
  ru: string;
  en: string;
}

export interface MovementHeuristicDef {
  id: string;
  ru: string;
  en: string;
  /** Пояснение, что это эвристика приложения, не норма. */
  noteRu: string;
  noteEn: string;
}

export interface MovementModeProfile {
  id: MovementModeId;
  label: string;
  labelEn: string;
  view: 'side' | 'front' | 'any';
  desc: string;
  descEn: string;
  /** Нужно ли считать повторы по кривой угла колена. */
  repBased: boolean;
  phases: MovementPhaseDef[];
  metrics: MovementMetricId[];
  heuristics: MovementHeuristicDef[];
  tipsRu: string[];
  /** Целевой сустав для «дневника симптомов» по умолчанию. */
  defaultJoint: 'knee' | 'hip' | 'ankle' | 'spine' | 'neck';
}

const PHASES_REP: MovementPhaseDef[] = [
  { id: 'eccentric', ru: 'Опускание', en: 'Eccentric' },
  { id: 'bottom', ru: 'Нижняя точка', en: 'Bottom' },
  { id: 'concentric', ru: 'Подъём', en: 'Concentric' },
  { id: 'up', ru: 'Стойка', en: 'Standing' },
];

const PHASES_GAIT: MovementPhaseDef[] = [
  { id: 'contact', ru: 'Опора', en: 'Stance' },
  { id: 'swing', ru: 'Перенос', en: 'Swing' },
];

const H_SYMMETRY: MovementHeuristicDef = {
  id: 'knee_symmetry',
  ru: 'Асимметрия колен L/R больше 10°',
  en: 'Knee L/R asymmetry over 10°',
  noteRu: 'Порог 10° — эвристика приложения по углам позы, не медицинская норма.',
  noteEn: 'The 10° threshold is an app heuristic on pose angles, not a medical norm.',
};

const H_TRUNK: MovementHeuristicDef = {
  id: 'trunk_lean',
  ru: 'Наклон туловища больше 45°',
  en: 'Trunk lean over 45°',
  noteRu: 'Оценка по 2D-точкам плеч и таза; зависит от ракурса камеры.',
  noteEn: 'Estimated from 2D shoulder/hip points; depends on camera view.',
};

const H_DEPTH: MovementHeuristicDef = {
  id: 'deep_squat',
  ru: 'Глубокий присед: угол колена в нижней точке ≤ 95°',
  en: 'Deep squat: knee angle at the bottom ≤ 95°',
  noteRu: 'Угол по 2D-точкам MediaPipe Pose — эвристика, возможны ошибки ракурса.',
  noteEn: 'Angle from MediaPipe Pose 2D points is a heuristic; view errors are possible.',
};

const H_VALGUS: MovementHeuristicDef = {
  id: 'knee_valgus',
  ru: 'Вальгус-тренд (колено заходит внутрь линии бедро–стопа)',
  en: 'Valgus trend (knee inward of the hip–foot line)',
  noteRu: 'Грубая фронтальная проекция по 2D-точкам — не диагноз.',
  noteEn: 'Rough frontal projection from 2D points — not a diagnosis.',
};

const TIPS_BASE = [
  'Снимайте сбоку (для приседаний и прыжков) или спереди (для симметрии) — одна камера, человек в кадре целиком.',
  'Дистанция 2–3 метра, камера на высоте таза, хороший свет, без контражура.',
  '30 FPS или выше; движения плавные, без резких рывков; не обрезайте стопы и голову.',
];

export const MOVEMENT_MODES: MovementModeProfile[] = [
  {
    id: 'squat',
    label: 'Приседание',
    labelEn: 'Squat',
    view: 'side',
    desc: 'Приседание с весом тела: сгибание колена/бедра, наклон туловища, глубина, темп.',
    descEn: 'Bodyweight squat: knee/hip flexion, trunk lean, depth, tempo.',
    repBased: true,
    phases: PHASES_REP,
    metrics: ['reps', 'rom', 'kneeFlexion', 'hipFlexion', 'trunkLean', 'ankleDorsiflexion', 'kneeSymmetry', 'tempo'],
    heuristics: [H_DEPTH, H_TRUNK, H_SYMMETRY],
    tipsRu: TIPS_BASE,
    defaultJoint: 'knee',
  },
  {
    id: 'single_leg_squat',
    label: 'Приседание на одной ноге',
    labelEn: 'Single-leg squat',
    view: 'front',
    desc: 'Приседание на одной ноге: глубина, наклон таза, проекция колена (вальгус-тренд), асимметрия.',
    descEn: 'Single-leg squat: depth, pelvic tilt, knee projection (valgus trend), asymmetry.',
    repBased: true,
    phases: PHASES_REP,
    metrics: ['reps', 'rom', 'kneeFlexion', 'trunkLean', 'pelvicTilt', 'kneeValgusTrend', 'tempo'],
    heuristics: [H_DEPTH, H_VALGUS, H_TRUNK],
    tipsRu: TIPS_BASE,
    defaultJoint: 'knee',
  },
  {
    id: 'gait',
    label: 'Ходьба',
    labelEn: 'Gait',
    view: 'side',
    desc: 'Ходьба по прямой: шаги, каденс, амплитуда колена в переносе, наклон туловища, симметрия.',
    descEn: 'Walking: steps, cadence, swing knee flexion, trunk lean, symmetry.',
    repBased: false,
    phases: PHASES_GAIT,
    metrics: ['steps', 'cadence', 'kneeFlexion', 'hipFlexion', 'trunkLean', 'kneeSymmetry'],
    heuristics: [H_TRUNK, H_SYMMETRY],
    tipsRu: TIPS_BASE,
    defaultJoint: 'ankle',
  },
  {
    id: 'jump',
    label: 'Прыжок',
    labelEn: 'Jump',
    view: 'side',
    desc: 'Прыжок с места: подседание, отталкивание, полёт, приземление (сгибание колена), наклон туловища.',
    descEn: 'Countermovement jump: dip, takeoff, flight, landing knee flexion, trunk lean.',
    repBased: true,
    phases: PHASES_REP,
    metrics: ['reps', 'rom', 'kneeFlexion', 'hipFlexion', 'trunkLean', 'ankleDorsiflexion', 'landingFlexion', 'tempo'],
    heuristics: [H_DEPTH, H_TRUNK, H_SYMMETRY],
    tipsRu: TIPS_BASE,
    defaultJoint: 'knee',
  },
  {
    id: 'free',
    label: 'Свободный',
    labelEn: 'Free',
    view: 'any',
    desc: 'Любое движение: углы суставов по кадрам, диапазон и симметрия без сегментации повторов.',
    descEn: 'Any movement: per-frame joint angles, range and symmetry without rep segmentation.',
    repBased: false,
    phases: PHASES_GAIT,
    metrics: ['rom', 'kneeFlexion', 'hipFlexion', 'trunkLean', 'ankleDorsiflexion', 'kneeSymmetry'],
    heuristics: [H_TRUNK, H_SYMMETRY],
    tipsRu: TIPS_BASE,
    defaultJoint: 'knee',
  },
];

export function movementModeById(id: string): MovementModeProfile | undefined {
  return MOVEMENT_MODES.find((m) => m.id === id);
}

export const MOVEMENT_DISCLAIMER_RU =
  'Не диагноз и не медицинская норма: одна камера — это не OpenCap (2+ камеры + OpenSim); углы — эвристика по позе MediaPipe, возможны ошибки; кинетика и силы мышц не рассчитываются. При боли, отёке, слабости или после травмы обратитесь к врачу.';

export const MOVEMENT_VIDEO_LIMITS = {
  /** Максимум кадров для анализа (память мобильных WebView). */
  maxFrames: 140,
  /** Целевой FPS семплинга. */
  targetFps: 10,
  /** Минимум кадров с позой для оценки. */
  minUsableFrames: 6,
  /** Минимальная средняя видимость ключевых точек (0..1). */
  minVisibility: 0.55,
  /** Минимальная длительность ролика, сек. */
  minDurationSec: 0.8,
};
