/**
 * BiomechanicsVideoPanel.tsx — «Моё видео · Биомеханический разбор» (ТЗ 5) в стиле Motion Studio:
 * on-device CV-студия: импорт MP4/MOV, демо-треки, сцена со скелетом/грифом и HUD, таймлайн-транспорт
 * с маркерами дефектов/повторов/фаз, инспектор с табами (Оценка / Дефекты / Метрики / 3D Split-Screen / Правка (What-If) / Данные),
 * вторая проекция Side+Front (360°), Live VBT, ручная микрокоррекция, слой правок What-If «Факт → Правка» (OriginalTrack не изменяется),
 * экспорт CSV/JSON/SVG/PDF/PNG и burn-in.
 *
 * Логика CV-пайплайна, пороги и движок не меняются — только раскладка/визуализация сцены и таймлайна.
 */
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  analyzeVideoWithWorker,
  getPoseLandmarker,
  nextPoseTimestampMs,
  type PoseMetrics,
} from '../../../engines/cv/pose-engine';
import type { Lift } from '../../../engines/lms/weakpoint-pl';
import {
  analyzeVideoSamples,
  applyManualCorrectionWithFrames,
  smartSetDetector,
  type CvAnalysisResult,
  type CvAnalysisOptions,
  type CvFrameInput,
  type CvFullBodyMetrics,
  type CvFullBodySummary,
  type SmartSetSample,
} from '../../../engines/biomechanics/cv-pipeline';
import { analyzeTechnicalFaults } from '../../../engines/cv/video-fault-detector';
import { deleteVideoSession, loadVideoSessions, type VideoProSession } from '../../../engines/cv/video-session-store';
import {
  VIDEO_HUB_CONTEXT_EVENT,
  applyVideoToArmHub,
  applyVideoToArmliftingHub,
  applyVideoToBbHub,
  applyVideoToStrongmanHub,
  applyVideoToWlHub,
  consumeVideoHubContext,
  publishVideoHubResult,
  type VideoHubOpenContext,
  type VideoHubSport,
  type VideoHubSyncedResult,
} from '../../../engines/cv/video-hub-bridge';
import {
  bbPoseHasPatch,
  bbPoseLines,
  bbPoseScreeningPatch,
  summarizeBbPose,
  type BbPoseSummary,
  type BbPoseView,
} from '../../../engines/bb/bb-pose-metrics.engine';
import { summarizeArmPoseFrames } from '../../../engines/cv/pose-angles.engine';
import { estimateAnglesFromLandmarks, type Landmark } from '../../../engines/strength-sport/strength-sport-pose.engine';
import { analyzeBarTracking, saveBarTracking } from '../../../engines/strength-sport/strength-sport-video.engine';
import { VideoAnalysisStage } from './VideoAnalysisStage';
import { dispatchTrainingOpenTab } from './training-open-tab';
import {
  analyzeReps,
  locateRepAtTime,
  type RepAnalysis,
  type RepCheckStatus,
  type RepPhaseName,
  type RepScoreStatus,
  type RepSetAnalysis,
} from '../../../engines/biomechanics/cv-rep-analysis';
import { getExerciseCatalog, getExerciseBySlug } from '../../../engines/biomechanics/exercises';
import {
  generateBenchTrack,
  generateCableCurlTrack,
  generateDeadliftTrack,
  generateFrontalSquatTrack,
  generateMultiRepFatigueSquatTrack,
  generateOhpTrack,
  generateRowTrack,
  generateSnatchTrack,
  generateSquatTrack,
} from '../../../engines/biomechanics/synthetic-tracks';
import {
  analyzeWeightliftingFromCv,
  computeBbSessionReport,
  evaluatePlJudgeLights,
  rateExerciseBiomechanics,
  type BbSessionReport,
  type ExerciseBiomechRating,
  type PlJudgeLightsReport,
  type WlAnalysis,
} from '../../../engines/biomechanics/disciplines';
import {
  assessPelvicHipBiomechanics,
  computeAchillesSplit,
  computeFullSpineMoments,
  computeScapulothoracicRhythm,
  type AchillesSplitResult,
  type FullSpineMomentsResult,
  type PelvicHipBiomechResult,
  type ScapulothoracicRhythmResult,
} from '../../../engines/biomechanics/inverse-dynamics';
import { detectKineticChainLeaks } from '../../../engines/biomechanics/scoring';
import { simulateExercise, simulateExerciseCurve } from '../../../engines/biomechanics/simulator';
import { getGoldenReference, loadSessions, saveAnalysisSession } from '../../../engines/biomechanics/store';
import {
  buildAnalysisTelemetryJson,
  buildBiomechanicsPdf,
  buildReportSvg,
  buildSummaryFromAnalysis,
  buildTelemetryCsv,
  preferredVideoMime,
  shareBiomechFile,
  svgToPngDataUrl,
} from '../../../engines/biomechanics/export';
import { getBundleDef } from '../../../engines/biomechanics/muscles';
import { sampleVideoWithWorldLandmarks } from '../../../engines/biomechanics/video-capture';
import {
  analyzeDualProjection,
  LiveVbtTracker,
  liveGuardState,
  mergeThermalStatus,
  planPlCompetitionCommands,
  speakCueQueue,
  thermalStatusFromLatency,
  type LiveGuardState,
  type LiveRepRecord,
  type PlCompetitionCommandPlan,
  type PlCompetitionPhase,
  type ThermalStatusLevel,
} from '../../../engines/biomechanics/live';
import { MP } from '../../../engines/biomechanics/kinematics';
import { readThermalStatus } from '../../../core/thermal-native';
import { planCompetitionAttempts } from '../../../engines/biomechanics/vbt';
import { Biomechanics3DView, type EquipmentArchetype3D } from './Biomechanics3DView';
import {
  BiomechanicsRadarChart,
  BiomechanicsVideoStage,
  type BiomechanicsRadarScores,
  type StageBbOverlay,
  type StagePlOverlay,
  type StageWlOverlay,
  type VideoDemoVariant,
} from './BiomechanicsVideoStage';
import { BiomechanicsVideoWhatIfPanel, type WhatIfEditNumericKey } from './BiomechanicsVideoWhatIfPanel';
import { BiomechanicsSportsReflectorAdvisory } from './BiomechanicsSportsReflectorAdvisory';
import {
  getSportsReflectorMedia,
  listSportsReflectorMedia,
  SPORTSREFLECTOR_BME_SLUG_ALIASES,
  SPORTSREFLECTOR_PROVENANCE,
} from '../../../engines/studios/sportsreflector-reference.engine';
import { useBiomechT, type Locale } from './BiomechanicsI18n';
// Общие EN-трансляторы движковых сообщений scoring.ts / safe-zone.ts (RU passthrough).
import {
  bundleDisplayName,
  exerciseDisplayName,
  translateCoachVerdict,
  translateDefectCue,
  translateDefectMessage,
  translateSafeZone,
} from './biomechanics-labhub-en';
// EN-трансляторы движковых строк CV-студии (warnings/noteRu полного тела, occlusion, live-куи, ошибки).
import {
  cvCalibrationNoteEn,
  cvFullBodyNoteEn,
  cvOcclusionMessageEn,
  liveCueSpeakLang,
  translateCvWarning,
  translateLiveCue,
  translateVideoEngineError,
} from './biomechanics-cv-en';
import { localizeCvResultForExport } from './biomechanics-export-en';
import {
  applyWhatIfPreset,
  buildWhatIfRetarget,
  buildWhatIfTargetCueJson,
  clampVideoWhatIfEdits,
  computeJointDragEdit,
  computeVideoWhatIf,
  computeWhatIfSetProfile,
  emptyVideoWhatIfEdits,
  isWhatIfEdited,
  type VideoWhatIfEdits,
  type VideoWhatIfResult,
  type WhatIfDragJointKind,
  type WhatIfScope,
} from '../../../engines/biomechanics/video-whatif';
import {
  containFitRect,
  drawDisciplineHudOverlay,
  drawPoseOverlay,
  drawSideBySideExportFrame,
  type OverlayChip,
  type OverlayPoint,
} from './BiomechanicsVideoOverlay';
import type {
  Anthropometry,
  DisciplineProfile,
  EquipmentConfig,
  ExerciseBiomechanicsConfig,
  FootCop6Point,
  RehabRestrictions,
} from '../../../engines/biomechanics/types';
import './BiomechanicsVideoStudio.css';

// ── Единый 8-спортивный профиль (миграция VideoLabHub в одну Видео-студию) ──
const HUB_SPORTS: ReadonlyArray<{ id: VideoHubSport; ru: string; en: string; icon: string }> = [
  { id: 'pl', ru: 'ПЛ / База', en: 'PL / Compound', icon: '🏋️' },
  { id: 'vbt', ru: 'VBT скорость', en: 'VBT velocity', icon: '⚡' },
  { id: 'wl', ru: 'Тяжёлая атлетика', en: 'Weightlifting', icon: '🥇' },
  { id: 'bb', ru: 'ББ · OHS поза', en: 'BB · OHS pose', icon: '💪' },
  { id: 'sm', ru: 'Стронгмен', en: 'Strongman', icon: '🏆' },
  { id: 'arm', ru: 'Армрестлинг', en: 'Armwrestling', icon: '🤝' },
  { id: 'armlift', ru: 'Армлифтинг', en: 'Armlifting', icon: '✊' },
  { id: 'ortho', ru: 'Суставы / Орто', en: 'Joints / Ortho', icon: '🦴' },
];

const HUB_PL_LIFTS: ReadonlyArray<{ id: Lift; ru: string; en: string }> = [
  { id: 'squat', ru: 'Присед', en: 'Squat' },
  { id: 'bench', ru: 'Жим лёжа', en: 'Bench press' },
  { id: 'deadlift', ru: 'Тяга', en: 'Deadlift' },
  { id: 'sumo', ru: 'Сумо', en: 'Sumo deadlift' },
  { id: 'ohp', ru: 'Жим стоя', en: 'OHP' },
  { id: 'incline_press', ru: 'Наклонный жим', en: 'Incline press' },
  { id: 'row', ru: 'Тяга в наклоне', en: 'Barbell row' },
  { id: 'pulldown', ru: 'Тяга блока', en: 'Lat pulldown' },
  { id: 'biceps', ru: 'Бицепс', en: 'Biceps curl' },
  { id: 'triceps', ru: 'Трицепс', en: 'Triceps' },
  { id: 'calf', ru: 'Икры', en: 'Calves' },
  { id: 'shrug', ru: 'Шраги', en: 'Shrugs' },
];

const HUB_VBT_LIFTS: ReadonlyArray<{ id: Lift; ru: string; en: string }> = [
  { id: 'squat', ru: 'Присед', en: 'Squat' },
  { id: 'bench', ru: 'Жим лёжа', en: 'Bench press' },
  { id: 'deadlift', ru: 'Тяга', en: 'Deadlift' },
  { id: 'ohp', ru: 'Жим стоя', en: 'OHP' },
  { id: 'row', ru: 'Тяга в наклоне', en: 'Barbell row' },
];

const HUB_WL_LIFTS: ReadonlyArray<{ id: string; ru: string; en: string }> = [
  { id: 'snatch', ru: 'Рывок', en: 'Snatch' },
  { id: 'clean', ru: 'Взятие', en: 'Clean' },
  { id: 'jerk', ru: 'Толчок', en: 'Jerk' },
  { id: 'squat', ru: 'Присед', en: 'Squat' },
];

const HUB_SM_EXERCISES: ReadonlyArray<{ id: string; ru: string; en: string }> = [
  { id: 'yoke_walk', ru: 'Йок', en: 'Yoke walk' },
  { id: 'log_press', ru: 'Лог-пресс', en: 'Log press' },
  { id: 'farmers_walk', ru: 'Фермер', en: 'Farmers walk' },
  { id: 'atlas_stone', ru: 'Камень Атласа', en: 'Atlas stone' },
  { id: 'sandbag', ru: 'Мешок', en: 'Sandbag' },
  { id: 'axle_deadlift', ru: 'Тяга оси', en: 'Axle deadlift' },
];

const HUB_ARM_MODES: ReadonlyArray<{ id: string; ru: string; en: string }> = [
  { id: 'arm_table', ru: 'Стол / захват', en: 'Table / grip' },
  { id: 'arm_toproll', ru: 'Верх / Toproll', en: 'Toproll' },
  { id: 'arm_hook', ru: 'Крюк / Hook', en: 'Hook' },
];

const HUB_ARMLIFT_MODES: ReadonlyArray<{ id: string; ru: string; en: string }> = [
  { id: 'rt', ru: 'Rolling Thunder', en: 'Rolling Thunder' },
  { id: 'axle', ru: 'Axle Deadlift', en: 'Axle Deadlift' },
  { id: 'pinch', ru: 'Pinch', en: 'Pinch' },
  { id: 'hub', ru: 'Hub', en: 'Hub' },
];

const HUB_CAMERA_GUIDE: Record<VideoHubSport, { ru: string; en: string }> = {
  pl: {
    ru: 'Сбоку строго 90° (присед/тяга) или 45° сбоку-сзади (жим). Дистанция 2.5–3.5 м, штатив, полный рост и штанга в кадре.',
    en: 'Side view strictly 90° (squat/deadlift) or 45° rear-side (bench). Distance 2.5–3.5 m, tripod, full body and bar in frame.',
  },
  vbt: {
    ru: 'Сбоку перпендикулярно грифу, 30+ fps, стабильная камера. Для точной скорости в м/с выполните 2-точковую калибровку диска 45 см.',
    en: 'Side view perpendicular to the bar, 30+ fps, steady camera. Run 2-point 45 cm plate calibration for accurate m/s velocity.',
  },
  wl: {
    ru: 'Строго сбоку, высота ~1.2 м, дистанция 3.5–4.5 м (вся фаза от помоста до фиксации над головой).',
    en: 'Strictly side view, height ~1.2 m, distance 3.5–4.5 m (full range from floor to overhead lockout).',
  },
  bb: {
    ru: 'Босиком, штатив на уровне таза, 5 повторов OHS. «Спереди» — вальгус и сдвиг таза; «Сбоку» — глубина, завал корпуса, отрыв пяток. Это 2D-оценка.',
    en: 'Barefoot, tripod at hip height, 5 OHS reps. “Front” checks valgus and hip shift; “Side” checks depth, torso lean and heel lift. 2D estimate.',
  },
  sm: {
    ru: 'Сбоку для углов (таз/колено/голеностоп/плечо) или спереди для качания йока/фермера. Весь корпус в кадре.',
    en: 'Side view for angles (hip/knee/ankle/shoulder) or front view for yoke/farmers sway. Keep the entire body in frame.',
  },
  arm: {
    ru: 'Сбоку-спереди под 30–45° к столу: плечо, локоть и кисть должны оставаться открытыми весь спарринг.',
    en: 'Front-side 30–45° to the table: keep shoulder, elbow and wrist visible throughout the pull.',
  },
  armlift: {
    ru: 'Сбоку-спереди для угла запястья и контроля параллельности снаряда (Rolling Thunder / Axle / Pinch / Hub).',
    en: 'Front-side angle for wrist position and implement levelness (Rolling Thunder / Axle / Pinch / Hub).',
  },
  ortho: {
    ru: 'Сбоку или спереди на уровне проблемного сустава. Хороший свет без контрового окна.',
    en: 'Side or front view level with the target joint. Even lighting without strong backlight.',
  },
};

const HUB_DEFAULT_RETURN: Record<VideoHubSport, { tab: string; ru: string; en: string }> = {
  pl: { tab: 'diagnostics_hub', ru: 'Диагностику движения', en: 'Movement diagnostics' },
  vbt: { tab: 'strength_analysis', ru: 'Анализ силы (VBT)', en: 'Strength analysis (VBT)' },
  wl: { tab: 'wl_diagnostics_hub', ru: 'ТА-диагностику', en: 'WL diagnostics' },
  bb: { tab: 'bb_diagnostics_hub', ru: 'ББ-диагностику', en: 'BB diagnostics' },
  sm: { tab: 'strongman_diagnostics_hub', ru: 'Стронг-диагностику', en: 'Strongman diagnostics' },
  arm: { tab: 'arm_diagnostics_hub', ru: 'Арм-диагностику', en: 'Arm diagnostics' },
  armlift: { tab: 'arm_lifting_diagnostics', ru: 'Армлифтинг-диагностику', en: 'Armlifting diagnostics' },
  ortho: { tab: 'joints_ortho', ru: 'Суставы и ортопедию', en: 'Joints & orthopedics' },
};

const HUB_PILL_BASE: React.CSSProperties = {
  minHeight: 44,
  padding: '6px 12px',
  borderRadius: 999,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--bv-line, rgba(96,165,250,0.22))',
  background: 'var(--bv-panel-2, rgba(13,26,46,0.75))',
  color: 'var(--bv-text, #e6f0ff)',
  fontSize: 12,
  fontWeight: 700,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
};

const HUB_PILL_ACTIVE: React.CSSProperties = {
  ...HUB_PILL_BASE,
  borderColor: 'var(--bv-cyan, #38bdf8)',
  background: 'var(--bv-cyan-soft, rgba(56,189,248,0.16))',
  color: 'var(--bv-cyan, #38bdf8)',
};

const HUB_CARD: React.CSSProperties = {
  padding: 12,
  borderRadius: 14,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--bv-line, rgba(96,165,250,0.18))',
  background: 'var(--bv-panel, rgba(11,22,40,0.8))',
};

function mapHubStageLift(sport: VideoHubSport, selectedLift: string, smExercise: string): Lift {
  if (sport === 'bb') return 'squat';
  if (sport === 'arm') return 'biceps';
  if (sport === 'armlift') return 'deadlift';
  if (sport === 'sm') {
    if (smExercise === 'log_press') return 'ohp';
    if (smExercise === 'axle_deadlift') return 'deadlift';
    return 'squat';
  }
  if (sport === 'wl') {
    if (selectedLift === 'snatch' || selectedLift === 'clean' || selectedLift === 'jerk') return selectedLift as Lift;
    return 'squat';
  }
  return (selectedLift as Lift) || 'squat';
}

function mapHubLiftToCatalogSlug(sport: VideoHubSport, selectedLift: string, smExercise: string): string | null {
  if (sport === 'bb') return 'barbell_back_squat_high_bar';
  if (sport === 'arm') return 'barbell_curl_standing';
  if (sport === 'armlift') return 'conventional_deadlift';
  if (sport === 'sm') {
    if (smExercise === 'log_press') return 'overhead_press_standing';
    if (smExercise === 'axle_deadlift') return 'conventional_deadlift';
    return null;
  }
  if (sport === 'wl') {
    if (selectedLift === 'snatch') return 'snatch';
    if (selectedLift === 'clean') return 'clean';
    if (selectedLift === 'jerk') return 'split_jerk';
    return 'front_squat';
  }
  const map: Record<string, string> = {
    squat: 'barbell_back_squat_high_bar',
    bench: 'barbell_bench_press_flat',
    deadlift: 'conventional_deadlift',
    sumo: 'sumo_deadlift',
    ohp: 'overhead_press_standing',
    incline_press: 'incline_bench_press_30_45',
    row: 'barbell_row_bent_over',
    pulldown: 'lat_pulldown_chest',
    biceps: 'barbell_curl_standing',
    triceps: 'triceps_pushdown_cable',
  };
  return map[selectedLift] ?? null;
}

function buildStrongmanAngleRows(m: PoseMetrics): string[] {
  const frames = m.frames ?? [];
  if (!frames.length) return [];
  const vw = m.videoSize?.w || 360;
  const vh = m.videoSize?.h || 640;
  const step = Math.max(1, Math.floor(frames.length / 8));
  const rows: string[] = [];
  for (let i = 0; i < frames.length && rows.length < 8; i += step) {
    const f = frames[i];
    const pts = f.landmarks;
    if (!pts || pts.length < 33) continue;
    const leftVis =
      (pts[11]?.visibility ?? 0) + (pts[23]?.visibility ?? 0) + (pts[25]?.visibility ?? 0) + (pts[27]?.visibility ?? 0);
    const rightVis =
      (pts[12]?.visibility ?? 0) + (pts[24]?.visibility ?? 0) + (pts[26]?.visibility ?? 0) + (pts[28]?.visibility ?? 0);
    const R = rightVis > leftVis;
    const map = (idx: number): Landmark => ({
      x: Math.round(pts[idx].x * vw * 10) / 10,
      y: Math.round(pts[idx].y * vh * 10) / 10,
    });
    try {
      const a = estimateAnglesFromLandmarks({
        landmarks: {
          shoulder: map(R ? 12 : 11),
          elbow: map(R ? 14 : 13),
          hip: map(R ? 24 : 23),
          knee: map(R ? 26 : 25),
          ankle: map(R ? 28 : 27),
          foot: map(R ? 32 : 31),
        },
        t: f.t,
      });
      rows.push(`${Math.round(f.t * 100) / 100},${a.hip},${a.knee},${a.ankle},${a.shoulder}`);
    } catch {
      /* skip invalid frame landmarks */
    }
  }
  return rows;
}

export interface BiomechanicsVideoPanelProps {
  anthropometry: Anthropometry;
  discipline: DisciplineProfile;
  exercise: ExerciseBiomechanicsConfig;
  /** Текущая конфигурация инвентаря (для точного 3D-аппарата и наклона скамьи в Split-Screen). */
  equipment?: EquipmentConfig;
  /** Точка крепления троса блока (см) для точного рендера тросовых упражнений в Split-Screen. */
  pulleyOriginCm?: { x: number; y: number };
  /** Архетип оборудования для 627+ упражнений в 3D Split-Screen (Wave 2). */
  equipmentArchetype?: EquipmentArchetype3D;
  /** Ограничения реабилитации (Safe Zone) — передаются в CV-анализ для флагов/советов. */
  rehab?: RehabRestrictions | null;
  onExerciseChange: (slug: string) => void;
  /** Открыть рекомендованную подсобку ПЛ сразу в 3D-симуляторе. */
  onOpenAccessory3D?: (slug: string) => void;
  onSaved?: () => void;
  /**
   * Вкладка «Моё видео» активна. При active=false: видео ставится на паузу, live-камера и burn-in
   * останавливаются, незавершённый анализ файла/второй проекции отменяется через AbortController;
   * objectURL видео сохраняются для возврата во вкладку.
   */
  active?: boolean;
  /** Предзагруженное локальное MP4 из Медиатеки или справочника SportsReflector. */
  pendingReferenceVideo?: {
    url: string;
    fileName: string;
    exerciseSlug?: string | null;
    nonce: number;
  } | null;
}

type InspectorTab = 'score' | 'defects' | 'metrics' | 'scene3d' | 'whatif' | 'data';

const VIDEO_TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: 'score', label: 'Оценка' },
  { id: 'defects', label: 'Дефекты' },
  { id: 'metrics', label: 'Метрики' },
  { id: 'scene3d', label: '3D Split-Screen' },
  { id: 'whatif', label: 'Правка (What-If)' },
  { id: 'data', label: 'Данные' },
];

/** Ключ localStorage для сохранённых целевых ориентиров What-If (массив ≤20 записей, устойчиво к битому JSON). */
const WHATIF_CUES_STORAGE_KEY = 'he_biomech_whatif_cues_v1';

interface WhatIfCueRecord {
  id: string;
  ts: number;
  exerciseSlug: string;
  scope: WhatIfScope;
  anchorFrameIndex: number;
  anchorTMs: number;
  edits: VideoWhatIfEdits;
  summaryRu: string;
}

function readStoredWhatIfCues(): WhatIfCueRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(WHATIF_CUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is WhatIfCueRecord => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string',
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

const COMP_LABEL: Record<string, string> = {
  trajectory: 'Траектория',
  safety: 'Безопасность',
  rom: 'Амплитуда',
  loadDistribution: 'Распределение нагрузки',
  tempo: 'Темп',
};

function scoreClass(total: number): string {
  if (total >= 80) return 'bv-score-pill--good';
  if (total >= 65) return 'bv-score-pill--mid';
  return 'bv-score-pill--low';
}

function compClass(v: number): string {
  if (v >= 80) return 'bv-bar-fill--good';
  if (v >= 60) return 'bv-bar-fill--mid';
  return 'bv-bar-fill--low';
}

function activationColor(a: number): string {
  if (a > 0.85) return '#ef4444';
  if (a > 0.7) return '#f97316';
  if (a > 0.45) return '#f59e0b';
  if (a > 0.2) return '#0ea5e9';
  return '#334155';
}

function validityClass(v: string): string {
  if (v === 'VALID') return 'bv-val bv-val--valid';
  if (v === 'LOW_PRECISION') return 'bv-val bv-val--low';
  return 'bv-val bv-val--na';
}

function degText(v: unknown): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v)}°` : '—';
}

function fmtNum(v: unknown, digits = 0): string {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '—';
}

// ── Карточка «Повторы: чек-лист и тайминги» (docs/2, дополнение; данные — из текущего result) ──
const REP_PHASE_LABEL_RU: Record<RepPhaseName, string> = {
  lower: 'опускание',
  stretch: 'растяжение',
  pull: 'тяга',
  squeeze: 'фиксация',
};
const REP_PHASE_LABEL_EN: Record<RepPhaseName, string> = {
  lower: 'lower',
  stretch: 'stretch',
  pull: 'pull',
  squeeze: 'squeeze',
};

/** Секунды из миллисекунд: 0–2 знака после запятой, RU — с запятой (1050 → «1,05»). */
function fmtRepSeconds(ms: number, locale: Locale): string {
  if (!Number.isFinite(ms)) return '—';
  let s = (Math.max(0, ms) / 1000).toFixed(2);
  s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (!s || s === '-0') s = '0';
  return locale === 'ru' ? s.replace('.', ',') : s;
}

function fmtRepSpeed(v: number, locale: Locale): string {
  if (!Number.isFinite(v)) return '—';
  const s = Math.max(0, v).toFixed(2);
  return locale === 'ru' ? s.replace('.', ',') : s;
}

function fmtRepPct(v: number, locale: Locale): string {
  if (!Number.isFinite(v)) return '—';
  let s = v.toFixed(1);
  if (s.endsWith('.0')) s = s.slice(0, -2);
  return `${locale === 'ru' ? s.replace('.', ',') : s}%`;
}

/** Статус повтора/подхода текстом (не только цветом): RU/EN. */
function repScoreStatusText(status: RepScoreStatus, locale: Locale): string {
  if (locale === 'en') {
    if (status === 'green') return 'green';
    if (status === 'yellow') return 'yellow';
    if (status === 'red') return 'red';
    return 'n/a';
  }
  if (status === 'green') return 'норма';
  if (status === 'yellow') return 'погранично';
  if (status === 'red') return 'ошибка';
  return 'н/д';
}

function repScoreStatusIcon(status: RepScoreStatus): string {
  if (status === 'green') return '✓';
  if (status === 'yellow') return '!';
  if (status === 'red') return '✗';
  return '–';
}

function repCheckStatusText(status: RepCheckStatus, locale: Locale): string {
  if (locale === 'en') {
    if (status === 'pass') return 'pass';
    if (status === 'fail') return 'fail';
    return 'n/a';
  }
  if (status === 'pass') return 'выполнено';
  if (status === 'fail') return 'не выполнено';
  return 'н/д';
}

function repCheckStatusIcon(status: RepCheckStatus): string {
  if (status === 'pass') return '✓';
  if (status === 'fail') return '✗';
  return '–';
}

/** Строки карточки «Полное тело · описательные измерения (без вердикта)». */
const FULL_BODY_ROWS: Array<{ key: keyof CvFullBodyMetrics; label: string }> = [
  { key: 'headTiltDeg', label: 'наклон головы' },
  { key: 'shoulderTiltDeg', label: 'наклон плеч' },
  { key: 'pelvicTiltDeg', label: 'наклон таза' },
  { key: 'trunkLateralLeanDeg', label: 'боковой наклон корпуса' },
  { key: 'kneeAsymmetryDeg', label: 'асимметрия коленей' },
  { key: 'hipAsymmetryDeg', label: 'асимметрия ТБС' },
];

/** Градусы с 1 знаком после запятой; null/нечисло → честное «н/д» (без выдуманных нулей). */
function fullBodyDegText(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(1)}°` : 'н/д';
}

/** EN для `result.calibration.note` (тонкий алиас `cvCalibrationNoteEn` из biomechanics-cv-en.ts). */
export function videoCalibrationNoteEn(locale: Locale, note: string): string {
  return cvCalibrationNoteEn(locale, note);
}

/** EN для `result.occlusion.message` (общий хелпер biomechanics-cv-en.ts; неизвестное → RU-fallback). */
export function videoOcclusionMessageEn(locale: Locale, message: string): string {
  return cvOcclusionMessageEn(locale, message);
}

/** EN для `liveGuard.reason` (простые шаблоны live.ts; неизвестное → RU-fallback). */
export function videoGuardReasonEn(locale: Locale, reason: string): string {
  if (locale !== 'en') return reason;
  const lowSuffix = ' Низкий заряд (<15%): частота ограничена 20 FPS.';
  let base = reason;
  let lowBattery = false;
  if (base.endsWith(lowSuffix)) {
    base = base.slice(0, -lowSuffix.length);
    lowBattery = true;
  }
  let en: string | null = null;
  if (base === 'Норма: инференс 30 FPS, полный live-конвейер.') {
    en = 'Normal: 30 FPS inference, full live pipeline.';
  } else {
    let m = /^Тепловой троттлинг \((.+)\): инференс снижен 30 → 20 FPS, интерполяция по PTS сохранена\.$/.exec(base);
    if (m) {
      en = `Thermal throttling (${m[1]}): inference reduced 30 → 20 FPS, PTS interpolation preserved.`;
    } else {
      m = /^Критический нагрев \((.+)\): инференс ограничен 15 FPS, 3D-сцена отключена\.$/.exec(base);
      if (m) en = `Critical heat (${m[1]}): inference limited to 15 FPS, 3D scene disabled.`;
    }
  }
  if (en === null) return reason;
  return lowBattery ? `${en} Low battery (<15%): rate limited to 20 FPS.` : en;
}

/** EN для `analyzeDualProjection().summary` (простой шаблон live.ts; неизвестное → RU-fallback). */
export function videoDualSummaryEn(locale: Locale, summary: string): string {
  if (locale !== 'en') return summary;
  const m = /^360° отчёт Side\+Front: оценка ([\d.]+)\/100 \(бок ([\d.]+) · фронт ([\d.]+)\), дефектов: (\d+)\.$/.exec(
    summary,
  );
  if (!m) return summary;
  return `360° Side+Front report: score ${m[1]}/100 (side ${m[2]} · front ${m[3]}), defects: ${m[4]}.`;
}

function liftForSlug(slug: string): Lift {
  if (slug.includes('bench') || slug.includes('board')) return 'bench' as Lift;
  if (slug.includes('incline')) return 'incline_press' as Lift;
  if (slug.includes('deadlift')) return (slug.includes('sumo') ? 'sumo' : 'deadlift') as Lift;
  if (slug.includes('ohp') || slug.includes('overhead') || slug.includes('press')) return 'ohp' as Lift;
  if (slug.includes('row')) return 'row' as Lift;
  if (slug.includes('pulldown') || slug.includes('pull_up')) return 'pulldown' as Lift;
  if (slug.includes('curl')) return 'biceps' as Lift;
  if (slug.includes('pushdown') || slug.includes('triceps')) return 'triceps' as Lift;
  return 'squat' as Lift;
}

function metricsToCvFrames(metrics: PoseMetrics): {
  frames: CvFrameInput[];
  calibration: CvAnalysisOptions['calibration'];
} {
  const vs = metrics.videoSize ?? { w: 640, h: 480 };
  const frames: CvFrameInput[] = (metrics.frames ?? []).map((f) => ({
    tMs: Math.round(f.t * 1000),
    width: vs.w,
    height: vs.h,
    landmarks: (f.landmarks ?? []).map((l) => ({
      x: l.x,
      y: l.y,
      z: l.z ?? 0,
      visibility: l.visibility ?? 0.9,
      presence: l.visibility ?? 0.9,
    })),
    barPx: f.barPx ?? undefined,
  }));
  const calibration: CvAnalysisOptions['calibration'] =
    metrics.cmPerPx && metrics.cmPerPx > 0 ? { mode: 'segment', pixelLength: 1, knownCm: metrics.cmPerPx } : undefined;
  return { frames, calibration };
}

export interface BurnInRecordResult {
  blob: Blob;
  mime: string;
  durationMs: number;
}

/** Минимальный размер валидного burn-in файла: пустой WebM-заголовок — ~110 байт (без кадров). */
const MIN_BURN_IN_BLOB_BYTES = 512;

/**
 * Локальная запись склеенного canvas (canvas.captureStream + MediaRecorder) с отменой:
 * rAF/таймер/сторож/дорожки/MediaRecorder освобождаются при завершении, ошибке и signal.abort().
 * Перебирает MIME-кандидаты (mp4 с авто-кодеком → webm → preferredVideoMime) и отбраковывает
 * пустой blob (например, недоступный H.264-энкодер в headless/WebView). Возвращает null, если
 * платформа не поддерживает запись, запись отменена или все кандидаты дали пустой файл.
 */
export async function recordBurnInCanvas(
  canvas: HTMLCanvasElement,
  drawFrame: (ctx: CanvasRenderingContext2D, timeMs: number) => void,
  opts: { durationMs: number; fps?: number; signal?: AbortSignal },
): Promise<BurnInRecordResult | null> {
  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (opts.signal?.aborted) return null;
  const fps = opts.fps ?? 30;
  const durationMs = Math.max(1, opts.durationMs);

  // canvas.captureStream отдаёт только видео (без аудио): сначала mp4 с авто-выбором кодека,
  // затем webm (VP8 легче для software-энкодера) и предпочитаемый движком формат.
  const rawCandidates: string[] = [];
  const addCandidate = (m: string) => {
    if (m && !rawCandidates.includes(m)) rawCandidates.push(m);
  };
  addCandidate('video/mp4');
  addCandidate('video/webm;codecs=vp8,opus');
  addCandidate('video/webm');
  addCandidate(preferredVideoMime());
  const supported = rawCandidates.filter((m) => {
    try {
      return typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  });
  const candidates: Array<string | undefined> = supported.length ? supported : [undefined];

  const recordOnce = (mime?: string): Promise<BurnInRecordResult | null> =>
    new Promise<BurnInRecordResult | null>((resolve) => {
      let stream: MediaStream;
      try {
        stream = canvas.captureStream(fps);
      } catch {
        resolve(null);
        return;
      }
      const ownTracks = stream.getVideoTracks();
      const stopTracks = () => {
        for (const t of ownTracks) {
          try {
            t.stop();
          } catch {
            /* ignore */
          }
        }
      };
      let recorder: MediaRecorder;
      try {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch {
        stopTracks();
        resolve(null);
        return;
      }
      let settled = false;
      let stopRequested = false;
      let rafId: number | null = null;
      let intervalId: ReturnType<typeof setInterval> | null = null;
      let watchdogId: ReturnType<typeof setTimeout> | null = null;
      let lastDrawAt = -1;
      const chunks: BlobPart[] = [];
      function cleanup(): void {
        if (rafId != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
        if (intervalId != null) clearInterval(intervalId);
        if (watchdogId != null) clearTimeout(watchdogId);
        rafId = null;
        intervalId = null;
        watchdogId = null;
        try {
          opts.signal?.removeEventListener('abort', onAbort);
        } catch {
          /* ignore */
        }
        stopTracks();
      }
      function finish(value: BurnInRecordResult | null): void {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      }
      function stopRecorder(): void {
        if (stopRequested) return;
        stopRequested = true;
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          finish(null);
        }
      }
      function onAbort(): void {
        finish(null);
        stopRecorder();
      }
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        finish({
          blob: new Blob(chunks, { type: recorder.mimeType || mime || 'video/webm' }),
          mime: recorder.mimeType || mime || 'video/webm',
          durationMs,
        });
      };
      recorder.onerror = () => {
        finish(null);
        stopRecorder();
      };
      try {
        opts.signal?.addEventListener('abort', onAbort, { once: true });
      } catch {
        /* ignore */
      }
      try {
        recorder.start();
      } catch {
        finish(null);
        return;
      }
      const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
      // Кадры рисуем с шагом 1000/fps: ведущий rAF (плавно на 60 Гц) + страховочный setInterval,
      // если rAF просел/задросселирован в фоне — запись сохраняет реальную длительность и 30 FPS.
      const frameStepMs = Math.max(8, 1000 / fps);
      const drawIfDue = () => {
        if (settled || stopRequested) return;
        if (opts.signal?.aborted) {
          onAbort();
          return;
        }
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (lastDrawAt >= 0 && now - lastDrawAt < frameStepMs * 0.55) return;
        lastDrawAt = now;
        const elapsed = now - start;
        try {
          drawFrame(ctx, Math.min(elapsed, durationMs));
        } catch {
          /* кадр не отрисован — запись продолжается без падения */
        }
        if (elapsed >= durationMs) stopRecorder();
      };
      const rafLoop = () => {
        if (settled || stopRequested) return;
        drawIfDue();
        if (!settled && !stopRequested && typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(rafLoop);
        }
      };
      drawIfDue();
      if (!settled && !stopRequested) {
        if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(rafLoop);
        intervalId = setInterval(drawIfDue, Math.max(8, Math.round(frameStepMs)));
      }
      // Страховка при троттлинге таймеров в фоне: запись не длится дольше durationMs + 400 мс.
      watchdogId = setTimeout(() => {
        if (!settled) stopRecorder();
      }, durationMs + 400);
    });

  for (const mime of candidates) {
    if (opts.signal?.aborted) return null;
    const res = await recordOnce(mime);
    if (opts.signal?.aborted) return null;
    // Пустой blob или WebM-заголовок без кадров (~110 байт) — пробуем следующий MIME-кандидат.
    if (res && res.blob.size >= MIN_BURN_IN_BLOB_BYTES) return res;
  }
  return null;
}

/** Подготовка отдельного скрытого <video> для burn-in реального ролика (покадрово по currentTime). */
async function prepareBurnInVideo(url: string, startMs: number): Promise<HTMLVideoElement | null> {
  if (typeof document === 'undefined' || !url) return null;
  try {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('playsinline', '');
    v.src = url;
    const ready = await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        v.onloadeddata = null;
        v.onerror = null;
        resolve(ok);
      };
      v.onloadeddata = () => finish(v.readyState >= 2 && v.videoWidth > 0);
      v.onerror = () => finish(false);
      setTimeout(() => finish(v.readyState >= 2 && v.videoWidth > 0), 2500);
      try {
        v.load();
      } catch {
        finish(false);
      }
    });
    if (!ready || v.videoWidth <= 0) return null;
    try {
      v.currentTime = Math.max(0, startMs) / 1000;
    } catch {
      /* остаёмся на первом кадре */
    }
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        v.onseeked = null;
        resolve();
      };
      v.onseeked = finish;
      setTimeout(finish, 800);
    });
    try {
      await v.play();
    } catch {
      /* кадр доступен для drawImage, пока readyState >= 2 */
    }
    return v;
  } catch {
    return null;
  }
}

function releaseVideoElement(v: HTMLVideoElement): void {
  try {
    v.pause();
  } catch {
    /* ignore */
  }
  try {
    v.removeAttribute('src');
    v.load();
  } catch {
    /* ignore */
  }
}

export const BiomechanicsVideoPanel: React.FC<BiomechanicsVideoPanelProps> = ({
  anthropometry,
  discipline,
  exercise,
  equipment,
  pulleyOriginCm,
  equipmentArchetype,
  rehab = null,
  onExerciseChange,
  onOpenAccessory3D,
  onSaved,
  active = true,
  pendingReferenceVideo = null,
}) => {
  const { locale, L } = useBiomechT();
  const rehabActive = !!(rehab && (rehab.active ?? (rehab.zones?.length ?? 0) > 0));
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  // ── Единый 8-спортивный профиль + мост с диагностическими хабами + архив сессий ──
  const [returnTarget, setReturnTarget] = useState<{ tab: string; label: string } | null>(null);
  const [sport, setSport] = useState<VideoHubSport>('pl');
  const [selectedLift, setSelectedLift] = useState<string>('squat');
  const [bbView, setBbView] = useState<BbPoseView>('front');
  const [smExercise, setSmExercise] = useState<string>('yoke_walk');
  const [armMode, setArmMode] = useState<string>('arm_table');
  const [armliftMode, setArmliftMode] = useState<string>('rt');
  const [proStageOpen, setProStageOpen] = useState(false);
  const [lastBbSummary, setLastBbSummary] = useState<BbPoseSummary | null>(null);
  const [lastSmRows, setLastSmRows] = useState<string[]>([]);
  const [lastSmSway, setLastSmSway] = useState<number | null>(null);
  const [lastArmSummary, setLastArmSummary] = useState<ReturnType<typeof summarizeArmPoseFrames> | null>(null);
  const [lastArmlift, setLastArmlift] = useState<{ wristDeg: number | null; notParallel: boolean } | null>(null);
  const [hubStatusMsg, setHubStatusMsg] = useState<string>('');
  const [manualVel, setManualVel] = useState('');
  const [manualElbow, setManualElbow] = useState('');
  const [manualGrip, setManualGrip] = useState('');
  const [archiveFilter, setArchiveFilter] = useState<'all' | 'current'>('all');
  const [sessions, setSessions] = useState<VideoProSession[]>(() => loadVideoSessions());
  const [floorLineY, setFloorLineY] = useState<number | null>(null);
  const [barLockPx, setBarLockPx] = useState<{ x: number; y: number } | null>(null);
  const [trimStartIdx, setTrimStartIdx] = useState(0);
  const [trimEndIdx, setTrimEndIdx] = useState(0);
  const [plPlan, setPlPlan] = useState<PlCompetitionCommandPlan | null>(null);
  const [lengthenedPartials, setLengthenedPartials] = useState(false);
  /** Контекстная дисциплина видео-разбора (автосинхрон с демо-треком / выбранным видом спорта). */
  const [videoDisciplineOverride, setVideoDisciplineOverride] = useState<DisciplineProfile | null>(null);
  const prevGlobalDisciplineRef = useRef<DisciplineProfile>(discipline);
  useEffect(() => {
    if (prevGlobalDisciplineRef.current === discipline) return;
    prevGlobalDisciplineRef.current = discipline;
    setVideoDisciplineOverride(null);
  }, [discipline]);
  const activeVideoDiscipline = videoDisciplineOverride ?? discipline;
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [refPickerOpen, setRefPickerOpen] = useState(false);
  const [refQuery, setRefQuery] = useState('');
  const [sideRefOpen, setSideRefOpen] = useState(false);
  const [activeSideRefSlug, setActiveSideRefSlug] = useState<string | null>(null);
  const [sideRefRate, setSideRefRate] = useState<0.25 | 0.5 | 1>(1);
  const [sideRefSync, setSideRefSync] = useState(false);
  const sideRefVideoRef = useRef<HTMLVideoElement | null>(null);
  const lastPendingNonceRef = useRef<number>(0);
  const matchingSrSlug = SPORTSREFLECTOR_BME_SLUG_ALIASES[exercise.slug] ?? null;
  const matchingSrMedia = useMemo(
    () => (matchingSrSlug ? getSportsReflectorMedia(matchingSrSlug) : null),
    [matchingSrSlug],
  );
  const allSrMedia = useMemo(() => (refPickerOpen ? listSportsReflectorMedia() : []), [refPickerOpen]);
  const filteredSrMedia = useMemo(() => {
    if (!refPickerOpen) return [];
    const q = refQuery.trim().toLowerCase();
    if (!q) return allSrMedia.slice(0, 18);
    return allSrMedia
      .filter(
        (m) =>
          m.exercise.toLowerCase().includes(q) ||
          m.slug.toLowerCase().includes(q) ||
          m.equipment.toLowerCase().includes(q) ||
          m.group.toLowerCase().includes(q),
      )
      .slice(0, 24);
  }, [allSrMedia, refPickerOpen, refQuery]);
  const sideRefMedia = useMemo(() => {
    const slug = activeSideRefSlug ?? matchingSrSlug;
    return slug ? getSportsReflectorMedia(slug) : null;
  }, [activeSideRefSlug, matchingSrSlug]);
  const loadLocalMp4ForCv = useCallback(
    (url: string, name: string, srSlug?: string | null) => {
      setVideoUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return url;
      });
      setFileName(name);
      setResult(null);
      setOrigin('file');
      setRawFrames([]);
      setPlaying(false);
      if (srSlug) setActiveSideRefSlug(srSlug);
      setStatusMsg(
        L(
          `Загружено локальное MP4: ${name}. Нажмите «Анализировать видео» (офлайн, на устройстве).`,
          `Loaded local MP4: ${name}. Press “Analyze video” (offline, on-device).`,
        ),
      );
    },
    [L],
  );
  useEffect(() => {
    const el = sideRefVideoRef.current;
    if (!el) return;
    try {
      el.playbackRate = sideRefRate;
    } catch {
      /* ignore */
    }
  }, [sideRefRate, sideRefOpen, activeSideRefSlug]);
  useEffect(() => {
    if (!pendingReferenceVideo || pendingReferenceVideo.nonce === lastPendingNonceRef.current) return;
    lastPendingNonceRef.current = pendingReferenceVideo.nonce;
    loadLocalMp4ForCv(pendingReferenceVideo.url, pendingReferenceVideo.fileName);
  }, [loadLocalMp4ForCv, pendingReferenceVideo]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [result, setResult] = useState<CvAnalysisResult | null>(null);
  /** Источник текущего результата: реальный файл или синтетический демо-трек (для честной подписи сцены). */
  const [origin, setOrigin] = useState<'file' | 'demo'>('file');
  const [rawFrames, setRawFrames] = useState<CvFrameInput[]>([]);
  const [calibration, setCalibration] = useState<CvAnalysisOptions['calibration']>(undefined);
  const [frameIdx, setFrameIdx] = useState(0);
  useEffect(() => {
    if (!sideRefSync || !sideRefOpen) return;
    const el = sideRefVideoRef.current;
    if (!el || !result || result.frames.length < 2) return;
    const dur = el.duration;
    if (!Number.isFinite(dur) || dur <= 0) return;
    const frac = Math.max(0, Math.min(1, frameIdx / (result.frames.length - 1)));
    try {
      el.pause();
      el.currentTime = frac * dur;
    } catch {
      /* ignore */
    }
  }, [sideRefSync, sideRefOpen, frameIdx, result]);
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeTab, setActiveTab] = useState<InspectorTab>('score');
  // ── Video What-If Studio («Правка техники · Факт → Правка», ТЗ §5.7) ──
  const [whatIfEdits, setWhatIfEdits] = useState<VideoWhatIfEdits>(() => emptyVideoWhatIfEdits());
  const [whatIfPast, setWhatIfPast] = useState<VideoWhatIfEdits[]>([]);
  const [whatIfFuture, setWhatIfFuture] = useState<VideoWhatIfEdits[]>([]);
  const [whatIfScope, setWhatIfScope] = useState<WhatIfScope>('frame');
  const [whatIfAnchorFrame, setWhatIfAnchorFrame] = useState<number | null>(null);
  const [whatIfAnchorTms, setWhatIfAnchorTms] = useState<number | null>(null);
  const [whatIfShowAll, setWhatIfShowAll] = useState(false);
  const [whatIfCueStatus, setWhatIfCueStatus] = useState('');
  const whatIfEditsRef = useRef<VideoWhatIfEdits>(whatIfEdits);
  whatIfEditsRef.current = whatIfEdits;
  const [nudgeX, setNudgeX] = useState(0);
  const [nudgeY, setNudgeY] = useState(0);
  const [loadKg, setLoadKg] = useState(100);
  /** Вес, с которым реально посчитан показанный результат (для сохранения/ручных правок). */
  const [analyzedLoadKg, setAnalyzedLoadKg] = useState(100);
  const [selectedRep, setSelectedRep] = useState(0);
  const [exportMsg, setExportMsg] = useState('');
  const [burning, setBurning] = useState(false);
  const [frontUrl, setFrontUrl] = useState<string | null>(null);
  const [frontFileName, setFrontFileName] = useState('');
  const [frontResult, setFrontResult] = useState<CvAnalysisResult | null>(null);
  const [dualSummary, setDualSummary] = useState<ReturnType<typeof analyzeDualProjection> | null>(null);
  const [dualMsg, setDualMsg] = useState('');
  // ── Live VBT & Audio Biofeedback ──
  const [liveActive, setLiveActive] = useState(false);
  const [liveCameraTiltDeg, setLiveCameraTiltDeg] = useState<number | null>(null);
  const [liveMsg, setLiveMsg] = useState('');
  const [liveGuard, setLiveGuard] = useState<LiveGuardState | null>(null);
  const [liveReps, setLiveReps] = useState<LiveRepRecord[]>([]);
  const [liveInfo, setLiveInfo] = useState<{
    vyMps: number;
    cue: string;
    stop: boolean;
    thermal: ThermalStatusLevel;
    latencyMs: number;
    fps: number;
  }>({
    vyMps: 0,
    cue: '',
    stop: false,
    thermal: 'NONE',
    latencyMs: 0,
    fps: 0,
  });
  const videoRef = useRef<HTMLVideoElement>(null);
  const frontVideoRef = useRef<HTMLVideoElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const liveRafRef = useRef<number | null>(null);
  const liveStoppedRef = useRef<boolean>(true);
  const liveStartingRef = useRef<boolean>(false);
  const liveSessionRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const frontUrlRef = useRef<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  videoUrlRef.current = videoUrl;
  frontUrlRef.current = frontUrl;
  const abortRef = useRef<AbortController | null>(null);
  const frontAbortRef = useRef<AbortController | null>(null);
  const burnCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burnAbortRef = useRef<AbortController | null>(null);

  /** Единый набор опций CV-анализа: одинаковый для запуска, ручных правок и второй проекции. */
  const makeAnalysisOptions = useCallback(
    (
      ex: ExerciseBiomechanicsConfig,
      calib: CvAnalysisOptions['calibration'],
      kg: number,
      plane?: CvAnalysisOptions['plane'],
    ): CvAnalysisOptions => ({
      exercise: ex,
      anthropometry,
      loadKg: kg,
      discipline,
      calibration: calib,
      equipment: { barPosition: 'HIGH_BAR' },
      ...(plane ? { plane } : {}),
      ...(rehabActive ? { rehabActive: true, rehabRestrictions: rehab ?? { zones: [], active: true } } : {}),
    }),
    [anthropometry, discipline, rehab, rehabActive],
  );

  const catalog = useMemo(() => getExerciseCatalog(), []);
  const visibleExercises = useMemo(() => {
    const list = catalog.filter(
      (e) =>
        e.supported_disciplines.includes(discipline) || e.muscle_bundles.some((b) => b.bundle_id.includes('vastus')),
    );
    return list.length >= 8 ? list : catalog;
  }, [catalog, discipline]);
  const tabs = useMemo(() => VIDEO_TABS.map((t) => ({ ...t, label: L(t.label) })), [locale, L]);

  // prefers-reduced-motion: автоплей демо не запускаем, декоративные анимации в CSS отключены.
  useEffect(() => {
    try {
      const mq =
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-reduced-motion: reduce)')
          : null;
      if (!mq) return undefined;
      setReducedMotion(!!mq.matches);
      const onChange = (e: MediaQueryListEvent) => setReducedMotion(!!e.matches);
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
      }
      return undefined;
    } catch {
      return undefined;
    }
  }, []);

  // Смена упражнения сбрасывает слой правок What-If, историю и якорь (OriginalTrack нового упражнения — другой).
  const prevExerciseSlugRef = useRef(exercise.slug);
  useEffect(() => {
    if (prevExerciseSlugRef.current === exercise.slug) return;
    prevExerciseSlugRef.current = exercise.slug;
    const base = emptyVideoWhatIfEdits();
    whatIfEditsRef.current = base;
    setWhatIfEdits(base);
    setWhatIfPast([]);
    setWhatIfFuture([]);
    setWhatIfScope('frame');
    setWhatIfAnchorFrame(null);
    setWhatIfAnchorTms(null);
    setWhatIfShowAll(false);
    setWhatIfCueStatus('');
  }, [exercise.slug]);

  const runAnalysis = useCallback(
    (
      frames: CvFrameInput[],
      calib: CvAnalysisOptions['calibration'],
      ex: ExerciseBiomechanicsConfig,
      sourceLabel: string,
      kind: 'file' | 'demo' = 'file',
    ) => {
      try {
        const res = analyzeVideoSamples(frames, makeAnalysisOptions(ex, calib, loadKg));
        setResult(res);
        setOrigin(kind);
        setRawFrames(frames);
        setCalibration(calib);
        setAnalyzedLoadKg(loadKg);
        setFrameIdx(0);
        setTrimStartIdx(0);
        setTrimEndIdx(Math.max(0, frames.length - 1));
        setPlaying(false);
        setNudgeX(0);
        setNudgeY(0);
        setSelectedRep(0);
        setFrontResult(null);
        setDualSummary(null);
        const worldCount = frames.filter((f) => f.worldLandmarks && f.worldLandmarks.length >= 33).length;
        if (res.warnings.length) setStatusMsg(`${sourceLabel}: ${translateCvWarning(locale, res.warnings[0])}`);
        else if (res.occlusion.occludedFrames > 0)
          setStatusMsg(`${sourceLabel}: ${videoOcclusionMessageEn(locale, res.occlusion.message)}`);
        else
          setStatusMsg(
            `${sourceLabel}: ${L(
              `оценка ${res.score.total}/100 (${res.score.grade}), повторов: ${res.vbt.reps.length}`,
              `score ${res.score.total}/100 (${res.score.grade}), reps: ${res.vbt.reps.length}`,
            )}` +
              (worldCount > 0
                ? `, 3D world_landmarks: ${worldCount}/${frames.length} (${L('ретаргетинг активен', 'retargeting active')})`
                : ''),
          );
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setStatusMsg(L(`Ошибка CV-анализа: ${msg}`, `CV analysis error: ${translateVideoEngineError(locale, msg)}`));
      }
    },
    [L, loadKg, locale, makeAnalysisOptions],
  );

  const runFileAnalysis = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !videoUrl) {
      setStatusMsg(L('Сначала выберите видеофайл MP4/MOV.', 'Choose an MP4/MOV video file first.'));
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setProgress(3);
    setResult(null);
    setOrigin('file');
    setPlaying(false);
    setFrontResult(null);
    setDualSummary(null);
    setStatusMsg(
      L(
        'Загрузка Pose Landmarker и 3D world_landmarks (offline, on-device)…',
        'Loading Pose Landmarker and 3D world_landmarks (offline, on-device)…',
      ),
    );
    try {
      // Приоритет: собственный семплер с world_landmarks (для кватернионного ретаргетинга 3D).
      const sampled = await sampleVideoWithWorldLandmarks(video, {
        onProgress: (p) => {
          if (!ctrl.signal.aborted) setProgress(Math.max(3, Math.min(95, p)));
        },
        signal: ctrl.signal,
        maxFrames: 180,
        targetFps: 15,
      });
      if (ctrl.signal.aborted) return;
      if (sampled.frames.length >= 3) {
        runAnalysis(
          sampled.frames,
          undefined,
          exercise,
          L(`Видео «${fileName || 'ролик'}»`, `Video “${fileName || 'clip'}”`),
          'file',
        );
        return;
      }
      // Fallback: воркер pose-engine (2D landmarks + barPx трек).
      const metrics = await analyzeVideoWithWorker(
        video,
        liftForSlug(exercise.slug),
        (p) => {
          if (!ctrl.signal.aborted) setProgress(Math.max(3, Math.min(95, p)));
        },
        {
          athleteHeightCm: anthropometry.heightCm,
          maxFrames: 180,
          targetFps: 15,
          signal: ctrl.signal,
        },
      );
      if (ctrl.signal.aborted) return;
      if (!metrics || !metrics.frames?.length) {
        setStatusMsg(
          L(
            'Поза не распознана: весь атлет и гриф должны быть в кадре, хороший свет, съёмка сбоку/спереди на 2.5–3 м. Анализ без псевдо-данных остановлен.',
            'Pose not recognized: the whole athlete and the bar must be in frame, good lighting, side/front camera at 2.5–3 m. Analysis stopped without pseudo-data.',
          ),
        );
        return;
      }
      const mapped = metricsToCvFrames(metrics);
      runAnalysis(
        mapped.frames,
        mapped.calibration,
        exercise,
        L(`Видео «${fileName || 'ролик'}»`, `Video “${fileName || 'clip'}”`),
        'file',
      );
    } catch (e) {
      if (!ctrl.signal.aborted) {
        const msg = e instanceof Error ? e.message : String(e);
        setStatusMsg(
          L(
            `Ошибка анализа видео: ${msg}. Попробуйте ролик 3–15 с.`,
            `Video analysis error: ${translateVideoEngineError(locale, msg)}. Try a 3–15 s clip.`,
          ),
        );
      }
    } finally {
      // Обновляем busy/progress только если этот запуск всё ещё актуален (скрытие секции/новый запуск
      // обнуляют abortRef и сами сбрасывают состояние).
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setBusy(false);
        setProgress(ctrl.signal.aborted ? 0 : 100);
      }
    }
  }, [L, anthropometry.heightCm, exercise, fileName, locale, runAnalysis, videoUrl]);

  /** Вторая проекция (спереди): Side + Front → 360° объединённый отчёт. */
  const runFrontAnalysis = useCallback(async () => {
    const video = frontVideoRef.current;
    if (!video || !frontUrl) {
      setDualMsg(
        L('Сначала выберите второе видео (вид спереди/сзади).', 'Choose the second video (front/back view) first.'),
      );
      return;
    }
    if (!result) {
      setDualMsg(
        L(
          'Сначала проанализируйте основное видео (сбоку / сагиттальная проекция).',
          'Analyze the main video (side / sagittal projection) first.',
        ),
      );
      return;
    }
    frontAbortRef.current?.abort();
    const ctrl = new AbortController();
    frontAbortRef.current = ctrl;
    setBusy(true);
    setProgress(3);
    setDualMsg(
      L('Разбор второй проекции (фронтальная плоскость)…', 'Analyzing the second projection (frontal plane)…'),
    );
    try {
      const sampled = await sampleVideoWithWorldLandmarks(video, {
        onProgress: (p) => {
          if (!ctrl.signal.aborted) setProgress(Math.max(3, Math.min(95, p)));
        },
        signal: ctrl.signal,
        maxFrames: 180,
        targetFps: 15,
      });
      if (ctrl.signal.aborted) return;
      let frames = sampled.frames;
      let front: CvAnalysisResult;
      if (frames.length >= 3) {
        front = analyzeVideoSamples(frames, makeAnalysisOptions(exercise, undefined, loadKg, 'FRONTAL'));
      } else {
        const metrics = await analyzeVideoWithWorker(
          video,
          liftForSlug(exercise.slug),
          (p) => {
            if (!ctrl.signal.aborted) setProgress(Math.max(3, Math.min(95, p)));
          },
          {
            athleteHeightCm: anthropometry.heightCm,
            maxFrames: 180,
            targetFps: 15,
            signal: ctrl.signal,
          },
        );
        if (ctrl.signal.aborted) return;
        if (!metrics?.frames?.length) {
          setDualMsg(
            L(
              'Вторая проекция не распознана: нужен полный силуэт спереди/сзади, 2.5–3 м, ровный свет.',
              'Second projection not recognized: a full front/back silhouette is needed, 2.5–3 m, even lighting.',
            ),
          );
          return;
        }
        const mapped = metricsToCvFrames(metrics);
        frames = mapped.frames;
        front = analyzeVideoSamples(frames, makeAnalysisOptions(exercise, mapped.calibration, loadKg, 'FRONTAL'));
      }
      setFrontResult(front);
      const dual = analyzeDualProjection(result, front);
      setDualSummary(dual);
      setDualMsg(videoDualSummaryEn(locale, dual.summary));
    } catch (e) {
      if (!ctrl.signal.aborted) {
        const msg = e instanceof Error ? e.message : String(e);
        setDualMsg(
          L(
            `Ошибка анализа второй проекции: ${msg}`,
            `Second projection analysis error: ${translateVideoEngineError(locale, msg)}`,
          ),
        );
      }
    } finally {
      if (frontAbortRef.current === ctrl) {
        frontAbortRef.current = null;
        setBusy(false);
        setProgress(ctrl.signal.aborted ? 0 : 100);
      }
    }
  }, [L, anthropometry.heightCm, exercise, frontUrl, loadKg, locale, makeAnalysisOptions, result]);

  const runDemo = useCallback(
    (variant: VideoDemoVariant | 'bench_bounce') => {
      try {
        videoRef.current?.pause();
      } catch {
        /* ignore */
      }
      if (variant === 'frontal') {
        setSport('pl');
        setVideoDisciplineOverride('POWERLIFTING');
        const ex = getExerciseBySlug('barbell_back_squat_high_bar') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateFrontalSquatTrack({ valgusCm: 9, durationMs: 3200, fps: 15 });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          L('Синтетический фронтальный трек (Knee Valgus)', 'Synthetic frontal track (Knee Valgus)'),
          'demo',
        );
      } else if (variant === 'bench_pause' || variant === 'bench_bounce') {
        setSport('pl');
        setVideoDisciplineOverride('POWERLIFTING');
        const ex = getExerciseBySlug('barbell_bench_press_flat') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateBenchTrack({ variant: variant === 'bench_pause' ? 'pause_500' : 'bounce', fps: 30 });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          variant === 'bench_pause'
            ? L('Синтетика: жим лёжа с паузой', 'Synthetic: paused bench press')
            : L('Синтетика: жим лёжа с отбивом', 'Synthetic: bounce bench press'),
          'demo',
        );
      } else if (variant === 'deadlift') {
        setSport('pl');
        setVideoDisciplineOverride('POWERLIFTING');
        const ex = getExerciseBySlug('conventional_deadlift') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateDeadliftTrack({ variant: 'ideal', reps: 2, fps: 15 });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          L('Синтетика: становая тяга', 'Synthetic: conventional deadlift'),
          'demo',
        );
      } else if (variant === 'ohp') {
        setSport('bb');
        setVideoDisciplineOverride('BODYBUILDING');
        const ex = getExerciseBySlug('overhead_press_standing') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateOhpTrack({ variant: 'ideal', reps: 2, fps: 15 });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          L('Синтетика: жим стоя (OHP)', 'Synthetic: standing OHP'),
          'demo',
        );
      } else if (variant === 'row') {
        setSport('bb');
        setVideoDisciplineOverride('BODYBUILDING');
        const ex = getExerciseBySlug('barbell_row_bent_over') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateRowTrack({ variant: 'ideal', reps: 3, fps: 15 });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          L('Синтетика: тяга в наклоне', 'Synthetic: barbell row'),
          'demo',
        );
      } else if (variant === 'snatch') {
        setSport('wl');
        setVideoDisciplineOverride('WEIGHTLIFTING');
        const ex = getExerciseBySlug('snatch') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateSnatchTrack({ variant: 'ideal', fps: 30, loadKg });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          L('Синтетика: рывок штанги (ТА)', 'Synthetic: Olympic snatch (WL)'),
          'demo',
        );
      } else if (variant === 'cable_curl') {
        setSport('bb');
        setVideoDisciplineOverride('BODYBUILDING');
        const ex = getExerciseBySlug('barbell_curl_standing') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateCableCurlTrack({ variant: 'ideal', reps: 3, fps: 15, loadKg: Math.min(60, loadKg) });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          L('Синтетика: сгибание на блоке (ББ · SMH)', 'Synthetic: cable curl (BB · SMH)'),
          'demo',
        );
      } else if (variant === 'fatigue_set') {
        setSport('pl');
        setVideoDisciplineOverride('POWERLIFTING');
        const ex = getExerciseBySlug('barbell_back_squat_high_bar') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateMultiRepFatigueSquatTrack({ reps: 3, fps: 15, loadKg });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          L('Синтетика: 3 повтора · дрейф утомления', 'Synthetic: 3 reps · fatigue drift'),
          'demo',
        );
      } else {
        setSport('pl');
        setVideoDisciplineOverride('POWERLIFTING');
        const ex = getExerciseBySlug('barbell_back_squat_high_bar') ?? exercise;
        onExerciseChange(ex.slug);
        const tr = generateSquatTrack({
          variant: variant === 'butt_wink' ? 'butt_wink' : 'ideal',
          durationMs: 4200,
          fps: 15,
        });
        runAnalysis(
          tr.frames,
          { mode: 'height', pixelHeight: 400 },
          ex,
          variant === 'butt_wink'
            ? L('Синтетика: Butt Wink', 'Synthetic: Butt Wink')
            : L('Синтетика: эталонный присед', 'Synthetic: reference squat'),
          'demo',
        );
      }
      // Анимированное демо: автоплей, если пользователь не просил уменьшить движение;
      // на вкладке «Правка (What-If)» — стоп-кадр (якорь правки не должен «уезжать» с кадра).
      setPlaying(activeTab === 'whatif' ? false : !reducedMotion);
    },
    [L, activeTab, exercise, onExerciseChange, reducedMotion, runAnalysis],
  );

  const stopLive = useCallback(() => {
    liveSessionRef.current += 1;
    liveStartingRef.current = false;
    liveStoppedRef.current = true;
    if (liveRafRef.current != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(liveRafRef.current);
    }
    liveRafRef.current = null;
    const stream = liveStreamRef.current;
    liveStreamRef.current = null;
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    try {
      audioCtxRef.current?.close();
    } catch {
      /* ignore */
    }
    audioCtxRef.current = null;
    const v = liveVideoRef.current;
    if (v) {
      try {
        (v as HTMLVideoElement & { srcObject: MediaStream | null }).srcObject = null;
      } catch {
        /* ignore */
      }
    }
    setLiveActive(false);
    setLiveCameraTiltDeg(null);
  }, []);

  // Инклинометр камеры (±5° уровень): активен только во время Live VBT сессии.
  useEffect(() => {
    if (!liveActive || typeof window === 'undefined') return undefined;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      const screenAngle = typeof window.screen?.orientation?.angle === 'number' ? window.screen.orientation.angle : 0;
      const isLandscape = Math.abs(screenAngle % 180) === 90;
      const rawTilt = isLandscape ? ev.beta : ev.gamma;
      if (typeof rawTilt !== 'number' || !Number.isFinite(rawTilt)) return;
      const clamped = Math.max(-25, Math.min(25, rawTilt));
      setLiveCameraTiltDeg(Math.round(clamped * 10) / 10);
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }, [liveActive]);

  useEffect(() => {
    return () => {
      const fileRun = abortRef.current;
      abortRef.current = null;
      fileRun?.abort();
      const frontRun = frontAbortRef.current;
      frontAbortRef.current = null;
      frontRun?.abort();
      const burnRun = burnAbortRef.current;
      burnAbortRef.current = null;
      burnRun?.abort();
      stopLive();
      try {
        if (videoUrlRef.current && videoUrlRef.current.startsWith('blob:')) URL.revokeObjectURL(videoUrlRef.current);
        if (frontUrlRef.current && frontUrlRef.current.startsWith('blob:')) URL.revokeObjectURL(frontUrlRef.current);
      } catch {
        /* ignore */
      }
    };
  }, [stopLive]);

  // Скрытая вкладка: видео на паузе, live-камера и burn-in остановлены, незавершённый анализ
  // файла/второй проекции отменяется (AbortController). objectURL видео НЕ освобождаем — они нужны
  // при возврате во вкладку; повторный запуск после возврата работает (refs очищены).
  useEffect(() => {
    if (active) return;
    try {
      videoRef.current?.pause();
      frontVideoRef.current?.pause();
    } catch {
      /* ignore */
    }
    setPlaying(false);
    const fileRun = abortRef.current;
    const frontRun = frontAbortRef.current;
    if (fileRun) {
      abortRef.current = null;
      fileRun.abort();
    }
    if (frontRun) {
      frontAbortRef.current = null;
      frontRun.abort();
    }
    if (fileRun || frontRun) {
      setBusy(false);
      setProgress(0);
      if (fileRun)
        setStatusMsg(
          L(
            'Анализ отменён: секция скрыта. Видео и выбранный файл сохранены — вернитесь во вкладку и запустите анализ снова.',
            'Analysis canceled: section hidden. The video and selected file are kept — return to the tab and run the analysis again.',
          ),
        );
      if (frontRun)
        setDualMsg(
          L(
            'Анализ второй проекции отменён: секция скрыта. Запустите повторно после возврата.',
            'Second projection analysis canceled: section hidden. Run it again after returning.',
          ),
        );
    }
    if (!liveStoppedRef.current || liveStartingRef.current) stopLive();
    const burnRun = burnAbortRef.current;
    if (burnRun) {
      burnAbortRef.current = null;
      burnRun.abort();
      setBurning(false);
      setExportMsg(L('Запись burn-in остановлена: вкладка скрыта.', 'Burn-in recording stopped: tab hidden.'));
    }
  }, [L, active, stopLive]);

  // Проигрывание таймлайна (цикл по кадрам): interval с очисткой при паузе/скрытии/размонтировании.
  useEffect(() => {
    if (!playing || !active || !result || result.frames.length <= 1) return undefined;
    const baseMs = result.medianFrameDtMs > 0 && Number.isFinite(result.medianFrameDtMs) ? result.medianFrameDtMs : 66;
    // prefers-reduced-motion: шаг реже и без плавной анимации; автоплей демо не стартует.
    const tickMs = reducedMotion ? 450 : Math.max(40, Math.min(200, Math.round(baseMs)));
    const id = window.setInterval(() => {
      setFrameIdx((i) => (i + 1) % result.frames.length);
    }, tickMs);
    return () => window.clearInterval(id);
  }, [playing, active, result, reducedMotion]);

  // Результат сброшен/не получен — проигрывание не должно «догонять» новый результат.
  useEffect(() => {
    if (!result) setPlaying(false);
  }, [result]);

  // Клавиатурный транспорт (уровень Kinovea): Пробел — старт/пауза, [ / , и ] / . — ±1 кадр.
  useEffect(() => {
    if (!active || !result || result.frames.length <= 1 || typeof window === 'undefined') return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === ' ' || e.code === 'Space') {
        if (activeTab === 'whatif') return;
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === '[' || e.key === ',') {
        e.preventDefault();
        setPlaying(false);
        setFrameIdx((i) => Math.max(0, i - 1));
      } else if (e.key === ']' || e.key === '.') {
        e.preventDefault();
        setPlaying(false);
        setFrameIdx((i) => Math.min(result.frames.length - 1, i + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, activeTab, result]);

  const startLive = useCallback(async () => {
    if (liveStartingRef.current || !liveStoppedRef.current) return;
    setLiveMsg('');
    setLiveReps([]);
    setLiveInfo({ vyMps: 0, cue: '', stop: false, thermal: 'NONE', latencyMs: 0, fps: 30 });
    const md =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { mediaDevices?: MediaDevices }).mediaDevices
        : undefined;
    if (!md?.getUserMedia) {
      setLiveMsg(
        L(
          'Камера недоступна в этом окружении (нужен WebView/браузер с getUserMedia). Файловый анализ и демо-треки работают офлайн.',
          'Camera is unavailable in this environment (a WebView/browser with getUserMedia is required). File analysis and demo tracks work offline.',
        ),
      );
      return;
    }
    // AudioContext создаём синхронно в жесте пользователя и сразу resume(), иначе после
    // await getUserMedia/landmarker autoplay policy оставит beep-сигналы беззвучными.
    let audioCtx: AudioContext | null = null;
    try {
      const AC: typeof AudioContext | undefined =
        (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
          .AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        audioCtx = new AC();
        audioCtxRef.current = audioCtx;
        void audioCtx.resume().catch(() => undefined);
      }
    } catch {
      audioCtx = null;
    }
    const token = liveSessionRef.current + 1;
    liveSessionRef.current = token;
    liveStartingRef.current = true;
    // Общий cleanup неудачной/устаревшей попытки запуска live: останавливаем дорожки, сбрасываем
    // srcObject, закрываем AudioContext попытки. Токен сессии здесь НЕ меняем (его двигают только
    // startLive/stopLive), чтобы не сломать актуальный запуск/логику отмены.
    const cleanupAttempt = (stream: MediaStream | null, ownSession: boolean) => {
      try {
        stream?.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      const isCurrentStream = !!stream && liveStreamRef.current === stream;
      if (isCurrentStream) liveStreamRef.current = null;
      if (isCurrentStream || ownSession) {
        try {
          const v = liveVideoRef.current as (HTMLVideoElement & { srcObject: MediaStream | null }) | null;
          if (v) v.srcObject = null;
        } catch {
          /* ignore */
        }
      }
      if (ownSession) liveStartingRef.current = false;
      if (audioCtx) {
        if (audioCtxRef.current === audioCtx) audioCtxRef.current = null;
        try {
          const closed = audioCtx.close() as unknown;
          const p = closed as { catch?: (onRejected: () => void) => void } | null | undefined;
          if (p && typeof p.catch === 'function') p.catch(() => undefined);
        } catch {
          /* ignore */
        }
      }
    };
    try {
      const stream = await md.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (liveSessionRef.current !== token) {
        cleanupAttempt(stream, false);
        return;
      }
      liveStreamRef.current = stream;
      const video = liveVideoRef.current;
      const canvas = liveCanvasRef.current;
      if (!video || !canvas) {
        cleanupAttempt(stream, true);
        setLiveMsg(
          L('Не удалось инициализировать live-вьюпорт камеры.', 'Failed to initialize the live camera viewport.'),
        );
        return;
      }
      try {
        video.srcObject = stream;
      } catch {
        /* ignore */
      }
      try {
        await video.play();
      } catch {
        /* автоплей может быть заблокирован — кадры всё равно появятся после касания */
      }
      if (liveSessionRef.current !== token) {
        cleanupAttempt(stream, false);
        return;
      }
      const lm = await getPoseLandmarker();
      if (liveSessionRef.current !== token) {
        cleanupAttempt(stream, false);
        return;
      }
      if (!lm) {
        cleanupAttempt(stream, true);
        setLiveMsg(
          L(
            'Pose Landmarker не загрузился — live-режим остановлен без псевдо-данных.',
            'Pose Landmarker did not load — live mode stopped without pseudo-data.',
          ),
        );
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        cleanupAttempt(stream, true);
        setLiveMsg(L('Canvas 2D недоступен для live-HUD.', 'Canvas 2D is unavailable for the live HUD.'));
        return;
      }
      liveStoppedRef.current = false;
      liveStartingRef.current = false;
      setLiveActive(true);
      setLiveMsg(
        L(
          'Live VBT: 3D-сцена приостановлена (Light HUD), on-device Pose 30 FPS (троттлинг 20 FPS при нагреве). Оверлей: чёткие линии скелета, углы и ось грифа поверх кадра.',
          'Live VBT: 3D scene paused (Light HUD), on-device Pose at 30 FPS (throttled to 20 FPS on heat). Overlay: crisp skeleton lines, joint angles and the bar axis over the frame.',
        ),
      );

      const tracker = new LiveVbtTracker({ targetVelocityLossPct: 20 });
      const beep = (freq: number) => {
        if (!audioCtx) return;
        try {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.frequency.value = freq;
          osc.type = 'sine';
          gain.gain.value = 0.06;
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.12);
        } catch {
          /* ignore */
        }
      };
      let baselineMs = 0;
      let emaMs = 0;
      let thermalHeuristic: ThermalStatusLevel = 'NONE';
      let thermalNative: ThermalStatusLevel = 'NONE';
      let lastThermalPoll = 0;
      let thermalPollBusy = false;
      let targetFps = 30;
      let lastDetect = 0;
      let lastUi = 0;
      let stopAnnounced = false;
      let cueText = '';
      let liveStartMs = -1;
      const trail: OverlayPoint[] = [];

      const loop = (nowMs: number) => {
        if (liveStoppedRef.current) return;
        liveRafRef.current = requestAnimationFrame(loop);
        if (liveStartMs < 0) liveStartMs = nowMs;
        if (nowMs - lastDetect < 1000 / targetFps) return;
        lastDetect = nowMs;
        const vw = (video as HTMLVideoElement & { videoWidth?: number }).videoWidth || 640;
        const vh = (video as HTMLVideoElement & { videoHeight?: number }).videoHeight || 360;
        // Крупное превью до 960 px по ширине с сохранением пропорций кадра: чёткие линии и подписи.
        const dw = vw > 960 ? 960 : Math.max(480, vw);
        const dh = Math.max(2, Math.round((dw * vh) / Math.max(1, vw)));
        if (canvas.width !== dw) canvas.width = dw;
        if (canvas.height !== dh) canvas.height = dh;
        try {
          ctx.drawImage(video, 0, 0, dw, dh);
        } catch {
          return;
        }
        const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        let res: any = null;
        try {
          res = lm.detectForVideo(canvas, nextPoseTimestampMs());
        } catch {
          res = null;
        }
        const infMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
        baselineMs = baselineMs > 0 ? baselineMs * 0.98 + infMs * 0.02 : Math.max(1, infMs);
        emaMs = emaMs > 0 ? emaMs * 0.8 + infMs * 0.2 : infMs;
        const nextThermal = thermalStatusFromLatency(baselineMs, emaMs);
        if (nextThermal !== 'NONE') thermalHeuristic = nextThermal;
        else if (thermalHeuristic !== 'NONE' && emaMs < baselineMs * 1.25) thermalHeuristic = 'NONE';
        // Нативный PowerManager.thermalStatus (APK, API 29+) опрашивается раз в секунду.
        if (!thermalPollBusy && nowMs - lastThermalPoll > 1000) {
          thermalPollBusy = true;
          lastThermalPoll = nowMs;
          readThermalStatus()
            .then((s) => {
              if (s) thermalNative = s;
            })
            .finally(() => {
              thermalPollBusy = false;
            });
        }
        const thermal = mergeThermalStatus(thermalNative, thermalHeuristic);
        const guard = liveGuardState({ cameraActive: true, thermalStatus: thermal });
        targetFps = guard.inferenceFps;

        const lmks = res?.landmarks?.[0] as Array<{ x: number; y: number; visibility?: number }> | undefined;
        let vy = 0;
        let vl = 0;
        let stop = false;
        let barNorm: OverlayPoint | null = null;
        let hipNormX: number | null = null;
        if (lmks && lmks.length >= 33) {
          // VBT по центру запястий (как и раньше); камера facingMode: environment не зеркалится.
          const nose = lmks[0];
          const aL = lmks[27];
          const aR = lmks[28];
          const lowAnk = (aL?.visibility ?? 0) >= (aR?.visibility ?? 0) ? aL : aR;
          const pixelHeight = nose && lowAnk ? Math.abs(lowAnk.y - nose.y) * dh : 0;
          const l = lmks[MP.LEFT_WRIST];
          const r = lmks[MP.RIGHT_WRIST];
          const wl = Math.max(0, l?.visibility ?? 0);
          const wr = Math.max(0, r?.visibility ?? 0);
          if (l && r && wl + wr > 0.4) {
            const wx = (l.x * wl + r.x * wr) / (wl + wr);
            const wy = (l.y * wl + r.y * wr) / (wl + wr);
            barNorm = { x: wx, y: wy };
            if (pixelHeight > dh * 0.25) {
              const cmPerPx = anthropometry.heightCm / pixelHeight;
              const xCm = (wx * dw - dw / 2) * cmPerPx;
              const yCm = (dh - wy * dh) * cmPerPx;
              const upd = tracker.push({ tMs: nowMs, xCm, yCm });
              vy = upd.vyMps;
              vl = upd.velocityLossPct;
              stop = upd.stop;
              if (upd.cue) cueText = translateLiveCue(locale, upd.cue.spoken);
              if (upd.rep) {
                setLiveReps(tracker.getReps());
                if (upd.cue) {
                  speakCueQueue([translateLiveCue(locale, upd.cue.spoken)], { lang: liveCueSpeakLang(locale) });
                  beep(upd.cue.stopSignal ? 440 : 880);
                }
                if (upd.stop && !stopAnnounced) {
                  stopAnnounced = true;
                  beep(330);
                }
              }
            }
          }
          const hL = lmks[23];
          const hR = lmks[24];
          const hwl = Math.max(0, hL?.visibility ?? 0);
          const hwr = Math.max(0, hR?.visibility ?? 0);
          if (hL && hR && hwl + hwr > 0.4) {
            hipNormX = (hL.x * hwl + hR.x * hwr) / (hwl + hwr);
          }
          if (barNorm) {
            trail.push(barNorm);
            while (trail.length > 28) trail.shift();
          }
        }

        // Единый чёткий оверлей поверх кадра: скелет (14 пар), углы, ось/линия грифа, статус и HUD.
        const repsNow = tracker.getReps();
        const lastRepNow = repsNow.length ? repsNow[repsNow.length - 1] : null;
        const liveChips: OverlayChip[] = [];
        if (lastRepNow) {
          liveChips.push({
            text: L(
              `Повтор ${repsNow.length} · MCV ${lastRepNow.mcvMps.toFixed(2)} м/с`,
              `Rep ${repsNow.length} · MCV ${lastRepNow.mcvMps.toFixed(2)} m/s`,
            ),
            tone: 'good',
          });
          liveChips.push({
            text: L(`ROM ${lastRepNow.romCm.toFixed(0)} см`, `ROM ${lastRepNow.romCm.toFixed(0)} cm`),
            tone: 'info',
          });
        } else {
          liveChips.push({ text: L('Повтор —', 'Rep —'), tone: 'info' });
        }
        liveChips.push({
          text: L(
            `t = ${Math.max(0, Math.round((nowMs - liveStartMs) / 1000))} с`,
            `t = ${Math.max(0, Math.round((nowMs - liveStartMs) / 1000))} s`,
          ),
          tone: 'info',
        });
        // Масштаб оверлея: держим визуальный размер подписей ~12 CSS px и линий ~3.5 CSS px
        // на любом экране (390px APK / 720px desktop), а не только в пикселях канваса 960×540.
        const cssW =
          canvas.clientWidth > 0 ? canvas.clientWidth : typeof window !== 'undefined' ? window.innerWidth : 0;
        const displayScale = cssW > 0 ? dw / cssW : 1;
        const autoUi = Math.max(1, Math.min(1.6, Math.max(dw, dh) / 720));
        const liveUi = Math.max(autoUi, Math.min(2.8, (12 * displayScale) / 13));
        drawPoseOverlay(ctx, {
          landmarks: lmks ?? null,
          width: dw,
          height: dh,
          sourceSize: { width: vw, height: vh },
          locale,
          uiScale: liveUi,
          showFrame: true,
          axisX: barNorm ? barNorm.x : hipNormX,
          bar: barNorm ? { x: barNorm.x, y: barNorm.y, halfWidthPx: Math.round(dw * 0.07) } : null,
          trail,
          status: {
            title: L(`LIVE VBT · ${vy.toFixed(2)} м/с`, `LIVE VBT · ${vy.toFixed(2)} m/s`),
            detail:
              cueText ||
              (stop
                ? L('ОТСЕЧКА: порог Velocity Loss', 'CUTOFF: Velocity Loss threshold')
                : `VL ${vl.toFixed(0)}% · ${thermal === 'NONE' ? '30 FPS' : `${targetFps} FPS (thermal)`}`),
            tone: stop ? 'danger' : cueText ? 'good' : 'info',
          },
          chips: liveChips,
          waitingText: L(
            'Поза не распознана — встаньте в кадр полностью',
            'Pose not recognized — stand fully in frame',
          ),
        });

        if (nowMs - lastUi > 250) {
          lastUi = nowMs;
          setLiveGuard(guard);
          setLiveInfo({
            vyMps: vy,
            cue: cueText,
            stop,
            thermal,
            latencyMs: Math.round(emaMs * 10) / 10,
            fps: targetFps,
          });
        }
      };
      liveRafRef.current = requestAnimationFrame(loop);
    } catch (e) {
      stopLive();
      const msg = e instanceof Error ? e.message : String(e);
      setLiveMsg(
        L(
          `Не удалось запустить live-камеру: ${msg}. Разрешите доступ к камере или используйте импорт файла.`,
          `Failed to start the live camera: ${translateVideoEngineError(locale, msg)}. Allow camera access or use file import.`,
        ),
      );
    }
  }, [L, anthropometry.heightCm, locale, stopLive]);

  const applyCorrection = useCallback(() => {
    if (!result || !rawFrames.length) return;
    const f = rawFrames[Math.max(0, Math.min(rawFrames.length - 1, frameIdx))];
    try {
      const applied = applyManualCorrectionWithFrames(
        rawFrames,
        makeAnalysisOptions(exercise, calibration, analyzedLoadKg),
        { tMs: f.tMs, barDeltaPx: { dx: nudgeX, dy: nudgeY } },
      );
      setResult(applied.result);
      setRawFrames(applied.frames);
      setPlaying(false);
      setNudgeX(0);
      setNudgeY(0);
      setStatusMsg(
        L(
          `Ручная правка кадра PTS ${f.tMs} мс применена: моменты, Heatmap и вердикт пересчитаны.`,
          `Manual edit of frame PTS ${f.tMs} ms applied: moments, heatmap and verdict recalculated.`,
        ),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatusMsg(
        L(`Не удалось применить правку: ${msg}`, `Failed to apply the edit: ${translateVideoEngineError(locale, msg)}`),
      );
    }
  }, [
    L,
    analyzedLoadKg,
    calibration,
    exercise,
    frameIdx,
    locale,
    makeAnalysisOptions,
    nudgeX,
    nudgeY,
    rawFrames,
    result,
  ]);

  const saveToDiary = useCallback(() => {
    if (!result) return;
    try {
      const saved = saveAnalysisSession({
        result,
        exercise,
        videoLocalUri: videoUrl ? `local://${fileName || 'video'}` : `demo://${result.vbt.reps.length}_reps`,
        secondaryVideoLocalUri: frontResult ? `local://${frontFileName || 'front'}` : undefined,
        plane: result.planeView,
        discipline,
        loadWeightKg: analyzedLoadKg,
        lengthenedPartials,
        equipment: equipment ?? { barPosition: 'HIGH_BAR' },
        manualOverrides: result.frames.some((x) => x.manualEdited)
          ? { editedFrames: result.frames.filter((x) => x.manualEdited).map((x) => x.tMs) }
          : undefined,
      });
      setStatusMsg(
        L(
          `Сессия сохранена в дневник биомеханики: ${saved.session.id} (локально, офлайн).`,
          `Session saved to the biomechanics diary: ${saved.session.id} (local, offline).`,
        ),
      );
      onSaved?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatusMsg(L(`Ошибка сохранения: ${msg}`, `Save error: ${translateVideoEngineError(locale, msg)}`));
    }
  }, [
    L,
    analyzedLoadKg,
    discipline,
    exercise,
    fileName,
    frontFileName,
    frontResult,
    locale,
    onSaved,
    result,
    videoUrl,
  ]);

  const exportReport = useCallback(
    async (kind: 'csv' | 'json' | 'svg' | 'pdf' | 'png') => {
      if (!result) return;
      setExportMsg('');
      try {
        const disciplineLabel =
          locale === 'en'
            ? discipline === 'BODYBUILDING'
              ? 'Bodybuilding (BB)'
              : discipline === 'POWERLIFTING'
                ? 'Powerlifting (PL)'
                : 'Weightlifting (WL)'
            : discipline === 'BODYBUILDING'
              ? 'Бодибилдинг (ББ)'
              : discipline === 'POWERLIFTING'
                ? 'Пауэрлифтинг (ПЛ)'
                : 'Тяжёлая атлетика (ТА)';
        const localizedResult = localizeCvResultForExport(result, locale);
        const summary = buildSummaryFromAnalysis(localizedResult, exercise, disciplineLabel, locale);
        let ok = false;
        if (kind === 'csv')
          ok = await shareBiomechFile(`biomech_${exercise.slug}_telemetry.csv`, buildTelemetryCsv(result), 'text/csv');
        if (kind === 'json')
          ok = await shareBiomechFile(
            `biomech_${exercise.slug}_telemetry.json`,
            buildAnalysisTelemetryJson(localizedResult),
            'application/json',
          );
        if (kind === 'svg')
          ok = await shareBiomechFile(
            `biomech_${exercise.slug}_report.svg`,
            buildReportSvg(summary, locale),
            'image/svg+xml',
          );
        if (kind === 'pdf')
          ok = await shareBiomechFile(
            `biomech_${exercise.slug}_report.pdf`,
            buildBiomechanicsPdf(summary),
            'application/pdf',
          );
        if (kind === 'png') {
          const dataUrl = await svgToPngDataUrl(buildReportSvg(summary, locale));
          if (!dataUrl) {
            setExportMsg(
              L(
                'PNG-рендер недоступен в этом окружении — используйте SVG/PDF.',
                'PNG rendering is unavailable in this environment — use SVG/PDF.',
              ),
            );
            return;
          }
          const b64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          ok = await shareBiomechFile(`biomech_${exercise.slug}_report.png`, bytes, 'image/png');
          setExportMsg(
            ok
              ? L('PNG-инфографика сохранена локально (офлайн).', 'PNG infographic saved locally (offline).')
              : L(
                  'PNG сформирован, но сохранить файл не удалось (нет доступа к хранилищу).',
                  'PNG generated, but the file could not be saved (no storage access).',
                ),
          );
          return;
        }
        setExportMsg(
          ok
            ? L(
                `Экспорт ${kind.toUpperCase()} выполнен локально (офлайн).`,
                `${kind.toUpperCase()} export completed locally (offline).`,
              )
            : L(
                `Не удалось сохранить ${kind.toUpperCase()} — проверьте доступ к файлам/Share.`,
                `Failed to save ${kind.toUpperCase()} — check file/Share access.`,
              ),
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setExportMsg(L(`Ошибка экспорта: ${msg}`, `Export error: ${translateVideoEngineError(locale, msg)}`));
      }
    },
    [L, discipline, exercise, locale, result],
  );

  const exportBurnInVideo = useCallback(async () => {
    if (!result) return;
    if (burnAbortRef.current) burnAbortRef.current.abort();
    const ctrl = new AbortController();
    burnAbortRef.current = ctrl;
    // Гонка двух burn-in запусков: UI-состояния (exportMsg/burning) и refs обновляет только
    // актуальный запуск (burnAbortRef.current === ctrl); старый не перетирает новый.
    const isCurrent = () => burnAbortRef.current === ctrl;
    const finishCurrent = () => {
      if (!isCurrent()) return false;
      burnAbortRef.current = null;
      burnCanvasRef.current = null;
      setBurning(false);
      return true;
    };
    setExportMsg('');
    setBurning(true);
    const W = 960;
    const H = 540;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    burnCanvasRef.current = canvas;
    let srcVideo: HTMLVideoElement | null = null;
    const frames = result.frames;
    if (!frames.length) {
      finishCurrent();
      return;
    }
    const durMs = Math.max(1, result.durationMs || 3000);
    const totalReps = result.vbt.reps.length;
    const t0 = frames[0]?.tMs ?? 0;
    // Нормализованная траектория грифа (по кадрам с barPx) — одна на весь ролик.
    const trailNorm: OverlayPoint[] = [];
    for (const f of rawFrames) {
      const b = f.barPx;
      if (b && Number.isFinite(b.x) && Number.isFinite(b.y) && f.width > 0 && f.height > 0) {
        trailNorm.push({ x: b.x / f.width, y: b.y / f.height });
      }
    }
    // Дефекты, привязанные к ближайшему кадру (для чипов на записи).
    const defectBuckets: Array<Array<CvAnalysisResult['defects'][number]>> = frames.map(() => []);
    for (const d of result.defects) {
      let idx = -1;
      let best = Infinity;
      frames.forEach((f, i) => {
        let diff: number;
        if (d.timestampMs != null) diff = Math.abs(f.tMs - (t0 + d.timestampMs));
        else if (d.phasePct != null) diff = Math.abs(f.phasePct - d.phasePct);
        else return;
        if (diff < best) {
          best = diff;
          idx = i;
        }
      });
      if (idx >= 0) defectBuckets[idx].push(d);
    }
    const frameAtVideoTime = (tMs: number): number => {
      let best = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < frames.length; i += 1) {
        const diff = Math.abs(frames[i].tMs - tMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = i;
        }
      }
      return best;
    };
    setExportMsg(
      L(
        'Рендер burn-in видео (локальный MediaRecorder, 960×540, 30 FPS)…',
        'Rendering burn-in video (local MediaRecorder, 960×540, 30 FPS)…',
      ),
    );
    // Реальное видео: кадр берём из отдельного <video> по текущему времени.
    if (origin === 'file' && videoUrl) {
      srcVideo = await prepareBurnInVideo(videoUrl, frames[0]?.tMs ?? 0);
    }
    if (!isCurrent()) {
      // Секция скрыта или запущена новая запись: её состояние уже обновлено, не перетираем.
      if (srcVideo) releaseVideoElement(srcVideo);
      return;
    }
    if (ctrl.signal.aborted) {
      if (srcVideo) releaseVideoElement(srcVideo);
      finishCurrent();
      setExportMsg(L('Запись burn-in остановлена: вкладка скрыта.', 'Burn-in recording stopped: tab hidden.'));
      return;
    }
    // Canvas captureStream надёжнее отдаёт кадры, когда canvas в DOM (даже скрытый offscreen):
    // без этого Chrome/WebView может вернуть пустой blob (0 КБ).
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;left:-9999px;top:0;width:960px;height:540px;opacity:0;pointer-events:none;';
    try {
      document.body.appendChild(canvas);
    } catch {
      /* ignore */
    }
    const drawFrame = (ctx: CanvasRenderingContext2D, timeMs: number) => {
      let idx = Math.min(frames.length - 1, Math.max(0, Math.floor((timeMs / durMs) * frames.length)));
      let videoReady = false;
      let videoW = 0;
      let videoH = 0;
      if (srcVideo && srcVideo.readyState >= 2 && srcVideo.videoWidth > 0) {
        videoW = srcVideo.videoWidth;
        videoH = srcVideo.videoHeight;
        const fit = containFitRect(W, H, videoW, videoH);
        ctx.fillStyle = '#050b16';
        ctx.fillRect(0, 0, W, H);
        try {
          ctx.drawImage(srcVideo, fit.x, fit.y, fit.w, fit.h);
          videoReady = true;
          idx = frameAtVideoTime(srcVideo.currentTime * 1000);
        } catch {
          videoReady = false;
        }
      }
      const fi = Math.max(0, Math.min(frames.length - 1, idx));
      const ri = rawFrames.length ? Math.max(0, Math.min(rawFrames.length - 1, idx)) : -1;
      const cur = frames[fi];
      const raw = ri >= 0 ? rawFrames[ri] : undefined;
      const srcSize = videoReady
        ? { width: videoW, height: videoH }
        : {
            width: raw && raw.width > 0 ? raw.width : 640,
            height: raw && raw.height > 0 ? raw.height : 360,
          };
      if (!videoReady) {
        // Синтетическая сцена: тёмный blueprint-фон с сеткой и рамкой кадра.
        const fit = containFitRect(W, H, srcSize.width, srcSize.height);
        ctx.save();
        ctx.fillStyle = '#050b16';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 40; x < W; x += 40) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
        }
        for (let y = 40; y < H; y += 40) {
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
        }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fit.x + 2, fit.y + 2);
        ctx.lineTo(fit.x + fit.w - 2, fit.y + 2);
        ctx.lineTo(fit.x + fit.w - 2, fit.y + fit.h - 2);
        ctx.lineTo(fit.x + 2, fit.y + fit.h - 2);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
      // Позиция грифа и линия пола — в нормированных координатах исходного кадра.
      const barNorm =
        raw?.barPx &&
        Number.isFinite(raw.barPx.x) &&
        Number.isFinite(raw.barPx.y) &&
        srcSize.width > 0 &&
        srcSize.height > 0
          ? { x: raw.barPx.x / srcSize.width, y: raw.barPx.y / srcSize.height }
          : null;
      let floorNorm: number | null = null;
      if (raw?.landmarks && raw.landmarks.length >= 33 && srcSize.height > 0) {
        let maxY = -1;
        for (const i of [27, 28, 29, 30, 31, 32]) {
          const p = raw.landmarks[i];
          if (p && Number.isFinite(p.y) && (p.visibility ?? 1) >= 0.5) maxY = Math.max(maxY, p.y);
        }
        if (maxY > 0) floorNorm = Math.min(0.985, maxY + 0.015);
      }
      let repNo = 0;
      for (const r of result.vbt.reps) {
        if (cur && cur.tMs >= r.startMs) repNo = Math.max(repNo, r.repIndex + 1);
      }
      const repText =
        totalReps > 0 ? L(`повтор ${repNo}/${totalReps}`, `rep ${repNo}/${totalReps}`) : L('повторов: 0', 'reps: 0');
      const chips: OverlayChip[] = [
        {
          text: L(
            `t = ${(Math.min(timeMs, durMs) / 1000).toFixed(1)} / ${(durMs / 1000).toFixed(1)} с`,
            `t = ${(Math.min(timeMs, durMs) / 1000).toFixed(1)} / ${(durMs / 1000).toFixed(1)} s`,
          ),
          tone: 'info',
        },
      ];
      for (const d of (defectBuckets[fi] ?? []).slice(0, 4)) {
        chips.push({
          text: `${d.code}${d.phasePct != null ? ` ${Math.round(d.phasePct)}%` : ''}`,
          tone: d.severity === 'danger' ? 'danger' : 'warn',
        });
      }
      drawPoseOverlay(ctx, {
        landmarks: raw?.landmarks ?? null,
        width: W,
        height: H,
        sourceSize: srcSize,
        locale,
        showNumbers: true,
        bar: barNorm,
        trail: barNorm ? trailNorm : null,
        floorY: floorNorm,
        status: {
          title: L(`Биомеханика · ${exercise.name_ru}`, `Biomechanics · ${exerciseDisplayName(locale, exercise)}`),
          detail: `${Math.round(result.score.total)}/100 (${result.score.grade}) · ${repText} · ${
            cur ? fmtNum(cur.barVyMps, 2) : '0.00'
          } ${L('м/с')}${cur && cur.occluded ? ` · ${L('окклюзия', 'occlusion')}` : ''}`,
          tone: 'info',
        },
        chips,
        metrics: cur
          ? [
              { label: L('Колено'), value: degText(cur.angles.KNEE) },
              { label: L('ТБС'), value: degText(cur.angles.HIP) },
              { label: L('Голеностоп'), value: degText(cur.angles.ANKLE) },
              { label: L('Скорость'), value: `${fmtNum(cur.barVyMps, 2)} ${L('м/с')}` },
            ]
          : null,
        waitingText: L(
          'Поза не распознана — для кадра нет landmark-данных',
          'Pose not recognized — no landmark data for the frame',
        ),
        waitingHint: L(
          'Скелет и углы не рисуются, чтобы не подменять позу выдумкой',
          'Skeleton and angles are not drawn so the pose is not replaced with fiction',
        ),
      });
      if (stageBbOverlay || stagePlOverlay || stageWlOverlay) {
        drawDisciplineHudOverlay(ctx, {
          width: W,
          height: H,
          sourceSize: srcSize,
          locale,
          barTrail: barNorm ? trailNorm : null,
          bb: stageBbOverlay ?? null,
          pl: stagePlOverlay ?? null,
          wl: stageWlOverlay ?? null,
        });
      }
    };
    let res: BurnInRecordResult | null = null;
    try {
      res = await recordBurnInCanvas(canvas, drawFrame, { durationMs: durMs, fps: 30, signal: ctrl.signal });
    } finally {
      if (srcVideo) {
        releaseVideoElement(srcVideo);
        srcVideo = null;
      }
      try {
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      } catch {
        /* ignore */
      }
      // Снимаем «идёт запись» только для актуального запуска; burnAbortRef остаётся его
      // идентификатором до конца share-фазы (finishCurrent ниже).
      if (isCurrent()) {
        burnCanvasRef.current = null;
        setBurning(false);
      }
    }
    if (!isCurrent()) return;
    if (ctrl.signal.aborted) {
      finishCurrent();
      setExportMsg(L('Запись burn-in остановлена: вкладка скрыта.', 'Burn-in recording stopped: tab hidden.'));
      return;
    }
    if (!res) {
      finishCurrent();
      setExportMsg(
        L(
          'Запись видео недоступна в этом WebView (нужен MediaRecorder + canvas.captureStream). CSV/JSON/PDF экспорт доступен.',
          'Video recording is unavailable in this WebView (MediaRecorder + canvas.captureStream required). CSV/JSON/PDF export is available.',
        ),
      );
      return;
    }
    const ext = res.mime.includes('mp4') ? 'mp4' : 'webm';
    const ok = await shareBiomechFile(`biomech_${exercise.slug}_burnin.${ext}`, res.blob, res.mime || 'video/webm');
    if (!isCurrent()) return;
    finishCurrent();
    const sizeKb = (res.blob.size / 1024).toFixed(0);
    const durSec = (durMs / 1000).toFixed(1);
    setExportMsg(
      ok
        ? L(
            `Burn-in видео готово локально (${res.mime}, ${sizeKb} КБ, ${durSec} с, 960×540, 30 FPS).`,
            `Burn-in video ready locally (${res.mime}, ${sizeKb} KB, ${durSec} s, 960×540, 30 FPS).`,
          )
        : L(
            'Видео записано, но сохранить файл не удалось — проверьте доступ к хранилищу/Share.',
            'Video recorded, but the file could not be saved — check storage/Share access.',
          ),
    );
  }, [L, exercise.name_en, exercise.name_ru, exercise.slug, locale, origin, rawFrames, result, videoUrl]);

  const frameCount = result ? result.frames.length : 0;
  const safeIdx = frameCount ? Math.max(0, Math.min(frameCount - 1, frameIdx)) : 0;
  const frame = result && frameCount ? result.frames[safeIdx] : null;

  // ── Video What-If: расчёт кадра и команды слоя правок ──
  const whatIfEdited = isWhatIfEdited(whatIfEdits);
  const whatIfActive = activeTab === 'whatif' || (activeTab === 'scene3d' && whatIfEdited);

  const whatIfResult = useMemo<VideoWhatIfResult | null>(() => {
    if (!whatIfActive || !result || !frame || rawFrames.length === 0) return null;
    const idx = Math.max(0, Math.min(rawFrames.length - 1, safeIdx));
    const raw = rawFrames[idx];
    const fw = raw && raw.width > 0 ? raw.width : 360;
    const fh = raw && raw.height > 0 ? raw.height : 640;
    const calibrated = result.calibration && result.calibration.cmPerPx > 0 ? result.calibration.cmPerPx : 0.25;
    const durationMs = result.durationMs > 0 ? result.durationMs : 2400;
    // T_phase ≈ длительность одного повтора (клип / число повторов VBT); без повторов — длительность клипа.
    const repsCount = result.vbt?.reps?.length ?? 0;
    const phaseDurationSec = Math.min(6, Math.max(0.8, durationMs / 1000 / Math.max(1, repsCount)));
    try {
      return computeVideoWhatIf({
        frame: {
          frameIndex: idx,
          totalFrames: rawFrames.length,
          tMs: raw?.tMs ?? frame.tMs,
          phasePct: frame.phasePct ?? 0,
          width: fw,
          height: fh,
          cmPerPx: calibrated,
          barPx: raw?.barPx ?? null,
          landmarks: raw?.landmarks ?? null,
        },
        edits: whatIfEdits,
        scope: whatIfScope,
        anchorFrameIndex: whatIfAnchorFrame ?? idx,
        anchorTMs: whatIfAnchorTms ?? raw?.tMs ?? frame.tMs,
        phaseDurationSec,
        exerciseSlug: exercise.slug,
        sex: anthropometry.sex === 'FEMALE' ? 'FEMALE' : 'MALE',
        bodyMassKg: anthropometry.bodyWeightKg > 0 ? anthropometry.bodyWeightKg : 80,
        loadKg: analyzedLoadKg > 0 ? analyzedLoadKg : 0,
        plane: result.planeView,
      });
    } catch {
      return null;
    }
  }, [
    whatIfActive,
    result,
    frame,
    rawFrames,
    safeIdx,
    whatIfEdits,
    whatIfScope,
    whatIfAnchorFrame,
    whatIfAnchorTms,
    exercise.slug,
    anthropometry.sex,
    anthropometry.bodyWeightKg,
    analyzedLoadKg,
  ]);

  // What-If: правка идёт на стоп-кадре — вход на вкладку «Правка (What-If)» и любая правка ставят таймлайн на паузу,
  // иначе при воспроизведении кадр уходит с якоря и охват «только этот кадр» сразу перестаёт применяться.
  useEffect(() => {
    if (activeTab === 'whatif') setPlaying(false);
  }, [activeTab]);

  const commitWhatIfEdits = useCallback(
    (next: VideoWhatIfEdits) => {
      const cur = whatIfEditsRef.current;
      const clamped = clampVideoWhatIfEdits(next);
      if (JSON.stringify(cur) === JSON.stringify(clamped)) return;
      setPlaying(false);
      const wasEdited = isWhatIfEdited(cur);
      const nowEdited = isWhatIfEdited(clamped);
      const tMs = frame?.tMs ?? rawFrames[safeIdx]?.tMs ?? 0;
      if (!nowEdited) {
        setWhatIfAnchorFrame(null);
        setWhatIfAnchorTms(null);
      } else if (whatIfScope === 'frame' || !wasEdited || whatIfAnchorFrame === null) {
        // frame: якорь — текущий кадр правки; phase: якорь — кадр, на котором правку начали; set: не важен.
        setWhatIfAnchorFrame(safeIdx);
        setWhatIfAnchorTms(tMs);
      }
      setWhatIfPast((p) => [...p, cur].slice(-49));
      setWhatIfFuture([]);
      whatIfEditsRef.current = clamped;
      setWhatIfEdits(clamped);
    },
    [frame, rawFrames, safeIdx, whatIfAnchorFrame, whatIfScope],
  );

  const undoWhatIf = useCallback(() => {
    if (whatIfPast.length === 0) return;
    const current = whatIfEditsRef.current;
    const prev = whatIfPast[whatIfPast.length - 1];
    setWhatIfPast((p) => p.slice(0, -1));
    setWhatIfFuture((f) => [current, ...f].slice(0, 50));
    whatIfEditsRef.current = prev;
    setWhatIfEdits(prev);
  }, [whatIfPast]);

  const redoWhatIf = useCallback(() => {
    if (whatIfFuture.length === 0) return;
    const current = whatIfEditsRef.current;
    const next = whatIfFuture[0];
    setWhatIfFuture((f) => f.slice(1));
    setWhatIfPast((p) => [...p, current].slice(-49));
    whatIfEditsRef.current = next;
    setWhatIfEdits(next);
  }, [whatIfFuture]);

  const resetWhatIf = useCallback(() => {
    const base = emptyVideoWhatIfEdits();
    whatIfEditsRef.current = base;
    setWhatIfEdits(base);
    setWhatIfPast([]);
    setWhatIfFuture([]);
    setWhatIfAnchorFrame(null);
    setWhatIfAnchorTms(null);
    setWhatIfCueStatus('');
  }, []);

  // ── Deep-link из диагностических хабов (openVideoLabHub): предвыбор спорта, упражнения и returnTab ──
  const syncExerciseForHub = useCallback(
    (sp: VideoHubSport, liftId: string, smId: string) => {
      const slug = mapHubLiftToCatalogSlug(sp, liftId, smId);
      if (slug && getExerciseBySlug(slug)) onExerciseChange(slug);
    },
    [onExerciseChange],
  );

  const applyHubContext = useCallback(
    (ctx: VideoHubOpenContext | null) => {
      if (!ctx) return;
      const nextLift =
        ctx.lift ||
        (ctx.sport === 'wl'
          ? 'snatch'
          : ctx.sport === 'pl' || ctx.sport === 'vbt' || ctx.sport === 'ortho'
            ? 'squat'
            : selectedLift);
      const nextSm = ctx.exercise && ctx.sport === 'sm' ? ctx.exercise : smExercise;
      setSport(ctx.sport);
      setSelectedLift(nextLift);
      if (ctx.view === 'front' || ctx.view === 'side') setBbView(ctx.view);
      if (ctx.exercise) {
        if (ctx.sport === 'sm') setSmExercise(ctx.exercise);
        else if (ctx.sport === 'arm') setArmMode(ctx.exercise);
        else if (ctx.sport === 'armlift') setArmliftMode(ctx.exercise);
      }
      if (ctx.returnTab) {
        const fallbackLabel = locale === 'en' ? HUB_DEFAULT_RETURN[ctx.sport].en : HUB_DEFAULT_RETURN[ctx.sport].ru;
        setReturnTarget({
          tab: ctx.returnTab,
          label: ctx.returnLabel || fallbackLabel,
        });
      }
      syncExerciseForHub(ctx.sport, nextLift, nextSm);
      setProStageOpen(true);
    },
    [locale, selectedLift, smExercise, syncExerciseForHub],
  );

  useEffect(() => {
    applyHubContext(consumeVideoHubContext());
    const onCtx = () => applyHubContext(consumeVideoHubContext());
    window.addEventListener(VIDEO_HUB_CONTEXT_EVENT, onCtx);
    return () => window.removeEventListener(VIDEO_HUB_CONTEXT_EVENT, onCtx);
  }, [applyHubContext]);

  const hubStageLift = useMemo(
    () => mapHubStageLift(sport, selectedLift, smExercise),
    [selectedLift, smExercise, sport],
  );

  const hubStageTitle = useMemo(() => {
    const spObj = HUB_SPORTS.find((s) => s.id === sport);
    const sp = spObj ? (locale === 'en' ? spObj.en : spObj.ru) : L('Видео', 'Video');
    const pickLabel = (list: ReadonlyArray<{ id: string; ru: string; en: string }>, id: string) => {
      const item = list.find((x) => x.id === id);
      return item ? (locale === 'en' ? item.en : item.ru) : id;
    };
    if (sport === 'bb') return `${sp} · ${bbView === 'front' ? L('Спереди', 'Front') : L('Сбоку', 'Side')}`;
    if (sport === 'sm') return `${sp} · ${pickLabel(HUB_SM_EXERCISES, smExercise)}`;
    if (sport === 'wl') return `${sp} · ${pickLabel(HUB_WL_LIFTS, selectedLift)}`;
    if (sport === 'arm') return `${sp} · ${pickLabel(HUB_ARM_MODES, armMode)}`;
    if (sport === 'armlift') return `${sp} · ${pickLabel(HUB_ARMLIFT_MODES, armliftMode)}`;
    return `${sp} · ${pickLabel(HUB_PL_LIFTS, selectedLift)}`;
  }, [L, armMode, armliftMode, bbView, locale, selectedLift, smExercise, sport]);

  const handleProAnalyzed = useCallback(
    (m: PoseMetrics, analyzedFileName?: string) => {
      const sc = analyzeTechnicalFaults(m, hubStageLift);
      const cm = m.cmPerPx || 0.25;
      const vw = m.videoSize?.w || 360;
      const vh = m.videoSize?.h || 640;
      const barPoints = (m.frames ?? [])
        .filter((f) => f.barSmooth || f.barNorm)
        .map((f) => {
          const b = (f.barSmooth || f.barNorm)!;
          return { t: f.t, x: Math.round(b.x * vw * cm * 10) / 10, y: Math.round((1 - b.y) * vh * cm * 10) / 10 };
        });
      const repVelocities = (m.reps ?? [])
        .map((r) => r.meanConcentricMs ?? r.peakConcentricMs)
        .filter((v): v is number => v != null && v > 0.05);

      const payload: Omit<VideoHubSyncedResult, 'ts'> = {
        sport,
        lift: hubStageLift,
        measured: true,
        score: sc.score,
        grade: sc.grade,
        barVelocity: m.barVelocity ?? null,
        meanConcentricMs: m.meanConcentricMs ?? null,
        velocityLossPct: m.velocityLossPct ?? null,
        repVelocities,
        romCm: m.romCm ?? null,
        barXLoopCm: m.barXLoopCm ?? null,
        barXDriftCm: m.barXDriftCm ?? null,
        elbowAvgDeg: m.elbowAvgDeg ?? null,
        gripRatio: m.gripRatio ?? null,
        bridge: m.bridge ?? null,
        kneeMinDeg: m.kneeMinDeg ?? null,
        maxBarTiltDeg: m.maxBarTiltDeg ?? null,
        stickingKneeDeg: m.stickingKneeDeg ?? null,
        stickingElbowDeg: m.stickingElbowDeg ?? null,
        stickingPhase: m.stickingPhase ?? null,
        ...(barPoints.length >= 2 ? { barPoints } : {}),
        note: `${L('Видео-студия', 'Video Studio')} (${analyzedFileName || hubStageTitle}): ${sc.score}/100 ${sc.grade}`,
      };

      if (sport === 'wl' && barPoints.length >= 2) {
        const saved = analyzeBarTracking(barPoints);
        if (saved) saveBarTracking(saved);
        applyVideoToWlHub({
          xLoopCm: m.barXLoopCm != null ? String(m.barXLoopCm) : undefined,
          yMaxCm: m.romCm != null ? String(m.romCm) : undefined,
          peakVelMs: m.barVelocity != null ? String(m.barVelocity) : undefined,
        });
      } else if (sport === 'bb') {
        const bbSum = summarizeBbPose(
          (m.frames ?? []).map((f) => f.landmarks),
          bbView,
        );
        setLastBbSummary(bbSum);
        payload.bbView = bbView;
        payload.bbSummary = bbSum;
      } else if (sport === 'sm') {
        const rows = buildStrongmanAngleRows(m);
        setLastSmRows(rows);
        setLastSmSway(m.barXLoopCm ?? null);
        payload.smAngleRows = rows;
      } else if (sport === 'arm') {
        const armSum = summarizeArmPoseFrames((m.frames ?? []).map((f) => f.landmarks));
        setLastArmSummary(armSum);
        payload.armPoseSummary = armSum;
        if (m.barVelocity != null) payload.armCycles = [{ vMax: m.barVelocity }];
      } else if (sport === 'armlift') {
        const elbows = (m.frames ?? []).map((f) => f.elbowDeg).filter((v): v is number => v != null);
        const wristDeg = elbows.length ? Math.round(elbows.reduce((a, b) => a + b, 0) / elbows.length) : null;
        const notParallel = (m.maxBarTiltDeg ?? 0) >= 6;
        setLastArmlift({ wristDeg, notParallel });
        payload.wristDeg = wristDeg;
        payload.notParallel = notParallel;
      }

      publishVideoHubResult(payload);
      setSessions(loadVideoSessions());
      setHubStatusMsg(
        L(
          `✅ Разбор синхронизирован с хабом (${sc.score}/100 · ${sc.grade}).`,
          `✅ Analysis synced with hub (${sc.score}/100 · ${sc.grade}).`,
        ),
      );
    },
    [L, bbView, hubStageLift, hubStageTitle, sport],
  );

  const handlePublishCvToHub = useCallback(() => {
    if (!result) return;
    const barPoints = result.frames.map((f) => ({
      t: f.tMs / 1000,
      x: Math.round(f.barXCm * 10) / 10,
      y: Math.round(f.barYCm * 10) / 10,
    }));
    const repVelocities = result.vbt.reps
      .map((r) => r.mcvMps)
      .filter((v): v is number => Number.isFinite(v) && v > 0.05);
    publishVideoHubResult({
      sport,
      lift: hubStageLift,
      measured: true,
      score: Math.round(result.score.total),
      grade: result.score.grade,
      barVelocity: result.vbt.peakConcentricVelocityMps || null,
      meanConcentricMs: result.vbt.meanConcentricVelocityMps || null,
      velocityLossPct: result.vbt.velocityLossPct,
      repVelocities,
      barXLoopCm: result.vbt.barDriftMaxCm,
      barXDriftCm: result.vbt.barDriftMaxCm,
      ...(barPoints.length >= 2 ? { barPoints } : {}),
      cvAnalysis: result,
      note: `${L('CV-студия', 'CV Studio')} (${exerciseDisplayName(locale, exercise)}): ${Math.round(result.score.total)}/100 ${result.score.grade}`,
    });
    setHubStatusMsg(
      L(
        `✅ Текущий CV-разбор отправлен в хаб (${Math.round(result.score.total)}/100 · ${result.score.grade}).`,
        `✅ Current CV analysis published to hub (${Math.round(result.score.total)}/100 · ${result.score.grade}).`,
      ),
    );
  }, [L, exercise, hubStageLift, locale, result, sport]);

  const handleManualHubApply = useCallback(() => {
    const v = parseFloat(manualVel);
    const e = parseFloat(manualElbow);
    const g = parseFloat(manualGrip);
    if (!Number.isFinite(v) && !Number.isFinite(e) && !Number.isFinite(g)) {
      setHubStatusMsg(
        L(
          'Введите хотя бы одно значение (скорость, локти или хват).',
          'Enter at least one value (velocity, elbow angle or grip ratio).',
        ),
      );
      return;
    }
    publishVideoHubResult({
      sport,
      lift: hubStageLift,
      measured: true,
      barVelocity: Number.isFinite(v) && v > 0 ? v : null,
      meanConcentricMs: Number.isFinite(v) && v > 0 ? v : null,
      elbowAvgDeg: Number.isFinite(e) ? e : null,
      gripRatio: Number.isFinite(g) ? g : null,
      note: L('Ручной ввод в Видео-студии', 'Manual entry in Video Studio'),
    });
    setHubStatusMsg(
      L('✅ Ручной замер опубликован в профильный хаб.', '✅ Manual measurement published to the sport hub.'),
    );
  }, [L, hubStageLift, manualElbow, manualGrip, manualVel, sport]);

  // ── Smart Set Detector: авто-обрезка холостых кадров с сохранением PTS ──
  const handleSmartSetTrim = useCallback(() => {
    if (!rawFrames.length || !result) return;
    const samples: SmartSetSample[] = [];
    const sampleIndices: number[] = [];
    for (let i = 0; i < rawFrames.length; i += 1) {
      const f = rawFrames[i];
      let x = 0.5;
      let y = 0.5;
      if (f.barPx && f.width > 0 && f.height > 0) {
        x = f.barPx.x / f.width;
        y = f.barPx.y / f.height;
      } else if (f.landmarks && f.landmarks.length >= 25) {
        const lh = f.landmarks[23];
        const rh = f.landmarks[24];
        x = ((lh?.x ?? 0.5) + (rh?.x ?? 0.5)) / 2;
        y = ((lh?.y ?? 0.5) + (rh?.y ?? 0.5)) / 2;
      } else {
        continue;
      }
      samples.push({ tMs: f.tMs, x, y });
      sampleIndices.push(i);
    }
    if (samples.length < 4) {
      setStatusMsg(
        L(
          'Авто-обрезка: недостаточно точек движения для детектора подхода.',
          'Auto-trim: not enough movement samples for set detection.',
        ),
      );
      return;
    }
    const range = smartSetDetector(samples, { trimMs: 250, snapToPts: true });
    const startIdx =
      range.startFrameIndex != null && sampleIndices[range.startFrameIndex] != null
        ? sampleIndices[range.startFrameIndex]
        : null;
    const endIdx =
      range.endFrameIndex != null && sampleIndices[range.endFrameIndex] != null
        ? sampleIndices[range.endFrameIndex]
        : null;
    const trimmed =
      startIdx != null && endIdx != null && endIdx >= startIdx
        ? rawFrames.slice(startIdx, endIdx + 1)
        : rawFrames.filter((f) => f.tMs >= range.startMs && f.tMs <= range.endMs);
    const removed = rawFrames.length - trimmed.length;
    if (trimmed.length < 3 || removed <= 0) {
      setStatusMsg(
        L(
          'Авто-обрезка: холостых кадров не обнаружено — диапазон оставлен целиком.',
          'Auto-trim: no idle frames detected — full range preserved.',
        ),
      );
      return;
    }
    runAnalysis(
      trimmed,
      calibration,
      exercise,
      L(
        `Авто-обрезка подхода (−${removed} кадров, PTS ${Math.round(range.startMs)}–${Math.round(range.endMs)} мс)`,
        `Set auto-trim (−${removed} frames, PTS ${Math.round(range.startMs)}–${Math.round(range.endMs)} ms)`,
      ),
      origin,
    );
  }, [L, calibration, exercise, origin, rawFrames, result, runAnalysis]);

  const handleApplyManualTrim = useCallback(() => {
    if (!rawFrames.length || !result) return;
    const s = Math.max(0, Math.min(rawFrames.length - 1, Math.min(trimStartIdx, trimEndIdx)));
    const e = Math.max(0, Math.min(rawFrames.length - 1, Math.max(trimStartIdx, trimEndIdx)));
    if (e - s + 1 < 3) {
      setStatusMsg(L('Обрезка диапазона: оставьте минимум 3 кадра.', 'Range trim: keep at least 3 frames.'));
      return;
    }
    const sliced = rawFrames.slice(s, e + 1);
    runAnalysis(
      sliced,
      calibration,
      exercise,
      L(
        `Диапазон обрезан: кадры ${s + 1}–${e + 1} (PTS ${Math.round(sliced[0].tMs)}–${Math.round(sliced[sliced.length - 1].tMs)} мс)`,
        `Range trimmed: frames ${s + 1}–${e + 1} (PTS ${Math.round(sliced[0].tMs)}–${Math.round(sliced[sliced.length - 1].tMs)} ms)`,
      ),
      origin,
    );
  }, [L, calibration, exercise, origin, rawFrames, result, runAnalysis, trimEndIdx, trimStartIdx]);

  const handleBarLockPoint = useCallback(
    (xPx: number, yPx: number) => {
      if (!Number.isFinite(xPx) || !Number.isFinite(yPx)) return;
      setBarLockPx({ x: xPx, y: yPx });
      if (!rawFrames.length || !result) return;
      const curRaw = rawFrames[Math.max(0, Math.min(rawFrames.length - 1, safeIdx))];
      const dx = curRaw?.barPx ? xPx - curRaw.barPx.x : 0;
      const dy = curRaw?.barPx ? yPx - curRaw.barPx.y : 0;
      const seeded = rawFrames.map((f, i) => {
        if (i === safeIdx) return { ...f, barPx: { x: xPx, y: yPx } };
        if (f.barPx) return { ...f, barPx: { x: f.barPx.x + dx, y: f.barPx.y + dy } };
        return f;
      });
      runAnalysis(
        seeded,
        calibration,
        exercise,
        L(
          `Захват снаряда 1-Tap (${Math.round(xPx)}, ${Math.round(yPx)} px): трек грифа пересчитан`,
          `1-Tap barbell lock (${Math.round(xPx)}, ${Math.round(yPx)} px): bar track recalculated`,
        ),
        origin,
      );
    },
    [L, calibration, exercise, origin, rawFrames, result, runAnalysis, safeIdx],
  );

  const handleCalibrateScale = useCallback(
    (cmPerPx: number, distPx: number, refCm: number) => {
      if (!Number.isFinite(cmPerPx) || cmPerPx <= 0 || !Number.isFinite(distPx) || distPx <= 0) return;
      const nextCalib: CvAnalysisOptions['calibration'] = {
        mode: 'segment',
        pixelLength: distPx,
        knownCm: refCm > 0 ? refCm : 45,
      };
      setCalibration(nextCalib);
      if (!rawFrames.length || !result) return;
      runAnalysis(
        rawFrames,
        nextCalib,
        exercise,
        L(
          `Калибровка ${Math.round(refCm)} см (${Math.round(distPx)} px = ${cmPerPx.toFixed(3)} см/px): VBT и ROM пересчитаны`,
          `Calibrated ${Math.round(refCm)} cm (${Math.round(distPx)} px = ${cmPerPx.toFixed(3)} cm/px): VBT and ROM recalculated`,
        ),
        origin,
      );
    },
    [L, exercise, origin, rawFrames, result, runAnalysis],
  );

  const exportSideBySideSnapshot = useCallback(async () => {
    if (!result || !frame || !rawFrames.length) return;
    setExportMsg('');
    try {
      const W = 960;
      const H = 540;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setExportMsg(
          L('Canvas 2D недоступен для Side-by-Side экспорта.', 'Canvas 2D is unavailable for Side-by-Side export.'),
        );
        return;
      }
      const curRaw = rawFrames[safeIdx];
      const rep0Idx =
        result.vbt.reps.length >= 2
          ? Math.max(
              0,
              result.frames.findIndex((f) => f.tMs >= result.vbt.reps[0].bottomMs),
            )
          : 0;
      const leftRaw = whatIfResult && isWhatIfEdited(whatIfEdits) ? curRaw : (rawFrames[rep0Idx] ?? curRaw);
      const leftSrc = { width: leftRaw?.width || 640, height: leftRaw?.height || 360 };
      const rightSrc = { width: curRaw?.width || 640, height: curRaw?.height || 360 };
      const isWhatIfPair = !!(whatIfResult && isWhatIfEdited(whatIfEdits));
      drawSideBySideExportFrame(ctx, {
        width: W,
        height: H,
        locale,
        title: `${exerciseDisplayName(locale, exercise)} · ${isWhatIfPair ? L('Факт vs What-If', 'Fact vs What-If') : L('Повтор 1 vs текущий кадр', 'Rep 1 vs current frame')}`,
        deltaText: `${L('Оценка', 'Score')}: ${Math.round(result.score.total)}/100 · MCV ${result.vbt.meanConcentricVelocityMps.toFixed(2)} ${L('м/с', 'm/s')}`,
        left: {
          label: isWhatIfPair ? L('Факт', 'Fact') : L('Повтор 1', 'Rep 1'),
          landmarks: leftRaw?.landmarks ?? null,
          sourceSize: leftSrc,
          bar:
            leftRaw?.barPx && leftSrc.width > 0 && leftSrc.height > 0
              ? { x: leftRaw.barPx.x / leftSrc.width, y: leftRaw.barPx.y / leftSrc.height }
              : null,
          showAngleArcs: true,
        },
        right: {
          label: isWhatIfPair ? L('Правка What-If', 'What-If Edit') : `${L('Кадр', 'Frame')} ${safeIdx + 1}`,
          landmarks: isWhatIfPair && whatIfResult?.editedPose ? whatIfResult.editedPose : (curRaw?.landmarks ?? null),
          sourceSize: rightSrc,
          bar:
            curRaw?.barPx && rightSrc.width > 0 && rightSrc.height > 0
              ? { x: curRaw.barPx.x / rightSrc.width, y: curRaw.barPx.y / rightSrc.height }
              : null,
          showAngleArcs: true,
        },
      });
      const dataUrl = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : '';
      if (!dataUrl || !dataUrl.includes(',')) {
        setExportMsg(
          L('PNG Side-by-Side недоступен в этом окружении.', 'PNG Side-by-Side is unavailable in this environment.'),
        );
        return;
      }
      const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const ok = await shareBiomechFile(`biomech_${exercise.slug}_sidebyside.png`, bytes, 'image/png');
      setExportMsg(
        ok
          ? L('Side-by-Side PNG сохранён локально (офлайн).', 'Side-by-Side PNG saved locally (offline).')
          : L('Не удалось сохранить Side-by-Side PNG.', 'Failed to save Side-by-Side PNG.'),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setExportMsg(L(`Ошибка Side-by-Side экспорта: ${msg}`, `Side-by-Side export error: ${msg}`));
    }
  }, [L, exercise, frame, locale, rawFrames, result, safeIdx, whatIfEdits, whatIfResult]);

  const handlePlCommands = useCallback(() => {
    const phaseNow: PlCompetitionPhase = !frame
      ? 'HOLD_START'
      : frame.phasePct < 5
        ? 'HOLD_START'
        : frame.phasePct < 45
          ? 'DESCENDING'
          : frame.phasePct < 55
            ? 'PAUSE'
            : frame.phasePct < 92
              ? 'ASCENDING'
              : 'LOCKOUT';
    const plan = planPlCompetitionCommands(exercise.slug, phaseNow, {
      barVyMps: frame ? Math.abs(frame.barVyMps) : 0,
      locale,
    });
    setPlPlan(plan);
    if (plan.speakQueue.length > 0) {
      speakCueQueue(plan.speakQueue, { lang: liveCueSpeakLang(locale) });
    }
  }, [exercise.slug, frame, locale]);

  const filteredSessions = useMemo(
    () => (archiveFilter === 'current' ? sessions.filter((s) => s.lift === hubStageLift) : sessions),
    [archiveFilter, hubStageLift, sessions],
  );

  // Новый разбор/демо/ручная правка меняют трек (result) — слой What-If и якорь сбрасываем,
  // чтобы правки от прошлого ролика не применялись к чужому PTS/кадру молча.
  // useLayoutEffect — сброс до отрисовки кадра (без одного кадра со старыми правками на новом треке).
  const lastWhatIfResultRef = useRef<typeof result>(null);
  useLayoutEffect(() => {
    if (!result) return;
    if (lastWhatIfResultRef.current === result) return;
    lastWhatIfResultRef.current = result;
    resetWhatIf();
    setFloorLineY(null);
    setBarLockPx(null);
    setPlPlan(null);
  }, [result, resetWhatIf]);

  const changeWhatIfScope = useCallback(
    (nextScope: WhatIfScope) => {
      setWhatIfScope(nextScope);
      const tMs = frame?.tMs ?? rawFrames[safeIdx]?.tMs ?? 0;
      if (nextScope === 'frame' || whatIfAnchorFrame === null) {
        setWhatIfAnchorFrame(safeIdx);
        setWhatIfAnchorTms(tMs);
      }
    },
    [frame, rawFrames, safeIdx, whatIfAnchorFrame],
  );

  const applyWhatIfPresetById = useCallback(
    (presetId: string) => {
      commitWhatIfEdits(applyWhatIfPreset(whatIfEditsRef.current, presetId));
    },
    [commitWhatIfEdits],
  );

  const nudgeWhatIf = useCallback(
    (param: WhatIfEditNumericKey, delta: number) => {
      if (!Number.isFinite(delta)) return;
      const cur = whatIfEditsRef.current;
      const value = Number.isFinite(cur[param]) ? cur[param] : 0;
      const next: VideoWhatIfEdits = { ...cur };
      (next as unknown as Record<WhatIfEditNumericKey, number>)[param] = value + delta;
      commitWhatIfEdits(next);
    },
    [commitWhatIfEdits],
  );

  const handleWhatIfJointDrag = useCallback(
    (joint: WhatIfDragJointKind, _side: 'L' | 'R', deltaDeg: number) => {
      if (!Number.isFinite(deltaDeg) || Math.abs(deltaDeg) < 0.05) return;
      const cur = whatIfEditsRef.current;
      const next: VideoWhatIfEdits = { ...cur };
      const map: Partial<Record<WhatIfDragJointKind, WhatIfEditNumericKey>> = {
        shoulder: 'shoulderFlexDeg',
        elbow: 'elbowFlexDeg',
        wrist: 'wristExtDeg',
        hip: 'hipFlexDeg',
        knee: 'kneeFlexDeg',
        ankle: 'ankleFlexDeg',
        torso: 'torsoLeanDeg',
      };
      const key = map[joint];
      if (!key) return;
      (next as unknown as Record<WhatIfEditNumericKey, number>)[key] = cur[key] + deltaDeg;
      commitWhatIfEdits(next);
    },
    [commitWhatIfEdits],
  );

  const handleWhatIfJointPointerDrag = useCallback(
    (
      joint: WhatIfDragJointKind,
      side: 'L' | 'R',
      targetNormX: number,
      targetNormY: number,
      frameDims: { width: number; height: number },
    ) => {
      if (!whatIfResult || !result) return;
      const raw = rawFrames[Math.max(0, Math.min(rawFrames.length - 1, safeIdx))];
      const dragRes = computeJointDragEdit(
        whatIfResult.factPose,
        whatIfEditsRef.current,
        joint,
        side,
        targetNormX,
        targetNormY,
        {
          width: frameDims.width,
          height: frameDims.height,
          cmPerPx: result.calibration?.cmPerPx > 0 ? result.calibration.cmPerPx : 0.25,
          barFactPx: raw?.barPx ?? null,
          plane: result.planeView,
        },
      );
      commitWhatIfEdits(dragRes.edits);
    },
    [commitWhatIfEdits, rawFrames, result, safeIdx, whatIfResult],
  );

  const handleWhatIfBarOffsetDrag = useCallback(
    (dxCm: number, dyCm: number) => {
      if (!Number.isFinite(dxCm) || !Number.isFinite(dyCm)) return;
      commitWhatIfEdits({ ...whatIfEditsRef.current, barOffsetXCm: dxCm, barOffsetYCm: dyCm });
    },
    [commitWhatIfEdits],
  );

  const handleWhatIfBarNodeDrag = useCallback(
    (nodeIndex: number, dxCm: number, dyCm: number) => {
      if (!Number.isFinite(dxCm) || !Number.isFinite(dyCm)) return;
      const cur = whatIfEditsRef.current;
      const existing = cur.barPathNodes ? [...cur.barPathNodes] : [];
      const phasePct = [0, 25, 50, 75, 100][nodeIndex] ?? Math.max(0, Math.min(100, nodeIndex * 25));
      const idx = existing.findIndex((n) => Math.abs(n.phasePct - phasePct) < 5);
      if (idx >= 0) existing[idx] = { ...existing[idx], dxCm, dyCm };
      else existing.push({ phasePct, dxCm, dyCm });
      commitWhatIfEdits({ ...cur, barPathNodes: existing });
    },
    [commitWhatIfEdits],
  );

  const whatIfRetarget = useMemo(() => {
    if (!whatIfResult || !isWhatIfEdited(whatIfEdits)) return null;
    try {
      return buildWhatIfRetarget(whatIfResult, rawFrames[safeIdx]?.worldLandmarks ?? null);
    } catch {
      return null;
    }
  }, [rawFrames, safeIdx, whatIfEdits, whatIfResult]);

  const whatIfSetProfile = useMemo(() => {
    if (!whatIfActive || !result || rawFrames.length === 0) return null;
    try {
      const inputs = rawFrames.map((r, i) => ({
        frameIndex: i,
        totalFrames: rawFrames.length,
        tMs: r.tMs,
        phasePct: result.frames[i]?.phasePct ?? 0,
        width: r.width > 0 ? r.width : 360,
        height: r.height > 0 ? r.height : 640,
        cmPerPx: result.calibration?.cmPerPx > 0 ? result.calibration.cmPerPx : 0.25,
        barPx: r.barPx ?? null,
        landmarks: r.landmarks ?? null,
      }));
      return computeWhatIfSetProfile(inputs, whatIfEdits, {
        scope: whatIfScope,
        anchorFrameIndex: whatIfAnchorFrame ?? safeIdx,
        anchorTMs: whatIfAnchorTms ?? rawFrames[safeIdx]?.tMs ?? 0,
        exerciseSlug: exercise.slug,
        sex: anthropometry.sex === 'FEMALE' ? 'FEMALE' : 'MALE',
        bodyMassKg: anthropometry.bodyWeightKg > 0 ? anthropometry.bodyWeightKg : 80,
        loadKg: analyzedLoadKg > 0 ? analyzedLoadKg : 0,
        plane: result.planeView,
      });
    } catch {
      return null;
    }
  }, [
    analyzedLoadKg,
    anthropometry.bodyWeightKg,
    anthropometry.sex,
    exercise.slug,
    rawFrames,
    result,
    safeIdx,
    whatIfActive,
    whatIfAnchorFrame,
    whatIfAnchorTms,
    whatIfEdits,
    whatIfScope,
  ]);

  const kineticChainLeaks = useMemo(() => {
    if (!result) return [];
    try {
      return detectKineticChainLeaks(result.frames, result.defects, exercise);
    } catch {
      return [];
    }
  }, [exercise, result]);

  const exportWhatIfJson = useCallback(async () => {
    if (!whatIfResult) return;
    const tMs = frame?.tMs ?? rawFrames[safeIdx]?.tMs ?? 0;
    const filename = `biomech-whatif-${exercise.slug}.json`;
    try {
      const json = buildWhatIfTargetCueJson({
        edits: whatIfEditsRef.current,
        scope: whatIfScope,
        anchorFrameIndex: whatIfAnchorFrame ?? safeIdx,
        anchorTMs: whatIfAnchorTms ?? tMs,
        exerciseSlug: exercise.slug,
        result: whatIfResult,
      });
      const ok = await shareBiomechFile(filename, json, 'application/json');
      setWhatIfCueStatus(
        ok
          ? L(`JSON ориентира сохранён: ${filename}`, `Target-cue JSON saved: ${filename}`)
          : L(
              `Не удалось сохранить ${filename} — проверьте доступ к файлам/Share.`,
              `Failed to save ${filename} — check file/Share access.`,
            ),
      );
    } catch {
      setWhatIfCueStatus(
        L(
          `Не удалось сохранить ${filename} — проверьте доступ к файлам/Share.`,
          `Failed to save ${filename} — check file/Share access.`,
        ),
      );
    }
  }, [L, exercise.slug, frame, rawFrames, safeIdx, whatIfAnchorFrame, whatIfAnchorTms, whatIfResult, whatIfScope]);

  const saveWhatIfCue = useCallback(() => {
    if (!whatIfResult) return;
    const tMs = frame?.tMs ?? rawFrames[safeIdx]?.tMs ?? 0;
    try {
      if (typeof localStorage === 'undefined') {
        setWhatIfCueStatus(
          L(
            'Не удалось сохранить ориентир: localStorage недоступен.',
            'Failed to save the target cue: localStorage is unavailable.',
          ),
        );
        return;
      }
      const ts = Date.now();
      const existing = readStoredWhatIfCues();
      const record: WhatIfCueRecord = {
        id: `cue-${ts}-${existing.length + 1}`,
        ts,
        exerciseSlug: exercise.slug,
        scope: whatIfScope,
        anchorFrameIndex: whatIfAnchorFrame ?? safeIdx,
        anchorTMs: whatIfAnchorTms ?? tMs,
        edits: clampVideoWhatIfEdits(whatIfEditsRef.current),
        summaryRu: whatIfResult.summaryRu,
      };
      const next = [record, ...existing].slice(0, 20);
      localStorage.setItem(WHATIF_CUES_STORAGE_KEY, JSON.stringify(next));
      setWhatIfCueStatus(L(`Ориентир сохранён (${next.length})`, `Target cue saved (${next.length})`));
    } catch {
      setWhatIfCueStatus(
        L(
          'Не удалось сохранить ориентир: localStorage недоступен.',
          'Failed to save the target cue: localStorage is unavailable.',
        ),
      );
    }
  }, [L, exercise.slug, frame, rawFrames, safeIdx, whatIfAnchorFrame, whatIfAnchorTms, whatIfResult, whatIfScope]);

  const topBundles = frame
    ? Object.entries(frame.activations)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
    : [];
  const attemptsPreview =
    result && result.vbt.estimated1RMKg > 0 ? planCompetitionAttempts(result.vbt.estimated1RMKg) : null;
  const simFrame = useMemo(() => {
    if (!frame) return null;
    try {
      return simulateExercise({
        exercise,
        anthropometry,
        phasePct: Math.max(0, Math.min(100, frame.phasePct)),
        loadKg,
        discipline,
      });
    } catch {
      return null;
    }
  }, [anthropometry, discipline, exercise, frame, loadKg]);

  const videoSimCurve = useMemo(() => {
    if (!result) return null;
    try {
      return simulateExerciseCurve({
        exercise,
        anthropometry,
        loadKg: analyzedLoadKg,
        discipline,
        equipment,
        pulleyOriginCm,
        stepPct: 5,
        cycleDurationSec: Math.max(2, Math.min(6, (result.durationMs || 4000) / 1000)),
      });
    } catch {
      return null;
    }
  }, [analyzedLoadKg, anthropometry, discipline, equipment, exercise, pulleyOriginCm, result]);

  const bbReport = useMemo<BbSessionReport | null>(() => {
    if (!result || activeVideoDiscipline !== 'BODYBUILDING') return null;
    try {
      return computeBbSessionReport({
        curve: videoSimCurve,
        cvResult: result,
        loadKg: analyzedLoadKg,
        bodyWeightKg: anthropometry.bodyWeightKg,
        lengthenedPartials,
      });
    } catch {
      return null;
    }
  }, [activeVideoDiscipline, analyzedLoadKg, anthropometry.bodyWeightKg, lengthenedPartials, result, videoSimCurve]);

  const plReport = useMemo<PlJudgeLightsReport | null>(() => {
    if (!result || activeVideoDiscipline !== 'POWERLIFTING') return null;
    try {
      return evaluatePlJudgeLights({
        exerciseSlug: exercise.slug,
        cvResult: result,
        curve: videoSimCurve,
        loadKg: analyzedLoadKg,
        bodyWeightKg: anthropometry.bodyWeightKg,
        mcvMps: result.vbt.meanConcentricVelocityMps,
      });
    } catch {
      return null;
    }
  }, [activeVideoDiscipline, analyzedLoadKg, anthropometry.bodyWeightKg, exercise.slug, result, videoSimCurve]);

  const wlReport = useMemo<WlAnalysis | null>(() => {
    if (!result || activeVideoDiscipline !== 'WEIGHTLIFTING') return null;
    try {
      const slug = exercise.slug.toLowerCase();
      const lift = slug.includes('jerk')
        ? 'split_jerk'
        : slug.includes('push_press')
          ? 'push_press'
          : slug.includes('clean')
            ? 'clean'
            : 'snatch';
      return analyzeWeightliftingFromCv(result, {
        lift,
        loadKg: analyzedLoadKg,
        bodyWeightKg: anthropometry.bodyWeightKg,
        heightCm: anthropometry.heightCm,
      });
    } catch {
      return null;
    }
  }, [
    activeVideoDiscipline,
    analyzedLoadKg,
    anthropometry.bodyWeightKg,
    anthropometry.heightCm,
    exercise.slug,
    result,
  ]);

  const stageBbOverlay = useMemo<StageBbOverlay | null>(() => {
    if (!bbReport) return null;
    return {
      smhIndex: bbReport.smh.smhIndex,
      stretchZonePhaseRange: bbReport.stretchZonePhaseRange,
      turnaroundMode: bbReport.turnaround.type,
      momentumPct: bbReport.momentumRatioPct,
      effectiveTutSec: bbReport.effectiveTutSec,
      sfr: bbReport.sfr,
      stimulatingReps: bbReport.stimulatingRepsCount,
      lengthenedPartials: bbReport.lengthenedPartials.enabled,
    };
  }, [bbReport]);

  const stagePlOverlay = useMemo<StagePlOverlay | null>(() => {
    if (!plReport) return null;
    const firstViol = plReport.violations[0] ?? null;
    return {
      lights: plReport.lights,
      verdict: plReport.verdict,
      violationRu: firstViol?.label ?? null,
      violationEn: firstViol?.labelEn ?? null,
      belowParallel: plReport.depthCm != null ? plReport.depthCm >= 0 : null,
      showParallelLine: plReport.lift === 'squat',
      stickingPointFrameIdx: plReport.stickingPoint?.detected ? plReport.stickingPoint.frameIndex : null,
      stickingPointVelocityMps: plReport.stickingPoint?.detected ? plReport.stickingPoint.minVelocityMps : null,
      stickingPointPhasePct: plReport.stickingPoint?.detected ? plReport.stickingPoint.phasePct : null,
    };
  }, [plReport]);

  const stageWlOverlay = useMemo<StageWlOverlay | null>(() => {
    if (!wlReport || !result?.frames.length) return null;
    const frames = result.frames;
    const idxAt = (ms: number) => {
      let best = 0;
      let diff = Infinity;
      for (let i = 0; i < frames.length; i += 1) {
        const d = Math.abs(frames[i].tMs - ms);
        if (d < diff) {
          diff = d;
          best = i;
        }
      }
      return best;
    };
    const stagePhaseMap: Record<string, 'first_pull' | 'transition' | 'second_pull' | 'turnover' | 'catch'> = {
      FIRST_PULL: 'first_pull',
      KNEE_PASS: 'transition',
      SECOND_PULL: 'second_pull',
      TURNOVER: 'turnover',
      FIXATION: 'catch',
    };
    return {
      phases: wlReport.phases.map((p) => ({
        name: stagePhaseMap[p.name] ?? 'first_pull',
        startFrameIdx: idxAt(p.startMs),
        endFrameIdx: idxAt(p.endMs),
      })),
      barLoopCm: wlReport.barLoopCm,
      barLoopFrameIdx: wlReport.barLoopFrameIdx ?? null,
      peakHeightPct: wlReport.peakHeightPctBodyHeight,
      catchDropCm: wlReport.catchDropCm,
      turnoverMs: wlReport.turnoverMs,
      powerW: wlReport.power.peakPowerW,
      powerWPerKg: wlReport.power.peakRelativePowerWkg,
      flags: wlReport.violations.map((v) => ({
        code: v.code,
        labelRu: v.label,
        labelEn: v.labelEn ?? v.label,
      })),
    };
  }, [result, wlReport]);

  const goldenRadarScores = useMemo<BiomechanicsRadarScores | null>(() => {
    const g = getGoldenReference();
    if (!g) return null;
    const found = loadSessions().find((s) => s.id === g.sessionId && s.exercise_id === exercise.id);
    if (!found) return null;
    try {
      const sub = JSON.parse(found.sub_scores_json) as Partial<BiomechanicsRadarScores>;
      if (
        typeof sub.trajectory === 'number' &&
        typeof sub.safety === 'number' &&
        typeof sub.rom === 'number' &&
        typeof sub.loadDistribution === 'number' &&
        typeof sub.tempo === 'number'
      ) {
        return {
          trajectory: sub.trajectory,
          safety: sub.safety,
          rom: sub.rom,
          loadDistribution: sub.loadDistribution,
          tempo: sub.tempo,
        };
      }
      return null;
    } catch {
      return null;
    }
  }, [exercise.id, result]);

  const videoAdvancedPhysics = useMemo(() => {
    if (!result || !frame) return null;
    const kneeFlex = Math.max(0, 180 - (frame.angles.KNEE ?? 170));
    const ankleMoment = Math.abs(frame.dynamics.joints.ANKLE?.momentNm ?? 0);
    const achilles = computeAchillesSplit(kneeFlex, ankleMoment);
    const shoulderAbd = Math.max(0, 180 - (frame.angles.SHOULDER ?? 170));
    const shrugCm = Math.max(0, frame.scapularElevationCm ?? 0);
    const scapula = computeScapulothoracicRhythm(shoulderAbd, shrugCm);
    const pelvicDrop = Math.abs(result.fullBodyMetrics?.meanAbs?.pelvicTiltDeg ?? 0);
    const hipFlex = Math.max(0, 180 - (frame.angles.HIP ?? 175));
    const hipIrot = Math.max(0, frame.kneeValgusDeg ?? 0);
    const pelvicHip = assessPelvicHipBiomechanics(pelvicDrop, hipFlex, hipIrot);
    const spine = computeFullSpineMoments({
      l4l5MomentNm: frame.dynamics.l4l5.momentNm,
      l4l5CompressionN: frame.dynamics.l4l5.compressionN,
      l4l5ShearN: frame.dynamics.l4l5.shearN,
      trunkLeanDeg: frame.trunkFromVerticalDeg ?? 25,
      cervicalFlexDeg: Math.abs(result.fullBodyMetrics?.meanAbs?.headTiltDeg ?? 0),
      bodyMassKg: anthropometry.bodyWeightKg,
      loadKg: analyzedLoadKg,
    });
    return { achilles, scapula, pelvicHip, spine };
  }, [analyzedLoadKg, anthropometry.bodyWeightKg, frame, result]);

  const isSynthetic = origin === 'demo';
  const worldFrameCount = useMemo(
    () => rawFrames.filter((f) => f.worldLandmarks && f.worldLandmarks.length >= 33).length,
    [rawFrames],
  );

  const validityStats = useMemo(() => {
    if (!result) return { valid: 0, low: 0, na: 0, total: 0 };
    let valid = 0;
    let low = 0;
    let na = 0;
    for (const v of Object.values(result.validity)) {
      if (v === 'VALID') valid += 1;
      else if (v === 'LOW_PRECISION') low += 1;
      else na += 1;
    }
    return { valid, low, na, total: valid + low + na };
  }, [result]);

  // Повторы: 4-фазная модель + тайминги + чек-лист профиля. Источник — ТЕКУЩИЙ result
  // (после ручной правки кадра applyManualCorrectionWithFrames пересчитывает repAnalysis заново);
  // для старых/мок-результатов без поля — честный пересчёт из result.vbt/frames/planeView.
  const repAnalysis = useMemo<RepSetAnalysis | null>(() => {
    if (!result) return null;
    if (result.repAnalysis) return result.repAnalysis;
    if (!result.vbt || !Array.isArray(result.frames)) return null;
    try {
      return analyzeReps({
        vbt: result.vbt,
        frames: result.frames,
        profileId: exercise.slug,
        exerciseSlug: exercise.slug,
        planeView: result.planeView,
        cameraAzimuthDeg: result.cameraAzimuthDeg,
      });
    } catch {
      return null;
    }
  }, [result, exercise.slug]);
  const repAtFrame = useMemo(() => {
    if (!repAnalysis || !frame) return null;
    return locateRepAtTime(repAnalysis, frame.tMs);
  }, [repAnalysis, frame]);

  // Дефекты, привязанные к ближайшему кадру (для HUD сцены и подсветки таймлайна).
  const defectsByFrame = useMemo(() => {
    if (!result) return [] as Array<Array<CvAnalysisResult['defects'][number]>>;
    const t0 = result.frames.length ? result.frames[0].tMs : 0;
    const buckets: Array<Array<CvAnalysisResult['defects'][number]>> = result.frames.map(() => []);
    for (const d of result.defects) {
      let idx = -1;
      let best = Infinity;
      if (d.timestampMs != null) {
        const target = t0 + d.timestampMs;
        result.frames.forEach((f, i) => {
          const diff = Math.abs(f.tMs - target);
          if (diff < best) {
            best = diff;
            idx = i;
          }
        });
      } else if (d.phasePct != null) {
        result.frames.forEach((f, i) => {
          const diff = Math.abs(f.phasePct - d.phasePct!);
          if (diff < best) {
            best = diff;
            idx = i;
          }
        });
      }
      if (idx >= 0) buckets[idx].push(d);
    }
    return buckets;
  }, [result]);
  const activeDefects = defectsByFrame[safeIdx] ?? [];

  // Маркеры таймлайна: дефекты, повторы (низ) и фазы повтора (эксцентрика/концентрика) из VBT.
  const timelineModel = useMemo(() => {
    if (!result || result.frames.length === 0) {
      return {
        durationMs: 1,
        defects: [] as Array<{ pct: number; code: string; severity: 'warning' | 'danger' }>,
        reps: [] as Array<{ pct: number; startPct: number; endPct: number }>,
      };
    }
    const t0 = result.frames[0].tMs;
    const lastT = result.frames[result.frames.length - 1].tMs;
    const durationMs = result.durationMs > 0 ? result.durationMs : Math.max(1, lastT - t0);
    const clampPct = (p: number) => Math.max(0, Math.min(100, Number.isFinite(p) ? p : 0));
    const defects = result.defects.map((d) => ({
      pct: clampPct(d.timestampMs != null ? (d.timestampMs / durationMs) * 100 : (d.phasePct ?? 0)),
      code: d.code,
      severity: d.severity,
    }));
    const reps = result.vbt.reps.map((r) => ({
      pct: clampPct(((r.bottomMs - t0) / durationMs) * 100),
      startPct: clampPct(((r.startMs - t0) / durationMs) * 100),
      endPct: clampPct(((r.endMs - t0) / durationMs) * 100),
    }));
    return { durationMs, defects, reps };
  }, [result]);

  const seekToFrame = useCallback(
    (idx: number) => {
      if (!result || result.frames.length === 0) return;
      const clamped = Math.max(0, Math.min(result.frames.length - 1, idx));
      setFrameIdx(clamped);
      const v = videoRef.current;
      const raw = rawFrames[clamped];
      if (v && raw && origin === 'file') {
        try {
          v.currentTime = raw.tMs / 1000;
        } catch {
          /* ignore */
        }
      }
    },
    [origin, rawFrames, result],
  );

  const jumpToDefect = useCallback(
    (d: CvAnalysisResult['defects'][number]) => {
      if (!result) return;
      const idx = d.phasePct != null ? result.frames.findIndex((f) => f.phasePct >= (d.phasePct as number)) : -1;
      setFrameIdx(idx >= 0 ? idx : 0);
      setStatusMsg(`${translateDefectMessage(d.message, locale)} → ${translateDefectCue(d.cue, locale)}`);
      const v = videoRef.current;
      if (v && d.timestampMs != null && result.frames.length > 0) {
        try {
          // d.timestampMs отсчитывается от первого кадра разбора (fr.tMs - t0 в cv-pipeline),
          // а currentTime <video> — абсолютный PTS ролика, поэтому прибавляем PTS первого кадра.
          const t0Ms = result.frames[0]?.tMs ?? 0;
          v.currentTime = (t0Ms + d.timestampMs) / 1000;
        } catch {
          /* ignore */
        }
      }
    },
    [locale, result],
  );

  const selectNextRep = useCallback(() => {
    if (!result) return;
    const idx = Math.min(result.vbt.reps.length - 1, Math.max(0, selectedRep + 1));
    setSelectedRep(idx);
    const rep = result.vbt.reps[idx];
    if (rep) {
      const fi = result.frames.findIndex((f) => f.tMs >= rep.bottomMs);
      if (fi >= 0) setFrameIdx(fi);
    }
  }, [result, selectedRep]);

  /** Выбор повтора в карточке «Повторы: чек-лист и тайминги» (синхронизирует кадр с нижней точкой повтора). */
  const selectRepAt = useCallback(
    (index: number) => {
      if (!result) return;
      const last = Math.max(0, result.vbt.reps.length - 1);
      const idx = Math.max(0, Math.min(last, index));
      setSelectedRep(idx);
      const rep = result.vbt.reps[idx];
      if (rep) {
        const fi = result.frames.findIndex((f) => f.tMs >= rep.bottomMs);
        if (fi >= 0) setFrameIdx(fi);
      }
    },
    [result],
  );

  const onTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = VIDEO_TABS.findIndex((t) => t.id === activeTab);
    if (currentIndex < 0) return;
    let next = currentIndex;
    if (e.key === 'ArrowRight') next = (currentIndex + 1) % VIDEO_TABS.length;
    else if (e.key === 'ArrowLeft') next = (currentIndex - 1 + VIDEO_TABS.length) % VIDEO_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = VIDEO_TABS.length - 1;
    else return;
    e.preventDefault();
    setActiveTab(VIDEO_TABS[next].id);
    const el = tabRefs.current[next];
    if (el) el.focus();
  };

  const panelProps = (id: InspectorTab) =>
    ({
      role: 'tabpanel' as const,
      id: `${baseId}-panel-${id}`,
      'aria-labelledby': `${baseId}-tab-${id}`,
      hidden: activeTab !== id,
      tabIndex: 0,
      className: 'bv-panel',
      'data-testid': `biomech-video-tabpanel-${id}`,
    }) as const;

  const cursorPct = frameCount > 1 ? (safeIdx / (frameCount - 1)) * 100 : 0;
  const lastLiveRep = liveReps.length ? liveReps[liveReps.length - 1] : null;
  // Описательные метрики полного тела: только при наличии результата анализа (иначе null → карточка скрыта).
  const fullBodySummary = result?.fullBodyMetrics ?? null;

  return (
    <section
      className="bv-studio"
      data-testid="biomech-video-panel"
      aria-label={L('Моё видео · Биомеханический видеоразбор (скрининг, не диагноз)')}
    >
      {/* ── Шапка: хлебные крошки, заголовок упражнения, чипы, тулбар ── */}
      <header className="bv-head">
        <div className="bv-head-main">
          <div className="bv-crumbs">
            <span className="bv-crumb-icon" aria-hidden="true">
              ▶
            </span>
            <span className="bv-crumb">{L('МОЁ ВИДЕО')}</span>
            <span className="bv-crumb-sep" aria-hidden="true">
              /
            </span>
            <span className="bv-crumb bv-crumb--alt">{L('БИОМЕХАНИЧЕСКИЙ РАЗБОР')}</span>
          </div>
          <h2 className="bv-title">{exerciseDisplayName(locale, exercise)}</h2>
          <div className="bv-chips" aria-label={L('Параметры CV-анализа')}>
            <span className="bv-chip bv-chip--cyan">On-device CV</span>
            <span className="bv-chip">MediaPipe Pose</span>
            <span className="bv-chip">{L('33 точки')}</span>
            <span className="bv-chip">PTS/VFR</span>
            <span className="bv-chip bv-chip--green">Offline</span>
            {worldFrameCount > 0 && (
              <span className="bv-chip bv-chip--amber">
                3D world_landmarks {worldFrameCount}/{rawFrames.length}
              </span>
            )}
          </div>
        </div>

        <div className="bv-toolbar" role="group" aria-label={L('Источник видео и демо-треки')}>
          <div className="bv-tool-row">
            <label className="bv-btn bv-file-btn">
              {L('📹 Выбрать MP4/MOV')}
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/*"
                data-testid="biomech-video-file"
                className="bv-file-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (videoUrl && videoUrl.startsWith('blob:')) URL.revokeObjectURL(videoUrl);
                  setVideoUrl(URL.createObjectURL(f));
                  setFileName(f.name);
                  setResult(null);
                  setOrigin('file');
                  setRawFrames([]);
                  setPlaying(false);
                  setStatusMsg(
                    L(
                      `Загружено: ${f.name}. Нажмите «Анализировать видео» (офлайн, на устройстве).`,
                      `Loaded: ${f.name}. Press “Analyze video” (offline, on-device).`,
                    ),
                  );
                  try {
                    // Сброс input.value: повторный выбор того же файла снова триггерит change.
                    e.target.value = '';
                  } catch {
                    /* сброс input.value не критичен */
                  }
                }}
              />
            </label>
            <button
              type="button"
              className="bv-btn bv-btn--amber"
              disabled={!videoUrl || busy}
              onClick={runFileAnalysis}
              data-testid="biomech-video-analyze"
            >
              {L('▶ Анализировать видео')}
            </button>
          </div>
          <div className="bv-tool-row">
            <span className="bv-tool-label">{L('Демо')}</span>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: эталонный присед')}
              onClick={() => runDemo('ideal')}
              data-testid="biomech-video-demo-ideal"
            >
              {L('Эталон')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: Butt Wink')}
              onClick={() => runDemo('butt_wink')}
              data-testid="biomech-video-demo-wink"
            >
              Butt Wink
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: фронтальный вальгус')}
              onClick={() => runDemo('frontal')}
              data-testid="biomech-video-demo-frontal"
            >
              {L('Вальгус')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: жим лёжа с паузой')}
              onClick={() => runDemo('bench_pause')}
              data-testid="biomech-video-demo-bench"
            >
              {L('Жим · пауза')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: становая тяга', 'Demo: deadlift')}
              onClick={() => runDemo('deadlift')}
              data-testid="biomech-video-demo-deadlift"
            >
              {L('Тяга', 'Deadlift')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: жим стоя (OHP)', 'Demo: standing OHP')}
              onClick={() => runDemo('ohp')}
              data-testid="biomech-video-demo-ohp"
            >
              OHP
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: тяга в наклоне', 'Demo: barbell row')}
              onClick={() => runDemo('row')}
              data-testid="biomech-video-demo-row"
            >
              {L('Тяга в накл.', 'Row')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: рывок (ТА)', 'Demo: snatch (WL)')}
              onClick={() => runDemo('snatch')}
              data-testid="biomech-video-demo-snatch"
            >
              {L('Рывок (ТА)', 'Snatch (WL)')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: сгибание на блоке (ББ · SMH)', 'Demo: cable curl (BB · SMH)')}
              onClick={() => runDemo('cable_curl')}
              data-testid="biomech-video-demo-cable-curl"
            >
              {L('Блок (ББ)', 'Cable (BB)')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Демо: 3 повтора с утомлением (Fatigue Drift)', 'Demo: 3-rep fatigue set (Fatigue Drift)')}
              onClick={() => runDemo('fatigue_set')}
              data-testid="biomech-video-demo-fatigue"
            >
              {L('3 повт. · утомл.', '3 reps · fatigue')}
            </button>
          </div>
          <div className="bv-tool-row" data-testid="biomech-video-ref-row">
            <span className="bv-tool-label">{L('Эталон MP4', 'Ref MP4')}</span>
            {matchingSrMedia && (
              <button
                type="button"
                className="bv-btn bv-btn--ghost"
                style={{ minHeight: 44 }}
                onClick={() =>
                  loadLocalMp4ForCv(matchingSrMedia.videoUrl, `${matchingSrMedia.slug}.mp4`, matchingSrMedia.slug)
                }
                data-testid="biomech-video-load-sr-current"
              >
                {L('⚡ Загрузить эталон в CV', '⚡ Load ref into CV')}
              </button>
            )}
            {sideRefMedia && (
              <button
                type="button"
                className={sideRefOpen ? 'bv-btn bv-btn--amber' : 'bv-btn bv-btn--ghost'}
                style={{ minHeight: 44 }}
                aria-pressed={sideRefOpen}
                onClick={() => setSideRefOpen((v) => !v)}
                data-testid="biomech-video-toggle-side-ref"
              >
                {sideRefOpen ? L('Скрыть эталон рядом', 'Hide ref video') : L('🎬 Эталон рядом', '🎬 Side ref MP4')}
              </button>
            )}
            <button
              type="button"
              className={refPickerOpen ? 'bv-btn bv-btn--amber' : 'bv-btn bv-btn--ghost'}
              style={{ minHeight: 44 }}
              aria-pressed={refPickerOpen}
              onClick={() => setRefPickerOpen((v) => !v)}
              data-testid="biomech-video-ref-picker-toggle"
            >
              {refPickerOpen
                ? L('Закрыть каталог MP4', 'Close MP4 catalog')
                : L('📚 Эталонные MP4 (108)', '📚 Reference MP4s (108)')}
            </button>
          </div>
          {refPickerOpen && (
            <div
              className="bv-card"
              data-testid="biomech-video-ref-picker"
              style={{ marginTop: 6, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <input
                  type="text"
                  value={refQuery}
                  onChange={(e) => setRefQuery(e.target.value)}
                  placeholder={L(
                    'Поиск среди 108 MP4 (squat, bench, row, curl)…',
                    'Search 108 MP4s (squat, bench, row, curl)…',
                  )}
                  aria-label={L('Поиск эталонного MP4', 'Search reference MP4')}
                  data-testid="biomech-video-ref-search"
                  style={{
                    flex: '1 1 220px',
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: 10,
                    border: '1px solid var(--bv-line, rgba(96, 165, 250, 0.25))',
                    background: 'rgba(5, 11, 22, 0.6)',
                    color: 'var(--bv-text, #e6f0ff)',
                    fontSize: 12,
                  }}
                />
                <span style={{ fontSize: 11, color: 'var(--bv-muted, #8fa6c5)' }}>
                  {SPORTSREFLECTOR_PROVENANCE.name} · {SPORTSREFLECTOR_PROVENANCE.license}
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                  gap: 6,
                  maxHeight: 260,
                  overflowY: 'auto',
                }}
              >
                {filteredSrMedia.map((m) => (
                  <button
                    key={m.slug}
                    type="button"
                    data-testid={`biomech-video-ref-pick-${m.slug}`}
                    onClick={() => {
                      loadLocalMp4ForCv(m.videoUrl, `${m.slug}.mp4`, m.slug);
                      setSideRefOpen(true);
                      setRefPickerOpen(false);
                    }}
                    style={{
                      minHeight: 44,
                      textAlign: 'left',
                      padding: '6px 8px',
                      borderRadius: 10,
                      border: '1px solid var(--bv-line, rgba(96, 165, 250, 0.2))',
                      background: 'rgba(11, 22, 40, 0.85)',
                      color: 'var(--bv-text, #e6f0ff)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                    }}
                  >
                    <img
                      src={m.posterUrl}
                      alt=""
                      loading="lazy"
                      style={{ width: 36, height: 48, objectFit: 'cover', borderRadius: 6, flex: '0 0 auto' }}
                    />
                    <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{m.exercise}</span>
                      <span style={{ fontSize: 10, color: 'var(--bv-muted, #8fa6c5)' }}>{m.equipment} · MP4</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {sideRefOpen && sideRefMedia && (
            <div
              className="bv-card"
              data-testid="biomech-video-ref-player"
              style={{ marginTop: 6, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <strong style={{ fontSize: 12 }}>
                  {L('Эталонное 3D-видео', 'Reference 3D video')}: {sideRefMedia.exercise}
                </strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 10.5, color: 'var(--bv-muted, #8fa6c5)' }}>
                    {SPORTSREFLECTOR_PROVENANCE.name} · {SPORTSREFLECTOR_PROVENANCE.license}
                  </span>
                  {onOpenAccessory3D && (
                    <button
                      type="button"
                      className="bv-btn bv-btn--ghost"
                      style={{ minHeight: 44 }}
                      onClick={() => onOpenAccessory3D(exercise.slug)}
                      data-testid="biomech-video-ref-open-3d"
                    >
                      {L('🧬 Открыть 3D-разбор', '🧬 Open 3D view')}
                    </button>
                  )}
                </div>
              </div>
              <video
                ref={sideRefVideoRef}
                src={sideRefMedia.videoUrl}
                poster={sideRefMedia.posterUrl}
                controls
                muted
                loop
                playsInline
                preload="metadata"
                aria-label={L(`Эталонное видео ${sideRefMedia.exercise}`, `Reference video ${sideRefMedia.exercise}`)}
                style={{ width: '100%', maxHeight: 280, borderRadius: 10, background: '#050b16', objectFit: 'contain' }}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                {([0.25, 0.5, 1] as const).map((rate) => {
                  const idSuffix = rate === 0.25 ? '025' : rate === 0.5 ? '050' : '100';
                  return (
                    <button
                      key={rate}
                      type="button"
                      className={sideRefRate === rate ? 'bv-btn bv-btn--amber' : 'bv-btn bv-btn--ghost'}
                      style={{ minHeight: 44 }}
                      aria-pressed={sideRefRate === rate}
                      onClick={() => setSideRefRate(rate)}
                      data-testid={`biomech-video-ref-speed-${idSuffix}`}
                    >
                      {rate}×
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={sideRefSync ? 'bv-btn bv-btn--amber' : 'bv-btn bv-btn--ghost'}
                  style={{ minHeight: 44 }}
                  aria-pressed={sideRefSync}
                  onClick={() => setSideRefSync((v) => !v)}
                  data-testid="biomech-video-ref-sync"
                >
                  {L('🔗 Синхр. с таймлайном', '🔗 Sync timeline')}
                </button>
              </div>
            </div>
          )}
          <div className="bv-tool-row">
            <label className="bv-inline-field">
              <span className="bv-field-label">{L('Вес, кг')}</span>
              <input
                type="number"
                className="bv-number"
                value={loadKg}
                min={0}
                max={500}
                onChange={(e) => setLoadKg(Math.max(0, Number(e.target.value) || 0))}
                aria-label={L('Рабочий вес кг')}
              />
            </label>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              aria-label={L('Сменить упражнение')}
              onClick={() =>
                onExerciseChange(
                  visibleExercises[
                    (visibleExercises.findIndex((e) => e.slug === exercise.slug) + 1) % visibleExercises.length
                  ]?.slug ?? exercise.slug,
                )
              }
            >
              {L('⟳ Следующее упражнение')}
            </button>
          </div>
        </div>
      </header>

      <div className="bv-statusbar">
        <div className="bv-status" data-testid="biomech-video-status" role="status" aria-live="polite">
          {statusMsg || L('Готово к разбору: выберите MP4/MOV или запустите демо-трек (on-device, офлайн).')}
        </div>
      </div>

      {/* ── Единый 8-спортивный профиль + мост с диагностическими хабами (экс-VideoLabHub) ── */}
      <div
        data-testid="biomech-sport-bridge"
        style={{ ...HUB_CARD, display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}
      >
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--bv-text, #e6f0ff)' }}>
            {L('🎯 Вид спорта · мост с хабами (8 направлений)', '🎯 Sport profile · hub bridge (8 sports)')}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {returnTarget && (
              <button
                type="button"
                data-testid="video-lab-return"
                onClick={() => dispatchTrainingOpenTab({ tab: returnTarget.tab })}
                style={HUB_PILL_ACTIVE}
              >
                ← {L('Вернуться в', 'Back to')} {returnTarget.label}
              </button>
            )}
            <button
              type="button"
              data-testid="biomech-pro-stage-toggle"
              aria-pressed={proStageOpen}
              onClick={() => setProStageOpen((v) => !v)}
              style={proStageOpen ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
            >
              {proStageOpen
                ? L('← Вернуться в CV + What-If + 3D', '← Back to CV + What-If + 3D')
                : L('📐 PRO 8-спорт · ZNCC-трек блина', '📐 PRO 8-sport · ZNCC plate track')}
            </button>
          </div>
        </div>

        <div data-testid="video-lab-sports" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
          {HUB_SPORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              data-video-lab-sport={s.id}
              aria-pressed={sport === s.id}
              onClick={() => {
                setSport(s.id);
                if (s.id === 'bb') setVideoDisciplineOverride('BODYBUILDING');
                else if (s.id === 'pl' || s.id === 'vbt') setVideoDisciplineOverride('POWERLIFTING');
                else if (s.id === 'wl') setVideoDisciplineOverride('WEIGHTLIFTING');
                else setVideoDisciplineOverride(null);
                let nextLift = selectedLift;
                if (s.id === 'wl' && !HUB_WL_LIFTS.some((x) => x.id === selectedLift)) {
                  nextLift = 'snatch';
                  setSelectedLift('snatch');
                }
                if (
                  (s.id === 'pl' || s.id === 'vbt' || s.id === 'ortho') &&
                  !HUB_PL_LIFTS.some((x) => x.id === selectedLift)
                ) {
                  nextLift = 'squat';
                  setSelectedLift('squat');
                }
                syncExerciseForHub(s.id, nextLift, smExercise);
                setHubStatusMsg('');
              }}
              style={sport === s.id ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
            >
              {s.icon} {locale === 'en' ? s.en : s.ru}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
          {(sport === 'pl' || sport === 'ortho') &&
            HUB_PL_LIFTS.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={selectedLift === l.id}
                onClick={() => {
                  setSelectedLift(l.id);
                  syncExerciseForHub(sport, l.id, smExercise);
                }}
                style={selectedLift === l.id ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {locale === 'en' ? l.en : l.ru}
              </button>
            ))}
          {sport === 'vbt' &&
            HUB_VBT_LIFTS.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={selectedLift === l.id}
                onClick={() => {
                  setSelectedLift(l.id);
                  syncExerciseForHub(sport, l.id, smExercise);
                }}
                style={selectedLift === l.id ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {locale === 'en' ? l.en : l.ru}
              </button>
            ))}
          {sport === 'wl' &&
            HUB_WL_LIFTS.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={selectedLift === l.id}
                onClick={() => {
                  setSelectedLift(l.id);
                  syncExerciseForHub(sport, l.id, smExercise);
                }}
                style={selectedLift === l.id ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {locale === 'en' ? l.en : l.ru}
              </button>
            ))}
          {sport === 'bb' && (
            <>
              <button
                type="button"
                aria-pressed={bbView === 'front'}
                onClick={() => setBbView('front')}
                style={bbView === 'front' ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {L('Спереди (вальгус / таз)', 'Front (valgus / hip shift)')}
              </button>
              <button
                type="button"
                aria-pressed={bbView === 'side'}
                onClick={() => setBbView('side')}
                style={bbView === 'side' ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {L('Сбоку (глубина / корпус / пятки)', 'Side (depth / torso / heels)')}
              </button>
            </>
          )}
          {sport === 'sm' &&
            HUB_SM_EXERCISES.map((ex) => (
              <button
                key={ex.id}
                type="button"
                aria-pressed={smExercise === ex.id}
                onClick={() => {
                  setSmExercise(ex.id);
                  syncExerciseForHub(sport, selectedLift, ex.id);
                }}
                style={smExercise === ex.id ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {locale === 'en' ? ex.en : ex.ru}
              </button>
            ))}
          {sport === 'arm' &&
            HUB_ARM_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={armMode === m.id}
                onClick={() => setArmMode(m.id)}
                style={armMode === m.id ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {locale === 'en' ? m.en : m.ru}
              </button>
            ))}
          {sport === 'armlift' &&
            HUB_ARMLIFT_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={armliftMode === m.id}
                onClick={() => setArmliftMode(m.id)}
                style={armliftMode === m.id ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {locale === 'en' ? m.en : m.ru}
              </button>
            ))}
        </div>

        <details>
          <summary
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--bv-cyan, #38bdf8)',
              cursor: 'pointer',
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            🎯 {L('Как снимать', 'Camera guide')} (
            {(() => {
              const s = HUB_SPORTS.find((x) => x.id === sport);
              return s ? (locale === 'en' ? s.en : s.ru) : sport;
            })()}
            )
          </summary>
          <div style={{ fontSize: 11.5, color: 'var(--bv-muted, #8fa6c5)', lineHeight: 1.45, marginTop: 4 }}>
            {locale === 'en' ? HUB_CAMERA_GUIDE[sport].en : HUB_CAMERA_GUIDE[sport].ru}
          </div>
        </details>

        {proStageOpen && (
          <div data-testid="biomech-pro-stage-wrap">
            <VideoAnalysisStage
              lift={hubStageLift}
              title={hubStageTitle}
              subtitle={locale === 'en' ? HUB_CAMERA_GUIDE[sport].en : HUB_CAMERA_GUIDE[sport].ru}
              captureLabel={L('Снять / открыть видео PRO', 'Capture / open PRO video')}
              onAnalyzed={handleProAnalyzed}
              testId="video-lab-stage"
            />
          </div>
        )}

        {hubStatusMsg && (
          <div role="status" style={{ fontSize: 11.5, color: 'var(--bv-green, #34d399)', fontWeight: 700 }}>
            {hubStatusMsg}
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {result && (
            <button
              type="button"
              data-testid="biomech-hub-publish-cv"
              onClick={handlePublishCvToHub}
              style={HUB_PILL_ACTIVE}
            >
              → {L('Отправить CV-разбор в хаб', 'Publish CV analysis to hub')}
            </button>
          )}
          <button type="button" data-testid="biomech-pl-commands" onClick={handlePlCommands} style={HUB_PILL_BASE}>
            📣 {L('Команды ПЛ (Start/Press/Rack)', 'PL commands (Start/Press/Rack)')}
          </button>
          {sport === 'bb' && lastBbSummary && (
            <>
              <div style={{ fontSize: 11.5, color: 'var(--bv-muted, #8fa6c5)', width: '100%' }}>
                {L('OHS-скрининг', 'OHS screening')} ({bbView === 'front' ? L('спереди', 'front') : L('сбоку', 'side')}
                ): {bbPoseLines(lastBbSummary).join(' · ')}
              </div>
              {bbPoseHasPatch(lastBbSummary) && (
                <button
                  type="button"
                  onClick={() => {
                    const patch = bbPoseScreeningPatch(lastBbSummary);
                    applyVideoToBbHub(bbView, lastBbSummary, patch as unknown as Record<string, unknown>);
                    setHubStatusMsg(
                      L('✅ OHS-метрики отправлены в ББ-скрининг.', '✅ OHS metrics sent to BB screening.'),
                    );
                  }}
                  style={HUB_PILL_ACTIVE}
                >
                  → {L('Отправить в ББ-скрининг', 'Send to BB screening')}
                </button>
              )}
            </>
          )}
          {sport === 'sm' && (lastSmRows.length > 0 || lastSmSway != null) && (
            <button
              type="button"
              onClick={() => {
                applyVideoToStrongmanHub(lastSmRows, lastSmSway);
                setHubStatusMsg(
                  L('✅ Углы и качание отправлены в Стронг-хаб.', '✅ Angles and sway sent to Strongman hub.'),
                );
              }}
              style={HUB_PILL_ACTIVE}
            >
              → {L('Отправить в Стронг-хаб', 'Send to Strongman hub')} ({lastSmRows.length}
              {lastSmSway != null ? ` · ${lastSmSway} ${L('см', 'cm')}` : ''})
            </button>
          )}
          {sport === 'arm' && lastArmSummary && (
            <button
              type="button"
              onClick={() => {
                applyVideoToArmHub(lastArmSummary);
                setHubStatusMsg(L('✅ Углы отправлены в Арм-хаб.', '✅ Angles sent to Arm hub.'));
              }}
              style={HUB_PILL_ACTIVE}
            >
              → {L('Отправить в Арм-хаб', 'Send to Arm hub')} (L {lastArmSummary.left.elbow.min ?? '—'}–
              {lastArmSummary.left.elbow.max ?? '—'}° · R {lastArmSummary.right.elbow.min ?? '—'}–
              {lastArmSummary.right.elbow.max ?? '—'}°)
            </button>
          )}
          {sport === 'armlift' && lastArmlift && (
            <button
              type="button"
              onClick={() => {
                applyVideoToArmliftingHub({
                  videoWristDeg: lastArmlift.wristDeg != null ? String(lastArmlift.wristDeg) : undefined,
                  videoParallelBad: lastArmlift.notParallel,
                });
                setHubStatusMsg(L('✅ Метрики отправлены в Армлифтинг-хаб.', '✅ Metrics sent to Armlifting hub.'));
              }}
              style={HUB_PILL_ACTIVE}
            >
              → {L('Отправить в Армлифтинг-хаб', 'Send to Armlifting hub')} ({lastArmlift.wristDeg ?? '—'}°)
            </button>
          )}
          <button
            type="button"
            onClick={() => dispatchTrainingOpenTab({ tab: HUB_DEFAULT_RETURN[sport].tab })}
            style={HUB_PILL_BASE}
          >
            → {L('Открыть', 'Open')} {locale === 'en' ? HUB_DEFAULT_RETURN[sport].en : HUB_DEFAULT_RETURN[sport].ru}
          </button>
        </div>

        {plPlan && plPlan.commands.length > 0 && (
          <div
            data-testid="biomech-pl-commands-plan"
            style={{ fontSize: 11.5, color: 'var(--bv-amber, #f5b942)', fontWeight: 700 }}
          >
            {L('Команды ПЛ', 'PL commands')} ({plPlan.lift} · {plPlan.phase}):{' '}
            {plPlan.commands.map((c) => `${c.command} @ ${c.atMs} ms`).join(' → ')}
          </div>
        )}
      </div>

      {/* ── Рабочая сетка: сцена + инспектор ── */}
      <div className="bv-workspace">
        <BiomechanicsVideoStage
          videoUrl={videoUrl}
          fileName={fileName}
          videoRef={videoRef}
          result={result}
          rawFrames={rawFrames}
          frameIdx={safeIdx}
          frame={frame}
          activeDefects={activeDefects}
          validity={validityStats}
          synthetic={isSynthetic}
          busy={busy}
          progress={progress}
          nudgeX={nudgeX}
          nudgeY={nudgeY}
          onRunDemo={runDemo}
          exerciseName={exerciseDisplayName(locale, exercise)}
          onFloorLineChange={setFloorLineY}
          onBarLockPoint={handleBarLockPoint}
          onCalibrateScale={handleCalibrateScale}
          barLockPx={barLockPx}
          cameraTiltDeg={liveCameraTiltDeg}
          kineticChainLeaks={kineticChainLeaks}
          bbOverlay={stageBbOverlay}
          plOverlay={stagePlOverlay}
          wlOverlay={stageWlOverlay}
          whatIf={
            result && rawFrames.length > 0
              ? {
                  active: whatIfActive,
                  editedPose: whatIfResult?.editedPose ?? null,
                  ghostPose: whatIfResult?.factPose ?? null,
                  edits: whatIfEdits,
                  onJointDrag: handleWhatIfJointDrag,
                  onJointPointerDrag: handleWhatIfJointPointerDrag,
                  onBarOffsetDrag: handleWhatIfBarOffsetDrag,
                  onBarNodeDrag: handleWhatIfBarNodeDrag,
                  live3dSynced: !!whatIfRetarget?.editedRetarget,
                }
              : undefined
          }
          repPhase={repAtFrame?.phase ?? null}
          repScore={repAtFrame ? repAtFrame.rep.score : null}
          repIndex={repAtFrame ? repAtFrame.rep.repIndex + 1 : null}
          repCount={repAnalysis ? repAnalysis.reps.length : null}
          repStatus={repAtFrame ? repAtFrame.rep.status : null}
          repChecks={repAtFrame ? repAtFrame.rep.checks : null}
          repCue={repAtFrame ? { ru: repAtFrame.rep.cueRu, en: repAtFrame.rep.cueEn } : null}
          speedMps={frame && Number.isFinite(frame.barVyMps) ? Math.abs(frame.barVyMps) : null}
        />

        <aside className="bv-inspector" aria-label={L('Инспектор видеоразбора')}>
          <div className="bv-insp-head">
            <div>
              <div className="bv-kicker">{L('Инспектор разбора')}</div>
              <div className="bv-insp-title">
                {result && frame
                  ? L(
                      `${result.planeView} · дефектов: ${result.defects.length} · повторов: ${result.vbt.reps.length}`,
                      `${result.planeView} · defects: ${result.defects.length} · reps: ${result.vbt.reps.length}`,
                    )
                  : L('Ожидание анализа')}
              </div>
            </div>
            {result && (
              <div className={`bv-insp-score ${scoreClass(result.score.total)}`} data-testid="biomech-video-insp-score">
                <span>{Math.round(result.score.total)}</span>
                <em>{result.score.grade}</em>
              </div>
            )}
          </div>

          <div className="bv-tabs" role="tablist" aria-label={L('Разделы видеоразбора')} onKeyDown={onTabKeyDown}>
            {tabs.map((t, i) => {
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`${baseId}-tab-${t.id}`}
                  aria-selected={isActive}
                  aria-controls={`${baseId}-panel-${t.id}`}
                  tabIndex={isActive ? 0 : -1}
                  data-testid={`biomech-video-tab-${t.id}`}
                  className={isActive ? 'bv-tab bv-tab--active' : 'bv-tab'}
                  onClick={() => setActiveTab(t.id)}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="bv-panels">
            {/* ── Оценка ── */}
            <div {...panelProps('score')}>
              {result && frame ? (
                <div data-testid="biomech-video-result" className="bv-panel-inner">
                  <div className="bv-verdict-head">
                    <div className="bv-verdict-main">
                      <div className="bv-kicker">{L('Вердикт тренера')}</div>
                      <div className="bv-verdict-line bv-verdict-line--plus">
                        ✓ {translateCoachVerdict(result.verdict, locale).plus}
                      </div>
                      <div className="bv-verdict-line bv-verdict-line--loss">
                        ! {translateCoachVerdict(result.verdict, locale).loss}
                      </div>
                      <div className="bv-verdict-line bv-verdict-line--cue">
                        → {translateCoachVerdict(result.verdict, locale).cue}
                      </div>
                    </div>
                    <div className="bv-score-xl" data-testid="biomech-video-score">
                      <div className={`bv-score-xl-num ${scoreClass(result.score.total)}`}>
                        {Math.round(result.score.total)}
                      </div>
                      <div className="bv-score-xl-sub">
                        {L('оценка', 'score')} · {result.score.grade}
                      </div>
                    </div>
                  </div>

                  <div className="bv-components">
                    {Object.entries(result.score.components).map(([k, v]) => (
                      <ScoreBar key={k} label={COMP_LABEL[k] ? L(COMP_LABEL[k]) : k} value={v} />
                    ))}
                  </div>

                  <BiomechanicsRadarChart
                    scores={result.score.components}
                    compareScores={goldenRadarScores}
                    primaryLabel={L('Текущий подход', 'Current set')}
                    compareLabel={L('Золотой эталон', 'Golden Reference')}
                    compact
                  />

                  <div className="bv-meta-grid">
                    <div className="bv-meta">
                      <span>{L('Ракурс')}</span>
                      <b>
                        {result.planeView} · {L('азимут')} {result.cameraAzimuthDeg}°
                      </b>
                    </div>
                    <div className="bv-meta">
                      <span>{L('Калибровка')}</span>
                      <b>{videoCalibrationNoteEn(locale, result.calibration.note)}</b>
                    </div>
                    <div className="bv-meta">
                      <span>PTS/VFR</span>
                      <b>
                        {result.meanFps} fps · median dt {result.medianFrameDtMs} {L('мс')}
                      </b>
                    </div>
                    <div className="bv-meta">
                      <span>{L('Окклюзия')}</span>
                      <b>
                        {result.occlusion.occludedFrames}/{result.occlusion.totalFrames} {L('кадров')}
                      </b>
                    </div>
                    <div className="bv-meta">
                      <span>Subject Lock</span>
                      <b>
                        {result.subjectLock.mode === 'roi'
                          ? result.subjectLock.locked
                            ? L('активен')
                            : L('потерян')
                          : L('один атлет')}
                      </b>
                    </div>
                    <div className="bv-meta">
                      <span>L/R · CoP</span>
                      <b>
                        {L('асимметрия')} {result.bilateral.maxAsymmetryPct}% · {L('«носок»')}{' '}
                        {result.cop.toeDiveWarning ? L('риск') : L('норма')}
                      </b>
                    </div>
                  </div>

                  {fullBodySummary && <FullBodyMetricsCard summary={fullBodySummary} />}

                  {result.trackQuality && (
                    <div className="bv-card" data-testid="biomech-track-quality">
                      <div className="bv-card-title">{L('Качество трекинга', 'Tracking quality')}</div>
                      <div className="bv-metrics-grid">
                        <Metric
                          label={L('Обнаружение', 'Detection')}
                          value={`${Math.round(result.trackQuality.detectionRate * 100)}%`}
                        />
                        <Metric label={L('Окклюзия', 'Occluded')} value={`${result.trackQuality.occludedPct}%`} />
                        <Metric
                          label={L('Ср. уверенность', 'Mean confidence')}
                          value={result.trackQuality.meanConfidence.toFixed(2)}
                        />
                        <Metric label={L('Разрывы', 'Gaps')} value={String(result.trackQuality.gapCount)} />
                        <Metric
                          label={L('Разброс калибровки', 'Calibration spread')}
                          value={result.trackQuality.spreadPct == null ? '—' : `${result.trackQuality.spreadPct}%`}
                        />
                      </div>
                      {result.trackQuality.detectionRate < 0.7 && (
                        <div className="bv-warn bv-mt" data-testid="biomech-track-quality-low">
                          ⚠{' '}
                          {L(
                            'Качество трекинга низкое (< 70 %) — метрики могут быть ненадёжны',
                            'Low tracking quality (< 70%) — metrics may be unreliable',
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {result.warnings.length > 0 && (
                    <div className="bv-warn-list">
                      {result.warnings.map((w, i) => (
                        <div key={i} className="bv-warn">
                          ⚠ {translateCvWarning(locale, w)}
                        </div>
                      ))}
                    </div>
                  )}

                  {result.safeZone && (
                    <div
                      data-testid="biomech-video-safezone"
                      className={`bv-safezone ${result.safeZone.passed ? 'bv-safezone--ok' : 'bv-safezone--warn'}`}
                    >
                      <div>{translateSafeZone(result.safeZone, locale).message}</div>
                      {translateSafeZone(result.safeZone, locale)
                        .flags.slice(0, 3)
                        .map((fl, i) => (
                          <div key={`sf${i}`}>⚠ {fl.message}</div>
                        ))}
                      {translateSafeZone(result.safeZone, locale)
                        .advice.slice(0, 2)
                        .map((a, i) => (
                          <div key={`sa${i}`}>→ {a}</div>
                        ))}
                    </div>
                  )}

                  <div className="bv-brief">
                    <div className="bv-brief-title">{L('VBT кратко')}</div>
                    <div className="bv-brief-grid">
                      <Metric label="MCV" value={`${result.vbt.meanConcentricVelocityMps} ${L('м/с')}`} />
                      <Metric label="Velocity Loss" value={`${result.vbt.velocityLossPct}%`} />
                      <Metric label="RIR" value={String(result.vbt.rirEstimate)} />
                      <Metric label={L('1ПМ дня')} value={`${result.vbt.estimated1RMKg} ${L('кг')}`} />
                    </div>
                  </div>

                  {kineticChainLeaks.length > 0 && (
                    <div className="bv-card" data-testid="biomech-kinetic-leaks">
                      <div className="bv-card-title">
                        {L('Утечки кинетической цепи', 'Kinetic chain leaks')} ({kineticChainLeaks.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                        {kineticChainLeaks.map((lk) => (
                          <div
                            key={lk.id}
                            style={{
                              fontSize: 11.5,
                              padding: '6px 8px',
                              borderRadius: 8,
                              borderWidth: 1,
                              borderStyle: 'solid',
                              borderColor: lk.severity === 'danger' ? 'rgba(248,113,113,0.45)' : 'rgba(245,185,66,0.4)',
                              background: lk.severity === 'danger' ? 'rgba(248,113,113,0.1)' : 'rgba(245,185,66,0.08)',
                            }}
                          >
                            <div style={{ fontWeight: 800 }}>
                              {locale === 'en' ? lk.titleEn : lk.titleRu} ({lk.direction})
                            </div>
                            <div style={{ color: 'var(--bv-muted, #8fa6c5)' }}>
                              {locale === 'en' ? lk.chainEn : lk.chainRu}
                            </div>
                            <div>→ {locale === 'en' ? lk.cueEn : lk.cueRu}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {bbReport && (
                    <BbProDashboard
                      report={bbReport}
                      lengthenedPartials={lengthenedPartials}
                      onToggleLengthened={() => setLengthenedPartials((v) => !v)}
                    />
                  )}
                  {plReport && (
                    <PlProDashboard
                      report={plReport}
                      onOpenAccessory={(slug) => {
                        onExerciseChange(slug);
                        onOpenAccessory3D?.(slug);
                      }}
                      onSpeakCommands={handlePlCommands}
                    />
                  )}
                  {wlReport && <WlProDashboard report={wlReport} />}

                  {repAnalysis && (
                    <RepAnalysisCard
                      analysis={repAnalysis}
                      selectedRep={selectedRep}
                      onSelectRep={selectRepAt}
                      exerciseId={exercise.id}
                      frames={result.frames}
                      vbtReps={result.vbt.reps}
                    />
                  )}
                </div>
              ) : (
                <div className="bv-empty">
                  {L(
                    'Результат появится после анализа: выберите MP4/MOV и нажмите «Анализировать видео» или запустите демо-трек в шапке / на сцене.',
                    'The result will appear after analysis: choose an MP4/MOV and press “Analyze video”, or run a demo track in the header / on the stage.',
                  )}
                </div>
              )}
            </div>

            {/* ── Дефекты ── */}
            <div {...panelProps('defects')}>
              {result ? (
                result.defects.length === 0 ? (
                  <div className="bv-empty" data-testid="biomech-video-defects-empty">
                    {L(
                      'Явных дефектов не найдено — по текущим скрининговым эвристикам срабатываний нет.',
                      'No explicit defects found — current screening heuristics produced no triggers.',
                    )}
                  </div>
                ) : (
                  <div className="bv-defect-list">
                    {result.defects.map((d, i) => (
                      <button
                        key={`${d.code}-${i}`}
                        type="button"
                        data-testid={`biomech-defect-${d.code}`}
                        className={`bv-defect ${d.severity === 'danger' ? 'bv-defect--danger' : 'bv-defect--warning'}`}
                        onClick={() => jumpToDefect(d)}
                      >
                        <span className="bv-defect-top">
                          <span className="bv-defect-code">{d.code}</span>
                          <span className="bv-defect-sev">{d.severity === 'danger' ? 'danger' : 'warning'}</span>
                        </span>
                        <span className="bv-defect-msg">{translateDefectMessage(d.message, locale)}</span>
                        <span className="bv-defect-cue">→ {translateDefectCue(d.cue, locale)}</span>
                        <span className="bv-defect-meta">
                          {d.phasePct != null
                            ? L(`фаза ${Math.round(d.phasePct)}%`, `phase ${Math.round(d.phasePct)}%`)
                            : L('фаза —', 'phase —')}
                          {d.timestampMs != null
                            ? ` · +${Math.round(d.timestampMs)} ${L('мс от начала разбора', 'ms from analysis start')}`
                            : ''}
                          {d.segment ? ` · ${L('слой', 'layer')} ${d.segment}` : ''} · {L('значение', 'value')}{' '}
                          {d.value} {L('при пороге', 'at threshold')} {d.threshold}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <div className="bv-empty">
                  {L(
                    'Дефекты появятся после анализа видео или демо-трека.',
                    'Defects will appear after video or demo-track analysis.',
                  )}
                </div>
              )}
              {active ? (
                <BiomechanicsSportsReflectorAdvisory
                  exerciseSlug={exercise.slug}
                  className="bv-mt"
                  onAnalyzeReference={(p) => loadLocalMp4ForCv(p.url, p.fileName)}
                />
              ) : null}
            </div>

            {/* ── Метрики ── */}
            <div {...panelProps('metrics')}>
              {result && frame ? (
                <div className="bv-panel-inner">
                  <div className="bv-card">
                    <div className="bv-card-title">{L('VBT и темп')}</div>
                    <div className="bv-metrics-grid">
                      <Metric label="MCV" value={`${result.vbt.meanConcentricVelocityMps} ${L('м/с')}`} />
                      <Metric label="PCV" value={`${result.vbt.peakConcentricVelocityMps} ${L('м/с')}`} />
                      <Metric label="Velocity Loss" value={`${result.vbt.velocityLossPct}%`} />
                      <Metric label="RIR" value={String(result.vbt.rirEstimate)} />
                      <Metric label={L('1ПМ дня')} value={`${result.vbt.estimated1RMKg} ${L('кг')}`} />
                      <Metric label={L('Повторы')} value={String(result.vbt.reps.length)} />
                      <Metric label={L('Темп')} value={result.vbt.tempoLabel} />
                      <Metric label={L('Дрейф макс')} value={`${result.vbt.barDriftMaxCm} ${L('см')}`} />
                      <Metric label={L('Мощность пик')} value={`${result.vbt.peakPowerW} ${L('Вт')}`} />
                    </div>
                    {attemptsPreview && (
                      <div className="bv-note" data-testid="biomech-attempts-preview">
                        {L('План соревновательных попыток', 'Competition attempt plan')} ({L('1ПМ дня')} ≈{' '}
                        {attemptsPreview.oneRmDayKg} {L('кг')}, 90/96/101%):{' '}
                        <b>
                          {attemptsPreview.attemptsKg.join(' / ')} {L('кг')}
                        </b>{' '}
                        · {L('профиль', 'profile')}{' '}
                        {discipline === 'POWERLIFTING' ? L('ПЛ') : discipline === 'WEIGHTLIFTING' ? L('ТА') : L('ББ')}
                      </div>
                    )}
                    <button
                      type="button"
                      className="bv-btn bv-btn--ghost bv-mt"
                      onClick={selectNextRep}
                      data-testid="biomech-next-rep"
                    >
                      {L('Следующий повтор')} ({selectedRep + 1}/{result.vbt.reps.length || 1})
                    </button>
                  </div>

                  <div className="bv-card">
                    <div className="bv-card-title">
                      {L('Кадр')} {safeIdx + 1}/{result.frames.length} · PTS {frame.tMs} {L('мс')}
                    </div>
                    <div className="bv-metrics-grid">
                      <Metric label={L('Колено')} value={degText(frame.angles.KNEE)} />
                      <Metric label={L('ТБС')} value={degText(frame.angles.HIP)} />
                      <Metric label={L('Голеностоп')} value={degText(frame.angles.ANKLE)} />
                      <Metric label={L('L4–L5 момент')} value={`${fmtNum(frame.dynamics.l4l5.momentNm)} ${L('Н·м')}`} />
                      <Metric label={L('L4–L5 сдвиг')} value={`${fmtNum(frame.dynamics.l4l5.shearN)} ${L('Н')}`} />
                      <Metric label="PFJ" value={`${fmtNum(frame.dynamics.knee.pfjN)} ${L('Н')}`} />
                      <Metric
                        label={L('Гриф')}
                        value={`${frame.barXCm.toFixed(1)} / ${frame.barYCm.toFixed(1)} ${L('см')}`}
                      />
                      <Metric label={L('Скорость')} value={`${frame.barVyMps.toFixed(2)} ${L('м/с')}`} />
                      <Metric
                        label={L('Вальгус / пятка')}
                        value={`${frame.kneeValgusDeg}° / ${frame.heelLiftCm} ${L('см')}`}
                      />
                    </div>
                    <div className="bv-sub">{L('Активация пучков (кадр):')}</div>
                    <div className="bv-act-list">
                      {topBundles.map(([id, a]) => {
                        const def = getBundleDef(id);
                        const bundleName = locale === 'en' ? def?.nameLatin || def?.nameRu || id : (def?.nameRu ?? id);
                        return (
                          <div key={id} className="bv-act-row">
                            <span className="bv-act-name">{bundleName}</span>
                            <div className="bv-bar">
                              <span
                                className="bv-bar-fill"
                                style={{ width: `${Math.round(a * 100)}%`, background: activationColor(a) }}
                              />
                            </div>
                            <span className="bv-act-pct">{Math.round(a * 100)}%</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bv-card">
                    <div className="bv-card-title">{L('CoP, асимметрия и распределение нагрузки')}</div>
                    <div className="bv-kv">
                      <div>
                        <dt>{L('CoP вдоль стопы')}</dt>
                        <dd>
                          {result.cop.alongFootPct.toFixed(0)}% · {L('пятка')} {result.cop.heelLoadPct.toFixed(0)}% /{' '}
                          {L('носок')} {result.cop.toeLoadPct.toFixed(0)}%
                        </dd>
                      </div>
                      <div>
                        <dt>{L('Клевок на носки')}</dt>
                        <dd>{result.cop.toeDiveWarning ? L('риск (скрининг)') : L('норма')}</dd>
                      </div>
                      <div>
                        <dt>{L('L/R асимметрия')}</dt>
                        <dd>
                          {L('макс')} {result.bilateral.maxAsymmetryPct}% · {L('средняя')}{' '}
                          {result.bilateral.meanAsymmetryPct}%
                        </dd>
                      </div>
                      <div>
                        <dt>{L('Сдвиг таза / наклон грифа')}</dt>
                        <dd>
                          {result.bilateral.lateralShiftMaxCm} {L('см')} / {result.bilateral.barTiltMaxDeg}°
                        </dd>
                      </div>
                      <div>
                        <dt>{L('Распределение нагрузки')}</dt>
                        <dd>
                          L {result.bilateral.loadSplit.leftPct}% · R {result.bilateral.loadSplit.rightPct}%
                        </dd>
                      </div>
                    </div>
                  </div>

                  {result.cop.sixPoint && <FootCop6Card cop={result.cop.sixPoint} />}
                  {videoAdvancedPhysics && (
                    <AdvancedPhysicsCard
                      achilles={videoAdvancedPhysics.achilles}
                      scapula={videoAdvancedPhysics.scapula}
                      pelvicHip={videoAdvancedPhysics.pelvicHip}
                      spine={videoAdvancedPhysics.spine}
                    />
                  )}

                  <button
                    type="button"
                    className="bv-btn bv-btn--ghost"
                    onClick={() => exportReport('csv')}
                    data-testid="biomech-metrics-export-csv"
                  >
                    {L('⬇ CSV-телеметрия (кадры)')}
                  </button>
                </div>
              ) : (
                <div className="bv-empty">
                  {L(
                    'Метрики VBT, углы, моменты и CoP появятся после анализа.',
                    'VBT metrics, angles, moments and CoP will appear after analysis.',
                  )}
                </div>
              )}
            </div>

            {/* ── 3D Split-Screen ── */}
            <div {...panelProps('scene3d')}>
              {result && frame ? (
                <div className="bv-panel-inner">
                  <div className="bv-card">
                    <div className="bv-card-title">{L('Split-Screen · 3D модель синхронно с фазой кадра')}</div>
                    <div className="bv-3d-box">
                      {simFrame && !liveActive && active && activeTab === 'scene3d' ? (
                        <Biomechanics3DView
                          simulation={simFrame}
                          equipment={equipment ?? { barPosition: 'HIGH_BAR' }}
                          exerciseSlug={exercise.slug}
                          exercisePattern={exercise.kinematic_model.pattern}
                          equipmentArchetype={equipmentArchetype}
                          stanceWidth={equipment?.stanceWidth}
                          loadSourceType={exercise.load_source.type}
                          pulleyOriginCm={pulleyOriginCm ?? exercise.load_source.pulley_origin_cm}
                          benchInclineDeg={equipment?.benchInclineDeg}
                          footCop6={result.cop.sixPoint?.weights01 ?? null}
                          renderMode="COMBINED_3D_FORCES"
                          layerDepth={2}
                          showForces
                          showTrajectory={false}
                          showGhost={!!whatIfRetarget?.ghostRetarget}
                          cameraPreset={result.planeView === 'FRONTAL' ? 'FRONTAL' : 'SAGITTAL_LEFT'}
                          retarget={whatIfRetarget?.editedRetarget ?? frame.retarget ?? null}
                          ghostRetarget={whatIfRetarget?.ghostRetarget ?? null}
                          whatIfMuscleOverrides={
                            whatIfRetarget && isWhatIfEdited(whatIfEdits) ? whatIfRetarget.muscleActivations : null
                          }
                          active={active && !liveActive && activeTab === 'scene3d'}
                          height={320}
                        />
                      ) : liveActive ? (
                        <div className="bv-note bv-note--amber">
                          {L(
                            'Live Power Guard: 3D-сцена приостановлена на время живой съёмки (активен лёгкий 2D-HUD).',
                            'Live Power Guard: the 3D scene is paused during the live capture (light 2D HUD active).',
                          )}
                        </div>
                      ) : (
                        <div className="bv-empty" data-testid="biomech-video-3d-note">
                          {L(
                            '3D-сцена недоступна для этого кадра: симуляция не построена или вкладка скрыта. Числовые метрики и сцена разбора остаются доступны.',
                            '3D scene is unavailable for this frame: the simulation was not built or the tab is hidden. Numeric metrics and the analysis scene remain available.',
                          )}
                        </div>
                      )}
                      <div className="bv-note">
                        {L('Фаза кадра')} {frame.phasePct.toFixed(0)}% ·{' '}
                        {frame.retarget
                          ? L(
                              'поза 3D-модели построена кватернионным ретаргетингом world_landmarks (ROM Clamping + SLERP, 17 костей)',
                              '3D model pose built by quaternion retargeting of world_landmarks (ROM Clamping + SLERP, 17 bones)',
                            )
                          : L(
                              'поза 3D-модели синхронизирована по фазе кадра (world_landmarks не переданы)',
                              '3D model pose synced by frame phase (world_landmarks not provided)',
                            )}
                        {L(
                          '; вращение 360°, зум и тап по пучкам доступны.',
                          '; 360° rotation, zoom and bundle tap are available.',
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bv-empty">
                  {L(
                    '3D Split-Screen с ретаргетингом world_landmarks появится после анализа.',
                    '3D Split-Screen with world_landmarks retargeting will appear after analysis.',
                  )}
                </div>
              )}
            </div>

            {/* ── Правка техники (What-If): факт → правка ── */}
            <div {...panelProps('whatif')}>
              {result && whatIfResult ? (
                <BiomechanicsVideoWhatIfPanel
                  result={whatIfResult}
                  edits={whatIfEdits}
                  scope={whatIfScope}
                  onScope={changeWhatIfScope}
                  onChange={commitWhatIfEdits}
                  onUndo={undoWhatIf}
                  onRedo={redoWhatIf}
                  onReset={resetWhatIf}
                  canUndo={whatIfPast.length > 0}
                  canRedo={whatIfFuture.length > 0}
                  onPreset={applyWhatIfPresetById}
                  onNudge={nudgeWhatIf}
                  onExportJson={exportWhatIfJson}
                  onSaveCue={saveWhatIfCue}
                  cueStatus={whatIfCueStatus}
                  showAllMuscles={whatIfShowAll}
                  onToggleAll={() => setWhatIfShowAll((v) => !v)}
                  frameIndex={safeIdx}
                  totalFrames={frameCount}
                  exerciseName={exerciseDisplayName(locale, exercise)}
                  romZones={whatIfSetProfile?.romZones ?? null}
                  kineticChainLeaks={kineticChainLeaks}
                  live3dSynced={!!whatIfRetarget?.editedRetarget}
                  exerciseSlug={active ? exercise.slug : null}
                />
              ) : (
                <div className="bv-empty" data-testid="biomech-video-whatif-empty">
                  {L(
                    'Правка техники (What-If) появится после анализа видео или демо-трека: фактические 33 точки кадра станут основой слоя «Факт → Правка», оригинальный трек не изменяется.',
                    'What-If technique editing will appear after video or demo-track analysis: the actual 33 frame points become the base of the “Fact → Edit” layer, the original track is not modified.',
                  )}
                </div>
              )}
            </div>

            {/* ── Данные: ручная правка, дневник, экспорт ── */}
            <div {...panelProps('data')}>
              {result && frame ? (
                <div className="bv-panel-inner">
                  <div className="bv-card">
                    <div className="bv-card-title">{L('Ручная микрокоррекция (Kinovea-уровень)')}</div>
                    <div className="bv-card-sub">
                      {L(
                        'Сдвиньте точку грифа на критическом кадре — моменты, Heatmap и вердикт пересчитаются.',
                        'Drag the bar point on the critical frame — moments, heatmap and verdict are recalculated.',
                      )}
                    </div>
                    <div className="bv-nudge-row">
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => setNudgeX((v) => v - 5)}
                        aria-label={L('Сдвиг грифа влево')}
                      >
                        ← 5px
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => setNudgeX((v) => v + 5)}
                        aria-label={L('Сдвиг грифа вправо')}
                      >
                        5px →
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => setNudgeY((v) => v - 5)}
                        aria-label={L('Сдвиг грифа вверх')}
                      >
                        ↑ 5px
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => setNudgeY((v) => v + 5)}
                        aria-label={L('Сдвиг грифа вниз')}
                      >
                        ↓ 5px
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--amber"
                        onClick={applyCorrection}
                        data-testid="biomech-apply-correction"
                      >
                        {L('Применить правку')} ({nudgeX >= 0 ? '+' : ''}
                        {nudgeX}, {nudgeY >= 0 ? '+' : ''}
                        {nudgeY}) px
                      </button>
                    </div>
                    <div className="bv-card-sub">
                      {L('Кадр правки')}: {safeIdx + 1}/{result.frames.length} · PTS {frame.tMs} {L('мс')}
                    </div>
                    {result.frames.some((f) => f.manualEdited) && (
                      <div className="bv-note">
                        {L(
                          `Правки применены к ${result.frames.filter((f) => f.manualEdited).length} кадр(ам) · frameTimestampsMode PTS_VFR.`,
                          `Edits applied to ${result.frames.filter((f) => f.manualEdited).length} frame(s) · frameTimestampsMode PTS_VFR.`,
                        )}
                      </div>
                    )}
                  </div>

                  <div className="bv-card">
                    <div className="bv-card-title">{L('Дневник и экспорт (локально, офлайн)')}</div>
                    <div className="bv-btn-grid">
                      <button
                        type="button"
                        className="bv-btn bv-btn--save"
                        onClick={saveToDiary}
                        data-testid="biomech-video-save"
                      >
                        {L('💾 В дневник биомеханики')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('csv')}
                        data-testid="biomech-export-csv"
                      >
                        {L('CSV телеметрия')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('json')}
                        data-testid="biomech-export-json"
                      >
                        {L('JSON телеметрия')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('svg')}
                        data-testid="biomech-export-svg"
                      >
                        {L('SVG отчёт')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('pdf')}
                        data-testid="biomech-export-pdf"
                      >
                        {L('PDF отчёт')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={() => exportReport('png')}
                        data-testid="biomech-export-png"
                      >
                        {L('PNG инфографика')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={exportBurnInVideo}
                        disabled={burning}
                        data-testid="biomech-export-video"
                      >
                        {burning ? L('⏳ Запись burn-in…') : L('Видео burn-in (локально)')}
                      </button>
                      <button
                        type="button"
                        className="bv-btn bv-btn--ghost"
                        onClick={exportSideBySideSnapshot}
                        data-testid="biomech-export-sidebyside"
                      >
                        {L('🎬 Side-by-Side PNG')}
                      </button>
                    </div>
                    <div className="bv-card-sub">
                      {L(
                        'Экспорт формирует файлы на устройстве (Share / локальное хранилище); видео не выгружается в сеть.',
                        'Export builds files on the device (Share / local storage); video is not uploaded to the network.',
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bv-empty">
                  {L(
                    'Ручная правка, сохранение в дневник и экспорт станут доступны после анализа.',
                    'Manual editing, saving to the diary and export become available after analysis.',
                  )}
                </div>
              )}
            </div>
          </div>

          {exportMsg && (
            <div className="bv-export-msg" data-testid="biomech-video-export-msg" role="status">
              {exportMsg}
            </div>
          )}
        </aside>
      </div>

      {/* ── Таймлайн-транспорт ── */}
      <div className="bv-timeline" data-testid="biomech-video-timeline" aria-label={L('Таймлайн разбора по кадрам')}>
        <div className="bv-tl-top">
          <div>
            <div className="bv-kicker">{L('Таймлайн разбора')}</div>
            <div className="bv-tl-current" data-testid="biomech-video-frame-info">
              {result && frame ? (
                <>
                  {L('Кадр')} {safeIdx + 1} / {frameCount}
                  <span className="bv-tl-time">
                    {' '}
                    · PTS {frame.tMs} {L('мс')} · {frame.phasePct.toFixed(0)}% {L('фазы')}
                  </span>
                </>
              ) : (
                L('Кадры не загружены')
              )}
            </div>
          </div>
          {reducedMotion && (
            <span className="bv-reduced-note" data-testid="biomech-video-reduced-note">
              {L('prefers-reduced-motion: автоплей отключён, шаг по кадру')}
            </span>
          )}
        </div>

        <div className="bv-tl-controls">
          <button
            type="button"
            className="bv-btn bv-btn--play"
            onClick={() => setPlaying((p) => !p)}
            disabled={!result || frameCount <= 1}
            aria-pressed={playing}
            aria-label={playing ? L('Пауза') : L('Воспроизвести')}
            data-testid="biomech-video-play"
          >
            {playing ? L('⏸ Пауза') : L('▶ Воспроизвести')}
          </button>
          {result && frameCount > 1 && (
            <span className="bv-chip" data-testid="biomech-video-kbd-hint">
              {L('[ ] ±1 кадр · Пробел пауза', '[ ] ±1 frame · Space play')}
            </span>
          )}
          <div className="bv-tl-steps" role="group" aria-label={L('Шаг по кадрам')}>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              onClick={() => seekToFrame(safeIdx - 1)}
              disabled={!result || safeIdx <= 0}
              data-testid="biomech-video-prev"
              aria-label={L('Предыдущий кадр')}
            >
              −1 {L('кадр')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              onClick={() => seekToFrame(safeIdx + 1)}
              disabled={!result || safeIdx >= frameCount - 1}
              data-testid="biomech-video-next"
              aria-label={L('Следующий кадр')}
            >
              +1 {L('кадр')}
            </button>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              onClick={handleSmartSetTrim}
              disabled={!result || rawFrames.length < 4}
              data-testid="biomech-smart-trim"
              aria-label={L('Авто-обрезка подхода (Smart Set Detector)', 'Auto-trim set (Smart Set Detector)')}
            >
              ✂ {L('Авто-обрезка подхода', 'Auto-trim set')}
            </button>
          </div>
          {floorLineY !== null && (
            <span className="bv-chip" data-testid="biomech-floor-line-badge">
              {L('Пол:', 'Floor:')} {Math.round(floorLineY)} px
            </span>
          )}
          {result && rawFrames.length >= 4 && (
            <div
              style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4, width: '100%' }}
              data-testid="biomech-video-trim-range"
            >
              <label
                style={{
                  fontSize: 11,
                  color: 'var(--bv-muted, #8fa6c5)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {L('Старт', 'Start')} #{trimStartIdx + 1}
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, rawFrames.length - 3)}
                  step={1}
                  value={Math.min(trimStartIdx, Math.max(0, rawFrames.length - 3))}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setTrimStartIdx(v);
                    if (v + 2 > trimEndIdx) setTrimEndIdx(Math.min(rawFrames.length - 1, v + 2));
                  }}
                  aria-label={L('Начало обрезки диапазона', 'Range trim start')}
                  data-testid="biomech-video-trim-start"
                  style={{ width: 96, minHeight: 44 }}
                />
              </label>
              <label
                style={{
                  fontSize: 11,
                  color: 'var(--bv-muted, #8fa6c5)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {L('Конец', 'End')} #{trimEndIdx + 1}
                <input
                  type="range"
                  min={Math.min(rawFrames.length - 1, 2)}
                  max={Math.max(0, rawFrames.length - 1)}
                  step={1}
                  value={Math.max(Math.min(rawFrames.length - 1, 2), Math.min(trimEndIdx, rawFrames.length - 1))}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setTrimEndIdx(v);
                    if (v - 2 < trimStartIdx) setTrimStartIdx(Math.max(0, v - 2));
                  }}
                  aria-label={L('Конец обрезки диапазона', 'Range trim end')}
                  data-testid="biomech-video-trim-end"
                  style={{ width: 96, minHeight: 44 }}
                />
              </label>
              <button
                type="button"
                className="bv-btn bv-btn--ghost"
                onClick={handleApplyManualTrim}
                data-testid="biomech-video-trim-apply"
              >
                {L('✂ Применить диапазон', '✂ Apply range')}
              </button>
            </div>
          )}
          <div className="bv-tl-slider-wrap">
            <input
              type="range"
              min={0}
              max={Math.max(0, frameCount - 1)}
              step={1}
              value={safeIdx}
              disabled={!result || frameCount <= 1}
              onChange={(e) => seekToFrame(Number(e.target.value))}
              className="bv-range"
              aria-label={L('Кадр телеметрии')}
              data-testid="biomech-video-timeline-slider"
            />
          </div>
        </div>

        <div className="bv-tl-track" aria-hidden="true" data-testid="biomech-timeline-markers">
          {timelineModel.reps.map((r, i) => (
            <React.Fragment key={`rep-${i}`}>
              <span
                className="bv-tl-band bv-tl-band--ecc"
                data-marker="phase-ecc"
                style={{ left: `${r.startPct}%`, width: `${Math.max(0, r.pct - r.startPct)}%` }}
              />
              <span
                className="bv-tl-band bv-tl-band--con"
                data-marker="phase-con"
                style={{ left: `${r.pct}%`, width: `${Math.max(0, r.endPct - r.pct)}%` }}
              />
              <span className="bv-tl-mark bv-tl-mark--rep" data-marker="rep" style={{ left: `${r.pct}%` }} />
            </React.Fragment>
          ))}
          {timelineModel.defects.map((d, i) => (
            <span
              key={`d-${i}`}
              className={`bv-tl-mark ${d.severity === 'danger' ? 'bv-tl-mark--danger' : 'bv-tl-mark--warning'}`}
              data-marker="defect"
              data-code={d.code}
              style={{ left: `${d.pct}%` }}
            />
          ))}
          {result && frame && frameCount > 1 && (
            <span className="bv-tl-cursor" data-testid="biomech-timeline-cursor" style={{ left: `${cursorPct}%` }} />
          )}
        </div>

        <div className="bv-tl-legend" aria-label={L('Обозначения таймлайна')}>
          <span className="bv-legend-item">
            <i className="bv-swatch bv-swatch--ecc" aria-hidden="true" />
            {L('эксцентрика')}
          </span>
          <span className="bv-legend-item">
            <i className="bv-swatch bv-swatch--con" aria-hidden="true" />
            {L('концентрика')}
          </span>
          <span className="bv-legend-item">
            <i className="bv-swatch bv-swatch--rep" aria-hidden="true" />
            {L('низ повтора')}
          </span>
          <span className="bv-legend-item">
            <i className="bv-swatch bv-swatch--defect" aria-hidden="true" />
            {L('дефект')}
          </span>
          {result && (
            <span className="bv-legend-item bv-legend-item--meta">
              {L('повторов:', 'reps:')} {result.vbt.reps.length} · {L('дефектов:', 'defects:')} {result.defects.length}
            </span>
          )}
          {result && (nudgeX !== 0 || nudgeY !== 0) && (
            <span className="bv-legend-item bv-legend-item--amber">
              {L('правка грифа', 'bar edit')}: {nudgeX >= 0 ? '+' : ''}
              {nudgeX}, {nudgeY >= 0 ? '+' : ''}
              {nudgeY} px ({L('вкладка «Данные»', '“Data” tab')})
            </span>
          )}
        </div>

        <div className="bv-tl-metrics">
          {result && frame ? (
            <>
              <Metric label={L('Колено')} value={degText(frame.angles.KNEE)} testId="biomech-frame-knee" />
              <Metric label={L('ТБС')} value={degText(frame.angles.HIP)} testId="biomech-frame-hip" />
              <Metric label={L('Голеностоп')} value={degText(frame.angles.ANKLE)} testId="biomech-frame-ankle" />
              <Metric
                label={L('L4–L5 момент')}
                value={`${fmtNum(frame.dynamics.l4l5.momentNm)} ${L('Н·м')}`}
                testId="biomech-frame-moment"
              />
              <Metric
                label={L('Скорость грифа')}
                value={`${fmtNum(frame.barVyMps, 2)} ${L('м/с')}`}
                testId="biomech-frame-velocity"
              />
              <Metric
                label={L('Вальгус / пятка')}
                value={`${fmtNum(frame.kneeValgusDeg, 1)}° / ${fmtNum(frame.heelLiftCm, 1)} ${L('см')}`}
                testId="biomech-frame-valgus"
              />
            </>
          ) : (
            <>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('Колено')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('ТБС')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('Голеностоп')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('L4–L5 момент')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('Скорость грифа')}</div>
                <div className="bv-metric-value">—</div>
              </div>
              <div className="bv-metric bv-metric--empty">
                <div className="bv-metric-label">{L('Вальгус / пятка')}</div>
                <div className="bv-metric-value">—</div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── Вторичные панели: Side+Front (360°) и Live VBT ── */}
      <div className="bv-secondary">
        <div className="bv-card" data-testid="biomech-dual-card">
          <div className="bv-card-head">
            <div className="bv-kicker">{L('Вторая проекция Side + Front (360°)')}</div>
            <span className="bv-chip">analyzeDualProjection</span>
          </div>
          <div className="bv-card-sub">
            {L(
              'Прикрепите второе видео (вид спереди/сзади) к тому же подходу: движок объединит дефекты, валидность метрик и итоговый балл.',
              'Attach a second video (front/back view) to the same set: the engine merges defects, metric validity and the final score.',
            )}
          </div>
          <div className="bv-row" style={{ marginTop: 8 }}>
            <label className="bv-btn bv-file-btn">
              {L('🎥 Второе видео (спереди)')}
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/*"
                data-testid="biomech-video-file-front"
                className="bv-file-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (frontUrl) URL.revokeObjectURL(frontUrl);
                  setFrontUrl(URL.createObjectURL(f));
                  setFrontFileName(f.name);
                  setFrontResult(null);
                  setDualSummary(null);
                  setDualMsg(
                    L(
                      `Второе видео: ${f.name}. Нажмите «Анализировать 2-ю проекцию».`,
                      `Second video: ${f.name}. Press “Analyze 2nd projection”.`,
                    ),
                  );
                  try {
                    // Сброс input.value: повторный выбор того же файла снова триггерит change.
                    e.target.value = '';
                  } catch {
                    /* сброс input.value не критичен */
                  }
                }}
              />
            </label>
            <button
              type="button"
              className="bv-btn bv-btn--ghost"
              disabled={!frontUrl || busy || !result}
              onClick={runFrontAnalysis}
              data-testid="biomech-dual-analyze"
            >
              {L('🧭 Анализировать 2-ю проекцию')}
            </button>
            {frontUrl && (
              <video
                ref={frontVideoRef}
                src={frontUrl}
                controls
                playsInline
                muted
                className="bv-front-video"
                aria-label={L(
                  `Вторая проекция ${frontFileName || 'видео'}`,
                  `Second projection ${frontFileName || 'video'}`,
                )}
              />
            )}
          </div>
          {dualMsg && (
            <div className="bv-dual-msg" data-testid="biomech-dual-msg">
              {dualMsg}
            </div>
          )}
          {dualSummary && (
            <div className="bv-dual-summary" data-testid="biomech-dual-summary">
              <div className="bv-dual-summary-title">{videoDualSummaryEn(locale, dualSummary.summary)}</div>
              <div className="bv-dual-validity">
                {[
                  ['Butt Wink', dualSummary.validity.buttWink],
                  ['Knee Valgus', dualSummary.validity.kneeValgus],
                  [L('L4–L5 моменты'), dualSummary.validity.l4l5Moment],
                  ['Bar Loop', dualSummary.validity.barLoop],
                  [L('Асимметрия'), dualSummary.validity.bilateralAsymmetry],
                  ['combined360', dualSummary.validity.combined360],
                ].map(([label, value]) => (
                  <span key={label} className={validityClass(String(value))}>
                    {label}: {value}
                  </span>
                ))}
              </div>
              {dualSummary.defects.length > 0 && (
                <div className="bv-dual-defects">
                  {L('Объединённые дефекты:')} {dualSummary.defects.map((d) => `${d.code} (${d.severity})`).join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bv-card" data-testid="biomech-live-card">
          <div className="bv-card-head">
            <div className="bv-kicker">{L('Live VBT · камера и аудио-биофидбек')}</div>
            <span className="bv-chip">Thermal Guard · Light HUD</span>
          </div>
          <div className="bv-card-sub">
            {L(
              'Живая съёмка: Pose Landmarker 30 FPS (троттлинг 20 FPS при нагреве/просадке), 3D-сцена приостановлена (Light HUD), поверх кадра — чёткий оверлей: скелет 14 пар, углы суставов, ось и линия грифа по запястьям. Голосовые подсказки концентрической скорости и отсечка Velocity Loss. Полностью на устройстве.',
              'Live capture: Pose Landmarker at 30 FPS (throttled to 20 FPS on heat/drop), 3D scene paused (Light HUD), a crisp overlay over the frame: 14-pair skeleton, joint angles, bar axis and line by the wrists. Voice cues for concentric speed and Velocity Loss cutoff. Fully on-device.',
            )}
          </div>
          <div className="bv-row" style={{ marginTop: 8 }}>
            <button
              type="button"
              className={liveActive ? 'bv-btn bv-btn--stop' : 'bv-btn bv-btn--save'}
              onClick={liveActive ? stopLive : startLive}
              data-testid="biomech-live-toggle"
            >
              {liveActive ? L('⏹ Остановить Live') : L('🎥 Live VBT (камера)')}
            </button>
            <span className="bv-live-guard">
              {liveGuard
                ? L(
                    `Guard: ${liveGuard.inferenceFps} FPS · 3D ${liveGuard.render3dActive ? 'вкл' : 'пауза'} · ${liveGuard.reason}`,
                    `Guard: ${liveGuard.inferenceFps} FPS · 3D ${liveGuard.render3dActive ? 'on' : 'paused'} · ${videoGuardReasonEn(locale, liveGuard.reason)}`,
                  )
                : L('Guard: ожидание сессии')}
            </span>
          </div>
          {liveMsg && (
            <div className="bv-live-msg" data-testid="biomech-live-msg">
              {liveMsg}
            </div>
          )}
          <video ref={liveVideoRef} playsInline muted style={{ display: 'none' }} />
          <canvas
            ref={liveCanvasRef}
            width={960}
            height={540}
            className="bv-live-canvas"
            data-testid="biomech-live-canvas"
            role="img"
            aria-label={L('Live VBT: кадр камеры с чётким оверлеем скелета, углов и оси грифа')}
            style={{ display: liveActive ? 'block' : 'none' }}
          />
          {liveActive && (
            <div className="bv-live-hud" data-testid="biomech-live-hud" role="status" aria-live="polite">
              <div className="bv-live-hud__grid">
                <div className="bv-live-hud__cell">
                  <span className="bv-live-hud__k">{L('Скорость')}</span>
                  <b className="bv-live-hud__v" data-testid="biomech-live-speed">
                    {liveInfo.vyMps.toFixed(2)} {L('м/с')}
                  </b>
                </div>
                <div className="bv-live-hud__cell">
                  <span className="bv-live-hud__k">{L('Повтор')}</span>
                  <b className="bv-live-hud__v">{liveReps.length === 0 ? '—' : liveReps.length}</b>
                </div>
                <div className="bv-live-hud__cell">
                  <span className="bv-live-hud__k">MCV</span>
                  <b className="bv-live-hud__v">{lastLiveRep ? `${lastLiveRep.mcvMps.toFixed(2)} ${L('м/с')}` : '—'}</b>
                </div>
                <div className="bv-live-hud__cell">
                  <span className="bv-live-hud__k">ROM</span>
                  <b className="bv-live-hud__v">{lastLiveRep ? `${lastLiveRep.romCm.toFixed(0)} ${L('см')}` : '—'}</b>
                </div>
                <div
                  className={`bv-live-hud__cell ${
                    liveCameraTiltDeg == null
                      ? ''
                      : Math.abs(liveCameraTiltDeg) <= 2
                        ? 'bv-live-tilt--good'
                        : Math.abs(liveCameraTiltDeg) <= 5
                          ? 'bv-live-tilt--warn'
                          : 'bv-live-tilt--danger'
                  }`}
                  data-testid="biomech-live-inclinometer"
                >
                  <span className="bv-live-hud__k">{L('Уровень', 'Level')}</span>
                  <b className="bv-live-hud__v">
                    {liveCameraTiltDeg == null
                      ? L('датчик н/д', 'sensor n/a')
                      : `${liveCameraTiltDeg > 0 ? '+' : ''}${liveCameraTiltDeg.toFixed(1)}°`}
                  </b>
                </div>
              </div>
              <div
                className={liveInfo.stop ? 'bv-live-hud__cue bv-live-hud__cue--stop' : 'bv-live-hud__cue'}
                data-testid="biomech-live-cue"
              >
                {liveInfo.cue ||
                  (liveInfo.stop
                    ? L('ОТСЕЧКА: достигнут порог Velocity Loss')
                    : L('Концентрическая скорость озвучивается в наушники'))}
              </div>
              <div className="bv-live-hud__meta">
                {liveInfo.fps} FPS · thermal {liveInfo.thermal} · latency {liveInfo.latencyMs} {L('мс')} ·{' '}
                {L('повторы:', 'reps:')}{' '}
                {liveReps.length === 0 ? '—' : liveReps.map((r) => `${r.mcvMps.toFixed(2)} ${L('м/с')}`).join(' · ')}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Ручной ввод без видео и единый архив разборов (экс-VideoLabHub) ── */}
      <div className="bv-secondary" data-testid="biomech-hub-archive-grid">
        <details className="bv-card" data-testid="biomech-manual-entry-card">
          <summary
            style={{
              fontSize: 12.5,
              fontWeight: 800,
              color: 'var(--bv-text, #e6f0ff)',
              cursor: 'pointer',
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            ✍️ {L('Ввести вручную без видео (VBT / углы)', 'Manual entry without video (VBT / angles)')}
          </summary>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
            <label style={{ fontSize: 11, color: 'var(--bv-muted, #8fa6c5)' }}>
              {L('Скорость (м/с)', 'Velocity (m/s)')}{' '}
              <input
                type="number"
                step="0.01"
                value={manualVel}
                onChange={(e) => setManualVel(e.target.value)}
                placeholder="0.52"
                className="bv-number"
                style={{ width: 76, minHeight: 44 }}
              />
            </label>
            <label style={{ fontSize: 11, color: 'var(--bv-muted, #8fa6c5)' }}>
              {L('Локти (°)', 'Elbows (°)')}{' '}
              <input
                type="number"
                value={manualElbow}
                onChange={(e) => setManualElbow(e.target.value)}
                placeholder="52"
                className="bv-number"
                style={{ width: 68, minHeight: 44 }}
              />
            </label>
            <label style={{ fontSize: 11, color: 'var(--bv-muted, #8fa6c5)' }}>
              {L('Хват (×)', 'Grip (×)')}{' '}
              <input
                type="number"
                step="0.05"
                value={manualGrip}
                onChange={(e) => setManualGrip(e.target.value)}
                placeholder="1.42"
                className="bv-number"
                style={{ width: 68, minHeight: 44 }}
              />
            </label>
            <button
              type="button"
              data-testid="biomech-manual-apply"
              onClick={handleManualHubApply}
              style={HUB_PILL_ACTIVE}
            >
              {L('Применить', 'Apply')}
            </button>
          </div>
        </details>

        <div className="bv-card" data-testid="biomech-session-archive">
          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--bv-text, #e6f0ff)' }}>
              🗂 {L('Архив видео-разборов', 'Video analysis archive')} ({filteredSessions.length})
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                aria-pressed={archiveFilter === 'all'}
                onClick={() => setArchiveFilter('all')}
                style={archiveFilter === 'all' ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {L('Все', 'All')}
              </button>
              <button
                type="button"
                aria-pressed={archiveFilter === 'current'}
                onClick={() => setArchiveFilter('current')}
                style={archiveFilter === 'current' ? HUB_PILL_ACTIVE : HUB_PILL_BASE}
              >
                {L('Текущий вид', 'Current sport')}
              </button>
            </div>
          </div>
          {filteredSessions.length === 0 ? (
            <div style={{ fontSize: 11.5, color: 'var(--bv-muted, #8fa6c5)', marginTop: 8 }}>
              {L(
                'Сохранённых разборов пока нет — снимите или выберите видео выше.',
                'No saved analyses yet — capture or select a video above.',
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              {filteredSessions.slice(0, 12).map((s) => {
                const d = new Date(s.ts);
                const stamp = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
                return (
                  <div
                    key={s.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '6px 8px',
                      borderRadius: 10,
                      borderWidth: 1,
                      borderStyle: 'solid',
                      borderColor: 'var(--bv-line, rgba(96,165,250,0.14))',
                      background: 'rgba(5,11,22,0.45)',
                      fontSize: 11.5,
                    }}
                  >
                    <span style={{ color: 'var(--bv-muted, #8fa6c5)' }}>{stamp}</span>
                    <span style={{ fontWeight: 800, color: 'var(--bv-text, #e6f0ff)' }}>{s.lift}</span>
                    <span
                      style={{
                        color:
                          s.score >= 85
                            ? 'var(--bv-green, #34d399)'
                            : s.score >= 65
                              ? 'var(--bv-amber, #f5b942)'
                              : 'var(--bv-red, #f87171)',
                        fontWeight: 800,
                      }}
                    >
                      {s.score}/100
                    </span>
                    {s.vmax != null && <span>vmax {s.vmax.toFixed(2)}</span>}
                    {s.xLoopCm != null && (
                      <span>
                        xLoop {s.xLoopCm} {L('см', 'cm')}
                      </span>
                    )}
                    {s.weightKg != null && (
                      <span>
                        {s.weightKg} {L('кг', 'kg')}
                      </span>
                    )}
                    {s.note && <span style={{ color: 'var(--bv-cyan, #38bdf8)' }}>· {s.note}</span>}
                    <button
                      type="button"
                      aria-label={L('Удалить разбор', 'Delete analysis')}
                      onClick={() => {
                        deleteVideoSession(s.id);
                        setSessions(loadVideoSessions());
                      }}
                      style={{ ...HUB_PILL_BASE, marginLeft: 'auto', fontSize: 11, padding: '6px 12px' }}
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <footer className="bv-footer">
        <div className="bv-footer-note" data-testid="biomech-video-disclaimer">
          {L(
            'Скрининг по позе и CV-эвристикам (вальгус, отрыв пятки, Butt Wink, CoP, асимметрия) — модельная оценка, не диагноз и не медицинская рекомендация. При боли или травме остановитесь и обратитесь к врачу. Видео и расчёт остаются на устройстве (офлайн, без выгрузки).',
            'Screening by pose and CV heuristics (valgus, heel lift, Butt Wink, CoP, asymmetry) is a model estimate, not a diagnosis and not medical advice. If you feel pain or have an injury, stop and consult a doctor. Video and computation stay on the device (offline, no upload).',
          )}
        </div>
      </footer>
    </section>
  );
};

/**
 * Компактная карточка «Полное тело · описательные измерения (без вердикта)»:
 * среднее и максимум модуля по 6 показателям (1 знак, °; «н/д» при null) + честная подпись.
 * Никаких порогов/вердиктов, WebGL/canvas не требует.
 */
const FullBodyMetricsCard: React.FC<{ summary: CvFullBodySummary }> = ({ summary }) => {
  const { locale, L } = useBiomechT();
  return (
    <div className="bv-card bv-fullbody" data-testid="biomech-cv-full-body">
      <div className="bv-card-title">{L('Полное тело · описательные измерения (без вердикта)')}</div>
      <div
        className="bv-fb-grid"
        role="table"
        aria-label={L('Среднее и максимум модуля угла по 2D-точкам MediaPipe, градусы')}
      >
        <div className="bv-fb-row bv-fb-row--head" role="row">
          <span role="columnheader">{L('Метрика')}</span>
          <span role="columnheader">{L('сред.')}</span>
          <span role="columnheader">{L('макс.')}</span>
        </div>
        {FULL_BODY_ROWS.map(({ key, label }) => {
          const mean = summary.meanAbs[key];
          const max = summary.maxAbs[key];
          return (
            <div className="bv-fb-row" role="row" key={key} data-testid={`biomech-cv-fb-${key}`}>
              <span className="bv-fb-label" role="rowheader">
                {L(label)}
              </span>
              <span className={mean == null ? 'bv-fb-val bv-fb-val--na' : 'bv-fb-val'} role="cell">
                {L(fullBodyDegText(mean))}
              </span>
              <span className={max == null ? 'bv-fb-val bv-fb-val--na' : 'bv-fb-val'} role="cell">
                {L(fullBodyDegText(max))}
              </span>
            </div>
          );
        })}
      </div>
      <div className="bv-note" data-testid="biomech-cv-full-body-note">
        {cvFullBodyNoteEn(locale, summary.noteRu)}
      </div>
    </div>
  );
};

/**
 * Карточка «Повторы: чек-лист и тайминги» (docs/2, дополнение к вердикту/дефектам/What-If/метрикам).
 * Ничего не заменяет и не скрывает: выбор повтора, балл/статус, фазы, тайминги, чек-лист правил профиля,
 * главная повторяющаяся ошибка и cue, честный дисклеймер; без профиля — тайминги + `biomech-rep-no-profile`.
 */
const RepAnalysisCard: React.FC<{
  analysis: RepSetAnalysis;
  selectedRep: number;
  onSelectRep: (index: number) => void;
  exerciseId?: string;
  frames?: CvAnalysisResult['frames'];
  vbtReps?: CvAnalysisResult['vbt']['reps'];
}> = ({ analysis, selectedRep, onSelectRep, exerciseId, frames, vbtReps }) => {
  const { locale, L } = useBiomechT();
  const reps = analysis.reps;
  const safeSel = reps.length ? Math.max(0, Math.min(reps.length - 1, selectedRep)) : 0;
  const rep: RepAnalysis | null = reps.length ? reps[safeSel] : null;
  const rep1: RepAnalysis | null = reps.length >= 2 ? reps[0] : null;
  const goldenSession = useMemo(() => {
    const g = getGoldenReference();
    if (!g) return null;
    const found = loadSessions().find((s) => s.id === g.sessionId);
    if (!found) return null;
    if (exerciseId && found.exercise_id !== exerciseId) return null;
    let mcv: number | null = null;
    try {
      const vbt = JSON.parse(found.vbt_summary_json) as { meanConcentricVelocityMps?: unknown };
      if (typeof vbt?.meanConcentricVelocityMps === 'number' && Number.isFinite(vbt.meanConcentricVelocityMps)) {
        mcv = vbt.meanConcentricVelocityMps;
      }
    } catch {
      mcv = null;
    }
    return { score: Math.round(found.total_score), mcv };
  }, [exerciseId]);
  const profileTitle = locale === 'en' ? analysis.titleEn : analysis.titleRu;
  const anchorLabel = locale === 'en' ? analysis.anchorPoint.labelEn : analysis.anchorPoint.labelRu;
  const noteText = locale === 'en' ? analysis.noteEn : analysis.noteRu;

  return (
    <div
      className="bv-card bv-rep-card"
      data-testid="biomech-rep-analysis"
      data-profile={analysis.profileId}
      data-reps={reps.length}
    >
      <div className="bv-card-title">{L('Повторы: чек-лист и тайминги', 'Reps: checklist and timings')}</div>
      <div className="bv-rep-identify" data-testid="biomech-rep-identify">
        {L('Профиль', 'Profile')}: <b>{profileTitle}</b> · {analysis.cameraAngle} · {L('опора', 'anchor')}:{' '}
        {anchorLabel}
      </div>

      {reps.length === 0 ? (
        <div className="bv-empty" data-testid="biomech-rep-empty">
          {L(
            'Повторы не распознаны — фазы, тайминги и чек-лист недоступны.',
            'No reps detected — phases, timings and checklist are unavailable.',
          )}
        </div>
      ) : (
        <>
          <div
            className="bv-rep-select"
            role="group"
            aria-label={L('Выбор повтора', 'Select rep')}
            data-testid="biomech-rep-select"
          >
            {reps.map((r, i) => (
              <button
                key={r.repIndex}
                type="button"
                className={i === safeSel ? 'bv-rep-select-btn bv-rep-select-btn--active' : 'bv-rep-select-btn'}
                aria-pressed={i === safeSel}
                data-testid={`biomech-rep-select-${r.repIndex}`}
                onClick={() => onSelectRep(i)}
              >
                {L(`Повтор ${r.repIndex + 1}`, `Rep ${r.repIndex + 1}`)}
                {r.score != null ? ` · ${r.score}` : ''}
              </button>
            ))}
          </div>

          {analysis.averageScore != null && (
            <div className="bv-rep-average" data-testid="biomech-rep-average">
              {L('Средний балл подхода', 'Set average score')}: <b>{analysis.averageScore}/100</b> ·{' '}
              {repScoreStatusText(analysis.overallStatus, locale)}
            </div>
          )}

          {rep && (
            <>
              <div className="bv-rep-current">
                <span className="bv-rep-current-rep">
                  {L(`Повтор ${rep.repIndex + 1}/${reps.length}`, `Rep ${rep.repIndex + 1}/${reps.length}`)}
                </span>
                <span className={`bv-rep-score bv-rep-score--${rep.status}`} data-testid="biomech-rep-score">
                  {rep.score != null ? `${rep.score}/100` : L('балл н/д', 'score n/a')}
                </span>
                <span className={`bv-rep-status bv-rep-status--${rep.status}`} data-testid="biomech-rep-status">
                  {repScoreStatusIcon(rep.status)} {repScoreStatusText(rep.status, locale)}
                </span>
              </div>

              <div className="bv-rep-phases" data-testid="biomech-rep-phases">
                {rep.phases.map((p) => (
                  <span key={p.phase} className={`bv-rep-phase bv-rep-phase--${p.phase}`}>
                    {locale === 'en' ? REP_PHASE_LABEL_EN[p.phase] : REP_PHASE_LABEL_RU[p.phase]} ·{' '}
                    {fmtRepSeconds(p.durationMs, locale)} {L('с', 's')}
                  </span>
                ))}
              </div>

              <div className="bv-rep-timings" data-testid="biomech-rep-timings">
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-pull">
                  <span>{L('Время подъёма', 'Pull time')}</span>
                  <b>
                    {fmtRepSeconds(rep.timings.pullMs, locale)} {L('с', 's')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-lowering">
                  <span>{L('Время опускания', 'Lowering time')}</span>
                  <b>
                    {fmtRepSeconds(rep.timings.loweringMs, locale)} {L('с', 's')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-peak">
                  <span>{L('Пиковая скорость', 'Peak speed')}</span>
                  <b>
                    {fmtRepSpeed(rep.timings.peakSpeedMps, locale)} {L('м/с', 'm/s')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-avg-up">
                  <span>{L('Средняя скорость подъёма', 'Avg speed up')}</span>
                  <b>
                    {fmtRepSpeed(rep.timings.avgSpeedUpMps, locale)} {L('м/с', 'm/s')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-squeeze">
                  <span>{L('Фиксация вверху', 'Squeeze at the top')}</span>
                  <b>
                    {fmtRepSeconds(rep.timings.squeezeMs, locale)} {L('с', 's')}
                  </b>
                </div>
                <div className="bv-rep-timing" data-testid="biomech-rep-timing-vs-rep1">
                  <span>{L('Пиковая скорость к повтору 1', 'Peak speed vs rep 1')}</span>
                  <b>
                    {rep.timings.peakSpeedVsRep1Pct != null ? fmtRepPct(rep.timings.peakSpeedVsRep1Pct, locale) : '—'}
                  </b>
                </div>
              </div>

              {(rep.cueRu || rep.cueEn) && (
                <div className="bv-rep-cue" data-testid="biomech-rep-cue">
                  → {locale === 'en' ? (rep.cueEn ?? rep.cueRu) : (rep.cueRu ?? rep.cueEn)}
                </div>
              )}

              {rep.checks.length === 0 ? (
                <div className="bv-rep-noprofile" data-testid="biomech-rep-no-profile">
                  {analysis.profileId === 'generic'
                    ? L(
                        'Чек-лист недоступен: для упражнения не задан профиль повторов (пороги не выдумываются).',
                        'Checklist unavailable: no rep profile is set for this exercise (thresholds are not invented).',
                      )
                    : L(
                        'Чек-лист недоступен: в профиле упражнения нет правил (пороги не выдумываются).',
                        'Checklist unavailable: the exercise profile has no rules (thresholds are not invented).',
                      )}
                </div>
              ) : (
                <div className="bv-rep-checklist" data-testid="biomech-rep-checklist">
                  {rep.checks.map((c) => (
                    <div
                      key={c.ruleId}
                      className={`bv-rep-check bv-rep-check--${c.status}`}
                      data-testid={`biomech-rep-check-${c.ruleId}`}
                    >
                      <span className="bv-rep-check-label">{locale === 'en' ? c.labelEn : c.labelRu}</span>
                      <span className="bv-rep-check-fact">
                        {locale === 'en' ? c.actualTextEn : c.actualTextRu} · {L('цель', 'target')}:{' '}
                        {locale === 'en' ? c.targetTextEn : c.targetTextRu}
                      </span>
                      <span className={`bv-rep-check-status bv-rep-check-status--${c.status}`}>
                        {repCheckStatusIcon(c.status)} {repCheckStatusText(c.status, locale)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {analysis.mainError && (
                <div className="bv-rep-main-error" data-testid="biomech-rep-main-error">
                  <b>{L('Главная повторяющаяся ошибка', 'Main recurring error')}:</b>{' '}
                  {locale === 'en' ? analysis.mainError.labelEn : analysis.mainError.labelRu} (×
                  {analysis.mainError.count}) · {locale === 'en' ? analysis.mainError.cueEn : analysis.mainError.cueRu}
                </div>
              )}

              {analysis.fatigueSummary && analysis.fatigueSummary.repCount >= 2 && (
                <div
                  className={`bv-fatigue-card${analysis.fatigueSummary.degrading ? ' bv-fatigue-card--warn' : ''}`}
                  data-testid="biomech-fatigue-drift"
                >
                  <div className="bv-fatigue-head">
                    <b>
                      {L('Дрейф утомления по повторам', 'Multi-rep fatigue drift')} ({analysis.fatigueSummary.repCount})
                    </b>
                    <span className="bv-fatigue-summary-pill">
                      {L('VL макс.', 'Max VL')} {analysis.fatigueSummary.maxVelocityLossPct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="bv-fatigue-note">
                    {locale === 'en' ? analysis.fatigueSummary.noteEn : analysis.fatigueSummary.noteRu}
                  </div>
                  {(() => {
                    const repList = vbtReps ?? [];
                    const frameList = frames ?? [];
                    const firstVbt = repList[0];
                    const lastVbt = repList[repList.length - 1];
                    const rep1Pts =
                      firstVbt && frameList.length
                        ? frameList.filter((f) => f.tMs >= firstVbt.startMs && f.tMs <= firstVbt.endMs)
                        : [];
                    const lastPts =
                      lastVbt && repList.length >= 2 && frameList.length
                        ? frameList.filter((f) => f.tMs >= lastVbt.startMs && f.tMs <= lastVbt.endMs)
                        : [];
                    if (rep1Pts.length < 2 || lastPts.length < 2) return null;
                    const xs = [...rep1Pts.map((p) => p.barXCm), ...lastPts.map((p) => p.barXCm)];
                    const ys = [...rep1Pts.map((p) => p.barYCm), ...lastPts.map((p) => p.barYCm)];
                    const minX = Math.min(...xs);
                    const maxX = Math.max(...xs);
                    const minY = Math.min(...ys);
                    const maxY = Math.max(...ys);
                    const spanX = Math.max(8, maxX - minX);
                    const spanY = Math.max(8, maxY - minY);
                    const sw = 260;
                    const sh = 140;
                    const pad = 16;
                    const mx = (x: number) => pad + ((x - minX) / spanX) * (sw - pad * 2);
                    const my = (y: number) => sh - pad - ((y - minY) / spanY) * (sh - pad * 2);
                    const p1 = rep1Pts.map((p) => `${mx(p.barXCm).toFixed(1)},${my(p.barYCm).toFixed(1)}`).join(' ');
                    const pN = lastPts.map((p) => `${mx(p.barXCm).toFixed(1)},${my(p.barYCm).toFixed(1)}`).join(' ');
                    return (
                      <div className="bv-fatigue-svg-wrap">
                        <svg
                          viewBox={`0 0 ${sw} ${sh}`}
                          className="bv-fatigue-svg"
                          data-testid="biomech-fatigue-overlay-svg"
                          role="img"
                          aria-label={L(
                            'Сравнение траектории грифа: повтор 1 против последнего',
                            'Bar path overlay: rep 1 vs last rep',
                          )}
                        >
                          <polyline fill="none" stroke="#22c55e" strokeWidth={2.2} points={p1} />
                          <polyline fill="none" stroke="#f97316" strokeWidth={2} strokeDasharray="5 3" points={pN} />
                        </svg>
                        <div className="bv-fatigue-legend">
                          <span style={{ color: '#22c55e' }}>━ {L('Повтор 1 (свежий)', 'Rep 1 (fresh)')}</span>
                          <span style={{ color: '#f97316' }}>
                            ┄ {L(`Повтор ${repList.length} (утомл.)`, `Rep ${repList.length} (fatigued)`)}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                  {analysis.fatigueDrift.length >= 2 && (
                    <div className="bv-fatigue-table">
                      <div className="bv-fatigue-row bv-fatigue-row--head">
                        <span>{L('Повт.', 'Rep')}</span>
                        <span>VL%</span>
                        <span>{L('Глуб.', 'Depth')}</span>
                        <span>{L('Наклон', 'Lean')}</span>
                        <span>{L('Дрейф', 'Drift')}</span>
                      </div>
                      {analysis.fatigueDrift.map((pt) => (
                        <div key={pt.repIndex} className={`bv-fatigue-row bv-fatigue-row--${pt.level}`}>
                          <span>#{pt.repIndex + 1}</span>
                          <span>{pt.velocityLossPct.toFixed(1)}%</span>
                          <span>
                            {pt.depthDriftCm > 0 ? '+' : ''}
                            {pt.depthDriftCm.toFixed(1)} {L('см', 'cm')}
                          </span>
                          <span>
                            {pt.torsoLeanDriftDeg == null
                              ? '—'
                              : `${pt.torsoLeanDriftDeg > 0 ? '+' : ''}${pt.torsoLeanDriftDeg.toFixed(1)}°`}
                          </span>
                          <span>
                            {pt.barDriftDeltaCm == null
                              ? '—'
                              : `${pt.barDriftDeltaCm > 0 ? '+' : ''}${pt.barDriftDeltaCm.toFixed(1)} ${L('см', 'cm')}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="bv-fatigue-diagnosis" data-testid="biomech-fatigue-diagnosis">
                    {(() => {
                      const fs = analysis.fatigueSummary;
                      const hints: string[] = [];
                      if (fs.maxTorsoLeanDriftDeg != null && fs.maxTorsoLeanDriftDeg >= 5) {
                        hints.push(
                          L(
                            'Компенсация наклоном корпуса: при утомлении квадрицепсов нагрузка смещается на поясницу/разгибатели.',
                            'Torso-lean compensation: load shifts toward lumbar/posterior chain as quadriceps fatigue.',
                          ),
                        );
                      }
                      if (fs.maxDepthDropCm <= -3) {
                        hints.push(
                          L(
                            'Укорочение амплитуды к концу подхода — снижайте вес или фиксируйте паузу внизу.',
                            'ROM shortening late in the set — reduce load or enforce a controlled bottom pause.',
                          ),
                        );
                      }
                      if (fs.maxBarDriftDeltaCm != null && fs.maxBarDriftDeltaCm >= 2.5) {
                        hints.push(
                          L(
                            'Рост горизонтального дрейфа грифа — ослабляется стабилизация кора и баланса стопы.',
                            'Increasing horizontal bar drift — core bracing and foot-balance control are declining.',
                          ),
                        );
                      }
                      if (fs.maxVelocityLossPct >= 20) {
                        hints.push(
                          L(
                            'Зона высокого нервно-мышечного утомления (VL ≥ 20%).',
                            'High neuromuscular fatigue zone (VL ≥ 20%).',
                          ),
                        );
                      }
                      return hints.length
                        ? hints.join(' ')
                        : L(
                            'Техника стабильна по всем повторам подхода — критических компенсаций не выявлено.',
                            'Technique remained stable across the set — no critical compensations detected.',
                          );
                    })()}
                  </div>
                </div>
              )}

              {rep1 && rep && (rep.repIndex > 0 || goldenSession) && (
                <div
                  data-testid="biomech-rep-compare"
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 10,
                    borderWidth: 1,
                    borderStyle: 'solid',
                    borderColor: 'var(--bv-line, rgba(96,165,250,0.22))',
                    background: 'rgba(13,26,46,0.6)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    fontSize: 11.5,
                  }}
                >
                  <div style={{ fontWeight: 800, color: 'var(--bv-cyan, #38bdf8)' }}>
                    {rep.repIndex > 0
                      ? L(
                          `⇄ Сравнение: Повтор 1 vs Повтор ${rep.repIndex + 1}`,
                          `⇄ Compare: Rep 1 vs Rep ${rep.repIndex + 1}`,
                        )
                      : L('⇄ Сравнение с эталоном', '⇄ Compare vs Golden Reference')}
                  </div>
                  {rep.repIndex > 0 && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', color: 'var(--bv-text, #e6f0ff)' }}>
                      <span>
                        {L('Балл', 'Score')}: {rep1.score ?? '—'} → {rep.score ?? '—'}
                        {rep1.score != null && rep.score != null
                          ? ` (${rep.score - rep1.score >= 0 ? '+' : ''}${rep.score - rep1.score})`
                          : ''}
                      </span>
                      <span>
                        {L('Пик. скорость', 'Peak speed')}: {fmtRepSpeed(rep1.timings.peakSpeedMps, locale)} →{' '}
                        {fmtRepSpeed(rep.timings.peakSpeedMps, locale)} {L('м/с', 'm/s')}
                      </span>
                      <span>
                        {L('Подъём', 'Pull')}: {fmtRepSeconds(rep1.timings.pullMs, locale)} →{' '}
                        {fmtRepSeconds(rep.timings.pullMs, locale)} {L('с', 's')}
                      </span>
                    </div>
                  )}
                  {goldenSession && (
                    <div style={{ color: 'var(--bv-muted, #8fa6c5)' }}>
                      {L('Золотой эталон', 'Golden Reference')}: {goldenSession.score}/100
                      {goldenSession.mcv != null ? ` · MCV ${goldenSession.mcv.toFixed(2)} ${L('м/с', 'm/s')}` : ''}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <div className="bv-note bv-rep-note" data-testid="biomech-rep-note">
            {noteText}
          </div>
        </>
      )}
    </div>
  );
};

const ScoreBar: React.FC<{ label: string; value: number }> = ({ label, value }) => {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <div className="bv-comp">
      <div className="bv-comp-head">
        <span>{label}</span>
        <b>{Math.round(pct)}</b>
      </div>
      <div className="bv-bar">
        <span className={`bv-bar-fill ${compClass(pct)}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

const Metric: React.FC<{ label: string; value: string; testId?: string }> = ({ label, value, testId }) => (
  <div className="bv-metric" data-testid={testId}>
    <div className="bv-metric-label">{label}</div>
    <div className="bv-metric-value">{value}</div>
  </div>
);

// ═══════════════════════════════════════════════════════════════════════════
// Wave 2: Переиспользуемые Pro-дашборды дисциплин (ББ / ПЛ / ТА) и 6-точечный CoP
// Используются и в BiomechanicsVideoPanel, и в BiomechanicsLabHub (0 дублирования).
// ═══════════════════════════════════════════════════════════════════════════

const DASH_CARD_STYLE: React.CSSProperties = {
  padding: 12,
  borderRadius: 14,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'rgba(96, 165, 250, 0.22)',
  background: 'rgba(11, 22, 40, 0.84)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};

const DASH_PILL_BTN: React.CSSProperties = {
  minHeight: 44,
  padding: '6px 12px',
  borderRadius: 10,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'rgba(56, 189, 248, 0.45)',
  background: 'rgba(56, 189, 248, 0.14)',
  color: '#e6f0ff',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

const ROM_PALETTE = ['#38bdf8', '#34d399', '#f5b942', '#f472b6'] as const;

export const BbProDashboard: React.FC<{
  report: BbSessionReport;
  lengthenedPartials: boolean;
  onToggleLengthened: () => void;
}> = ({ report, lengthenedPartials, onToggleLengthened }) => {
  const { locale, L } = useBiomechT();
  const pts = report.resistanceVsLengthCurve;
  const w = 280;
  const h = 110;
  const pad = 12;
  const resPath = pts
    .map((p, i) => {
      const x = pad + (i / Math.max(1, pts.length - 1)) * (w - pad * 2);
      const y = h - pad - (Math.max(0, Math.min(100, p.resistancePct)) / 100) * (h - pad * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const lenPath = pts
    .map((p, i) => {
      const x = pad + (i / Math.max(1, pts.length - 1)) * (w - pad * 2);
      const lenPct = Math.max(0, Math.min(100, p.lengthNorm * 100));
      const y = h - pad - (lenPct / 100) * (h - pad * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const [stStart, stEnd] = report.stretchZonePhaseRange;
  const stretchX = pad + (Math.max(0, Math.min(100, stStart)) / 100) * (w - pad * 2);
  const stretchW = Math.max(4, ((Math.max(stStart, stEnd) - stStart) / 100) * (w - pad * 2));
  const romPts = report.bottomToTop?.romCurvePoints ?? [];
  const top4 = report.rankedMuscles.slice(0, 4);

  return (
    <div style={DASH_CARD_STYLE} data-testid="biomech-bb-pro-dashboard">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: '#e6f0ff' }}>
          💪 {L('ББ Pro · Гипертрофия и профиль сопротивления', 'BB Pro · Hypertrophy & resistance profile')}
        </div>
        <button
          type="button"
          data-testid="biomech-bb-lengthened-toggle"
          aria-pressed={lengthenedPartials}
          onClick={onToggleLengthened}
          style={{
            ...DASH_PILL_BTN,
            borderColor: lengthenedPartials ? '#34d399' : 'rgba(96,165,250,0.3)',
            background: lengthenedPartials ? 'rgba(52,211,153,0.18)' : 'rgba(13,26,46,0.7)',
          }}
        >
          {lengthenedPartials
            ? L('✓ Lengthened Partials: ВКЛ', '✓ Lengthened Partials: ON')
            : L('Lengthened Partials: ВЫКЛ', 'Lengthened Partials: OFF')}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))', gap: 6 }}>
        <Metric label="SMH" value={`${Math.round(report.smh.smhIndex)}/100 · ${report.smh.zone}`} />
        <Metric
          label={L('Разворот', 'Turnaround')}
          value={
            report.turnaround.type === 'PAUSE'
              ? L('Пауза', 'Pause')
              : report.turnaround.type === 'BOUNCE'
                ? L('Отбив', 'Bounce')
                : 'Touch&Go'
          }
        />
        <Metric label={L('Инерция', 'Momentum')} value={`${Math.round(report.momentumRatioPct)}%`} />
        <Metric
          label={L('Эффект. TUT', 'Effective TUT')}
          value={`${report.effectiveTutSec.toFixed(1)}/${report.totalDurationSec.toFixed(1)} ${L('с', 's')}`}
        />
        <Metric label="SFR" value={report.sfr.toFixed(2)} />
        <Metric label={L('Стим. повторы', 'Stimulating reps')} value={String(report.stimulatingRepsCount)} />
      </div>

      {pts.length >= 2 && (
        <div data-testid="biomech-bb-smh-svg">
          <div style={{ fontSize: 11, color: '#8fa6c5', marginBottom: 4 }}>
            {L(
              'Сопротивление (голубой) vs Длина волокна (зелёный) · зона растяжения SMH (янтарь)',
              'Resistance (cyan) vs Fiber length (green) · SMH stretch zone (amber)',
            )}
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', maxWidth: 360, height: 110, display: 'block' }}>
            <rect x={stretchX} y={pad} width={stretchW} height={h - pad * 2} fill="rgba(245,185,66,0.16)" rx={4} />
            <path d={resPath} fill="none" stroke="#38bdf8" strokeWidth={2.2} />
            <path d={lenPath} fill="none" stroke="#34d399" strokeWidth={2} strokeDasharray="4 3" />
          </svg>
        </div>
      )}

      {report.rankedMuscles.length > 0 && (
        <div data-testid="biomech-bb-ranked-muscles">
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#e6f0ff', marginBottom: 4 }}>
            {L(
              `Ранжирование пучков «Больше → Меньше» (Σ = ${report.bottomToTop?.totalSharePct.toFixed(1) ?? '100.0'}%)`,
              `Ranked Muscle Load (High → Low · Σ = ${report.bottomToTop?.totalSharePct.toFixed(1) ?? '100.0'}%)`,
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {report.rankedMuscles.slice(0, 8).map((row, idx) => (
              <div
                key={row.bundleId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  fontSize: 11,
                  padding: '3px 6px',
                  borderRadius: 8,
                  background: 'rgba(5,11,22,0.45)',
                }}
              >
                <span style={{ color: '#e6f0ff', fontWeight: 700 }}>
                  {idx + 1}. {bundleDisplayName(locale, row.bundleId, row.nameRu)}
                </span>
                <span style={{ color: '#38bdf8', fontWeight: 800 }}>
                  {row.relativeSharePct.toFixed(1)}% · B {Math.round(row.bottomSharePct)} / M{' '}
                  {Math.round(row.midSharePct)} / T {Math.round(row.topSharePct)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {romPts.length >= 2 && top4.length > 0 && (
        <div data-testid="biomech-bb-rom-svg">
          <div style={{ fontSize: 11, color: '#8fa6c5', marginBottom: 4 }}>
            {L('Профиль нагрузки Bottom → Mid → Top ROM (%)', 'Load profile Bottom → Mid → Top ROM (%)')}
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', maxWidth: 360, height: 104, display: 'block' }}>
            {top4.map((m, mi) => {
              const d = romPts
                .map((pt, pi) => {
                  const x = pad + (pi / Math.max(1, romPts.length - 1)) * (w - pad * 2);
                  const val = Math.max(0, Math.min(100, pt.sharesPct[m.bundleId] ?? 0));
                  const y = h - pad - (val / 100) * (h - pad * 2);
                  return `${pi === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(' ');
              return <path key={m.bundleId} d={d} fill="none" stroke={ROM_PALETTE[mi % 4]} strokeWidth={2} />;
            })}
          </svg>
        </div>
      )}

      <div style={{ fontSize: 11, color: '#8fa6c5' }}>{locale === 'en' ? report.summaryEn : report.summaryRu}</div>
    </div>
  );
};

export const PlProDashboard: React.FC<{
  report: PlJudgeLightsReport;
  onOpenAccessory?: (slug: string) => void;
  onSpeakCommands?: () => void;
}> = ({ report, onOpenAccessory, onSpeakCommands }) => {
  const { locale, L } = useBiomechT();
  const lvpPts = report.lvp.points;
  const w = 260;
  const h = 96;
  const pad = 14;
  const maxLoad = Math.max(100, ...lvpPts.map((p) => p.loadKg), report.lvp.oneRmDayKg);
  const maxVel = Math.max(1.2, ...lvpPts.map((p) => p.velocityMps));

  return (
    <div style={DASH_CARD_STYLE} data-testid="biomech-pl-pro-dashboard">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: '#e6f0ff' }}>
          🏋️ {L('ПЛ Pro · Судейство IPF/WRPF и план подходов', 'PL Pro · IPF/WRPF judging & attempt planner')}
        </div>
        {onSpeakCommands && (
          <button type="button" data-testid="biomech-pl-audio-toggle" onClick={onSpeakCommands} style={DASH_PILL_BTN}>
            📣 {L('Команды судьи', 'Referee commands')}
          </button>
        )}
      </div>

      {/* 3 White / Red IPF/WRPF Referee Lights */}
      <div
        data-testid="biomech-pl-lights"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          padding: '8px 10px',
          borderRadius: 10,
          background: 'rgba(5,11,22,0.55)',
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          {report.lightDetails.map((lt) => (
            <span
              key={lt.position}
              title={locale === 'en' ? lt.labelEn : lt.labelRu}
              style={{
                width: 24,
                height: 24,
                borderRadius: 999,
                display: 'inline-block',
                background: lt.white ? '#f8fafc' : '#ef4444',
                boxShadow: lt.white ? '0 0 10px rgba(248,250,252,0.65)' : '0 0 10px rgba(239,68,68,0.65)',
                border: '2px solid rgba(15,23,42,0.9)',
              }}
            />
          ))}
        </div>
        <b style={{ color: report.verdict === 'GOOD_LIFT' ? '#34d399' : '#f87171', fontSize: 12.5 }}>
          {report.verdict === 'GOOD_LIFT' ? 'GOOD LIFT' : 'NO LIFT'}
        </b>
        {report.depthCm != null && (
          <span style={{ fontSize: 11, color: '#8fa6c5' }}>
            {L('Глубина', 'Depth')}: {report.depthCm.toFixed(1)} {L('см', 'cm')}
          </span>
        )}
        {report.pauseMs != null && (
          <span style={{ fontSize: 11, color: '#8fa6c5' }}>
            {L('Пауза', 'Pause')}: {Math.round(report.pauseMs)} {L('мс', 'ms')}
          </span>
        )}
      </div>

      {report.violations.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {report.violations.map((v, i) => (
            <div key={`${v.code}-${i}`} style={{ fontSize: 11.5, color: '#f87171' }}>
              ✗ {locale === 'en' ? v.labelEn : v.label} ({Math.round(v.timeMs)} {L('мс', 'ms')})
            </div>
          ))}
        </div>
      )}

      {report.stickingPoint && report.stickingPoint.detected && (
        <div
          data-testid="biomech-pl-sticking"
          style={{
            padding: '6px 8px',
            borderRadius: 8,
            background: 'rgba(245,185,66,0.1)',
            border: '1px solid rgba(245,185,66,0.35)',
            fontSize: 11.5,
          }}
        >
          <b>{L('Мёртвая точка', 'Sticking point')}:</b>{' '}
          {locale === 'en' ? report.stickingPoint.labelEn : report.stickingPoint.labelRu} ·{' '}
          {Math.round(report.stickingPoint.phasePct)}% ({report.stickingPoint.minVelocityMps.toFixed(2)}{' '}
          {L('м/с', 'm/s')})
        </div>
      )}

      {report.accessoryRecommendations.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {report.accessoryRecommendations.slice(0, 3).map((acc) => (
            <button
              key={acc.slug}
              type="button"
              data-testid={`biomech-pl-accessory-${acc.slug}`}
              onClick={() => onOpenAccessory?.(acc.slug)}
              style={DASH_PILL_BTN}
            >
              🧬 {locale === 'en' ? acc.titleEn : acc.titleRu} → 3D
            </button>
          ))}
        </div>
      )}

      {/* LVP Regression SVG + 3-Attempt Planner */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="biomech-pl-lvp">
        <div style={{ fontSize: 11.5, fontWeight: 800, color: '#e6f0ff' }}>
          LVP · {L('1ПМ дня', 'Daily 1RM')}: {Math.round(report.lvp.oneRmDayKg)} {L('кг', 'kg')} ·{' '}
          {L('Попытки 90/96/101%', 'Attempts 90/96/101%')}:{' '}
          <span style={{ color: '#38bdf8' }}>
            {report.lvp.attempts.attemptsKg.join(' / ')} {L('кг', 'kg')}
          </span>
        </div>
        {lvpPts.length >= 1 && (
          <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', maxWidth: 320, height: 96, display: 'block' }}>
            <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="rgba(148,163,184,0.35)" />
            <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="rgba(148,163,184,0.35)" />
            {lvpPts.map((pt, i) => {
              const x = pad + (pt.loadKg / maxLoad) * (w - pad * 2);
              const y = h - pad - (pt.velocityMps / maxVel) * (h - pad * 2);
              return <circle key={i} cx={x} cy={y} r={4} fill="#38bdf8" />;
            })}
          </svg>
        )}
      </div>

      <div style={{ fontSize: 11, color: '#8fa6c5' }}>{locale === 'en' ? report.summaryEn : report.summaryRu}</div>
    </div>
  );
};

const WL_PHASE_COLORS: Record<string, string> = {
  FIRST_PULL: '#38bdf8',
  KNEE_PASS: '#a78bfa',
  SECOND_PULL: '#f5b942',
  TURNOVER: '#f97316',
  FIXATION: '#34d399',
  first_pull: '#38bdf8',
  transition: '#a78bfa',
  second_pull: '#f5b942',
  turnover: '#f97316',
  catch: '#34d399',
};

export const WlProDashboard: React.FC<{ report: WlAnalysis }> = ({ report }) => {
  const { locale, L } = useBiomechT();
  const sPts = report.sCurvePoints ?? [];
  const w = 260;
  const h = 104;
  const pad = 12;
  const xs = sPts.map((p) => p.xCm);
  const ys = sPts.map((p) => p.yCm);
  const minX = xs.length ? Math.min(...xs) - 5 : -15;
  const maxX = xs.length ? Math.max(...xs) + 5 : 15;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxY = ys.length ? Math.max(...ys, minY + 10) : 160;
  const maxPow = Math.max(100, ...sPts.map((p) => p.powerW));

  return (
    <div style={DASH_CARD_STYLE} data-testid="biomech-wl-pro-dashboard">
      <div style={{ fontSize: 13, fontWeight: 900, color: '#e6f0ff' }}>
        🥇 {L('ТА Pro · 5 фаз, S-траектория и мощность', 'WL Pro · 5 phases, S-curve & power output')}
      </div>

      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} data-testid="biomech-wl-phases">
        {report.phases.map((p) => (
          <span
            key={p.name}
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              padding: '3px 7px',
              borderRadius: 999,
              background: 'rgba(5,11,22,0.55)',
              border: `1px solid ${WL_PHASE_COLORS[p.name] ?? '#38bdf8'}`,
              color: WL_PHASE_COLORS[p.name] ?? '#38bdf8',
            }}
          >
            {p.name} · {Math.round(Math.max(0, p.endMs - p.startMs))} {L('мс', 'ms')}
          </span>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))', gap: 6 }}>
        <Metric label="Bar Loop" value={`${report.barLoopCm.toFixed(1)} ${L('см', 'cm')}`} />
        <Metric label={L('Пик высоты', 'Peak height')} value={`${Math.round(report.peakHeightPctBodyHeight)}%`} />
        <Metric label={L('Подрыв', 'Turnover')} value={`${Math.round(report.turnoverMs)} ${L('мс', 'ms')}`} />
        <Metric label={L('Уход (Drop)', 'Catch drop')} value={`${report.catchDropCm.toFixed(1)} ${L('см', 'cm')}`} />
        <Metric
          label={L('Мощность пик', 'Peak power')}
          value={`${Math.round(report.power.peakPowerW)} ${L('Вт', 'W')} (${report.power.peakRelativePowerWkg.toFixed(1)} ${L('Вт/кг', 'W/kg')})`}
        />
        <Metric
          label="Scoop"
          value={
            report.scoopDetected ? `${L('Да', 'Yes')} (${Math.round(report.scoopKneeRebendDeg ?? 0)}°)` : L('Нет', 'No')
          }
        />
      </div>

      {sPts.length >= 2 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
          <div data-testid="biomech-wl-scurve-svg">
            <div style={{ fontSize: 11, color: '#8fa6c5', marginBottom: 4 }}>
              {L('5-фазная S-траектория грифа', '5-phase barbell S-curve')}
            </div>
            <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 104, display: 'block' }}>
              {sPts.slice(1).map((pt, i) => {
                const prev = sPts[i];
                const x1 = pad + ((prev.xCm - minX) / Math.max(1, maxX - minX)) * (w - pad * 2);
                const y1 = h - pad - ((prev.yCm - minY) / Math.max(1, maxY - minY)) * (h - pad * 2);
                const x2 = pad + ((pt.xCm - minX) / Math.max(1, maxX - minX)) * (w - pad * 2);
                const y2 = h - pad - ((pt.yCm - minY) / Math.max(1, maxY - minY)) * (h - pad * 2);
                return (
                  <line
                    key={i}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={WL_PHASE_COLORS[pt.phaseName] ?? '#38bdf8'}
                    strokeWidth={2.4}
                  />
                );
              })}
            </svg>
          </div>
          <div data-testid="biomech-wl-power-svg">
            <div style={{ fontSize: 11, color: '#8fa6c5', marginBottom: 4 }}>
              {L('График мощности (Вт)', 'Power output chart (W)')}
            </div>
            <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 104, display: 'block' }}>
              <path
                d={sPts
                  .map((pt, i) => {
                    const x = pad + (i / Math.max(1, sPts.length - 1)) * (w - pad * 2);
                    const y = h - pad - (Math.max(0, pt.powerW) / maxPow) * (h - pad * 2);
                    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
                fill="none"
                stroke="#f5b942"
                strokeWidth={2.2}
              />
            </svg>
          </div>
        </div>
      )}

      {report.violations.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {report.violations.map((v, i) => (
            <div key={`${v.code}-${i}`} style={{ fontSize: 11.5, color: '#f5b942' }}>
              ⚠ {locale === 'en' ? (v.labelEn ?? v.label) : v.label} ({Math.round(v.timeMs)} {L('мс', 'ms')})
            </div>
          ))}
        </div>
      )}

      {report.splitJerk && (
        <div style={{ fontSize: 11.5, color: '#38bdf8' }}>
          Split Jerk: Dip {report.splitJerk.dipDepthCm} {L('см', 'cm')} · {report.splitJerk.dipToDriveMs}{' '}
          {L('мс', 'ms')} · {L('корпус', 'torso')} {report.splitJerk.torsoVerticalityDeg}° ·{' '}
          {L('передняя стопа', 'front foot')} {report.splitJerk.frontFootBalancePct}%
        </div>
      )}
    </div>
  );
};

export const FootCop6Card: React.FC<{ cop: FootCop6Point }> = ({ cop }) => {
  const { L } = useBiomechT();
  const dotColor = (pct: number) => (pct >= 28 ? '#f97316' : pct >= 16 ? '#38bdf8' : '#334155');
  const statusLabel =
    cop.balanceStatus === 'NEUTRAL'
      ? L('Нейтраль', 'Neutral')
      : cop.balanceStatus === 'PRONATED'
        ? L('Пронация (завал внутрь)', 'Pronated (inward roll)')
        : cop.balanceStatus === 'SUPINATED'
          ? L('Супинация', 'Supinated')
          : cop.balanceStatus === 'TOE_DIVE'
            ? L('Клевок на носки', 'Toe dive')
            : L('Смещение на пятки', 'Heel heavy');

  return (
    <div style={DASH_CARD_STYLE} data-testid="biomech-foot-cop6-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#e6f0ff' }}>
          🦶 {L('6-точечный CoP стоп (пятка · плюсна 1 · плюсна 5)', '6-point Foot CoP (heel · meta 1 · meta 5)')}
        </div>
        <span style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8' }}>
          {statusLabel} · {L('пронация', 'pronation')} {cop.anklePronationDeg.toFixed(1)}°
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <svg viewBox="0 0 180 96" style={{ width: 180, height: 96, flexShrink: 0 }}>
          {/* Left foot */}
          <rect
            x={22}
            y={8}
            width={46}
            height={80}
            rx={20}
            fill="rgba(56,189,248,0.08)"
            stroke="rgba(96,165,250,0.35)"
          />
          <circle cx={54} cy={26} r={8} fill={dotColor(cop.meta1LeftPct)} />
          <circle cx={34} cy={30} r={8} fill={dotColor(cop.meta5LeftPct)} />
          <circle cx={45} cy={72} r={9} fill={dotColor(cop.heelLeftPct)} />
          {/* Right foot */}
          <rect
            x={112}
            y={8}
            width={46}
            height={80}
            rx={20}
            fill="rgba(56,189,248,0.08)"
            stroke="rgba(96,165,250,0.35)"
          />
          <circle cx={126} cy={26} r={8} fill={dotColor(cop.meta1RightPct)} />
          <circle cx={146} cy={30} r={8} fill={dotColor(cop.meta5RightPct)} />
          <circle cx={135} cy={72} r={9} fill={dotColor(cop.heelRightPct)} />
        </svg>
        <div style={{ fontSize: 11, color: '#e6f0ff', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div>
            L: {L('пятка', 'heel')} <b>{Math.round(cop.heelLeftPct)}%</b> · M1 <b>{Math.round(cop.meta1LeftPct)}%</b> ·
            M5 <b>{Math.round(cop.meta5LeftPct)}%</b>
          </div>
          <div>
            R: {L('пятка', 'heel')} <b>{Math.round(cop.heelRightPct)}%</b> · M1 <b>{Math.round(cop.meta1RightPct)}%</b>{' '}
            · M5 <b>{Math.round(cop.meta5RightPct)}%</b>
          </div>
          <div style={{ color: '#8fa6c5' }}>
            {L('Индекс пронации', 'Pronation index')}: {cop.pronationIndex.toFixed(2)}
          </div>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════
// Wave 3: MuscleView 5-Star Rating Card & OpenSim Advanced Full-Body Physics
// ═══════════════════════════════════════════════════════════════════════════

export const ExerciseRatingCard: React.FC<{ rating: ExerciseBiomechRating }> = ({ rating }) => {
  const { locale, L } = useBiomechT();
  const fullStars = Math.round(rating.stars);
  const starStr = `${'★'.repeat(Math.max(1, Math.min(5, fullStars)))}${'☆'.repeat(Math.max(0, 5 - fullStars))}`;
  const gradeColor =
    rating.grade === 'S' ? '#34d399' : rating.grade === 'A' ? '#38bdf8' : rating.grade === 'B' ? '#f5b942' : '#f87171';

  return (
    <div style={DASH_CARD_STYLE} data-testid="biomech-muscleview-rating">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: '#e6f0ff' }}>
          ⭐ {L('Оценка биомеханики (4 критерия · 5★)', 'Biomechanics Rating (4 criteria · 5★)')}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: '#f5b942', fontSize: 14, letterSpacing: 1 }} aria-label={`${rating.stars}/5`}>
            {starStr}
          </span>
          <b style={{ color: gradeColor, fontSize: 13 }}>
            {rating.overall.toFixed(1)}/5.0 · {rating.grade}
          </b>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8 }}>
        {rating.criteria.map((c) => {
          const pct = Math.max(0, Math.min(100, (c.score / 5) * 100));
          return (
            <div
              key={c.key}
              style={{
                padding: '6px 8px',
                borderRadius: 10,
                background: 'rgba(5,11,22,0.48)',
                border: '1px solid rgba(96,165,250,0.16)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 800 }}>
                <span style={{ color: '#e6f0ff' }}>{locale === 'en' ? c.labelEn : c.labelRu}</span>
                <span style={{ color: '#38bdf8' }}>{c.score.toFixed(1)}/5</span>
              </div>
              <div
                style={{
                  height: 5,
                  borderRadius: 99,
                  background: 'rgba(255,255,255,0.08)',
                  marginTop: 4,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: pct >= 80 ? '#34d399' : pct >= 60 ? '#38bdf8' : '#f5b942',
                  }}
                />
              </div>
              <div style={{ fontSize: 10.5, color: '#8fa6c5', marginTop: 4 }}>
                {locale === 'en' ? c.rationaleEn : c.rationaleRu}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 11, color: '#8fa6c5' }}>{locale === 'en' ? rating.summaryEn : rating.summaryRu}</div>
    </div>
  );
};

export const AdvancedPhysicsCard: React.FC<{
  achilles: AchillesSplitResult;
  scapula: ScapulothoracicRhythmResult;
  pelvicHip: PelvicHipBiomechResult;
  spine: FullSpineMomentsResult;
}> = ({ achilles, scapula, pelvicHip, spine }) => {
  const { locale, L } = useBiomechT();
  const scapColor =
    scapula.status === 'IMPINGEMENT_RISK' ? '#f87171' : scapula.status === 'SHRUG_WARNING' ? '#f5b942' : '#34d399';
  const faiColor = pelvicHip.faiRisk === 'HIGH' ? '#f87171' : pelvicHip.faiRisk === 'MODERATE' ? '#f5b942' : '#34d399';

  return (
    <div style={DASH_CARD_STYLE} data-testid="biomech-advanced-physics">
      <div style={{ fontSize: 13, fontWeight: 900, color: '#e6f0ff' }}>
        🦴{' '}
        {L(
          'Расширенная физика полного тела (Ахилл · Лопатка · ТБС · Позвоночник)',
          'Advanced Full-Body Physics (Achilles · Scapula · Hip · Spine)',
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
        {/* 1. Achilles Gastroc vs Soleus Split */}
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(5,11,22,0.5)',
            border: '1px solid rgba(96,165,250,0.16)',
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#e6f0ff' }}>
            {L('Ахилл: Икроножная vs Камбаловидная', 'Achilles: Gastroc vs Soleus')}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginTop: 4 }}>
            <span style={{ color: '#38bdf8' }}>
              {L('Икроножная', 'Gastroc')} {achilles.gastrocnemiusPct.toFixed(0)}%
            </span>
            <span style={{ color: '#34d399' }}>
              {L('Камбаловидная', 'Soleus')} {achilles.soleusPct.toFixed(0)}%
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              height: 6,
              borderRadius: 99,
              overflow: 'hidden',
              marginTop: 4,
              background: 'rgba(255,255,255,0.08)',
            }}
          >
            <div style={{ width: `${achilles.gastrocnemiusPct}%`, background: '#38bdf8' }} />
            <div style={{ width: `${achilles.soleusPct}%`, background: '#34d399' }} />
          </div>
          <div style={{ fontSize: 10.5, color: '#8fa6c5', marginTop: 4 }}>
            {Math.round(achilles.totalAchillesForceN)} {L('Н', 'N')} ·{' '}
            {locale === 'en' ? achilles.noteEn : achilles.noteRu}
          </div>
        </div>

        {/* 2. Scapulothoracic 2:1 Rhythm */}
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(5,11,22,0.5)',
            border: '1px solid rgba(96,165,250,0.16)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 800 }}>
            <span style={{ color: '#e6f0ff' }}>{L('Лопаточно-плечевой ритм 2:1', 'Scapulothoracic 2:1 Rhythm')}</span>
            <span style={{ color: scapColor }}>{scapula.ratioGhToSt.toFixed(1)}:1</span>
          </div>
          <div style={{ fontSize: 11, color: '#e6f0ff', marginTop: 4 }}>
            GH {Math.round(scapula.glenohumeralDeg)}° · ST {Math.round(scapula.scapulothoracicDeg)}° ·{' '}
            {L('шраг', 'shrug')} +{scapula.shrugCm.toFixed(1)} {L('см', 'cm')}
          </div>
          <div style={{ fontSize: 10.5, color: '#8fa6c5', marginTop: 4 }}>
            {locale === 'en' ? scapula.noteEn : scapula.noteRu}
          </div>
        </div>

        {/* 3. Trendelenburg / Hip FAI */}
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(5,11,22,0.5)',
            border: '1px solid rgba(96,165,250,0.16)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 800 }}>
            <span style={{ color: '#e6f0ff' }}>
              {L('Таз (Тренделенбург) и ТБС (FAI)', 'Pelvis (Trendelenburg) & Hip FAI')}
            </span>
            <span style={{ color: faiColor }}>FAI: {pelvicHip.faiRisk}</span>
          </div>
          <div style={{ fontSize: 11, color: '#e6f0ff', marginTop: 4 }}>
            {L('Перекос таза', 'Pelvic drop')} {pelvicHip.pelvicDropDeg.toFixed(1)}° · {L('ТБС', 'Hip')}{' '}
            {Math.round(pelvicHip.hipFlexDeg)}°
          </div>
          <div style={{ fontSize: 10.5, color: '#8fa6c5', marginTop: 4 }}>
            {locale === 'en' ? pelvicHip.noteEn : pelvicHip.noteRu}
          </div>
        </div>

        {/* 4. Multi-segment Spine (C1-C7 / T1-T12 / L4-L5 / L5-S1) */}
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(5,11,22,0.5)',
            border: '1px solid rgba(96,165,250,0.16)',
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#e6f0ff' }}>
            {L('Позвоночник: C1–C7 · T1–T12 · L5–S1', 'Spine Moments: C1–C7 · T1–T12 · L5–S1')}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 4,
              fontSize: 11,
              marginTop: 4,
              color: '#e6f0ff',
            }}
          >
            <span>
              C1–C7: <b>{Math.round(spine.c1c7.momentNm)}</b> {L('Н·м', 'N·m')}
            </span>
            <span>
              T1–T12: <b>{Math.round(spine.t1t12.momentNm)}</b> {L('Н·м', 'N·m')}
            </span>
            <span>
              L4–L5: <b>{Math.round(spine.l4l5.momentNm)}</b> {L('Н·м', 'N·m')}
            </span>
            <span>
              L5–S1: <b>{Math.round(spine.l5s1.momentNm)}</b> {L('Н·м', 'N·m')}
            </span>
          </div>
          <div style={{ fontSize: 10.5, color: '#8fa6c5', marginTop: 4 }}>
            {locale === 'en' ? spine.noteEn : spine.noteRu}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BiomechanicsVideoPanel;
