/**
 * BiomechanicsMotionSim.tsx — «Motion Studio»: панель полного тела (35 суставов / 65 DOF / 107 пучков, 8/8 регионов)
 * в «Интеллектуальных тренировках». Референс — тёмный blueprint-аналитический workspace:
 *  - шапка-хлебные крошки + чипы метрик (FULL_BODY, PULL-only, 35 суставов · 65 DOF, 107 пучков, 8/8 регионов);
 *  - табы-режимы (Сводка / Пучки / Суставы / Кривые / Методика) с клавиатурной навигацией;
 *  - слева крупная сцена: по умолчанию **HQ Open Anatomy 3D** (`BiomechanicsOpenAnatomy3D`:
 *    `open-anatomy-{male,female}.glb`, 147 структур / 41 группа мышц, слои, Heatmap групп из `FullBodyFrame`,
 *    выбор пучка/мышцы, raycast, подписи); переключатель «Кинематика» — риггированный `anatomy_athlete.glb`
 *    35 костей / 107 пучков (`BiomechanicsFullBody3D`, поза из `FullBodyFrame`, линии тяги PULL, ЦМ);
 *    инструменты: Метки / Тяга / ЦМ / Сетка / зум 1..2.2 / Fit; при недоступности WebGL/GLB — честный
 *    SVG-фолбэк 2D-проекции (одновременно активна одна WebGL-сцена);
 *  - справа инспектор (карточка выбранного пучка, фаза/сустав, порог тяги, список 31 пучка, таблица 20 строк
 *    суставов/DOF, аналитический график угла, методика и границы);
 *  - снизу таймлайн-транспорт (слайдер 0–100%, Play/Pause, ±1%, скорости 0.25/0.5/1, 6 фаз, prefers-reduced-motion);
 *  - постоянный футер-статус: каталог 35/107 и 8/8, поддержка движка 7/13, modelNote и дисклеймер.
 *
 * Детерминированно (без Math.random/Date.now), offline-first (без внешних URL и шрифтов).
 * Это модельная оценка / скрининг, не диагноз и не медицинская рекомендация; 2D-проекция — только
 * честный фолбэк, когда WebGL/GLB недоступны (не выдаётся за 3D-рендер).
 */
import React, { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  FULL_BODY_JOINTS,
  FULL_BODY_MUSCLES,
  getFullBodyCatalogStats,
  simulateFullBodyCurve,
  summarizeFullBodyDynamics,
  summarizeFullBodyFrame,
  summarizeFullBodyGravity,
  summarizeFullBodyKinematics,
  type FullBodyFrame,
  type FullBodyMotionSpec,
  type FullBodyMuscleFrame,
} from '../../../engines/biomechanics/full-body';
import { heatmapColor } from '../../../engines/biomechanics/muscles';
import { normalizeAnthropometry } from '../../../engines/biomechanics/anthropometry';
import {
  formatDofRomReference,
  getDofRomReference,
  ROM_REFERENCE_COVERAGE,
  ROM_REFERENCE_DISCLAIMER_EN,
  ROM_REFERENCE_DISCLAIMER_RU,
} from '../../../engines/biomechanics/rom-reference';
import type { Anthropometry } from '../../../engines/biomechanics/types';
import rawStraightPunchSpec from '../../../data/biomechanics/motion-sim/straight-punch.spec.json';
import rawStepUpSpec from '../../../data/biomechanics/motion-sim/step-up.spec.json';
import rawBarbellBackSquatSpec from '../../../data/biomechanics/motion-sim/barbell-back-squat.spec.json';
import rawBarbellBenchPressSpec from '../../../data/biomechanics/motion-sim/barbell-bench-press.spec.json';
import rawBarbellDeadliftSpec from '../../../data/biomechanics/motion-sim/barbell-deadlift.spec.json';
import rawFrontSquatSpec from '../../../data/biomechanics/motion-sim/front-squat.spec.json';
import rawRomanianDeadliftSpec from '../../../data/biomechanics/motion-sim/romanian-deadlift.spec.json';
import rawSumoDeadliftSpec from '../../../data/biomechanics/motion-sim/sumo-deadlift.spec.json';
import rawOverheadPressSpec from '../../../data/biomechanics/motion-sim/overhead-press.spec.json';
import rawInclineBenchPressSpec from '../../../data/biomechanics/motion-sim/incline-bench-press.spec.json';
import rawBarbellRowSpec from '../../../data/biomechanics/motion-sim/barbell-row.spec.json';
import rawPullUpSpec from '../../../data/biomechanics/motion-sim/pull-up.spec.json';
import rawParallelBarDipSpec from '../../../data/biomechanics/motion-sim/parallel-bar-dip.spec.json';
import rawDumbbellLateralRaiseSpec from '../../../data/biomechanics/motion-sim/dumbbell-lateral-raise.spec.json';
import rawBulgarianSplitSquatSpec from '../../../data/biomechanics/motion-sim/bulgarian-split-squat.spec.json';
import rawSnatchSpec from '../../../data/biomechanics/motion-sim/snatch.spec.json';
import rawCleanAndJerkSpec from '../../../data/biomechanics/motion-sim/clean-and-jerk.spec.json';
import rawBarbellCurlSpec from '../../../data/biomechanics/motion-sim/barbell-curl.spec.json';
import rawLegPressSpec from '../../../data/biomechanics/motion-sim/leg-press.spec.json';
import rawHipThrustSpec from '../../../data/biomechanics/motion-sim/hip-thrust.spec.json';
import rawCableFlySpec from '../../../data/biomechanics/motion-sim/cable-fly.spec.json';
import rawTricepsPushdownSpec from '../../../data/biomechanics/motion-sim/triceps-pushdown.spec.json';
import rawArmwrestlingToprollSpec from '../../../data/biomechanics/motion-sim/armwrestling-toproll.spec.json';
import rawArmwrestlingHookSpec from '../../../data/biomechanics/motion-sim/armwrestling-hook.spec.json';
import rawLegExtensionSpec from '../../../data/biomechanics/motion-sim/leg-extension.spec.json';
import rawSeatedLegCurlSpec from '../../../data/biomechanics/motion-sim/seated-leg-curl.spec.json';
import rawLatPulldownSpec from '../../../data/biomechanics/motion-sim/lat-pulldown.spec.json';
import rawFacePullSpec from '../../../data/biomechanics/motion-sim/face-pull.spec.json';
import rawSeatedCableRowSpec from '../../../data/biomechanics/motion-sim/seated-cable-row.spec.json';
import rawHammerCurlSpec from '../../../data/biomechanics/motion-sim/hammer-curl.spec.json';
import rawSkullcrusherSpec from '../../../data/biomechanics/motion-sim/skullcrusher.spec.json';
import rawStandingCalfRaiseSpec from '../../../data/biomechanics/motion-sim/standing-calf-raise.spec.json';
import rawBarbellShrugSpec from '../../../data/biomechanics/motion-sim/barbell-shrug.spec.json';
import rawHackSquatSpec from '../../../data/biomechanics/motion-sim/hack-squat.spec.json';
import rawGobletSquatSpec from '../../../data/biomechanics/motion-sim/goblet-squat.spec.json';
import rawHyperextension45Spec from '../../../data/biomechanics/motion-sim/hyperextension-45.spec.json';
import rawLyingLegCurlSpec from '../../../data/biomechanics/motion-sim/lying-leg-curl.spec.json';
import rawDumbbellBenchPressSpec from '../../../data/biomechanics/motion-sim/dumbbell-bench-press.spec.json';
import rawDeclineBenchPressSpec from '../../../data/biomechanics/motion-sim/decline-bench-press.spec.json';
import rawDumbbellChestFlySpec from '../../../data/biomechanics/motion-sim/dumbbell-chest-fly.spec.json';
import rawPecDeckFlySpec from '../../../data/biomechanics/motion-sim/pec-deck-fly.spec.json';
import rawTBarRowSpec from '../../../data/biomechanics/motion-sim/t-bar-row.spec.json';
import rawWalkingLungeSpec from '../../../data/biomechanics/motion-sim/walking-lunge.spec.json';
import rawPreacherCurlSpec from '../../../data/biomechanics/motion-sim/preacher-curl.spec.json';
import rawBarbellBackSquatLowBarSpec from '../../../data/biomechanics/motion-sim/barbell-back-squat-low-bar.spec.json';
import rawPausedBackSquatSpec from '../../../data/biomechanics/motion-sim/paused-back-squat.spec.json';
import rawCompetitionBenchPressPausedSpec from '../../../data/biomechanics/motion-sim/competition-bench-press-paused.spec.json';
import rawDeficitDeadliftSpec from '../../../data/biomechanics/motion-sim/deficit-deadlift.spec.json';
import rawBlockPullDeadliftSpec from '../../../data/biomechanics/motion-sim/block-pull-deadlift.spec.json';
import rawPushPressSpec from '../../../data/biomechanics/motion-sim/push-press.spec.json';
import rawSplitJerkSpec from '../../../data/biomechanics/motion-sim/split-jerk.spec.json';
import rawSnatchPullSpec from '../../../data/biomechanics/motion-sim/snatch-pull.spec.json';
import rawDumbbellOneArmRowSpec from '../../../data/biomechanics/motion-sim/dumbbell-one-arm-row.spec.json';
import rawRearDeltFlySpec from '../../../data/biomechanics/motion-sim/rear-delt-fly.spec.json';
import rawUprightRowSpec from '../../../data/biomechanics/motion-sim/upright-row.spec.json';
import rawHangingLegRaiseSpec from '../../../data/biomechanics/motion-sim/hanging-leg-raise.spec.json';
import rawStrongmanLogPressSpec from '../../../data/biomechanics/motion-sim/strongman-log-press.spec.json';
import rawAtlasStoneLoadSpec from '../../../data/biomechanics/motion-sim/atlas-stone-load.spec.json';
import { representativeBundleIdForAnatomyKey, type AnatomySex } from '../../../data/biomechanics/open-anatomy-map';
import { getProfile } from '../../../core/profile-manager';
import { BiomechanicsFullBody3D, type FullBody3DLabel } from './BiomechanicsFullBody3D';
import { BiomechanicsOpenAnatomy3D } from './BiomechanicsOpenAnatomy3D';
import { BiomechanicsLiveAnatomy3D, type LiveAnatomyPickInfo } from './BiomechanicsLiveAnatomy3D';
import { retargetFullBodyFrameToHmr } from '../../../engines/biomechanics/hmr-retarget';
import { biomechT, useBiomechT, type Locale } from './BiomechanicsI18n';
import {
  motionEn,
  motionListEn,
  motionMuscleNoteEn,
  motionSimulationErrorEn,
  motionText,
} from './biomechanics-motion-en';
import { formatMuscleSourceBlock } from './biomechanics-muscle-source';
import './BiomechanicsMotionSim.css';

interface RawSimPhase {
  id?: string;
  labelRu?: string;
  labelEn?: string;
  phasePct?: number;
}

interface RawSimJoint {
  joint?: string;
  dof?: string;
  requiresEngineExtension?: boolean;
}

interface RawSimMuscle {
  bundleId?: string;
}

interface RawSimSpec {
  id?: string;
  slug?: string;
  titleRu?: string;
  titleEn?: string;
  sourceText?: string;
  sourceTextEn?: string;
  modelScope?: string;
  bodyCoverage?: string[];
  durationSec?: number;
  pullOnly?: boolean;
  phases?: RawSimPhase[];
  joints?: RawSimJoint[];
  muscles?: RawSimMuscle[];
  kineticChain?: string[];
  contacts?: Array<{ segment?: string; type?: string; side?: string }>;
  engineExtensions?: { joints?: string[]; dofs?: string[]; muscleBundles?: string[]; notes?: string };
  assumptions?: string[];
  assumptionsEn?: string[];
  limitations?: string[];
  limitationsEn?: string[];
}

interface MotionSpecEntry {
  /** Стабильный slug спецификации (поле `slug` из JSON; он же в data-testid опций `motion-spec-option-<slug>`). */
  slug: string;
  spec: FullBodyMotionSpec;
  raw: RawSimSpec;
  titleRu: string;
  titleEn: string;
  phases: PhaseEntry[];
  sourceTextEn: string;
  assumptions: string[];
  assumptionsEn: string[];
  limitations: string[];
  limitationsEn: string[];
  kineticChain: string[];
  supportedJoints: number;
  extensionJoints: number;
  /** Заявленные пучки в порядке кадра (FULL_BODY_MUSCLES) — первый активный для fallback выбора. */
  activeMuscleIds: string[];
  /** Заявленные суставы/DOF в порядке спецификации — первый заявленный для fallback выбора. */
  jointRefs: Array<{ joint: string; dof: string | null }>;
}

function buildSpecPhases(raw: RawSimSpec): PhaseEntry[] {
  return (raw.phases ?? [])
    .filter((p) => p && typeof p.phasePct === 'number' && Number.isFinite(p.phasePct))
    .map((p, i) => {
      const label = String(p.labelRu ?? '').trim() || `Фаза ${i + 1}`;
      return {
        id: String(p.id ?? `phase_${i}`),
        label,
        labelEn: String(p.labelEn ?? '').trim() || label,
        phasePct: Math.max(0, Math.min(100, Number(p.phasePct))),
      };
    });
}

function buildMotionSpecEntry(raw: RawSimSpec, fallbackSlug: string): MotionSpecEntry {
  const rawJoints: RawSimJoint[] = Array.isArray(raw.joints) ? raw.joints : [];
  const jointRefs = rawJoints
    .filter((j) => j && typeof j.joint === 'string' && j.joint.trim().length > 0)
    .map((j) => ({
      joint: String(j.joint),
      dof: typeof j.dof === 'string' && j.dof.trim().length > 0 ? String(j.dof) : null,
    }));
  const declaredIds = (Array.isArray(raw.muscles) ? raw.muscles : [])
    .map((m) => (m && typeof m.bundleId === 'string' ? m.bundleId : ''))
    .filter((id) => id.length > 0);
  const declaredSet = new Set(declaredIds);
  const catalogOrderedIds = FULL_BODY_MUSCLES.filter((m) => declaredSet.has(m.bundleId)).map((m) => m.bundleId);
  const activeMuscleIds = catalogOrderedIds.length > 0 ? catalogOrderedIds : Array.from(declaredSet);
  const slug = String(raw.slug ?? raw.id ?? fallbackSlug).trim() || fallbackSlug;
  const titleRu = raw.titleRu || 'Движение полного тела';
  return {
    slug,
    spec: raw as unknown as FullBodyMotionSpec,
    raw,
    titleRu,
    titleEn: raw.titleEn || titleRu,
    phases: buildSpecPhases(raw),
    sourceTextEn: typeof raw.sourceTextEn === 'string' ? raw.sourceTextEn : '',
    assumptions: Array.isArray(raw.assumptions) ? raw.assumptions.map(String) : [],
    assumptionsEn: Array.isArray(raw.assumptionsEn) ? raw.assumptionsEn.map(String) : [],
    limitations: Array.isArray(raw.limitations) ? raw.limitations.map(String) : [],
    limitationsEn: Array.isArray(raw.limitationsEn) ? raw.limitationsEn.map(String) : [],
    kineticChain: Array.isArray(raw.kineticChain) ? raw.kineticChain.map(String) : [],
    supportedJoints: rawJoints.filter((j) => j && j.requiresEngineExtension !== true).length,
    extensionJoints: rawJoints.filter((j) => j && j.requiresEngineExtension === true).length,
    activeMuscleIds,
    jointRefs,
  };
}

/**
 * Библиотека MovementSimSpec для Motion Studio: 58 валидированных FULL_BODY-спек из
 * `src/data/biomechanics/motion-sim/`. Дефолт — `straight-punch` (первый элемент, slug
 * `straight_punch_right`): счётчики 35/107/8, 31 пучок, 6 фаз и все прежние сводки сохраняются.
 */
const MOTION_SPEC_LIBRARY: MotionSpecEntry[] = [
  buildMotionSpecEntry(rawStraightPunchSpec as unknown as RawSimSpec, 'straight_punch_right'),
  buildMotionSpecEntry(rawStepUpSpec as unknown as RawSimSpec, 'step_up_right'),
  buildMotionSpecEntry(rawBarbellBackSquatSpec as unknown as RawSimSpec, 'barbell_back_squat_high_bar'),
  buildMotionSpecEntry(rawFrontSquatSpec as unknown as RawSimSpec, 'front_squat'),
  buildMotionSpecEntry(rawBarbellBenchPressSpec as unknown as RawSimSpec, 'barbell_bench_press_flat'),
  buildMotionSpecEntry(rawInclineBenchPressSpec as unknown as RawSimSpec, 'incline_bench_press_30_45'),
  buildMotionSpecEntry(rawBarbellDeadliftSpec as unknown as RawSimSpec, 'barbell_deadlift_conventional'),
  buildMotionSpecEntry(rawRomanianDeadliftSpec as unknown as RawSimSpec, 'romanian_deadlift'),
  buildMotionSpecEntry(rawSumoDeadliftSpec as unknown as RawSimSpec, 'sumo_deadlift'),
  buildMotionSpecEntry(rawOverheadPressSpec as unknown as RawSimSpec, 'overhead_press_standing'),
  buildMotionSpecEntry(rawBarbellRowSpec as unknown as RawSimSpec, 'barbell_row_bent_over'),
  buildMotionSpecEntry(rawPullUpSpec as unknown as RawSimSpec, 'pull_up_pronated'),
  buildMotionSpecEntry(rawParallelBarDipSpec as unknown as RawSimSpec, 'parallel_bar_dip'),
  buildMotionSpecEntry(rawDumbbellLateralRaiseSpec as unknown as RawSimSpec, 'dumbbell_lateral_raise'),
  buildMotionSpecEntry(rawBulgarianSplitSquatSpec as unknown as RawSimSpec, 'bulgarian_split_squat_dumbbell'),
  buildMotionSpecEntry(rawBarbellCurlSpec as unknown as RawSimSpec, 'barbell_curl_standing'),
  buildMotionSpecEntry(rawSnatchSpec as unknown as RawSimSpec, 'snatch'),
  buildMotionSpecEntry(rawCleanAndJerkSpec as unknown as RawSimSpec, 'clean_and_jerk'),
  buildMotionSpecEntry(rawLegPressSpec as unknown as RawSimSpec, 'leg_press_45'),
  buildMotionSpecEntry(rawHipThrustSpec as unknown as RawSimSpec, 'hip_thrust_barbell'),
  buildMotionSpecEntry(rawCableFlySpec as unknown as RawSimSpec, 'cable_crossover_fly'),
  buildMotionSpecEntry(rawTricepsPushdownSpec as unknown as RawSimSpec, 'triceps_pushdown_cable'),
  buildMotionSpecEntry(rawArmwrestlingToprollSpec as unknown as RawSimSpec, 'armwrestling_toproll_right'),
  buildMotionSpecEntry(rawArmwrestlingHookSpec as unknown as RawSimSpec, 'armwrestling_hook_right'),
  buildMotionSpecEntry(rawLegExtensionSpec as unknown as RawSimSpec, 'leg_extension_machine'),
  buildMotionSpecEntry(rawSeatedLegCurlSpec as unknown as RawSimSpec, 'leg_curl_seated'),
  buildMotionSpecEntry(rawLatPulldownSpec as unknown as RawSimSpec, 'lat_pulldown_chest'),
  buildMotionSpecEntry(rawFacePullSpec as unknown as RawSimSpec, 'face_pull_cable'),
  buildMotionSpecEntry(rawSeatedCableRowSpec as unknown as RawSimSpec, 'seated_cable_row'),
  buildMotionSpecEntry(rawHammerCurlSpec as unknown as RawSimSpec, 'hammer_curl_dumbbell'),
  buildMotionSpecEntry(rawSkullcrusherSpec as unknown as RawSimSpec, 'skullcrusher_ez'),
  buildMotionSpecEntry(rawStandingCalfRaiseSpec as unknown as RawSimSpec, 'standing_calf_raise'),
  buildMotionSpecEntry(rawBarbellShrugSpec as unknown as RawSimSpec, 'barbell_shrug'),
  buildMotionSpecEntry(rawHackSquatSpec as unknown as RawSimSpec, 'hack_squat_machine'),
  buildMotionSpecEntry(rawGobletSquatSpec as unknown as RawSimSpec, 'goblet_squat'),
  buildMotionSpecEntry(rawHyperextension45Spec as unknown as RawSimSpec, 'hyperextension_45'),
  buildMotionSpecEntry(rawLyingLegCurlSpec as unknown as RawSimSpec, 'leg_curl_lying'),
  buildMotionSpecEntry(rawDumbbellBenchPressSpec as unknown as RawSimSpec, 'dumbbell_bench_press_flat'),
  buildMotionSpecEntry(rawDeclineBenchPressSpec as unknown as RawSimSpec, 'decline_bench_press'),
  buildMotionSpecEntry(rawDumbbellChestFlySpec as unknown as RawSimSpec, 'dumbbell_chest_fly'),
  buildMotionSpecEntry(rawPecDeckFlySpec as unknown as RawSimSpec, 'pec_deck_fly'),
  buildMotionSpecEntry(rawTBarRowSpec as unknown as RawSimSpec, 't_bar_row'),
  buildMotionSpecEntry(rawWalkingLungeSpec as unknown as RawSimSpec, 'walking_lunge_dumbbell'),
  buildMotionSpecEntry(rawPreacherCurlSpec as unknown as RawSimSpec, 'preacher_curl_ez'),
  buildMotionSpecEntry(rawBarbellBackSquatLowBarSpec as unknown as RawSimSpec, 'barbell_back_squat_low_bar'),
  buildMotionSpecEntry(rawPausedBackSquatSpec as unknown as RawSimSpec, 'paused_back_squat'),
  buildMotionSpecEntry(rawCompetitionBenchPressPausedSpec as unknown as RawSimSpec, 'competition_bench_press_paused'),
  buildMotionSpecEntry(rawDeficitDeadliftSpec as unknown as RawSimSpec, 'deficit_deadlift'),
  buildMotionSpecEntry(rawBlockPullDeadliftSpec as unknown as RawSimSpec, 'block_pull_deadlift'),
  buildMotionSpecEntry(rawPushPressSpec as unknown as RawSimSpec, 'push_press'),
  buildMotionSpecEntry(rawSplitJerkSpec as unknown as RawSimSpec, 'split_jerk'),
  buildMotionSpecEntry(rawSnatchPullSpec as unknown as RawSimSpec, 'snatch_pull'),
  buildMotionSpecEntry(rawDumbbellOneArmRowSpec as unknown as RawSimSpec, 'dumbbell_one_arm_row'),
  buildMotionSpecEntry(rawRearDeltFlySpec as unknown as RawSimSpec, 'rear_delt_fly_dumbbell'),
  buildMotionSpecEntry(rawUprightRowSpec as unknown as RawSimSpec, 'upright_row_barbell'),
  buildMotionSpecEntry(rawHangingLegRaiseSpec as unknown as RawSimSpec, 'hanging_leg_raise'),
  buildMotionSpecEntry(rawStrongmanLogPressSpec as unknown as RawSimSpec, 'strongman_log_press'),
  buildMotionSpecEntry(rawAtlasStoneLoadSpec as unknown as RawSimSpec, 'atlas_stone_load'),
];
const DEFAULT_MOTION_SPEC_SLUG = MOTION_SPEC_LIBRARY[0]?.slug ?? 'straight_punch_right';
const DEFAULT_MOTION_SPEC_ENTRY = MOTION_SPEC_LIBRARY[0];

const CATALOG_FALLBACK = getFullBodyCatalogStats();
const CATALOG_DOF_TOTAL = FULL_BODY_JOINTS.reduce((sum, j) => sum + j.dof.length, 0);

const DEFAULT_MUSCLE_ID = 'gluteus_maximus_superior';

/** Иерархия 35 суставов каталога (full-body-joints.json, поле parent) для связей 2D-проекции. */
const JOINT_PARENT: Record<string, string | null> = {
  TEMPOROMANDIBULAR: null,
  CRANIO_CERVICAL: 'CERVICAL_SPINE',
  ATLANTO_AXIAL: 'CRANIO_CERVICAL',
  CERVICAL_SPINE: 'THORACIC_SPINE',
  THORACIC_SPINE: 'LUMBAR_SPINE',
  LUMBAR_SPINE: 'LUMBAR_L4_L5',
  LUMBAR_L4_L5: 'SACROILIAC',
  COSTOVERTEBRAL: 'THORACIC_SPINE',
  SACROILIAC: null,
  PUBIC_SYMPHYSIS: 'SACROILIAC',
  STERNOCLAVICULAR: 'THORACIC_SPINE',
  ACROMIOCLAVICULAR: 'STERNOCLAVICULAR',
  SCAPULOTHORACIC: 'ACROMIOCLAVICULAR',
  SHOULDER: 'SCAPULOTHORACIC',
  ELBOW: 'SHOULDER',
  PROXIMAL_RADIOULNAR: 'ELBOW',
  DISTAL_RADIOULNAR: 'PROXIMAL_RADIOULNAR',
  WRIST: 'DISTAL_RADIOULNAR',
  THUMB_CMC: 'WRIST',
  THUMB_MCP: 'THUMB_CMC',
  THUMB_IP: 'THUMB_MCP',
  FINGER_MCP: 'WRIST',
  FINGER_PIP: 'FINGER_MCP',
  FINGER_DIP: 'FINGER_PIP',
  HIP: 'SACROILIAC',
  KNEE: 'HIP',
  PATELLOFEMORAL: 'KNEE',
  PROXIMAL_TIBIOFIBULAR: 'KNEE',
  DISTAL_TIBIOFIBULAR: 'PROXIMAL_TIBIOFIBULAR',
  ANKLE: 'DISTAL_TIBIOFIBULAR',
  SUBTALAR: 'ANKLE',
  MIDTARSAL: 'SUBTALAR',
  TARSOMETATARSAL: 'MIDTARSAL',
  MTP: 'TARSOMETATARSAL',
  TOE_IP: 'MTP',
};

const REGION_RU: Record<string, string> = {
  head_neck: 'голова/шея',
  trunk: 'корпус',
  pelvis: 'таз',
  shoulder_girdle: 'плечевой пояс',
  upper_limb: 'верхняя конечность',
  hand: 'кисть',
  lower_limb: 'нижняя конечность',
  foot: 'стопа',
  other: 'прочее (регион не определён)',
};

const ROLE_RU: Record<string, string> = {
  agonist: 'агонист',
  antagonist: 'антагонист',
  synergist: 'синергист',
  stabilizer: 'стабилизатор',
  idle: 'покой',
};

const MODE_RU: Record<string, string> = {
  CONCENTRIC: 'концентрический',
  ECCENTRIC: 'эксцентрический',
  ISOMETRIC: 'изометрический',
  IDLE: 'покой',
};

const SPEEDS = [0.25, 0.5, 1] as const;

/** Размеры сцены (viewBox SVG) и поля под оверлеи/плашки подписей (≥10% по краям). */
const SCENE_W = 600;
const SCENE_H = 460;
const SCENE_PAD_TOP = 92;
const SCENE_PAD_BOTTOM = 70;
const SCENE_SIDE = 60;

type ViewMode = 'oblique' | 'side' | 'front';

const VIEW_MODES: Array<{ id: ViewMode; label: string; hint: string }> = [
  {
    id: 'oblique',
    label: '3/4',
    hint: 'Ракурс 3/4: камера спереди-справа (в 2D-фолбэке проекция u = 0.86·z + 0.5·x, v = y)',
  },
  { id: 'side', label: 'Сбоку', hint: 'Вид сбоку: камера слева (в 2D-фолбэке u = x, v = y)' },
  { id: 'front', label: 'Спереди', hint: 'Вид спереди: камера перед моделью (в 2D-фолбэке u = z, v = y)' },
];

/** Коэффициенты проекции u = kx·x + kz·z; v = y (x — вперёд, y — вверх, z — вправо). */
const VIEW_AXES: Record<ViewMode, { kx: number; kz: number }> = {
  oblique: { kx: 0.5, kz: 0.86 },
  side: { kx: 1, kz: 0 },
  front: { kx: 0, kz: 1 },
};

interface LabelSpec {
  w: number;
  h: number;
  gap: number;
  minY: number;
  maxY: number;
  marginX: number;
}

const LABEL_DESKTOP: LabelSpec = { w: 132, h: 22, gap: 26, minY: 80, maxY: 364, marginX: SCENE_SIDE };
const LABEL_COMPACT: LabelSpec = { w: 160, h: 30, gap: 34, minY: 52, maxY: 370, marginX: SCENE_SIDE };

/** Сторона колонки подписи для 7 поддержанных движком суставов (4 слева / 3 справа + выбранный). */
const LABEL_SIDE: Record<string, 'left' | 'right'> = {
  ANKLE: 'left',
  KNEE: 'left',
  HIP: 'left',
  LUMBAR_L4_L5: 'right',
  ELBOW: 'right',
  SHOULDER: 'right',
  WRIST: 'right',
};

/** На узком экране — только 4 ключевых сустава + выбранный (2 слева / 2 справа). */
const LABEL_SIDE_COMPACT: Record<string, 'left' | 'right'> = {
  HIP: 'left',
  ANKLE: 'left',
  SHOULDER: 'right',
  KNEE: 'right',
};

/** Короткие имена суставов для компактных плашек на узком экране (не лекарственные/не диагностические). */
const JOINT_SHORT: Record<string, string> = {
  TEMPOROMANDIBULAR: 'TMJ',
  CRANIO_CERVICAL: 'C0-C1',
  ATLANTO_AXIAL: 'C1-C2',
  CERVICAL_SPINE: 'C-SP',
  THORACIC_SPINE: 'T-SP',
  LUMBAR_SPINE: 'L-SP',
  LUMBAR_L4_L5: 'L4-L5',
  COSTOVERTEBRAL: 'CV',
  SACROILIAC: 'SI',
  PUBIC_SYMPHYSIS: 'PS',
  STERNOCLAVICULAR: 'SC',
  ACROMIOCLAVICULAR: 'AC',
  SCAPULOTHORACIC: 'ST',
  SHOULDER: 'SH',
  ELBOW: 'ELB',
  PROXIMAL_RADIOULNAR: 'PRU',
  DISTAL_RADIOULNAR: 'DRU',
  WRIST: 'WRI',
  THUMB_CMC: 'TC',
  THUMB_MCP: 'TM',
  THUMB_IP: 'TI',
  FINGER_MCP: 'MCP',
  FINGER_PIP: 'PIP',
  FINGER_DIP: 'DIP',
  HIP: 'HIP',
  KNEE: 'KNE',
  PATELLOFEMORAL: 'PF',
  PROXIMAL_TIBIOFIBULAR: 'PTF',
  DISTAL_TIBIOFIBULAR: 'DTF',
  ANKLE: 'ANK',
  SUBTALAR: 'SUB',
  MIDTARSAL: 'MID',
  TARSOMETATARSAL: 'TMT',
  MTP: 'MTP',
  TOE_IP: 'TOE',
};

type TabId = 'summary' | 'muscles' | 'joints' | 'curves' | 'method';

interface PhaseEntry {
  id: string;
  label: string;
  labelEn: string;
  phasePct: number;
}

/** Приводит коллекцию (массив/Set/итерируемое) к массиву строк; иное → пустой массив. */
function listOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (value != null && typeof value === 'object' && Symbol.iterator in (value as object)) {
    const out: string[] = [];
    for (const v of value as Iterable<unknown>) out.push(String(v));
    return out;
  }
  return [];
}

/** Число элементов/значение счётчика: number, length массива или размер итерируемого. */
function sizeOf(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return listOf(value).length;
}

function clamp01(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(1, n));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Безопасная часть data-testid: латиница/цифры/подчёркивание, остальное → '-'. */
function sanitizeTestIdPart(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return 'unknown';
  return raw.replace(/[^A-Za-z0-9_]+/g, '-');
}

function formatDeg(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${Math.round(value * 10) / 10}°`;
}

function formatNorm(value: unknown): string {
  return clamp01(value).toFixed(2);
}

interface XY {
  x: number;
  y: number;
}

function xyOf(value: unknown): XY | null {
  if (!value || typeof value !== 'object') return null;
  const o = value as Record<string, unknown>;
  if (typeof o.x !== 'number' || typeof o.y !== 'number') return null;
  if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) return null;
  return { x: o.x, y: o.y };
}

function modeLabel(mode: unknown, locale: Locale = 'ru'): string {
  const raw = String(mode ?? '').trim();
  if (!raw) return '—';
  const ru = MODE_RU[raw.toUpperCase()];
  return ru ? biomechT(locale, ru) : raw;
}

function roleLabel(role: unknown, locale: Locale = 'ru'): string {
  const raw = String(role ?? '').trim();
  if (!raw) return '—';
  const ru = ROLE_RU[raw];
  return ru ? biomechT(locale, ru) : raw;
}

function regionLabel(region: unknown, locale: Locale = 'ru'): string {
  const raw = String(region ?? '');
  const ru = REGION_RU[raw];
  return ru ? biomechT(locale, ru) : raw;
}

function contactLabel(c: unknown): string {
  if (!c || typeof c !== 'object') return String(c ?? '');
  const o = c as Record<string, unknown>;
  return [o.segment, o.type, o.side]
    .filter((v) => typeof v === 'string' && v.trim())
    .map(String)
    .join(' · ');
}

interface AngleRow {
  key: string;
  joint: string;
  dof: string;
  side: string;
  angleDeg: number;
  extension: boolean;
}

/**
 * Строки таблицы углов: одна строка на заявленный (joint, dof). Движок отдаёт парные суставы
 * двумя записями LEFT/RIGHT с одинаковым углом — объединяем их в одну строку (side: LEFT + RIGHT),
 * чтобы `data-testid="motion-angle-<joint>-<dof>"` был уникальным.
 */
function buildAngleRows(frame: FullBodyFrame): AngleRow[] {
  const rows: AngleRow[] = [];
  const byKey = new Map<string, { row: AngleRow; sides: Set<string> }>();
  for (const j of frame.joints) {
    if (!j.specified) continue;
    const key = `${j.joint}|${j.dof}`;
    const side = String(j.side ?? '');
    const existing = byKey.get(key);
    if (existing) {
      existing.sides.add(side);
      if (Math.abs(j.angleDeg) > Math.abs(existing.row.angleDeg)) existing.row.angleDeg = j.angleDeg;
      existing.row.extension = existing.row.extension || !!j.extension;
    } else {
      const row: AngleRow = {
        key,
        joint: String(j.joint),
        dof: String(j.dof),
        side,
        angleDeg: typeof j.angleDeg === 'number' && Number.isFinite(j.angleDeg) ? j.angleDeg : 0,
        extension: !!j.extension,
      };
      byKey.set(key, { row, sides: new Set([side]) });
      rows.push(row);
    }
  }
  for (const entry of byKey.values()) {
    if (entry.sides.size > 1) {
      const ordered = ['LEFT', 'RIGHT', 'MIDLINE'].filter((s) => entry.sides.has(s));
      entry.row.side = ordered.length ? ordered.join(' + ') : Array.from(entry.sides).join(' + ');
    }
  }
  return rows;
}

interface ProjectionJoint {
  key: string;
  joint: string;
  side: string;
  x: number;
  y: number;
  specified: boolean;
}

interface ProjectionPull {
  bundleId: string;
  ix: number;
  iy: number;
  ox: number;
  oy: number;
  color: string;
  tensionNorm: number;
}

interface Capsule {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

interface BodyEllipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

interface SceneHalo extends BodyEllipse {
  key: string;
  tone: 'cyan' | 'amber';
}

interface Projection {
  width: number;
  height: number;
  view: ViewMode;
  scale: number;
  joints: ProjectionJoint[];
  links: Array<{ key: string; x1: number; y1: number; x2: number; y2: number }>;
  pulls: ProjectionPull[];
  com: XY | null;
  byJoint: Record<string, XY>;
  byJointSide: Record<string, XY>;
  groundY: number | null;
  capsules: Capsule[];
  head: BodyEllipse | null;
  pelvis: BodyEllipse | null;
  halos: SceneHalo[];
}

interface V3 {
  x: number;
  y: number;
  z: number;
}

function vecOf(value: unknown): V3 | null {
  if (!value || typeof value !== 'object') return null;
  const o = value as Record<string, unknown>;
  if (typeof o.x !== 'number' || typeof o.y !== 'number') return null;
  if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) return null;
  const z = typeof o.z === 'number' && Number.isFinite(o.z) ? o.z : 0;
  return { x: o.x, y: o.y, z };
}

/** Сегменты-«кости» схематичной фигуры: пары суставов из кинематической цепи (JOINT_PARENT) и толщина в метрах. */
const BODY_CAPSULES: Array<{
  key: string;
  from: string;
  to: string;
  side: 'MIDLINE' | 'LEFT_RIGHT';
  meters: number;
}> = [
  { key: 'torso-sacrum', from: 'SACROILIAC', to: 'LUMBAR_L4_L5', side: 'MIDLINE', meters: 0.24 },
  { key: 'torso-lumbar', from: 'LUMBAR_L4_L5', to: 'LUMBAR_SPINE', side: 'MIDLINE', meters: 0.27 },
  { key: 'torso-thorax', from: 'LUMBAR_SPINE', to: 'THORACIC_SPINE', side: 'MIDLINE', meters: 0.3 },
  { key: 'torso-neck', from: 'THORACIC_SPINE', to: 'CERVICAL_SPINE', side: 'MIDLINE', meters: 0.15 },
  { key: 'neck-upper', from: 'CERVICAL_SPINE', to: 'CRANIO_CERVICAL', side: 'MIDLINE', meters: 0.11 },
  { key: 'neck-atlas', from: 'CRANIO_CERVICAL', to: 'ATLANTO_AXIAL', side: 'MIDLINE', meters: 0.095 },
  { key: 'yoke', from: 'STERNOCLAVICULAR', to: 'SHOULDER', side: 'LEFT_RIGHT', meters: 0.1 },
  { key: 'upper-arm', from: 'SHOULDER', to: 'ELBOW', side: 'LEFT_RIGHT', meters: 0.095 },
  { key: 'forearm', from: 'ELBOW', to: 'WRIST', side: 'LEFT_RIGHT', meters: 0.076 },
  { key: 'hand', from: 'WRIST', to: 'FINGER_PIP', side: 'LEFT_RIGHT', meters: 0.052 },
  { key: 'thigh', from: 'HIP', to: 'KNEE', side: 'LEFT_RIGHT', meters: 0.145 },
  { key: 'shin', from: 'KNEE', to: 'ANKLE', side: 'LEFT_RIGHT', meters: 0.1 },
  { key: 'foot', from: 'ANKLE', to: 'MTP', side: 'LEFT_RIGHT', meters: 0.075 },
];

/**
 * Схематичная 2D-проекция полного тела: ракурсы 3/4 (u = 0.86·z + 0.5·x), «Спереди» (u = z) и «Сбоку» (u = x),
 * v = y (метры, y вверх → SVG y вниз). Парные LEFT/RIGHT сохраняются раздельно; автомасштаб по всем суставам,
 * линиям тяги и ЦМ; сегменты-«кости» и ореолы строятся по тем же узлам.
 */
function buildProjection(frame: FullBodyFrame, view: ViewMode): Projection | null {
  const axes = VIEW_AXES[view];
  const rawBySide = new Map<string, { joint: string; side: string; v3: V3; specified: boolean }>();
  for (const j of frame.joints) {
    const v3 = vecOf(j.position);
    if (!v3) continue;
    const side = String(j.side ?? 'MIDLINE');
    const key = `${j.joint}|${side}`;
    const existing = rawBySide.get(key);
    if (!existing) {
      rawBySide.set(key, { joint: String(j.joint), side, v3, specified: !!j.specified });
    } else if (!existing.specified && j.specified) {
      existing.specified = true;
    }
  }
  if (rawBySide.size === 0) return null;

  const rawPulls: Array<{
    bundleId: string;
    origin: V3;
    insertion: V3;
    color: string;
    tensionNorm: number;
  }> = [];
  for (const m of frame.muscles) {
    if (m.role === 'idle' || !m.pullLine) continue;
    const origin = vecOf(m.pullLine.origin);
    const insertion = vecOf(m.pullLine.insertion);
    if (!origin || !insertion) continue;
    rawPulls.push({
      bundleId: String(m.bundleId),
      origin,
      insertion,
      color: heatmapColor(clamp01(m.activationNorm)),
      tensionNorm: clamp01(m.tensionNorm),
    });
  }
  const com = vecOf(frame.centerOfMass);
  const uOf = (p: { x: number; z: number }) => p.x * axes.kx + p.z * axes.kz;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  const acc = (p: V3) => {
    const u = uOf(p);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (p.y < minV) minV = p.y;
    if (p.y > maxV) maxV = p.y;
  };
  for (const rec of rawBySide.values()) acc(rec.v3);
  for (const p of rawPulls) {
    acc(p.origin);
    acc(p.insertion);
  }
  if (com) acc(com);
  if (!Number.isFinite(minU) || !Number.isFinite(minV)) return null;

  // Запас под капсулы стопы и голову (модельные метры) + горизонтальные скругления.
  minU -= 0.02;
  maxU += 0.02;
  minV -= 0.07;
  maxV += 0.13;
  const spanU = Math.max(0.15, maxU - minU);
  const spanV = Math.max(0.15, maxV - minV);
  const availW = SCENE_W - SCENE_SIDE * 2;
  const availH = SCENE_H - SCENE_PAD_TOP - SCENE_PAD_BOTTOM;
  const scale = Math.min(availW / spanU, availH / spanV);
  const usedW = spanU * scale;
  const usedH = spanV * scale;
  const offX = (SCENE_W - usedW) / 2;
  const offY = SCENE_PAD_TOP + (availH - usedH) / 2;
  const mapUu = (u: number) => round1(offX + (u - minU) * scale);
  const mapVy = (v: number) => round1(offY + usedH - (v - minV) * scale);
  const mapU = (p: V3) => mapUu(uOf(p));
  const mapV = (p: V3) => mapVy(p.y);

  const joints: ProjectionJoint[] = [];
  const byJointSide: Record<string, XY> = {};
  let idx = 0;
  for (const [key, rec] of rawBySide.entries()) {
    const x = mapU(rec.v3);
    const y = mapV(rec.v3);
    joints.push({ key: `j-${idx++}-${key}`, joint: rec.joint, side: rec.side, x, y, specified: rec.specified });
    byJointSide[key] = { x, y };
  }

  // Центр сустава (среднее LEFT/RIGHT) — для плашек и выноски выбранного сустава.
  const sums: Record<string, { x: number; y: number; n: number }> = {};
  for (const j of joints) {
    const s = (sums[j.joint] ??= { x: 0, y: 0, n: 0 });
    s.x += j.x;
    s.y += j.y;
    s.n += 1;
  }
  const byJoint: Record<string, XY> = {};
  for (const [joint, s] of Object.entries(sums)) byJoint[joint] = { x: round1(s.x / s.n), y: round1(s.y / s.n) };
  const pt = (joint: string, side: 'LEFT' | 'RIGHT' | 'MIDLINE'): XY | null =>
    byJointSide[`${joint}|${side}`] ?? byJoint[joint] ?? null;

  const links: Projection['links'] = [];
  for (const j of joints) {
    const parent = JOINT_PARENT[j.joint];
    if (!parent) continue;
    const p = byJointSide[`${parent}|${j.side}`] ?? byJointSide[`${parent}|MIDLINE`] ?? byJoint[parent];
    if (!p) continue;
    links.push({ key: `l-${parent}-${j.joint}-${j.side}`, x1: p.x, y1: p.y, x2: j.x, y2: j.y });
  }

  // Двухслойные «кости»: тёмная заполненная капсула + тонкий cyan-контур (две line-рисовки друг поверх друга).
  const capsules: Capsule[] = [];
  for (const def of BODY_CAPSULES) {
    const sides: Array<'MIDLINE' | 'LEFT' | 'RIGHT'> = def.side === 'MIDLINE' ? ['MIDLINE'] : ['LEFT', 'RIGHT'];
    for (const side of sides) {
      const a = pt(def.from, side);
      const b = pt(def.to, side);
      if (!a || !b) continue;
      capsules.push({
        key: def.side === 'MIDLINE' ? def.key : `${def.key}-${side}`,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        width: round1(Math.max(2.5, def.meters * scale)),
      });
    }
  }

  const cc = byJoint.CRANIO_CERVICAL;
  const aa = byJoint.ATLANTO_AXIAL;
  const head: BodyEllipse | null =
    cc && aa
      ? {
          cx: round1((cc.x + aa.x) / 2),
          cy: round1((cc.y + aa.y) / 2 - 0.075 * scale),
          rx: round1((view === 'side' ? 0.105 : 0.085) * scale),
          ry: round1(0.12 * scale),
        }
      : null;

  const hipL = pt('HIP', 'LEFT');
  const hipR = pt('HIP', 'RIGHT');
  const sac = byJoint.SACROILIAC;
  let pelvis: BodyEllipse | null = null;
  if (hipL && hipR) {
    const hipSpan = Math.hypot(hipR.x - hipL.x, hipR.y - hipL.y);
    pelvis = {
      cx: round1((hipL.x + hipR.x + (sac?.x ?? hipL.x)) / 3),
      cy: round1((hipL.y + hipR.y + (sac?.y ?? hipL.y)) / 3 + 0.012 * scale),
      rx: round1(Math.max(hipSpan / 2 + 0.05 * scale, 0.085 * scale)),
      ry: round1(0.098 * scale),
    };
  }

  // Лёгкие региональные ореолы (голова / грудная клетка / таз) — схема, не анатомическая картинка.
  const halos: SceneHalo[] = [];
  if (head) {
    halos.push({
      key: 'head',
      cx: head.cx,
      cy: head.cy,
      rx: round1(head.rx * 1.8),
      ry: round1(head.ry * 1.8),
      tone: 'cyan',
    });
  }
  if (byJoint.THORACIC_SPINE) {
    halos.push({
      key: 'chest',
      cx: byJoint.THORACIC_SPINE.x,
      cy: round1(byJoint.THORACIC_SPINE.y - 0.02 * scale),
      rx: round1(0.24 * scale),
      ry: round1(0.17 * scale),
      tone: 'cyan',
    });
  }
  if (pelvis) {
    halos.push({
      key: 'pelvis',
      cx: pelvis.cx,
      cy: pelvis.cy,
      rx: round1(pelvis.rx * 1.55),
      ry: round1(pelvis.ry * 1.7),
      tone: 'amber',
    });
  }

  const pulls: ProjectionPull[] = rawPulls.map((p) => ({
    bundleId: p.bundleId,
    ix: mapU(p.insertion),
    iy: mapV(p.insertion),
    ox: mapU(p.origin),
    oy: mapV(p.origin),
    color: p.color,
    tensionNorm: p.tensionNorm,
  }));

  const groundRaw = mapVy(0);
  const groundY = groundRaw > 40 && groundRaw < SCENE_H - 30 ? groundRaw : null;
  return {
    width: SCENE_W,
    height: SCENE_H,
    view,
    scale,
    joints,
    links,
    pulls,
    com: com ? { x: mapU(com), y: mapV(com) } : null,
    byJoint,
    byJointSide,
    groundY,
    capsules,
    head,
    pelvis,
    halos,
  };
}

interface SceneLabel {
  key: string;
  joint: string;
  text: string;
  selected: boolean;
  plateX: number;
  plateY: number;
  plateW: number;
  plateH: number;
  jointX: number;
  jointY: number;
  leaderX1: number;
  leaderY1: number;
}

/**
 * Плашки подписей ключевых суставов: на desktop 7 поддержанных движком + выбранный (4 слева / 4 справа),
 * на узком экране — 4 ключевых (SHOULDER/HIP/KNEE/ANKLE) + выбранный; плашки прижаты к полям ≥10% viewBox,
 * сортируются по y и не перекрываются.
 */
function buildSceneLabels(
  proj: Projection,
  angleRows: AngleRow[],
  selectedJoint: { joint: string; dof: string | null } | null,
  compact: boolean,
): SceneLabel[] {
  const spec = compact ? LABEL_COMPACT : LABEL_DESKTOP;
  const sideMap = compact ? LABEL_SIDE_COMPACT : LABEL_SIDE;

  interface Candidate {
    key: string;
    joint: string;
    text: string;
    selected: boolean;
    x: number;
    y: number;
    side: 'left' | 'right';
    order: number;
  }
  const cands: Candidate[] = [];
  const labelName = (joint: string) => (compact && joint.length > 8 ? (JOINT_SHORT[joint] ?? joint) : joint);
  const pushFromRow = (row: AngleRow, selected: boolean) => {
    const pos = proj.byJoint[row.joint];
    if (!pos) return;
    cands.push({
      key: `${row.joint}.${row.dof}`,
      joint: row.joint,
      text: `${labelName(row.joint)} ${formatDeg(row.angleDeg)}`,
      selected,
      x: pos.x,
      y: pos.y,
      side: sideMap[row.joint] ?? 'left',
      order: cands.length,
    });
  };
  for (const row of angleRows) {
    if (row.extension) continue;
    if (compact && !(row.joint in sideMap)) continue;
    pushFromRow(row, false);
  }
  if (selectedJoint) {
    const selRow = angleRows.find(
      (r) => r.joint === selectedJoint.joint && (selectedJoint.dof ? r.dof === selectedJoint.dof : true),
    );
    if (selRow) {
      const idx = cands.findIndex((c) => c.joint === selRow.joint);
      if (idx >= 0) {
        const prev = cands[idx];
        const pos = proj.byJoint[selRow.joint];
        cands[idx] = {
          ...prev,
          key: `${selRow.joint}.${selRow.dof}`,
          text: `${labelName(selRow.joint)} ${formatDeg(selRow.angleDeg)}`,
          selected: true,
          x: pos ? pos.x : prev.x,
          y: pos ? pos.y : prev.y,
        };
      } else {
        pushFromRow(selRow, true);
      }
    } else {
      const pos = proj.byJoint[selectedJoint.joint];
      if (pos) {
        cands.push({
          key: `${selectedJoint.joint}.selected`,
          joint: selectedJoint.joint,
          text: `${labelName(selectedJoint.joint)} —`,
          selected: true,
          x: pos.x,
          y: pos.y,
          side: 'left',
          order: cands.length,
        });
      }
    }
  }
  const leftCount = cands.filter((c) => c.side === 'left').length;
  const rightCount = cands.filter((c) => c.side === 'right').length;
  for (const c of cands) {
    if (!(c.joint in sideMap)) c.side = leftCount <= rightCount ? 'left' : 'right';
  }

  const out: SceneLabel[] = [];
  for (const side of ['left', 'right'] as const) {
    const list = cands.filter((c) => c.side === side).sort((a, b) => a.y - b.y || a.order - b.order);
    if (list.length === 0) continue;
    const ys = list.map((c) => Math.max(spec.minY, Math.min(spec.maxY, c.y - spec.h / 2)));
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + spec.gap);
    for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - spec.gap);
    if (ys[0] < spec.minY) {
      const shift = spec.minY - ys[0];
      for (let i = 0; i < ys.length; i++) ys[i] += shift;
    }
    for (let i = 0; i < ys.length; i++) ys[i] = Math.min(ys[i], spec.maxY);
    list.forEach((c, i) => {
      const plateX = side === 'left' ? spec.marginX : SCENE_W - spec.marginX - spec.w;
      const plateY = round1(ys[i]);
      out.push({
        key: c.key,
        joint: c.joint,
        text: c.text,
        selected: c.selected,
        plateX,
        plateY,
        plateW: spec.w,
        plateH: spec.h,
        jointX: c.x,
        jointY: c.y,
        leaderX1: side === 'left' ? plateX + spec.w : plateX,
        leaderY1: round1(plateY + spec.h / 2),
      });
    });
  }
  return out;
}

interface CalloutLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  midX: number;
  midY: number;
  leaderX: number;
  leaderY: number;
}

/** Выноска bundleId у середины выделенной линии тяги: детерминированный выбор позиции без наложения на плашки. */
function placeCallout(pull: ProjectionPull, bundleId: string, labels: SceneLabel[], compact: boolean): CalloutLayout {
  const charW = compact ? 9.6 : 6.3;
  const h = compact ? 30 : 22;
  const w = Math.max(compact ? 104 : 84, Math.round(bundleId.length * charW + 18));
  const midX = round1((pull.ix + pull.ox) / 2);
  const midY = round1((pull.iy + pull.oy) / 2);
  const clampX = (v: number) => Math.max(SCENE_SIDE, Math.min(SCENE_W - SCENE_SIDE - w, Math.round(v)));
  const clampY = (v: number) => Math.max(compact ? 46 : 76, Math.min(SCENE_H - (compact ? 60 : 76) - h, Math.round(v)));
  const candidates: Array<{ x: number; y: number }> = [
    { x: clampX(midX + 28), y: clampY(midY + 20) },
    { x: clampX(midX - 28 - w), y: clampY(midY + 20) },
    { x: clampX(midX + 28), y: clampY(midY - 20 - h) },
    { x: clampX(midX - 28 - w), y: clampY(midY - 20 - h) },
    { x: clampX(midX - w / 2), y: clampY(midY + 34) },
  ];
  const overlapArea = (c: { x: number; y: number }) => {
    let area = 0;
    for (const l of labels) {
      const ox = Math.max(0, Math.min(c.x + w, l.plateX + l.plateW) - Math.max(c.x, l.plateX));
      const oy = Math.max(0, Math.min(c.y + h, l.plateY + l.plateH) - Math.max(c.y, l.plateY));
      area += ox * oy;
    }
    return area;
  };
  let best = candidates[0];
  let bestScore = overlapArea(best);
  for (let i = 1; i < candidates.length && bestScore > 0; i++) {
    const score = overlapArea(candidates[i]);
    if (score < bestScore) {
      best = candidates[i];
      bestScore = score;
    }
  }
  const leaderX = Math.max(best.x, Math.min(best.x + w, midX));
  const leaderY = Math.max(best.y, Math.min(best.y + h, midY));
  return { x: best.x, y: best.y, w, h, midX, midY, leaderX, leaderY };
}

/** Наконечник стрелки у конца линии (origin) в координатах SVG. */
function buildArrowPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 1e-6)) return '';
  const size = 10;
  const ux = dx / len;
  const uy = dy / len;
  const bx = x2 - ux * size;
  const by = y2 - uy * size;
  const px = -uy;
  const py = ux;
  const w = size * 0.45;
  return `M ${round1(x2)} ${round1(y2)} L ${round1(bx + px * w)} ${round1(by + py * w)} L ${round1(
    bx - px * w,
  )} ${round1(by - py * w)} Z`;
}

function pullOpacity(tensionNorm: number): number {
  return round1(Math.max(0.16, Math.min(0.78, 0.16 + 0.58 * clamp01(tensionNorm))) * 100) / 100;
}

interface PullLabelPos {
  originX: number;
  originY: number;
  originAnchor: 'start' | 'end';
  insertionX: number;
  insertionY: number;
  insertionAnchor: 'start' | 'end';
}

function pullEndpointLabels(p: ProjectionPull): PullLabelPos {
  const originAnchor: 'start' | 'end' = p.ox >= p.ix ? 'start' : 'end';
  const insertionAnchor: 'start' | 'end' = p.ix >= p.ox ? 'start' : 'end';
  return {
    originX: round1(p.ox + (originAnchor === 'start' ? 7 : -7)),
    originY: round1(Math.max(12, p.oy - 7)),
    originAnchor,
    insertionX: round1(p.ix + (insertionAnchor === 'start' ? 7 : -7)),
    insertionY: round1(Math.min(SCENE_H - 8, p.iy + 13)),
    insertionAnchor,
  };
}

interface CurveChartData {
  W: number;
  H: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  path: string;
  gridY: Array<{ y: number; label: string }>;
  gridX: Array<{ x: number; label: string; show: boolean }>;
  phaseX: number;
  phaseY: number;
  currentText: string;
  currentTextX: number;
  currentTextY: number;
  anchor: 'start' | 'end';
  min: number;
  max: number;
  current: number;
}

/** Аналитический график угла: значения — только реальные углы из кадров (градусы), без выдуманных величин. */
function buildCurveChart(series: number[], frameIndex: number, phasePct: number): CurveChartData | null {
  if (!series.length) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const v of series) {
    const n = Number.isFinite(v) ? v : 0;
    if (n < min) min = n;
    if (n > max) max = n;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 0;
  }
  if (Math.abs(max - min) < 1e-6) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const lo = min - span * 0.08;
  const hi = max + span * 0.08;
  const W = 320;
  const H = 190;
  const x0 = 48;
  const x1 = 304;
  const y0 = 16;
  const y1 = 148;
  const sx = (p: number) => round1(x0 + (Math.max(0, Math.min(100, p)) / 100) * (x1 - x0));
  const sy = (v: number) => round1(y1 - ((v - lo) / (hi - lo)) * (y1 - y0));
  const pts: string[] = [];
  for (let i = 0; i < series.length; i++) {
    const phase = (i / Math.max(1, series.length - 1)) * 100;
    pts.push(`${sx(phase)} ${sy(series[i])}`);
  }
  const path = `M ${pts.join(' L ')}`;
  const idx = Math.max(0, Math.min(series.length - 1, Math.round(frameIndex)));
  const current = series[idx] ?? 0;
  const phaseX = sx(phasePct);
  const phaseY = sy(current);
  const anchor: 'start' | 'end' = phaseX > x1 - 56 ? 'end' : 'start';
  const currentTextX = round1(Math.max(x0 + 2, Math.min(x1 - 2, phaseX + (anchor === 'start' ? 6 : -6))));
  const currentTextY = round1(Math.max(y0 + 10, Math.min(y1 - 4, phaseY - 7)));
  const gridMin = Math.floor(min);
  const gridMax = Math.ceil(max);
  const gridY = [
    { y: y0, label: `${gridMax}°` },
    { y: round1((y0 + y1) / 2), label: `${Math.round((gridMax + gridMin) / 2)}°` },
    { y: y1, label: `${gridMin}°` },
  ];
  const gridX = [0, 25, 50, 75, 100].map((p) => ({
    x: sx(p),
    label: `${p}%`,
    show: p === 0 || p === 50 || p === 100,
  }));
  return {
    W,
    H,
    x0,
    x1,
    y0,
    y1,
    path,
    gridY,
    gridX,
    phaseX,
    phaseY,
    currentText: formatDeg(current),
    currentTextX,
    currentTextY,
    anchor,
    min: gridMin,
    max: gridMax,
    current,
  };
}

export interface BiomechanicsMotionSimProps {
  /**
   * Антропометрия пользователя (масса/рост/пол) для ЦМ, статических гравитационных моментов
   * и кривой полного тела; без неё — дефолтные пропорции (178 см / 80 кг, MALE).
   */
  anthropometry?: Partial<Anthropometry> | null;
}

export const BiomechanicsMotionSim: React.FC<BiomechanicsMotionSimProps> = ({ anthropometry }) => {
  const { locale, L } = useBiomechT();
  const sideLabel = (side: 'LEFT' | 'RIGHT' | 'MIDLINE'): string =>
    side === 'LEFT' ? L('лево') : side === 'RIGHT' ? L('право') : L('срединная', 'midline');
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bgGradId = `bm-bg-${baseId}`;
  const gridId = `bm-grid-${baseId}`;
  const glowId = `bm-glow-${baseId}`;
  const boneFillId = `bm-bone-${baseId}`;
  const haloCyanId = `bm-halo-c-${baseId}`;
  const haloAmberId = `bm-halo-a-${baseId}`;
  const bellyGradId = `bm-belly-${baseId}`;
  const sliderId = `bm-slider-${baseId}`;
  const thresholdId = `bm-threshold-${baseId}`;
  const curveSelectId = `bm-curve-${baseId}`;
  const curveListId = `bm-curve-list-${baseId}`;
  const curveLabelId = `bm-curve-label-${baseId}`;
  const curveValueId = `bm-curve-value-${baseId}`;
  const specSelectId = `bm-spec-${baseId}`;
  const specListId = `bm-spec-list-${baseId}`;
  const specLabelId = `bm-spec-label-${baseId}`;
  const specValueId = `bm-spec-value-${baseId}`;

  const [specSlug, setSpecSlug] = useState<string>(DEFAULT_MOTION_SPEC_SLUG);
  const [specOpen, setSpecOpen] = useState(false);
  const [phasePct, setPhasePct] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [compact, setCompact] = useState(false);
  const [view, setView] = useState<ViewMode>('oblique');
  const [activeTab, setActiveTab] = useState<TabId>('summary');
  const [selectedMuscleId, setSelectedMuscleId] = useState(DEFAULT_MUSCLE_ID);
  const [selectedJoint, setSelectedJoint] = useState<{ joint: string; dof: string | null } | null>(null);
  const [curveKey, setCurveKey] = useState<string | null>(null);
  const [curveOpen, setCurveOpen] = useState(false);
  const [threshold, setThreshold] = useState(0);
  const [showLabels, setShowLabels] = useState(true);
  const [showPull, setShowPull] = useState(true);
  const [showCom, setShowCom] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [fitNonce, setFitNonce] = useState(0);
  // 3D-сцена по умолчанию — HD-анатомия (147 структур); доступны «Живой 3D-риг (118 костей)» и «Кинематика» (35/107).
  const [sceneMode, setSceneMode] = useState<'hq' | 'live' | 'kinematic'>('hq');
  const [scene3dFailed, setScene3dFailed] = useState(false);
  const anatomySex = useMemo<AnatomySex>(() => {
    try {
      const p = (getProfile() ?? {}) as unknown as { settings?: { personal?: { sex?: unknown } } };
      const raw = String(p.settings?.personal?.sex ?? '').toLowerCase();
      return raw.includes('f') ? 'female' : 'male';
    } catch {
      return 'male';
    }
  }, []);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const curveComboRef = useRef<HTMLDivElement | null>(null);
  const curveTriggerRef = useRef<HTMLButtonElement | null>(null);
  const curveListRef = useRef<HTMLDivElement | null>(null);
  const specComboRef = useRef<HTMLDivElement | null>(null);
  const specTriggerRef = useRef<HTMLButtonElement | null>(null);
  const specListRef = useRef<HTMLDivElement | null>(null);

  const specEntry = useMemo(
    () => MOTION_SPEC_LIBRARY.find((e) => e.slug === specSlug) ?? DEFAULT_MOTION_SPEC_ENTRY,
    [specSlug],
  );

  // prefers-reduced-motion: авто-воспроизведение не запускаем; при явном Play шагаем дискретно.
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

  // Узкий экран (≤719px, как и CSS-медиазапрос): компактные плашки 4 ключевых суставов + выбранный.
  useEffect(() => {
    try {
      const mq =
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(max-width: 719px)')
          : null;
      if (!mq) return undefined;
      setCompact(!!mq.matches);
      const onChange = (e: MediaQueryListEvent) => setCompact(!!e.matches);
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
      }
      return undefined;
    } catch {
      return undefined;
    }
  }, []);

  // Антропометрия пользователя: нормализуем один раз на проп (стабильная ссылка для useMemo).
  const resolvedAnthropometry = useMemo(
    () => (anthropometry ? normalizeAnthropometry(anthropometry) : undefined),
    [anthropometry],
  );

  // Симуляция полного тела считается один раз в useMemo на выбранную спецификацию (детерминированно, без пересчётов в рендере).
  const simulation = useMemo(() => {
    try {
      // Шаг 1% совпадает со слайдером 0..100 и точными границами фаз спецификации.
      const curve = simulateFullBodyCurve(specEntry.spec, { stepPct: 1, anthropometry: resolvedAnthropometry });
      return { curve, error: '' };
    } catch (e) {
      return { curve: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [specEntry, resolvedAnthropometry]);

  const curve = simulation.curve;
  const frames: FullBodyFrame[] = useMemo(() => (curve && Array.isArray(curve.frames) ? curve.frames : []), [curve]);

  // Анимация фазы: interval с очисткой при паузе/размонтировании; при reduced-motion — дискретный шаг 2%.
  useEffect(() => {
    if (!playing) return undefined;
    const step = reducedMotion ? 2 : 1.2 * speed;
    const tickMs = reducedMotion ? 200 : 50;
    const id = setInterval(() => {
      setPhasePct((p) => {
        const next = p + step;
        return next >= 100 ? 0 : next;
      });
    }, tickMs);
    return () => clearInterval(id);
  }, [playing, speed, reducedMotion]);

  const phases: PhaseEntry[] = useMemo(() => {
    if (specEntry.phases.length > 0) return specEntry.phases;
    const out: PhaseEntry[] = [];
    for (const f of frames) {
      if (!out.length || out[out.length - 1].label !== f.phaseLabel) {
        const label = String(f.phaseLabel || `Фаза ${out.length + 1}`);
        out.push({
          id: `phase_${out.length}`,
          label,
          labelEn: String(f.phaseLabelEn || f.phaseLabel || `Фаза ${out.length + 1}`),
          phasePct: Math.round(f.phasePct),
        });
      }
    }
    return out;
  }, [specEntry, frames]);

  // Кадр по nearest из кривой (шаг 1%): границы фаз 15/35/55/75% попадают точно.
  const frameInfo = useMemo(() => {
    if (frames.length === 0) return { frame: null as FullBodyFrame | null, index: -1 };
    let best = 0;
    let bestDiff = Math.abs(frames[0].phasePct - phasePct);
    for (let i = 1; i < frames.length; i++) {
      const d = Math.abs(frames[i].phasePct - phasePct);
      if (d < bestDiff) {
        best = i;
        bestDiff = d;
      }
    }
    return { frame: frames[best], index: best };
  }, [frames, phasePct]);
  const frame = frameInfo.frame;
  const frameIndex = frameInfo.index;

  const angleRows = useMemo(() => (frame ? buildAngleRows(frame) : []), [frame]);
  const declaredRecordCount = useMemo(() => (frame ? frame.joints.filter((j) => j.specified).length : 0), [frame]);
  const declaredMuscles: FullBodyMuscleFrame[] = useMemo(
    () => (frame ? frame.muscles.filter((m) => m.role !== 'idle') : []),
    [frame],
  );
  const idleMusclesCount = frame ? Math.max(0, frame.muscles.length - declaredMuscles.length) : 0;
  // Модельная сводка по 8 регионам из текущего кадра (0..1, без Ньютонов/мед-норм): пересчёт на смену фазы.
  const regionSummary = useMemo(() => summarizeFullBodyFrame(frame), [frame]);
  // Статическая гравитационная сводка по всей кривой (Н·м / Дж, de Leva 1996): от фазы не зависит.
  const gravitySummary = useMemo(
    () => summarizeFullBodyGravity(frames, resolvedAnthropometry),
    [frames, resolvedAnthropometry],
  );
  // Описательные кинематические метрики по всей кривой (min/max/размах и L/R-разница): от фазы не зависят.
  const kinematicsSummary = useMemo(() => summarizeFullBodyKinematics(frames), [frames]);
  // Обратная динамика по всей кривой (GRF/CoP и моменты 12 суставов, конечные разности, de Leva 1996):
  // модельная оценка, от текущей фазы не зависит.
  const dynamicsSummary = useMemo(
    () => summarizeFullBodyDynamics(frames, resolvedAnthropometry),
    [frames, resolvedAnthropometry],
  );
  const projection = useMemo(() => (frame ? buildProjection(frame, view) : null), [frame, view]);

  // Все 20 кривых углов из кадров (для графика) — считается один раз на кривую, не на тик.
  const seriesByKey = useMemo(() => {
    const out: Record<string, number[]> = {};
    for (let fi = 0; fi < frames.length; fi++) {
      for (const j of frames[fi].joints) {
        if (!j.specified) continue;
        const key = `${j.joint}.${j.dof}`;
        const arr = (out[key] ??= []);
        arr[fi] = typeof j.angleDeg === 'number' && Number.isFinite(j.angleDeg) ? j.angleDeg : 0;
      }
    }
    return out;
  }, [frames]);

  const curveOptions = useMemo(
    () =>
      angleRows.map((row) => ({
        key: `${row.joint}.${row.dof}`,
        extension: row.extension,
      })),
    [angleRows],
  );
  const activeCurveKey = useMemo(() => {
    if (curveKey && curveOptions.some((o) => o.key === curveKey)) return curveKey;
    return curveOptions[0]?.key ?? '';
  }, [curveKey, curveOptions]);
  const activeSeries = useMemo(() => seriesByKey[activeCurveKey] ?? [], [seriesByKey, activeCurveKey]);
  const chart = useMemo(
    () => (frame ? buildCurveChart(activeSeries, frameIndex, phasePct) : null),
    [frame, activeSeries, frameIndex, phasePct],
  );

  // Выбранный пучок: ищем по всем 107 (клик по мышце в 3D может выбрать и idle-пучок), иначе — первый заявленный.
  const selectedMuscle = useMemo(() => {
    if (!frame) return null;
    return (
      frame.muscles.find((m) => String(m.bundleId) === selectedMuscleId) ??
      declaredMuscles[0] ??
      frame.muscles[0] ??
      null
    );
  }, [frame, declaredMuscles, selectedMuscleId]);
  const selectedMuscleKey = selectedMuscle ? String(selectedMuscle.bundleId) : '';
  // Справочный блок реестра `muscle-source-registry` (PCSA/Fmax/Lopt с provenance): только отображение,
  // в активации/скоринге не участвует. Рендерится на вкладке «Сводка» (карточка выбранного пучка).
  const muscleSourceBlock = useMemo(
    () => (selectedMuscleKey ? formatMuscleSourceBlock(selectedMuscleKey, locale) : null),
    [selectedMuscleKey, locale],
  );

  const shownPulls = useMemo(() => {
    if (!projection || !showPull) return [];
    const thr = Math.max(0, Math.min(0.5, threshold));
    const base = projection.pulls.filter((p) => p.tensionNorm >= thr);
    const sel = selectedMuscleKey ? projection.pulls.find((p) => p.bundleId === selectedMuscleKey) : undefined;
    if (sel && !base.some((p) => p.bundleId === sel.bundleId)) base.push(sel);
    return base;
  }, [projection, showPull, threshold, selectedMuscleKey]);
  const selectedPull = useMemo(
    () => (selectedMuscleKey ? (shownPulls.find((p) => p.bundleId === selectedMuscleKey) ?? null) : null),
    [shownPulls, selectedMuscleKey],
  );
  const otherPulls = useMemo(
    () => (selectedPull ? shownPulls.filter((p) => p.bundleId !== selectedPull.bundleId) : shownPulls),
    [shownPulls, selectedPull],
  );

  const labels = useMemo(
    () => (projection ? buildSceneLabels(projection, angleRows, selectedJoint, compact) : []),
    [projection, angleRows, selectedJoint, compact],
  );
  const callout = useMemo(
    () => (selectedPull ? placeCallout(selectedPull, selectedPull.bundleId, labels, compact) : null),
    [selectedPull, labels, compact],
  );
  const selectedJointRings = useMemo(() => {
    if (!selectedJoint || !projection) return [];
    return projection.joints.filter((j) => j.joint === selectedJoint.joint);
  }, [projection, selectedJoint]);

  // HTML-подписи 3D-сцены: ключевые суставы (как на 2D-схеме), выбранный сустав и выбранный пучок.
  const scene3dLabels = useMemo<FullBody3DLabel[]>(() => {
    if (!frame) return [];
    const out: FullBody3DLabel[] = [];
    const sideMap = compact ? LABEL_SIDE_COMPACT : LABEL_SIDE;
    const shortName = (joint: string) => (compact && joint.length > 8 ? (JOINT_SHORT[joint] ?? joint) : joint);
    const selectedJointName = selectedJoint?.joint ?? null;
    for (const row of angleRows) {
      if (row.extension || !(row.joint in sideMap)) continue;
      if (selectedJointName && row.joint === selectedJointName) continue;
      out.push({
        id: `joint-${row.joint}`,
        kind: 'joint',
        joint: row.joint,
        text: `${shortName(row.joint)} ${formatDeg(row.angleDeg)}`,
        tone: 'key',
        anchor: sideMap[row.joint] ?? 'center',
      });
    }
    if (selectedJoint) {
      const row = angleRows.find(
        (r) => r.joint === selectedJoint.joint && (selectedJoint.dof ? r.dof === selectedJoint.dof : true),
      );
      out.push({
        id: `joint-sel-${selectedJoint.joint}`,
        kind: 'joint',
        joint: selectedJoint.joint,
        text: row ? `${shortName(row.joint)} ${formatDeg(row.angleDeg)}` : `${shortName(selectedJoint.joint)} —`,
        tone: 'selected',
        anchor: sideMap[selectedJoint.joint] ?? 'center',
      });
    }
    if (selectedMuscle && selectedMuscle.pullLine && selectedMuscleKey) {
      out.push({
        id: `muscle-${selectedMuscleKey}`,
        kind: 'muscle',
        bundleId: selectedMuscleKey,
        text: selectedMuscleKey,
        tone: 'selected',
        anchor: 'center',
      });
    }
    return out;
  }, [frame, angleRows, selectedJoint, selectedMuscle, selectedMuscleKey, compact]);

  const activePhaseIndex = useMemo(() => {
    if (phases.length === 0) return -1;
    if (frame) {
      const byLabel = phases.findIndex((p) => p.label === frame.phaseLabel);
      if (byLabel >= 0) return byLabel;
    }
    let best = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < phases.length; i++) {
      const d = Math.abs(phases[i].phasePct - phasePct);
      if (d < bestDiff) {
        best = i;
        bestDiff = d;
      }
    }
    return best;
  }, [phases, frame, phasePct]);

  const coverage = useMemo(() => {
    const list = listOf(frame?.bodyCoverage ?? specEntry.raw.bodyCoverage);
    const total = sizeOf(frame?.catalog?.regions) || CATALOG_FALLBACK.regions || 8;
    return { list, total };
  }, [frame, specEntry]);

  const catalogCounts = useMemo(() => {
    const joints = sizeOf(frame?.catalog?.joints) || CATALOG_FALLBACK.joints;
    const muscles = sizeOf(frame?.catalog?.muscles) || CATALOG_FALLBACK.muscles;
    return { joints, muscles, regions: coverage.total };
  }, [frame, coverage.total]);

  // engineSupport в кадре — счётчики заявленных кривых (поддержано движком / расширение); списки — из joints[].
  const engineSupport = useMemo(() => {
    const supportedList: string[] = [];
    const extensionList: string[] = [];
    const seen = new Set<string>();
    for (const j of frame?.joints ?? []) {
      if (!j.specified) continue;
      const key = `${j.joint}.${j.dof}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (j.extension) extensionList.push(key);
      else supportedList.push(key);
    }
    return {
      supportedCount:
        sizeOf(frame?.engineSupport?.supportedJoints) || supportedList.length || specEntry.supportedJoints,
      extensionCount:
        sizeOf(frame?.engineSupport?.extensionJoints) || extensionList.length || specEntry.extensionJoints,
      supportedList,
      extensionList,
    };
  }, [frame, specEntry]);

  const contacts = useMemo(() => {
    const raw = Array.isArray(frame?.contacts) ? (frame?.contacts as unknown[]) : (specEntry.raw.contacts ?? []);
    return raw.map(contactLabel).filter(Boolean);
  }, [frame, specEntry]);

  const tabs = useMemo(
    () =>
      [
        { id: 'summary' as TabId, label: L('Сводка') },
        { id: 'muscles' as TabId, label: `${L('Пучки')} (${declaredMuscles.length})` },
        { id: 'joints' as TabId, label: `${L('Суставы')} (${angleRows.length})` },
        { id: 'curves' as TabId, label: L('Кривые') },
        { id: 'method' as TabId, label: L('Методика') },
      ] as Array<{ id: TabId; label: string }>,
    [declaredMuscles.length, angleRows.length, L],
  );

  const modelNote = frame
    ? locale === 'en'
      ? String(frame.modelNoteEn ?? frame.modelNote ?? '')
      : String(frame.modelNote ?? '')
    : '';
  const modelScope = String(frame?.modelScope ?? specEntry.raw.modelScope ?? 'FULL_BODY');
  const pullOnly = specEntry.raw.pullOnly === true;
  const specTitle = locale === 'en' ? specEntry.titleEn : specEntry.titleRu;
  const sourceText = motionText(locale, specEntry.raw.sourceText || '', specEntry.raw.sourceTextEn);
  const assumptions = motionListEn(locale, specEntry.assumptions, specEntry.assumptionsEn);
  const limitations = motionListEn(locale, specEntry.limitations, specEntry.limitationsEn);
  const phaseLabel =
    locale === 'en'
      ? String(frame?.phaseLabelEn || frame?.phaseLabel || phases[activePhaseIndex]?.labelEn || '—')
      : frame?.phaseLabel
        ? String(frame.phaseLabel)
        : (phases[activePhaseIndex]?.label ?? '—');
  const phaseText = (ph: PhaseEntry): string => (locale === 'en' ? ph.labelEn : ph.label);
  const tSec = frame && Number.isFinite(frame.tSec) ? Number(frame.tSec) : 0;
  const durationSec =
    frame && Number.isFinite(frame.durationSec) ? Number(frame.durationSec) : Number(specEntry.raw.durationSec) || 0;

  const selectedJointRow = useMemo(() => {
    if (!selectedJoint) return null;
    return (
      angleRows.find(
        (r) => r.joint === selectedJoint.joint && (selectedJoint.dof ? r.dof === selectedJoint.dof : true),
      ) ?? null
    );
  }, [selectedJoint, angleRows]);
  const selectedJointText = selectedJoint
    ? selectedJointRow
      ? L(
          `Сустав: ${selectedJointRow.joint} · ${selectedJointRow.dof} · ${formatDeg(selectedJointRow.angleDeg)}`,
          `Joint: ${selectedJointRow.joint} · ${selectedJointRow.dof} · ${formatDeg(selectedJointRow.angleDeg)}`,
        )
      : projection?.byJoint[selectedJoint.joint]
        ? L(
            `Сустав: ${selectedJoint.joint} · не заявлен в спеке (узел проекции)`,
            `Joint: ${selectedJoint.joint} · not declared in the spec (projection node)`,
          )
        : L('Сустав не выбран')
    : L('Сустав: не выбран');

  const activeCount = useMemo(
    () => declaredMuscles.filter((m) => clamp01(m.activationNorm) > 0).length,
    [declaredMuscles],
  );
  const maxTension = useMemo(() => {
    let max = 0;
    for (const m of declaredMuscles) {
      const v = clamp01(m.tensionNorm);
      if (v > max) max = v;
    }
    return max;
  }, [declaredMuscles]);
  const comY = frame && frame.centerOfMass && Number.isFinite(frame.centerOfMass.y) ? frame.centerOfMass.y : null;

  const selectJointRow = (row: AngleRow) => {
    setSelectedJoint({ joint: row.joint, dof: row.dof });
    setCurveKey(`${row.joint}.${row.dof}`);
  };
  const handleSceneJointClick = (joint: string) => {
    const row = angleRows.find((r) => r.joint === joint);
    setSelectedJoint({ joint, dof: row ? row.dof : null });
    if (row) setCurveKey(`${row.joint}.${row.dof}`);
  };
  const onPhaseClick = (ph: PhaseEntry) => {
    setPhasePct(ph.phasePct);
  };
  const onTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = tabs.findIndex((t) => t.id === activeTab);
    if (currentIndex < 0) return;
    let next = currentIndex;
    if (e.key === 'ArrowRight') next = (currentIndex + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    setActiveTab(tabs[next].id);
    const el = tabRefs.current[next];
    if (el) el.focus();
  };
  const zoomIn = () => setZoom((z) => Math.min(2.2, Math.round((z + 0.2) * 100) / 100));
  const zoomOut = () => setZoom((z) => Math.max(1, Math.round((z - 0.2) * 100) / 100));
  const zoomFit = () => {
    setZoom(1);
    setFitNonce((n) => n + 1);
  };
  const handle3dSelectBundle = (bundleId: string) => {
    if (bundleId) setSelectedMuscleId(bundleId);
  };
  // Клик по мышце open-anatomy: ключ → groupId → первый заявленный пучок группы (иначе первый из 107).
  const handlePickAnatomyKey = (key: string) => {
    const declared = frame ? frame.muscles.filter((m) => m.role !== 'idle').map((m) => String(m.bundleId)) : [];
    const bundleId = representativeBundleIdForAnatomyKey(key, declared);
    if (bundleId) setSelectedMuscleId(bundleId);
  };
  // Клик по мышце 118-костного живого рига: выбираем активный пучок из совпавшей группы движка.
  const handlePickLiveStructure = (info: LiveAnatomyPickInfo) => {
    if (!frame || !info.engineGroupIds.length) return;
    const groupSet = new Set(info.engineGroupIds);
    const activeMatch = frame.muscles.find((m) => m.role !== 'idle' && groupSet.has(String(m.groupId)));
    const anyMatch = activeMatch ?? frame.muscles.find((m) => groupSet.has(String(m.groupId)));
    if (anyMatch?.bundleId) setSelectedMuscleId(String(anyMatch.bundleId));
  };
  const changeSceneMode = (mode: 'hq' | 'live' | 'kinematic') => {
    if (mode === sceneMode) return;
    setSceneMode(mode);
    setScene3dFailed(false);
  };
  const handle3dUnavailable = () => setScene3dFailed(true);

  const liveExternalPose = useMemo(
    () => (sceneMode === 'live' && frame ? retargetFullBodyFrameToHmr(frame, resolvedAnthropometry) : null),
    [sceneMode, frame, resolvedAnthropometry],
  );
  const liveMuscleActivations = useMemo(() => {
    if (sceneMode !== 'live' || !frame) return null;
    const out: Record<string, number> = {};
    for (const m of frame.muscles) {
      if (!m?.bundleId) continue;
      const v = Number.isFinite(m.activationNorm)
        ? m.activationNorm
        : Number.isFinite(m.tensionNorm)
          ? m.tensionNorm
          : 0;
      if (v > 0) out[m.bundleId] = Math.max(0, Math.min(1, v));
    }
    return out;
  }, [sceneMode, frame]);

  const chooseCurve = (key: string) => {
    setCurveKey(key);
    setCurveOpen(false);
    const trigger = curveTriggerRef.current;
    if (trigger) trigger.focus();
  };
  const onCurveTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setCurveOpen(true);
    } else if (e.key === 'Escape') {
      setCurveOpen(false);
    }
  };
  const onCurveListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const list = curveListRef.current;
    if (!list) return;
    const options = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    if (options.length === 0) return;
    const currentIndex = options.findIndex((o) => o === document.activeElement);
    let next = currentIndex;
    if (e.key === 'ArrowDown') next = currentIndex < 0 ? 0 : (currentIndex + 1) % options.length;
    else if (e.key === 'ArrowUp')
      next = currentIndex < 0 ? options.length - 1 : (currentIndex - 1 + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;
    else if (e.key === 'Escape') {
      e.preventDefault();
      setCurveOpen(false);
      const trigger = curveTriggerRef.current;
      if (trigger) trigger.focus();
      return;
    } else {
      return;
    }
    e.preventDefault();
    const target = options[next];
    if (target) target.focus();
  };

  // Кастомный combobox кривой: фокус на активную опцию при открытии, закрытие по клику вне списка.
  useEffect(() => {
    if (!curveOpen) return undefined;
    const list = curveListRef.current;
    if (list) {
      const active =
        list.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]') ??
        list.querySelector<HTMLButtonElement>('[role="option"]');
      if (active) active.focus();
    }
    const onDocPointerDown = (e: PointerEvent) => {
      const combo = curveComboRef.current;
      if (combo && e.target instanceof Node && !combo.contains(e.target)) setCurveOpen(false);
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => document.removeEventListener('pointerdown', onDocPointerDown);
  }, [curveOpen]);

  // Смена спецификации движения: пересчёт кривой/кадров из выбранного спека, фаза сохраняется
  // (clamp 0..100), выбор пучка/сустава/кривой адаптируется к новой спеке без падений.
  const chooseSpec = (slug: string) => {
    const next = MOTION_SPEC_LIBRARY.find((e) => e.slug === slug);
    if (!next) return;
    setSpecSlug(next.slug);
    setSpecOpen(false);
    setPhasePct((p) => Math.max(0, Math.min(100, Number.isFinite(p) ? p : 0)));
    setSelectedMuscleId((cur) =>
      next.activeMuscleIds.includes(cur) ? cur : (next.activeMuscleIds[0] ?? DEFAULT_MUSCLE_ID),
    );
    setSelectedJoint((cur) => {
      if (!cur) return null;
      const present = next.jointRefs.some((r) => r.joint === cur.joint && (cur.dof ? r.dof === cur.dof : true));
      if (present) return cur;
      const first = next.jointRefs[0];
      return first ? { joint: first.joint, dof: first.dof } : null;
    });
    setCurveKey((cur) => {
      if (!cur) return null;
      return next.jointRefs.some((r) => r.dof !== null && `${r.joint}.${r.dof}` === cur) ? cur : null;
    });
    const trigger = specTriggerRef.current;
    if (trigger) trigger.focus();
  };
  const onSpecTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSpecOpen(true);
    } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      setSpecOpen((v) => !v);
    } else if (e.key === 'Escape') {
      setSpecOpen(false);
    }
  };
  const onSpecListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const list = specListRef.current;
    if (!list) return;
    const options = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    if (options.length === 0) return;
    const currentIndex = options.findIndex((o) => o === document.activeElement);
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      const target = currentIndex >= 0 ? options[currentIndex] : options[0];
      const slug = target?.getAttribute('data-spec-slug');
      if (slug) chooseSpec(slug);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setSpecOpen(false);
      const trigger = specTriggerRef.current;
      if (trigger) trigger.focus();
      return;
    }
    let next = currentIndex;
    if (e.key === 'ArrowDown') next = currentIndex < 0 ? 0 : (currentIndex + 1) % options.length;
    else if (e.key === 'ArrowUp')
      next = currentIndex < 0 ? options.length - 1 : (currentIndex - 1 + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;
    else return;
    e.preventDefault();
    const target = options[next];
    if (target) target.focus();
  };

  // Кастомный combobox спецификации: фокус на активную опцию при открытии, закрытие по клику вне списка.
  useEffect(() => {
    if (!specOpen) return undefined;
    const list = specListRef.current;
    if (list) {
      const active =
        list.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]') ??
        list.querySelector<HTMLButtonElement>('[role="option"]');
      if (active) active.focus();
    }
    const comboEl = specComboRef.current;
    const onDocPointerDown = (e: PointerEvent) => {
      const combo = specComboRef.current;
      if (combo && e.target instanceof Node && !combo.contains(e.target)) setSpecOpen(false);
    };
    // Tab/уход фокуса за пределы combobox закрывает список (иначе aria-expanded остаётся true).
    const onFocusOut = (e: FocusEvent) => {
      const combo = specComboRef.current;
      if (!combo) return;
      const next = e.relatedTarget instanceof Node ? e.relatedTarget : null;
      if (!next || !combo.contains(next)) setSpecOpen(false);
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    comboEl?.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('pointerdown', onDocPointerDown);
      comboEl?.removeEventListener('focusout', onFocusOut);
    };
  }, [specOpen]);

  const panelProps = (id: TabId) =>
    ({
      role: 'tabpanel',
      id: `${baseId}-panel-${id}`,
      'aria-labelledby': `${baseId}-tab-${id}`,
      hidden: activeTab !== id,
      tabIndex: 0,
      className: 'bm-panel',
      'data-testid': `motion-panel-${id}`,
    }) as const;

  // viewBox сцены: zoom 1 → 0 0 600 460; зум 1..2.2 плавно центрируется на ЦМ.
  const baseW = projection?.width ?? SCENE_W;
  const baseH = projection?.height ?? SCENE_H;
  let viewBox = `0 0 ${baseW} ${baseH}`;
  if (zoom > 1.0001) {
    const zx = projection?.com?.x ?? baseW / 2;
    const zy = projection?.com?.y ?? baseH / 2;
    const t = (zoom - 1) / (2.2 - 1);
    const cx = baseW / 2 + (zx - baseW / 2) * t;
    const cy = baseH / 2 + (zy - baseH / 2) * t;
    const vbW = baseW / zoom;
    const vbH = baseH / zoom;
    viewBox = `${round1(cx - vbW / 2)} ${round1(cy - vbH / 2)} ${round1(vbW)} ${round1(vbH)}`;
  }

  const arrowPath = selectedPull
    ? buildArrowPath(selectedPull.ix, selectedPull.iy, selectedPull.ox, selectedPull.oy)
    : '';
  const endpointLabels = selectedPull ? pullEndpointLabels(selectedPull) : null;
  // При почти нулевой активации heatmap-цвет тёмный (#334155) — выделенный пучок всё равно читаемо amber.
  const selectedPullColor = selectedPull
    ? selectedPull.color.toUpperCase() === '#334155'
      ? '#f5b942'
      : selectedPull.color
    : '#38bdf8';

  // Сцена: HD-анатомия (webgl-hq) / живой 118-костный риг (webgl-live) / кинематическая схема (webgl-3d) / SVG-фолбэк.
  const sceneKind = scene3dFailed
    ? 'svg-fallback'
    : sceneMode === 'hq'
      ? 'webgl-hq'
      : sceneMode === 'live'
        ? 'webgl-live'
        : 'webgl-3d';
  const sceneKicker = scene3dFailed
    ? '2D FALLBACK'
    : sceneMode === 'hq'
      ? motionEn(locale, '3D-АНАТОМИЯ · HD')
      : sceneMode === 'live'
        ? motionEn(locale, 'ЖИВОЙ 3D-РИГ · 118 КОСТЕЙ')
        : motionEn(locale, 'КИНЕМАТИКА 3D');
  const sceneNote = scene3dFailed
    ? motionEn(
        locale,
        'Проекция модели, не медицинская диагностика · схематическая 2D-проекция; это не 3D-рендер; 3D-риг 35 костей/107 пучков — в Biomechanics3DView.',
      )
    : sceneMode === 'hq'
      ? motionEn(
          locale,
          '3D-анатомия · HD (147 структур / 41 группа мышц): Heatmap по группам из кадров FullBodyFrame; анатомическая поза статична · анатомическая справка, не диагноз; модельная оценка, не медицинская диагностика.',
        )
      : sceneMode === 'live'
        ? motionEn(
            locale,
            'Живой 3D-риг (118 костей · LBS-скиннинг · 102/107 пучков): ретаргет позы FullBodyFrame и живая Heatmap палитры по фазе; анатомическая справка, не диагноз.',
          )
        : motionEn(
            locale,
            'Кинематическая схема: риггированный anatomy_athlete.glb (35 костей / 107 пучков), поза из FullBodyFrame, линии тяги PULL; модельная оценка, не медицинская диагностика.',
          );

  return (
    <section
      data-testid="biomech-motion-sim"
      aria-label={L('Полное тело · Motion Studio (модельная оценка, не диагноз)')}
      className="bm-studio"
    >
      {/* Шапка: хлебные крошки + селектор спецификации + чипы-метрики */}
      <header className="bm-head">
        <div className="bm-crumbs">
          <span className="bm-crumb-icon" aria-hidden="true">
            ◎
          </span>
          <span className="bm-crumb">{L('Каталог движений')}</span>
          <span className="bm-crumb-sep" aria-hidden="true">
            /
          </span>
          <h2 className="bm-title" data-testid="motion-spec-title">
            {specTitle}
          </h2>
        </div>
        <div className="bm-spec-picker" data-testid="motion-spec-picker">
          <div className="bm-field-label" id={specLabelId}>
            {L('Спецификация движения', 'Movement specification')}
          </div>
          <div className="bm-combo bm-spec-combo" ref={specComboRef}>
            <button
              ref={specTriggerRef}
              id={specSelectId}
              type="button"
              data-testid="motion-spec-select"
              data-value={specEntry.slug}
              className="bm-combo-trigger bm-spec-trigger"
              role="combobox"
              aria-haspopup="listbox"
              aria-expanded={specOpen}
              aria-controls={specListId}
              aria-labelledby={`${specLabelId} ${specValueId}`}
              title={L('Выбор движения', 'Choose movement')}
              onClick={() => setSpecOpen((v) => !v)}
              onKeyDown={onSpecTriggerKeyDown}
            >
              <span className="bm-combo-value" id={specValueId}>
                {specTitle}
              </span>
              <span className="bm-combo-caret" aria-hidden="true">
                ▾
              </span>
            </button>
            {specOpen && (
              <div
                ref={specListRef}
                id={specListId}
                role="listbox"
                aria-label={L('Выбор движения', 'Choose movement')}
                aria-labelledby={specLabelId}
                data-testid="motion-spec-listbox"
                className="bm-combo-pop bm-spec-pop"
                onKeyDown={onSpecListKeyDown}
              >
                {MOTION_SPEC_LIBRARY.map((entry) => {
                  const on = entry.slug === specEntry.slug;
                  return (
                    <button
                      key={entry.slug}
                      type="button"
                      role="option"
                      aria-selected={on}
                      data-testid={`motion-spec-option-${entry.slug}`}
                      data-spec-slug={entry.slug}
                      className={
                        on ? 'bm-combo-option bm-spec-option bm-combo-option--on' : 'bm-combo-option bm-spec-option'
                      }
                      onClick={() => chooseSpec(entry.slug)}
                    >
                      {locale === 'en' ? entry.titleEn : entry.titleRu}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <div className="bm-chips" aria-label={L('Параметры модели движения')}>
          <span className="bm-chip bm-chip--cyan">{modelScope}</span>
          <span className="bm-chip bm-chip--amber">{pullOnly ? 'PULL-only' : 'PULL'}</span>
          <span className="bm-chip">
            {catalogCounts.joints} {L('суставов')} · {CATALOG_DOF_TOTAL} DOF
          </span>
          <span className="bm-chip">
            {catalogCounts.muscles} {L('пучков')}
          </span>
          <span className="bm-chip bm-chip--green">
            {coverage.list.length || coverage.total}/{coverage.total} {L('регионов')}
          </span>
        </div>
      </header>

      {simulation.error && (
        <div data-testid="motion-error" role="alert" className="bm-error">
          {locale === 'en' ? (
            <>Failed to build the full-body simulation: {motionSimulationErrorEn('en', simulation.error)}</>
          ) : (
            <>
              {L('Не удалось построить симуляцию полного тела:')} {simulation.error}
            </>
          )}
        </div>
      )}

      {!simulation.error && !frame && (
        <div data-testid="motion-empty" className="bm-empty">
          {L('Нет кадров симуляции для выбранной спецификации движения.')}
        </div>
      )}

      {frame && (
        <>
          {/* Табы-режимы */}
          <div className="bm-tabs" role="tablist" aria-label={L('Режимы Motion Studio')} onKeyDown={onTabKeyDown}>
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
                  data-testid={`motion-tab-${t.id}`}
                  className={isActive ? 'bm-tab bm-tab--active' : 'bm-tab'}
                  onClick={() => setActiveTab(t.id)}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Рабочая сетка: сцена + инспектор */}
          <div className="bm-workspace">
            <div
              className={scene3dFailed ? 'bm-stage' : 'bm-stage bm-stage--3d'}
              data-testid="motion-stage"
              data-view={view}
              data-compact={compact ? 'true' : undefined}
              data-scene={sceneKind}
              data-scene-mode={sceneMode}
            >
              <div className="bm-stage-head">
                <div className="bm-stage-id">
                  <div className="bm-kicker">
                    {motionEn(locale, 'ПОЛНОЕ ТЕЛО · MOTION STUDIO')} · {sceneKicker}
                  </div>
                  <div data-testid="motion-phase" className="bm-phase-hud">
                    <span aria-live="polite" aria-atomic="true">
                      {L('Фаза:')} {phaseLabel}
                    </span>
                    <span className="bm-hud-meta">
                      {' · '}
                      {Math.round(phasePct)}% · t {tSec.toFixed(2)} {L('с')} / {durationSec.toFixed(2)} {L('с')}
                    </span>
                  </div>
                  <div className="bm-stage-modes">
                    <div className="bm-view-toggle" role="group" aria-label={L('Качество 3D-сцены')}>
                      <button
                        type="button"
                        className={sceneMode === 'hq' ? 'bm-view-btn bm-view-btn--on' : 'bm-view-btn'}
                        data-testid="motion-stage-hq"
                        aria-pressed={sceneMode === 'hq'}
                        title={L('3D-анатомия · HD: 147 структур · 41 группа мышц; анатомическая справка, не диагноз')}
                        onClick={() => changeSceneMode('hq')}
                      >
                        {L('HD Анатомия')}
                      </button>
                      <button
                        type="button"
                        className={sceneMode === 'live' ? 'bm-view-btn bm-view-btn--on' : 'bm-view-btn'}
                        data-testid="motion-stage-live"
                        aria-pressed={sceneMode === 'live'}
                        title={motionEn(
                          locale,
                          'Живой 3D-риг (118 костей): LBS-ретаргет позы и живая Heatmap 102/107 пучков по фазе',
                        )}
                        onClick={() => changeSceneMode('live')}
                      >
                        {motionEn(locale, 'Живой 3D-риг (118 костей)')}
                      </button>
                      <button
                        type="button"
                        className={sceneMode === 'kinematic' ? 'bm-view-btn bm-view-btn--on' : 'bm-view-btn'}
                        data-testid="motion-stage-kinematic"
                        aria-pressed={sceneMode === 'kinematic'}
                        title={L(
                          'Кинематическая схема: anatomy_athlete.glb (35 костей / 107 пучков), поза из FullBodyFrame',
                        )}
                        onClick={() => changeSceneMode('kinematic')}
                      >
                        {L('Кинематика')}
                      </button>
                    </div>
                    <div
                      className="bm-view-toggle"
                      role="group"
                      aria-label={scene3dFailed ? L('Ракурс проекции') : L('Ракурс 3D-камеры')}
                    >
                      {VIEW_MODES.map((vm) => {
                        const on = view === vm.id;
                        return (
                          <button
                            key={vm.id}
                            type="button"
                            className={on ? 'bm-view-btn bm-view-btn--on' : 'bm-view-btn'}
                            data-testid={`motion-view-${vm.id}`}
                            aria-pressed={on}
                            title={motionEn(locale, vm.hint)}
                            onClick={() => setView(vm.id)}
                          >
                            {L(vm.label)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <div className="bm-stage-tools" role="group" aria-label={L('Инструменты сцены')}>
                  <button
                    type="button"
                    className="bm-tool-btn"
                    data-testid="motion-toggle-labels"
                    aria-pressed={showLabels}
                    onClick={() => setShowLabels((v) => !v)}
                  >
                    {L('Метки')}
                  </button>
                  <button
                    type="button"
                    className="bm-tool-btn"
                    data-testid="motion-toggle-pull"
                    aria-pressed={showPull}
                    onClick={() => setShowPull((v) => !v)}
                  >
                    {L('Тяга')}
                  </button>
                  <button
                    type="button"
                    className="bm-tool-btn"
                    data-testid="motion-toggle-com"
                    aria-pressed={showCom}
                    onClick={() => setShowCom((v) => !v)}
                  >
                    {L('ЦМ')}
                  </button>
                  <button
                    type="button"
                    className="bm-tool-btn"
                    data-testid="motion-toggle-grid"
                    aria-pressed={showGrid}
                    onClick={() => setShowGrid((v) => !v)}
                  >
                    {L('Сетка')}
                  </button>
                  <button
                    type="button"
                    className="bm-tool-btn bm-tool-btn--icon"
                    data-testid="motion-zoom-in"
                    aria-label={L('Приблизить сцену')}
                    onClick={zoomIn}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="bm-tool-btn bm-tool-btn--icon"
                    data-testid="motion-zoom-out"
                    aria-label={L('Отдалить сцену')}
                    onClick={zoomOut}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="bm-tool-btn"
                    data-testid="motion-zoom-fit"
                    aria-label={scene3dFailed ? L('Сбросить масштаб сцены') : L('Сбросить камеру 3D к общему плану')}
                    onClick={zoomFit}
                  >
                    Fit
                  </button>
                </div>
              </div>

              <div className={scene3dFailed ? 'bm-stage-view' : 'bm-stage-view bm-stage-view--3d'}>
                {scene3dFailed ? (
                  projection ? (
                    <svg
                      data-testid="motion-svg"
                      data-view={view}
                      role="img"
                      aria-label={L(
                        `Схематическая проекция кинематической цепи полного тела (${
                          view === 'oblique' ? '3/4' : view === 'side' ? 'сбоку' : 'спереди'
                        }): суставы, сегменты тела, линии тяги PULL от insertion к origin и центр масс; проекция модели, не медицинская диагностика`,
                        `Schematic projection of the full-body kinetic chain (${
                          view === 'oblique' ? '3/4' : view === 'side' ? 'side' : 'front'
                        }): joints, body segments, PULL pull lines from insertion to origin and the center of mass; model projection, not a medical diagnosis`,
                      )}
                      viewBox={viewBox}
                      preserveAspectRatio="xMidYMid meet"
                      className="bm-stage-svg"
                    >
                      <title>
                        {motionEn(
                          locale,
                          'Проекция модели полного тела: сегменты-схема, связи кинематической цепи, линии тяги мышц (insertion → origin), центр масс',
                        )}
                      </title>
                      <defs>
                        <linearGradient id={bgGradId} x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0" stopColor="#07111f" />
                          <stop offset="0.55" stopColor="#081627" />
                          <stop offset="1" stopColor="#050b16" />
                        </linearGradient>
                        <linearGradient
                          id={boneFillId}
                          gradientUnits="userSpaceOnUse"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2={SCENE_H}
                        >
                          <stop offset="0" stopColor="#132c52" />
                          <stop offset="0.55" stopColor="#0c1e39" />
                          <stop offset="1" stopColor="#091729" />
                        </linearGradient>
                        <radialGradient id={haloCyanId} cx="50%" cy="50%" r="50%">
                          <stop offset="0" stopColor="#38bdf8" stopOpacity="0.18" />
                          <stop offset="0.55" stopColor="#38bdf8" stopOpacity="0.07" />
                          <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
                        </radialGradient>
                        <radialGradient id={haloAmberId} cx="50%" cy="50%" r="50%">
                          <stop offset="0" stopColor="#f5b942" stopOpacity="0.14" />
                          <stop offset="0.55" stopColor="#f5b942" stopOpacity="0.05" />
                          <stop offset="1" stopColor="#f5b942" stopOpacity="0" />
                        </radialGradient>
                        <linearGradient
                          id={bellyGradId}
                          gradientUnits="userSpaceOnUse"
                          x1={selectedPull?.ix ?? 0}
                          y1={selectedPull?.iy ?? 0}
                          x2={selectedPull?.ox ?? 0}
                          y2={selectedPull?.oy ?? 0}
                        >
                          <stop offset="0" stopColor={selectedPullColor} stopOpacity="0.36" />
                          <stop offset="0.55" stopColor={selectedPullColor} stopOpacity="0.8" />
                          <stop offset="1" stopColor={selectedPullColor} stopOpacity="0.48" />
                        </linearGradient>
                        <pattern id={gridId} width="24" height="24" patternUnits="userSpaceOnUse">
                          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(96,165,250,0.10)" strokeWidth="0.8" />
                        </pattern>
                        <filter id={glowId} x="-60%" y="-60%" width="220%" height="220%">
                          <feGaussianBlur stdDeviation="2.4" result="blur" />
                          <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                          </feMerge>
                        </filter>
                      </defs>
                      <rect
                        x={0}
                        y={0}
                        width={projection.width}
                        height={projection.height}
                        fill={`url(#${bgGradId})`}
                      />
                      {showGrid && (
                        <rect
                          data-scene-grid="true"
                          x={0}
                          y={0}
                          width={projection.width}
                          height={projection.height}
                          fill={`url(#${gridId})`}
                        />
                      )}
                      {showGrid && projection.groundY != null && (
                        <line
                          data-scene-ground="true"
                          x1={SCENE_SIDE}
                          y1={projection.groundY}
                          x2={SCENE_W - SCENE_SIDE}
                          y2={projection.groundY}
                          className="bm-ground"
                        />
                      )}

                      <g className="bm-halos" aria-hidden="true">
                        {projection.halos.map((h) => (
                          <ellipse
                            key={h.key}
                            data-halo={h.key}
                            cx={h.cx}
                            cy={h.cy}
                            rx={h.rx}
                            ry={h.ry}
                            fill={`url(#${h.tone === 'amber' ? haloAmberId : haloCyanId})`}
                            className="bm-halo"
                          />
                        ))}
                      </g>

                      <g className="bm-links" aria-hidden="true">
                        {projection.links.map((l) => (
                          <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className="bm-link" />
                        ))}
                      </g>

                      <g className="bm-body" aria-hidden="true">
                        {projection.capsules.map((c) => (
                          <Fragment key={c.key}>
                            <line
                              data-capsule={c.key}
                              x1={c.x1}
                              y1={c.y1}
                              x2={c.x2}
                              y2={c.y2}
                              className="bm-bone-edge"
                              strokeWidth={round1(c.width + 2.6)}
                            />
                            <line
                              x1={c.x1}
                              y1={c.y1}
                              x2={c.x2}
                              y2={c.y2}
                              className="bm-bone-fill"
                              strokeWidth={c.width}
                              stroke={`url(#${boneFillId})`}
                            />
                          </Fragment>
                        ))}
                        {projection.pelvis && (
                          <ellipse
                            data-body-pelvis="true"
                            cx={projection.pelvis.cx}
                            cy={projection.pelvis.cy}
                            rx={projection.pelvis.rx}
                            ry={projection.pelvis.ry}
                            fill={`url(#${boneFillId})`}
                            className="bm-bone-ellipse"
                          />
                        )}
                        {projection.head && (
                          <ellipse
                            data-body-head="true"
                            cx={projection.head.cx}
                            cy={projection.head.cy}
                            rx={projection.head.rx}
                            ry={projection.head.ry}
                            fill={`url(#${boneFillId})`}
                            className="bm-bone-ellipse"
                          />
                        )}
                      </g>

                      {showPull && (
                        <g className="bm-pulls">
                          {otherPulls.map((p) => (
                            <line
                              key={p.bundleId}
                              data-pull-line={p.bundleId}
                              x1={p.ix}
                              y1={p.iy}
                              x2={p.ox}
                              y2={p.oy}
                              stroke={p.color}
                              strokeOpacity={pullOpacity(p.tensionNorm)}
                              strokeWidth={round1(0.9 + 0.9 * p.tensionNorm)}
                              strokeLinecap="round"
                              className="bm-pull-line"
                              onClick={() => setSelectedMuscleId(p.bundleId)}
                            />
                          ))}
                          {selectedPull && (
                            <g data-selected-pull={selectedPull.bundleId}>
                              <line
                                data-pull-belly={selectedPull.bundleId}
                                x1={selectedPull.ix}
                                y1={selectedPull.iy}
                                x2={selectedPull.ox}
                                y2={selectedPull.oy}
                                stroke={`url(#${bellyGradId})`}
                                strokeWidth={round1(Math.max(8, 7 + 8 * selectedPull.tensionNorm))}
                                strokeOpacity={round1(0.68 + 0.3 * selectedPull.tensionNorm)}
                                strokeLinecap="round"
                                className="bm-muscle-belly"
                                filter={`url(#${glowId})`}
                                onClick={() => setSelectedMuscleId(selectedPull.bundleId)}
                              />
                              <line
                                data-pull-line={selectedPull.bundleId}
                                x1={selectedPull.ix}
                                y1={selectedPull.iy}
                                x2={selectedPull.ox}
                                y2={selectedPull.oy}
                                stroke={selectedPullColor}
                                strokeOpacity={0.96}
                                strokeWidth={2.2}
                                strokeLinecap="round"
                                className="bm-pull-line"
                                onClick={() => setSelectedMuscleId(selectedPull.bundleId)}
                              />
                              {arrowPath && <path d={arrowPath} fill={selectedPullColor} aria-hidden="true" />}
                              <circle
                                cx={selectedPull.ix}
                                cy={selectedPull.iy}
                                r={3}
                                fill="#e6f0ff"
                                stroke={selectedPullColor}
                                strokeWidth={1}
                                aria-hidden="true"
                              />
                              <circle
                                cx={selectedPull.ox}
                                cy={selectedPull.oy}
                                r={3}
                                fill={selectedPullColor}
                                aria-hidden="true"
                              />
                            </g>
                          )}
                        </g>
                      )}

                      <g className="bm-joints">
                        {projection.joints.map((j) => {
                          const isSelected = selectedJoint?.joint === j.joint;
                          const cls = isSelected
                            ? 'bm-joint bm-joint--selected'
                            : j.specified
                              ? 'bm-joint bm-joint--specified'
                              : 'bm-joint bm-joint--idle';
                          return (
                            <circle
                              key={j.key}
                              data-joint={j.joint}
                              data-side={j.side}
                              data-selected-joint={isSelected ? j.joint : undefined}
                              cx={j.x}
                              cy={j.y}
                              r={isSelected ? 6.5 : j.specified ? 3.4 : 1.9}
                              className={cls}
                              onClick={() => handleSceneJointClick(j.joint)}
                            />
                          );
                        })}
                      </g>

                      {selectedJointRings.map((r) => (
                        <circle
                          key={`ring-${r.key}`}
                          data-joint-ring={r.joint}
                          data-side={r.side}
                          cx={r.x}
                          cy={r.y}
                          r={11.5}
                          className="bm-joint-ring"
                          filter={`url(#${glowId})`}
                        />
                      ))}

                      {showCom && projection.com && (
                        <g data-com="true" className="bm-com">
                          <line
                            x1={round1(projection.com.x - 8)}
                            y1={projection.com.y}
                            x2={round1(projection.com.x + 8)}
                            y2={projection.com.y}
                            className="bm-com-line"
                          />
                          <line
                            x1={projection.com.x}
                            y1={round1(projection.com.y - 8)}
                            x2={projection.com.x}
                            y2={round1(projection.com.y + 8)}
                            className="bm-com-line"
                          />
                          <circle cx={projection.com.x} cy={projection.com.y} r={2.4} className="bm-com-dot" />
                          <text
                            x={round1(projection.com.x + 10)}
                            y={round1(projection.com.y + 16)}
                            className="bm-com-text"
                          >
                            {L('ЦМ')}
                          </text>
                        </g>
                      )}

                      {showLabels && (
                        <g className="bm-labels">
                          {labels.map((l) => (
                            <g
                              key={l.key}
                              data-label-plate={l.joint}
                              className={l.selected ? 'bm-label bm-label--selected' : 'bm-label'}
                            >
                              <line
                                x1={l.leaderX1}
                                y1={l.leaderY1}
                                x2={l.jointX}
                                y2={l.jointY}
                                className="bm-label-line"
                              />
                              <rect
                                x={l.plateX}
                                y={l.plateY}
                                width={l.plateW}
                                height={l.plateH}
                                rx={l.plateH >= 30 ? 8 : 6}
                                className="bm-label-box"
                              />
                              <text
                                x={l.plateX + (l.plateH >= 30 ? 9 : 8)}
                                y={round1(l.plateY + l.plateH * 0.67)}
                                className="bm-label-text"
                              >
                                {l.text}
                              </text>
                            </g>
                          ))}
                        </g>
                      )}

                      {showPull && selectedPull && (
                        <g className="bm-pull-overlay">
                          {endpointLabels && (
                            <>
                              <text
                                x={endpointLabels.originX}
                                y={endpointLabels.originY}
                                textAnchor={endpointLabels.originAnchor}
                                className="bm-pull-label"
                              >
                                origin
                              </text>
                              <text
                                x={endpointLabels.insertionX}
                                y={endpointLabels.insertionY}
                                textAnchor={endpointLabels.insertionAnchor}
                                className="bm-pull-label"
                              >
                                insertion
                              </text>
                            </>
                          )}
                          {callout && (
                            <g data-muscle-callout={selectedPull.bundleId}>
                              <line
                                x1={callout.midX}
                                y1={callout.midY}
                                x2={callout.leaderX}
                                y2={callout.leaderY}
                                className="bm-callout-line"
                              />
                              <rect
                                x={callout.x}
                                y={callout.y}
                                width={callout.w}
                                height={callout.h}
                                rx={7}
                                className="bm-callout-box"
                              />
                              <text
                                x={callout.x + 9}
                                y={round1(callout.y + callout.h * 0.68)}
                                className="bm-callout-text"
                              >
                                {selectedPull.bundleId}
                              </text>
                            </g>
                          )}
                        </g>
                      )}
                    </svg>
                  ) : (
                    <div className="bm-stage-empty">
                      {motionEn(locale, 'Нет координат суставов для проекции в этом кадре.')}
                    </div>
                  )
                ) : sceneMode === 'hq' ? (
                  <BiomechanicsOpenAnatomy3D
                    className="bm-open-anatomy"
                    sex={anatomySex}
                    frame={frame}
                    selectedBundleId={selectedMuscleKey || null}
                    showLabels={showLabels}
                    showHeatmap={showPull}
                    showCom={showCom}
                    showGrid={showGrid}
                    view={view}
                    zoom={zoom}
                    fitNonce={fitNonce}
                    active
                    locale={locale}
                    onPickAnatomyKey={handlePickAnatomyKey}
                    onUnavailable={handle3dUnavailable}
                  />
                ) : sceneMode === 'live' ? (
                  <BiomechanicsLiveAnatomy3D
                    className="bm-open-anatomy"
                    sex={anatomySex}
                    externalPose={liveExternalPose}
                    muscleActivations={showPull ? liveMuscleActivations : null}
                    selectedBundleId={selectedMuscleKey || null}
                    view={view}
                    zoom={zoom}
                    fitNonce={fitNonce}
                    active
                    locale={locale}
                    onPickStructure={handlePickLiveStructure}
                    onUnavailable={handle3dUnavailable}
                  />
                ) : (
                  <BiomechanicsFullBody3D
                    frame={frame}
                    view={view}
                    zoom={zoom}
                    fitNonce={fitNonce}
                    selectedBundleId={selectedMuscleKey || null}
                    selectedJoint={selectedJoint}
                    labels={scene3dLabels}
                    showLabels={showLabels}
                    showPull={showPull}
                    showCom={showCom}
                    showGrid={showGrid}
                    threshold={threshold}
                    equipmentSlug={specEntry.slug}
                    onSelectBundle={handle3dSelectBundle}
                    onUnavailable={handle3dUnavailable}
                  />
                )}
              </div>

              <div className="bm-stage-foot">
                {!scene3dFailed && sceneMode === 'hq' ? (
                  <ul className="bm-legend" aria-label={motionEn(locale, 'Легенда сцены')}>
                    <li className="bm-legend-item">
                      <span className="bm-swatch bm-swatch--flesh" aria-hidden="true" />
                      {motionEn(locale, 'мышцы: flesh → Heatmap по группам (Тяга)')}
                    </li>
                    <li className="bm-legend-item">
                      <span className="bm-swatch bm-swatch--amber" aria-hidden="true" />
                      {motionEn(locale, 'выбранная мышца')}
                    </li>
                    <li className="bm-legend-item">
                      <span className="bm-swatch bm-swatch--bone" aria-hidden="true" />
                      {motionEn(locale, 'скелет · кожа (полупрозрачная)')}
                    </li>
                    <li className="bm-legend-item">
                      <span className="bm-swatch bm-swatch--com" aria-hidden="true" />
                      {motionEn(locale, 'ЦМ модели')}
                    </li>
                  </ul>
                ) : (
                  <ul className="bm-legend" aria-label={motionEn(locale, 'Легенда сцены')}>
                    <li className="bm-legend-item">
                      <span className="bm-swatch bm-swatch--spec" aria-hidden="true" />
                      {motionEn(locale, 'заявленный сустав')}
                    </li>
                    <li className="bm-legend-item">
                      <span className="bm-swatch bm-swatch--idle" aria-hidden="true" />
                      {motionEn(locale, 'остальные суставы')}
                    </li>
                    <li className="bm-legend-item">
                      <span className="bm-swatch bm-swatch--pull" aria-hidden="true" />
                      {motionEn(locale, 'тяга PULL · insertion → origin')}
                    </li>
                    <li className="bm-legend-item">
                      <span className="bm-swatch bm-swatch--com" aria-hidden="true" />
                      {L('ЦМ')}
                    </li>
                  </ul>
                )}
                <div className="bm-stage-note" data-testid="motion-scene-note">
                  {sceneNote}
                </div>
              </div>
            </div>

            {/* Инспектор: все панели в DOM, неактивные — hidden */}
            <aside className="bm-inspector" aria-label={L('Инспектор движения')}>
              <div {...panelProps('summary')}>
                {selectedMuscle ? (
                  <div className="bm-card" data-testid="motion-selected-muscle">
                    <div className="bm-card-kicker">{L('Выбранный пучок · клик по сцене или списку')}</div>
                    <div className="bm-pick-name">{selectedMuscle.bundleId}</div>
                    <div className="bm-pick-sub">
                      {roleLabel(selectedMuscle.role, locale)} ({String(selectedMuscle.role)}) ·{' '}
                      {regionLabel(selectedMuscle.bodyRegion, locale)} · {String(selectedMuscle.groupId ?? '')}
                    </div>
                    <div className="bm-metrics">
                      <div className="bm-metric">
                        <div className="bm-metric-label">activationNorm</div>
                        <div
                          className="bm-metric-value"
                          style={{ color: heatmapColor(clamp01(selectedMuscle.activationNorm)) }}
                        >
                          {formatNorm(selectedMuscle.activationNorm)}
                        </div>
                        <div className="bm-bar" aria-hidden="true">
                          <span
                            className="bm-bar-fill"
                            style={{
                              width: `${Math.round(clamp01(selectedMuscle.activationNorm) * 100)}%`,
                              background: heatmapColor(clamp01(selectedMuscle.activationNorm)),
                            }}
                          />
                        </div>
                      </div>
                      <div className="bm-metric">
                        <div className="bm-metric-label">tensionNorm</div>
                        <div
                          className="bm-metric-value"
                          style={{ color: heatmapColor(clamp01(selectedMuscle.tensionNorm)) }}
                        >
                          {formatNorm(selectedMuscle.tensionNorm)}
                        </div>
                        <div className="bm-bar" aria-hidden="true">
                          <span
                            className="bm-bar-fill"
                            style={{
                              width: `${Math.round(clamp01(selectedMuscle.tensionNorm) * 100)}%`,
                              background: heatmapColor(clamp01(selectedMuscle.tensionNorm)),
                            }}
                          />
                        </div>
                      </div>
                    </div>
                    <dl className="bm-kv">
                      <div>
                        <dt>{L('режим')}</dt>
                        <dd>
                          {modeLabel(selectedMuscle.mode, locale)} · {String(selectedMuscle.mode)}
                        </dd>
                      </div>
                      <div>
                        <dt>role</dt>
                        <dd>
                          {roleLabel(selectedMuscle.role, locale)} · {String(selectedMuscle.role)}
                        </dd>
                      </div>
                      <div>
                        <dt>source</dt>
                        <dd>{String(selectedMuscle.source ?? '—')}</dd>
                      </div>
                      <div>
                        <dt>joints</dt>
                        <dd>
                          {Array.isArray(selectedMuscle.joints) && selectedMuscle.joints.length
                            ? selectedMuscle.joints.join(', ')
                            : '—'}
                        </dd>
                      </div>
                    </dl>
                    {activeTab === 'summary' && muscleSourceBlock && (
                      <div
                        data-testid="motion-muscle-source"
                        data-source-status={muscleSourceBlock.kind}
                        style={{ marginTop: 10 }}
                      >
                        <div className="bm-card-kicker">{muscleSourceBlock.title}</div>
                        {muscleSourceBlock.rows.length > 0 && (
                          <dl className="bm-kv" style={{ marginTop: 4 }}>
                            {muscleSourceBlock.rows.map((row, i) => (
                              <div
                                key={`${row.metric}-${i}`}
                                data-testid="motion-muscle-source-row"
                                data-metric={row.metric}
                              >
                                <dt>{`${row.metricLabel}: `}</dt>
                                <dd>
                                  {row.valueText} · {row.sourceText}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                        {muscleSourceBlock.notFoundText && (
                          <div className="bm-hint" data-testid="motion-muscle-source-empty">
                            {muscleSourceBlock.notFoundText}
                          </div>
                        )}
                        <div className="bm-hint" data-testid="motion-muscle-source-coverage">
                          {muscleSourceBlock.coverageLine}
                        </div>
                        <div className="bm-hint" data-testid="motion-muscle-source-disclaimer">
                          {muscleSourceBlock.disclaimer}
                        </div>
                      </div>
                    )}
                    <div className="bm-pull-callout">{L('PULL · тянет origin ← insertion · толкающих мышц нет')}</div>
                    {selectedMuscle.note && (
                      <p className="bm-note">{motionMuscleNoteEn(locale, selectedMuscle.note)}</p>
                    )}
                  </div>
                ) : (
                  <div className="bm-empty">{L('Пучок не выбран.')}</div>
                )}

                <div className="bm-card" data-testid="motion-region-summary">
                  <div className="bm-panel-head">
                    <div>
                      <div className="bm-card-kicker">{L('Сводка по регионам · 8 регионов')}</div>
                      <div className="bm-panel-sub" data-testid="motion-region-active-total">
                        {L('активных пучков:')} {regionSummary.activeTotal}/{regionSummary.muscleTotal} · {L('фаза')}{' '}
                        {Math.round(phasePct)}% · {phaseLabel}
                      </div>
                    </div>
                    <span className="bm-chip bm-chip--cyan">0..1</span>
                  </div>
                  <div className="bm-table-wrap" style={{ marginTop: 8 }}>
                    <table
                      className="bm-table"
                      data-testid="motion-region-table"
                      style={{ minWidth: 340 }}
                      aria-label={L(
                        'Модельная сводка активации по 8 регионам тела в текущей фазе (шкала 0..1, не Ньютоны)',
                      )}
                    >
                      <thead>
                        <tr>
                          <th scope="col">{L('Регион')}</th>
                          <th scope="col">{L('Активно')}</th>
                          <th scope="col">{L('Средняя')}</th>
                          <th scope="col">{L('Макс.')}</th>
                          <th scope="col">{L('Топ-пучок')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {regionSummary.regions.map((r) => {
                          const label = regionLabel(r.region, locale);
                          const meanPct = Math.round(r.meanActivationNorm * 100);
                          return (
                            <tr
                              key={r.region}
                              data-testid={`motion-region-row-${r.region}`}
                              data-region={r.region}
                              data-active-count={r.activeCount}
                              data-muscle-count={r.muscleCount}
                              data-mean-activation={r.meanActivationNorm.toFixed(3)}
                              data-max-activation={r.maxActivationNorm.toFixed(3)}
                            >
                              <td>
                                <span style={{ display: 'block', fontWeight: 700, color: 'var(--bm-text)' }}>
                                  {label}
                                </span>
                                <span className="bm-mono bm-muted" style={{ fontSize: 10.5 }}>
                                  {r.region}
                                </span>
                              </td>
                              <td
                                className="bm-num"
                                aria-label={L(
                                  `${label}: активных пучков ${r.activeCount} из ${r.muscleCount}`,
                                  `${label}: active bundles ${r.activeCount} of ${r.muscleCount}`,
                                )}
                              >
                                {r.activeCount}/{r.muscleCount}
                              </td>
                              <td>
                                <div className="bm-muscle-act">
                                  <span className="bm-bar" aria-hidden="true">
                                    <span
                                      className="bm-bar-fill"
                                      style={{
                                        width: `${meanPct}%`,
                                        background: heatmapColor(r.meanActivationNorm),
                                      }}
                                    />
                                  </span>
                                  <span
                                    className="bm-muscle-pct"
                                    aria-label={L(
                                      `${label}: средняя модельная активация ${r.meanActivationNorm.toFixed(3)} из 1`,
                                      `${label}: mean model activation ${r.meanActivationNorm.toFixed(3)} out of 1`,
                                    )}
                                  >
                                    {meanPct}%
                                  </span>
                                </div>
                                <span className="bm-mono bm-muted" style={{ fontSize: 10.5 }}>
                                  {r.meanActivationNorm.toFixed(3)}
                                </span>
                              </td>
                              <td className="bm-num">{r.maxActivationNorm.toFixed(2)}</td>
                              <td className="bm-mono" style={{ fontSize: 11 }}>
                                {r.topBundleId ?? '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="bm-card-kicker" style={{ marginTop: 10, marginBottom: 4 }}>
                    {L('Топ-5 активных пучков · % шкалы 0..1')}
                  </div>
                  <ol
                    data-testid="motion-top-bundles"
                    aria-label={L('Топ-5 активных мышечных пучков по модельной активации (0..1)')}
                    style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}
                  >
                    {regionSummary.topBundles.map((b, i) => {
                      const actPct = Math.round(b.activationNorm * 100);
                      return (
                        <li
                          key={b.bundleId}
                          className="bm-metric"
                          data-testid={`motion-top-bundle-${i}`}
                          data-bundle-id={b.bundleId}
                          data-activation={b.activationNorm.toFixed(3)}
                          data-tension={b.tensionNorm.toFixed(3)}
                          style={{ display: 'grid', gap: 4 }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'baseline',
                              gap: 8,
                            }}
                          >
                            <span className="bm-muscle-name">{b.bundleId}</span>
                            <span
                              className="bm-muscle-pct"
                              aria-label={L(
                                `${b.bundleId}: модельная активация ${b.activationNorm.toFixed(3)} из 1`,
                                `${b.bundleId}: model activation ${b.activationNorm.toFixed(3)} out of 1`,
                              )}
                            >
                              {actPct}% · {b.activationNorm.toFixed(2)}
                            </span>
                          </div>
                          <div className="bm-muscle-act">
                            <span className="bm-bar" aria-hidden="true">
                              <span
                                className="bm-bar-fill"
                                style={{ width: `${actPct}%`, background: heatmapColor(b.activationNorm) }}
                              />
                            </span>
                            <span className="bm-mono bm-muted" style={{ fontSize: 10.5 }}>
                              tensionNorm {b.tensionNorm.toFixed(2)}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                    {regionSummary.topBundles.length === 0 && (
                      <li className="bm-muted" style={{ fontSize: 11.5 }}>
                        {L('Нет активных пучков в текущей фазе.')}
                      </li>
                    )}
                  </ol>
                  <div className="bm-hint" data-testid="motion-region-note">
                    {L(
                      'Модельная нормированная оценка 0..1 (не Ньютоны, не диагноз): средняя/максимальная activationNorm и tensionNorm только из кадра полного тела; idle-пучки входят в среднюю как 0. Регион — по каталогу bodyRegion (неизвестный → other).',
                      'Model normalized estimate 0..1 (not Newtons, not a diagnosis): mean/max activationNorm and tensionNorm from the full-body frame only; idle bundles count as 0 in the mean. Region — per bodyRegion catalog (unknown → other).',
                    )}
                  </div>
                </div>

                <div className="bm-card" data-testid="motion-gravity-summary">
                  <div className="bm-panel-head">
                    <div>
                      <div className="bm-card-kicker">{L('Гравитационная нагрузка · статическая оценка')}</div>
                      <div className="bm-panel-sub" data-testid="motion-gravity-com">
                        {L('ЦМ: путь')} {gravitySummary.comPathM.toFixed(2)} {L('м')} · {L('размах')}{' '}
                        {gravitySummary.comVerticalRangeM.toFixed(2)} {L('м')} · ΔE{' '}
                        {gravitySummary.potentialEnergyRangeJ.toFixed(1)} {L('Дж')} · {L('масса')}{' '}
                        {gravitySummary.bodyMassKg.toFixed(0)} {L('кг')}
                      </div>
                    </div>
                    <span className="bm-chip bm-chip--cyan">{L('Н·м')}</span>
                  </div>
                  <div className="bm-table-wrap" style={{ marginTop: 8 }}>
                    <table
                      className="bm-table"
                      data-testid="motion-gravity-table"
                      style={{ minWidth: 380 }}
                      aria-label={L(
                        'Статический момент силы тяжести дистальных сегментов тела относительно сустава в Н·м (сагиттальная проекция, ось z, плечо r_x; без инерции и внешнего веса)',
                      )}
                    >
                      <thead>
                        <tr>
                          <th scope="col">{L('Сустав')}</th>
                          <th scope="col">{L('Макс. момент, Н·м')}</th>
                          <th scope="col">{L('Фаза')}</th>
                          <th scope="col">{L('Плечо ЦМ, м')}</th>
                          <th scope="col">{L('Масса, кг')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gravitySummary.joints.map((j) => (
                          <tr
                            key={`${j.joint}_${j.side}`}
                            data-testid={`motion-gravity-row-${j.joint}-${j.side}`}
                            data-max-moment={j.maxAbsMomentNm.toFixed(3)}
                            data-peak-phase={j.peakPhasePct}
                            data-com-offset={j.peakComOffsetXM.toFixed(3)}
                            data-distal-mass={j.distalMassKg.toFixed(3)}
                          >
                            <td>
                              <span style={{ display: 'block', fontWeight: 700, color: 'var(--bm-text)' }}>
                                {j.joint} · {sideLabel(j.side)}
                              </span>
                              <span className="bm-mono bm-muted" style={{ fontSize: 10.5 }}>
                                {j.joint}_{j.side}
                              </span>
                            </td>
                            <td className="bm-num">{j.maxAbsMomentNm.toFixed(2)}</td>
                            <td className="bm-num">{Math.round(j.peakPhasePct)}%</td>
                            <td className="bm-num">{j.peakComOffsetXM.toFixed(3)}</td>
                            <td className="bm-num">{j.distalMassKg.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="bm-hint" data-testid="motion-gravity-note">
                    {locale === 'en' ? gravitySummary.noteEn : gravitySummary.noteRu}
                  </div>
                </div>

                <div className="bm-card" data-testid="motion-kinematics-summary">
                  <div className="bm-panel-head">
                    <div>
                      <div className="bm-card-kicker">{L('Кинематика · размах и симметрия')}</div>
                      <div className="bm-panel-sub" data-testid="motion-kinematics-count">
                        {L(
                          `пар joint+dof+side: ${kinematicsSummary.joints.length} · joint+dof: ${kinematicsSummary.jointDofCount} · кадров: ${kinematicsSummary.frameCount} · показаны все ${kinematicsSummary.joints.length} из ${kinematicsSummary.joints.length}`,
                          `joint+dof+side pairs: ${kinematicsSummary.joints.length} · joint+dof: ${kinematicsSummary.jointDofCount} · frames: ${kinematicsSummary.frameCount} · showing all ${kinematicsSummary.joints.length} of ${kinematicsSummary.joints.length}`,
                        )}
                      </div>
                    </div>
                    <span className="bm-chip bm-chip--cyan">°</span>
                  </div>
                  <div className="bm-table-wrap" style={{ marginTop: 8 }}>
                    <table
                      className="bm-table"
                      data-testid="motion-kinematics-table"
                      style={{ minWidth: 360 }}
                      aria-label={L(
                        'Описательные кинематические метрики по кривой спецификации: мин, макс, размах и фаза пика в градусах для каждой объявленной пары сустав/DOF/сторона (без норм и порогов)',
                      )}
                    >
                      <thead>
                        <tr>
                          <th scope="col">{L('Сустав/DOF')}</th>
                          <th scope="col">{L('Мин°')}</th>
                          <th scope="col">{L('Макс°')}</th>
                          <th scope="col">{L('Размах°')}</th>
                          <th scope="col">{L('Фаза пика %')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kinematicsSummary.joints.map((j) => (
                          <tr
                            key={`${j.joint}_${j.dof}_${j.side}`}
                            data-testid={`motion-kin-range-${sanitizeTestIdPart(j.joint)}-${sanitizeTestIdPart(j.dof)}-${sanitizeTestIdPart(j.side)}`}
                            data-kin-joint={j.joint}
                            data-kin-dof={j.dof}
                            data-kin-side={j.side}
                            data-min-deg={j.minDeg.toFixed(1)}
                            data-max-deg={j.maxDeg.toFixed(1)}
                            data-range-deg={j.rangeDeg.toFixed(1)}
                            data-peak-phase={j.peakPhasePct}
                            data-frame-count={j.frameCount}
                          >
                            <td>
                              <span style={{ display: 'block', fontWeight: 700, color: 'var(--bm-text)' }}>
                                {j.joint} · {j.side}
                              </span>
                              <span className="bm-mono bm-muted" style={{ fontSize: 10.5 }}>
                                {j.dof}
                              </span>
                            </td>
                            <td className="bm-num">{j.minDeg.toFixed(1)}</td>
                            <td className="bm-num">{j.maxDeg.toFixed(1)}</td>
                            <td className="bm-num">{j.rangeDeg.toFixed(1)}</td>
                            <td className="bm-num">{j.peakPhasePct}%</td>
                          </tr>
                        ))}
                        {kinematicsSummary.joints.length === 0 && (
                          <tr>
                            <td colSpan={5} className="bm-muted">
                              {L('Нет объявленных суставов/DOF в кривой.')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="bm-card-kicker" style={{ marginTop: 10, marginBottom: 4 }}>
                    {L('Симметрия LEFT/RIGHT по фазам · |Δ| в градусах')}
                  </div>
                  <div data-testid="motion-symmetry-list">
                    {kinematicsSummary.symmetry.length > 0 ? (
                      <div className="bm-table-wrap">
                        <table
                          className="bm-table"
                          data-testid="motion-symmetry-table"
                          style={{ minWidth: 300 }}
                          aria-label={L(
                            'Описательная разница углов LEFT и RIGHT по фазам: число парных фаз, среднее и максимальное |Δ| в градусах (без норм и порогов)',
                          )}
                        >
                          <thead>
                            <tr>
                              <th scope="col">{L('Сустав/DOF')}</th>
                              <th scope="col">{L('Пар фаз')}</th>
                              <th scope="col">{L('Среднее |L−R|°')}</th>
                              <th scope="col">{L('Макс. |L−R|°')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {kinematicsSummary.symmetry.map((s) => (
                              <tr
                                key={`${s.joint}_${s.dof}`}
                                data-testid={`motion-sym-row-${sanitizeTestIdPart(s.joint)}-${sanitizeTestIdPart(s.dof)}`}
                                data-sym-joint={s.joint}
                                data-sym-dof={s.dof}
                                data-paired-frames={s.pairedFrames}
                                data-mean-diff={s.meanAbsDiffDeg.toFixed(1)}
                                data-max-diff={s.maxAbsDiffDeg.toFixed(1)}
                              >
                                <td>
                                  <span style={{ display: 'block', fontWeight: 700, color: 'var(--bm-text)' }}>
                                    {s.joint}
                                  </span>
                                  <span className="bm-mono bm-muted" style={{ fontSize: 10.5 }}>
                                    {s.dof}
                                  </span>
                                </td>
                                <td className="bm-num">{s.pairedFrames}</td>
                                <td className="bm-num">{s.meanAbsDiffDeg.toFixed(1)}</td>
                                <td className="bm-num">{s.maxAbsDiffDeg.toFixed(1)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="bm-empty">{L('Нет парных суставов для симметрии')}</div>
                    )}
                  </div>
                  <div className="bm-hint" data-testid="motion-kinematics-note">
                    {L(
                      kinematicsSummary.noteRu,
                      'Descriptive kinematic metrics over the specification curves (min/max/range, L/R difference) — not norms, not a technique score and not a diagnosis.',
                    )}
                  </div>
                  <div className="bm-hint" data-testid="motion-kinematics-hint">
                    {L(
                      'Описательно, без норм: разница L/R и размах по кривым спецификации; не оценка техники и не диагноз.',
                      'Descriptive, no norms: L/R difference and range across the specification curves; not a technique score and not a diagnosis.',
                    )}
                  </div>
                </div>

                <div className="bm-card" data-testid="motion-dynamics-summary">
                  <div className="bm-panel-head">
                    <div>
                      <div className="bm-card-kicker">{L('Динамика тела · GRF и моменты (модельная оценка)')}</div>
                      <div className="bm-panel-sub" data-testid="motion-dynamics-grf">
                        {L(
                          `пик вертикальной GRF ${dynamicsSummary.peakGrfVerticalN.toFixed(0)} Н · пик вектора GRF ${dynamicsSummary.peakGrfN.toFixed(0)} Н · фаза пика ${Math.round(dynamicsSummary.peakGrfPhasePct)}% · размах CoP x ${dynamicsSummary.copXRangeM.toFixed(3)} м · пик ускорения ЦМ ${dynamicsSummary.comAccelPeakMps2.toFixed(2)} м/с² · кадров ${dynamicsSummary.framesAnalyzed}`,
                          `peak vertical GRF ${dynamicsSummary.peakGrfVerticalN.toFixed(0)} N · peak GRF vector ${dynamicsSummary.peakGrfN.toFixed(0)} N · peak phase ${Math.round(dynamicsSummary.peakGrfPhasePct)}% · CoP x range ${dynamicsSummary.copXRangeM.toFixed(3)} m · peak CoM acceleration ${dynamicsSummary.comAccelPeakMps2.toFixed(2)} m/s² · frames ${dynamicsSummary.framesAnalyzed}`,
                        )}
                      </div>
                    </div>
                    <span className="bm-chip bm-chip--cyan">{L('Н · Н·м')}</span>
                  </div>
                  <div className="bm-table-wrap" style={{ marginTop: 8 }}>
                    <table
                      className="bm-table"
                      data-testid="motion-dynamics-table"
                      style={{ minWidth: 420 }}
                      aria-label={L(
                        'Модельная обратная динамика: момент дистальной цепи в суставе (Н·м), фаза пика, вклад вращательной инерции и масса дистальных сегментов (de Leva 1996, конечные разности по кадрам; не момент в суставе и не диагноз)',
                      )}
                    >
                      <thead>
                        <tr>
                          <th scope="col">{L('Сустав')}</th>
                          <th scope="col">{L('Пик |M|, Н·м')}</th>
                          <th scope="col">{L('Фаза')}</th>
                          <th scope="col">{L('Инерция, %')}</th>
                          <th scope="col">{L('Масса, кг')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dynamicsSummary.joints.map((j) => (
                          <tr
                            key={`${j.joint}_${j.side}`}
                            data-testid={`motion-dynamics-joint-${j.joint}-${j.side}`}
                            data-peak-moment={j.peakAbsMomentNm.toFixed(3)}
                            data-peak-phase={j.peakPhasePct}
                            data-inertia-pct={j.inertiaContributionPct.toFixed(1)}
                            data-distal-mass={j.distalMassKg.toFixed(3)}
                          >
                            <td>
                              <span style={{ display: 'block', fontWeight: 700, color: 'var(--bm-text)' }}>
                                {j.joint} · {sideLabel(j.side)}
                              </span>
                              <span className="bm-mono bm-muted" style={{ fontSize: 10.5 }}>
                                {j.joint}_{j.side}
                              </span>
                            </td>
                            <td className="bm-num">{j.peakAbsMomentNm.toFixed(2)}</td>
                            <td className="bm-num">{Math.round(j.peakPhasePct)}%</td>
                            <td className="bm-num">{j.inertiaContributionPct.toFixed(1)}%</td>
                            <td className="bm-num">{j.distalMassKg.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="bm-hint" data-testid="motion-dynamics-note">
                    {locale === 'en' ? dynamicsSummary.noteEn : dynamicsSummary.noteRu}
                  </div>
                </div>

                <div className="bm-card" data-testid="motion-phase-card">
                  <div className="bm-card-kicker">{L('Фаза и сустав')}</div>
                  <div className="bm-phase-title">
                    {phaseLabel} · {Math.round(phasePct)}%
                  </div>
                  <div className="bm-mono bm-muted">
                    t {tSec.toFixed(2)} {L('с')} / {durationSec.toFixed(2)} {L('с')}
                  </div>
                  <div className="bm-selected-joint" data-testid="motion-selected-joint">
                    {selectedJointText}
                  </div>
                  <div className="bm-mini-stats" data-testid="motion-mini-stats">
                    <div>
                      <span>{L('активных пучков')}</span>
                      <strong>
                        {activeCount}/{declaredMuscles.length}
                      </strong>
                    </div>
                    <div>
                      <span>{L('макс. tensionNorm')}</span>
                      <strong>{formatNorm(maxTension)}</strong>
                    </div>
                    <div>
                      <span>{L('ЦМ y')}</span>
                      <strong>{comY != null ? `${comY.toFixed(2)} ${L('м')}` : '—'}</strong>
                    </div>
                  </div>
                  <div className="bm-hint">
                    {L(
                      'Подсказка: кликните пучок/сустав на сцене или в списках — «Сводка» и подсветка обновятся.',
                      'Hint: click a bundle/joint in the scene or lists — the summary and highlighting update.',
                    )}
                  </div>
                </div>

                <div className="bm-card">
                  <label className="bm-field-label" htmlFor={thresholdId}>
                    {L('Порог тяги (норм. модельная оценка)', 'Pull threshold (normalized model estimate)')}
                  </label>
                  <input
                    id={thresholdId}
                    data-testid="motion-pull-threshold"
                    type="range"
                    min={0}
                    max={0.5}
                    step={0.01}
                    value={threshold}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setThreshold(Number.isFinite(n) ? Math.max(0, Math.min(0.5, n)) : 0);
                    }}
                    className="bm-range"
                    aria-label={L(
                      'Порог тяги PULL на сцене: нормированная модельная оценка от 0 до 0.5',
                      'PULL threshold on the scene: normalized model estimate from 0 to 0.5',
                    )}
                    aria-valuetext={L(
                      `${threshold.toFixed(2)} — линий: ${shownPulls.length}`,
                      `${threshold.toFixed(2)} — lines: ${shownPulls.length}`,
                    )}
                  />
                  <div className="bm-threshold-row">
                    <span className="bm-mono bm-muted">tensionNorm ≥ {threshold.toFixed(2)}</span>
                    <span className="bm-mono bm-cyan" data-testid="motion-pull-counter">
                      {L(`линий: ${shownPulls.length}`, `lines: ${shownPulls.length}`)}
                    </span>
                  </div>
                  <div className="bm-hint">
                    {!scene3dFailed && sceneMode === 'hq'
                      ? L(
                          'В HD-режиме «Тяга» включает Heatmap по 41 группе мышц; порог tensionNorm применяется к линиям PULL в SVG-фолбэке и «Кинематике». Это модельная оценка 0..1, не Ньютоны.',
                          'In HD mode "Pull" enables the Heatmap over 41 muscle groups; the tensionNorm threshold applies to PULL lines in the SVG fallback and "Kinematics". This is a model estimate 0..1, not Newtons.',
                        )
                      : L(
                          'Фильтрует линии тяги на сцене (0..0.5); выделенный пучок остаётся видимым. Это модельная оценка 0..1, не Ньютоны.',
                          'Filters the pull lines on the scene (0..0.5); the selected bundle stays visible. This is a model estimate 0..1, not Newtons.',
                        )}
                  </div>
                </div>
              </div>

              <div {...panelProps('muscles')}>
                <div className="bm-panel-head">
                  <div>
                    <div className="bm-panel-title">{motionEn(locale, 'Заявленные пучки')}</div>
                    <div className="bm-panel-sub">
                      {L(
                        `${declaredMuscles.length} из ${frame.muscles.length} · ${idleMusclesCount} idle`,
                        `${declaredMuscles.length} of ${frame.muscles.length} · ${idleMusclesCount} idle`,
                      )}
                    </div>
                  </div>
                  <span className="bm-chip bm-chip--amber">PULL-only</span>
                </div>
                <div className="bm-invariant">
                  {L(
                    `Инвариант pullOnly = ${pullOnly ? 'true' : 'false'}: мышца только тянет (T ≥ 0) вдоль линии прикрепления «origin ← insertion»; толкающих мышц нет.`,
                    `Invariant pullOnly = ${pullOnly ? 'true' : 'false'}: a muscle only pulls (T ≥ 0) along the attachment line “origin ← insertion”; no pushing muscles.`,
                  )}
                </div>
                <div className="bm-muscle-list" role="group" aria-label={motionEn(locale, 'Заявленные мышечные пучки')}>
                  {declaredMuscles.map((m) => {
                    const id = String(m.bundleId);
                    const act = clamp01(m.activationNorm);
                    const actPct = Math.round(act * 100);
                    const isSelected = selectedMuscleKey === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        data-testid={`motion-muscle-${id}`}
                        aria-pressed={isSelected}
                        className={isSelected ? 'bm-muscle-btn bm-muscle-btn--on' : 'bm-muscle-btn'}
                        onClick={() => setSelectedMuscleId(id)}
                      >
                        <span className="bm-muscle-top">
                          <span className="bm-muscle-name">{id}</span>
                          <span className="bm-muscle-role">
                            {roleLabel(m.role, locale)} ({String(m.role)}) · {String(m.groupId ?? '')} ·{' '}
                            {regionLabel(m.bodyRegion, locale)}
                          </span>
                        </span>
                        <span className="bm-muscle-act">
                          <span className="bm-bar" aria-hidden="true">
                            <span
                              className="bm-bar-fill"
                              style={{ width: `${actPct}%`, background: heatmapColor(act) }}
                            />
                          </span>
                          <span className="bm-muscle-pct">{L(`активация ${actPct}%`, `activation ${actPct}%`)}</span>
                        </span>
                        <span className="bm-muscle-meta">
                          <span>tensionNorm {formatNorm(m.tensionNorm)}</span>
                          <span>{L(`режим: ${modeLabel(m.mode, locale)}`, `mode: ${modeLabel(m.mode, locale)}`)}</span>
                          <span>source: {String(m.source ?? '—')}</span>
                          <span className="bm-pull-text">
                            {L('PULL · тянет origin ← insertion', 'PULL · pulls origin ← insertion')}
                            {m.pullLine ? '' : L(' (нет pullLine)', ' (no pullLine)')}
                          </span>
                          {Array.isArray(m.joints) && m.joints.length > 0 && (
                            <span>{L(`суставы: ${m.joints.join(', ')}`, `joints: ${m.joints.join(', ')}`)}</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                  {declaredMuscles.length === 0 && (
                    <div className="bm-empty">{motionEn(locale, 'В кадре нет заявленных пучков.')}</div>
                  )}
                </div>
              </div>

              <div {...panelProps('joints')}>
                <div className="bm-panel-head">
                  <div>
                    <div className="bm-panel-title">
                      {L('Углы заявленных суставов/DOF', 'Declared joint/DOF angles')}
                    </div>
                    <div className="bm-panel-sub">
                      {L(
                        `${angleRows.length} строк · ${declaredRecordCount} записей кадра из ${frame.joints.length} · парные LEFT/RIGHT объединены`,
                        `${angleRows.length} rows · ${declaredRecordCount} frame records of ${frame.joints.length} · paired LEFT/RIGHT merged`,
                      )}
                    </div>
                  </div>
                  <span className="bm-chip">engine + extension</span>
                </div>
                <div className="bm-table-wrap" data-testid="motion-angles">
                  <table
                    className="bm-table"
                    aria-label={L(
                      'Углы заявленных суставов и DOF в текущей фазе движения',
                      'Angles of declared joints and DOFs in the current movement phase',
                    )}
                  >
                    <thead>
                      <tr>
                        <th>{L('Сустав', 'Joint')}</th>
                        <th>DOF</th>
                        <th>{L('Сторона', 'Side')}</th>
                        <th>{L('Угол', 'Angle')}</th>
                        <th>{L('Движок', 'Engine')}</th>
                        <th>{L('ROM-ориентир', 'ROM reference')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {angleRows.map((row) => {
                        const isSelected =
                          !!selectedJoint && selectedJoint.joint === row.joint && selectedJoint.dof === row.dof;
                        const romRef = getDofRomReference(row.joint, row.dof);
                        return (
                          <tr
                            key={row.key}
                            data-testid={`motion-angle-${row.joint}-${row.dof}`}
                            data-rom-covered={romRef ? 'true' : 'false'}
                            className={isSelected ? 'bm-row--selected' : undefined}
                          >
                            <td>
                              <button
                                type="button"
                                className="bm-joint-btn"
                                data-testid={`motion-joint-btn-${row.joint}-${row.dof}`}
                                aria-pressed={isSelected}
                                onClick={() => selectJointRow(row)}
                              >
                                {row.joint}
                              </button>
                            </td>
                            <td>{row.dof}</td>
                            <td>{row.side || '—'}</td>
                            <td className="bm-num">{formatDeg(row.angleDeg)}</td>
                            <td>
                              {row.extension ? (
                                <span className="bm-tag bm-tag--amber">extension</span>
                              ) : (
                                <span className="bm-tag">engine</span>
                              )}
                            </td>
                            <td
                              className="bm-num"
                              data-testid={`motion-rom-${row.joint}-${row.dof}`}
                              title={
                                romRef
                                  ? locale === 'en'
                                    ? ROM_REFERENCE_DISCLAIMER_EN
                                    : ROM_REFERENCE_DISCLAIMER_RU
                                  : undefined
                              }
                            >
                              {formatDofRomReference(romRef, locale === 'en' ? 'en' : 'ru')}
                            </td>
                          </tr>
                        );
                      })}
                      {angleRows.length === 0 && (
                        <tr>
                          <td colSpan={6}>
                            {L('В кадре нет заявленных суставов/DOF.', 'No declared joints/DOFs in the frame.')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="bm-hint">
                  {L(
                    'extension — сустав/DOF полного тела сверх 7 legacy-суставов физического ядра: кинематическая модельная оценка full-body.ts по кривой спецификации (не полная физика ОД); engine — основной DOF legacy-симулятора. Нажмите на имя сустава, чтобы подсветить его на сцене и открыть кривую.',
                    'extension — a full-body joint/DOF beyond the 7 legacy joints of the physics core: a kinematic model estimate from full-body.ts along the specification curve (not full inverse dynamics); engine — the primary legacy simulator DOF. Click a joint name to highlight it in the scene and open its curve.',
                  )}
                </div>
                <div className="bm-hint" data-testid="motion-rom-hint">
                  {L(
                    `ROM-ориентир: справочные значения из опубликованных исследований (${ROM_REFERENCE_COVERAGE.coveredDof} из ${ROM_REFERENCE_COVERAGE.totalDof} DOF каталога; не норматив и не порог скоринга; методики и выборки различаются).`,
                    `ROM reference: published-study values (${ROM_REFERENCE_COVERAGE.coveredDof} of ${ROM_REFERENCE_COVERAGE.totalDof} catalog DOFs; not a norm or scoring threshold; methods and samples differ).`,
                  )}
                </div>
              </div>

              <div {...panelProps('curves')}>
                <div className="bm-panel-head">
                  <div>
                    <div className="bm-panel-title">{motionEn(locale, 'Кривая угла')}</div>
                    <div className="bm-panel-sub">
                      {L(
                        `${activeCurveKey || '—'} · ${frames.length} кадров (шаг 1%)`,
                        `${activeCurveKey || '—'} · ${frames.length} frames (step 1%)`,
                      )}
                    </div>
                  </div>
                </div>
                <div className="bm-field-label" id={curveLabelId}>
                  {L(
                    `Сустав · DOF (${curveOptions.length} заявленных)`,
                    `Joint · DOF (${curveOptions.length} declared)`,
                  )}
                </div>
                <div className="bm-combo" ref={curveComboRef}>
                  <button
                    ref={curveTriggerRef}
                    id={curveSelectId}
                    type="button"
                    data-testid="motion-curve-select"
                    data-value={activeCurveKey}
                    className="bm-combo-trigger"
                    role="combobox"
                    aria-haspopup="listbox"
                    aria-expanded={curveOpen}
                    aria-controls={curveListId}
                    aria-labelledby={`${curveLabelId} ${curveValueId}`}
                    onClick={() => setCurveOpen((v) => !v)}
                    onKeyDown={onCurveTriggerKeyDown}
                  >
                    <span className="bm-combo-value" id={curveValueId}>
                      {activeCurveKey || '—'}
                      {curveOptions.find((o) => o.key === activeCurveKey)?.extension ? ' · extension' : ' · engine'}
                    </span>
                    <span className="bm-combo-caret" aria-hidden="true">
                      ▾
                    </span>
                  </button>
                  {curveOpen && (
                    <div
                      ref={curveListRef}
                      id={curveListId}
                      role="listbox"
                      aria-labelledby={curveLabelId}
                      data-testid="motion-curve-listbox"
                      className="bm-combo-pop"
                      onKeyDown={onCurveListKeyDown}
                    >
                      {curveOptions.map((o) => {
                        const on = o.key === activeCurveKey;
                        return (
                          <button
                            key={o.key}
                            type="button"
                            role="option"
                            aria-selected={on}
                            data-testid={`motion-curve-option-${o.key}`}
                            className={on ? 'bm-combo-option bm-combo-option--on' : 'bm-combo-option'}
                            onClick={() => chooseCurve(o.key)}
                          >
                            {o.key}
                            {o.extension ? ' · extension' : ' · engine'}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {chart ? (
                  <div className="bm-chart-wrap">
                    <svg
                      data-testid="motion-curve-chart"
                      data-curve-key={activeCurveKey}
                      data-curve-min={chart.min}
                      data-curve-max={chart.max}
                      role="img"
                      aria-label={L(
                        `График угла ${activeCurveKey}: ${chart.currentText} при ${Math.round(
                          phasePct,
                        )}% фазы; диапазон ${chart.min}°…${chart.max}°`,
                        `Angle chart ${activeCurveKey}: ${chart.currentText} at ${Math.round(
                          phasePct,
                        )}% phase; range ${chart.min}°…${chart.max}°`,
                      )}
                      viewBox={`0 0 ${chart.W} ${chart.H}`}
                      className="bm-chart"
                    >
                      <title>
                        {L(
                          `Угол ${activeCurveKey} от фазы 0–100% (градусы)`,
                          `Angle ${activeCurveKey} over phase 0–100% (degrees)`,
                        )}
                      </title>
                      {chart.gridY.map((g, i) => (
                        <g key={`gy-${i}`}>
                          <line className="bm-chart-grid" x1={chart.x0} y1={g.y} x2={chart.x1} y2={g.y} />
                          <text className="bm-chart-axis" x={chart.x0 - 8} y={g.y + 3} textAnchor="end">
                            {g.label}
                          </text>
                        </g>
                      ))}
                      {chart.gridX.map((g, i) => (
                        <g key={`gx-${i}`}>
                          <line className="bm-chart-grid" x1={g.x} y1={chart.y0} x2={g.x} y2={chart.y1} />
                          {g.show && (
                            <text className="bm-chart-axis" x={g.x} y={chart.y1 + 16} textAnchor="middle">
                              {g.label}
                            </text>
                          )}
                        </g>
                      ))}
                      <text className="bm-chart-axis" x={chart.x1} y={chart.H - 6} textAnchor="end">
                        {motionEn(locale, 'фаза, %')}
                      </text>
                      <line
                        className="bm-chart-phase"
                        x1={chart.phaseX}
                        y1={chart.y0}
                        x2={chart.phaseX}
                        y2={chart.y1}
                      />
                      <path data-testid="motion-curve-path" className="bm-chart-path" d={chart.path} />
                      <circle className="bm-chart-dot" cx={chart.phaseX} cy={chart.phaseY} r={4} />
                      <text
                        className="bm-chart-label"
                        x={chart.currentTextX}
                        y={chart.currentTextY}
                        textAnchor={chart.anchor}
                      >
                        {chart.currentText}
                      </text>
                    </svg>
                  </div>
                ) : (
                  <div className="bm-empty">{motionEn(locale, 'Нет данных кривой для выбранного сустава/DOF.')}</div>
                )}
                <div className="bm-curve-stats">
                  <div>
                    <span>{motionEn(locale, 'текущий угол')}</span>
                    <strong data-testid="motion-curve-current">{chart ? chart.currentText : '—'}</strong>
                  </div>
                  <div>
                    <span>{motionEn(locale, 'мин')}</span>
                    <strong>{chart ? `${chart.min}°` : '—'}</strong>
                  </div>
                  <div>
                    <span>{motionEn(locale, 'макс')}</span>
                    <strong>{chart ? `${chart.max}°` : '—'}</strong>
                  </div>
                  <div>
                    <span>{motionEn(locale, 'фаза')}</span>
                    <strong>{Math.round(phasePct)}%</strong>
                  </div>
                </div>
                <div className="bm-hint">
                  {motionEn(
                    locale,
                    'Только реальные углы из кадров спецификации (0..100%); не Н·м, не мм, не проценты силы.',
                  )}
                </div>
              </div>

              <div {...panelProps('method')}>
                <div className="bm-card">
                  <div className="bm-card-kicker">{L('Границы модели')}</div>
                  <ul className="bm-list">
                    <li>
                      {motionEn(
                        locale,
                        'Модельная оценка 0..1: tensionNorm/activationNorm — безразмерная нормированная оценка, не Ньютоны, не физиологическая сила, не диагноз и не медицинская рекомендация.',
                      )}
                    </li>
                    <li>
                      {motionEn(
                        locale,
                        'Только тяга (PULL): мышца тянет вдоль линии прикрепления origin ← insertion (T ≥ 0); толкающих мышц нет; обратное движение — вращение суставов, антагонист, инерция или внешняя сила.',
                      )}
                    </li>
                    <li>
                      {motionEn(
                        locale,
                        'Основная сцена — 3D-анатомия · HD: 147 структур каталога, 41 группа мышц, скелет/кожа/органы/сосуды/нервы; анатомическая поза статична (не анимируется). Heatmap — по группам мышц из activationNorm/tensionNorm кадров FullBodyFrame: 107 пучков агрегируются в 41 группу (L/R-группы получают одну активацию; группы без отдельного меша не подсвечиваются).',
                      )}
                    </li>
                    <li>
                      {motionEn(
                        locale,
                        'Режим «Кинематика» — упрощённая риггированная схема anatomy_athlete.glb (35 костей / 107 пучков), поза из FullBodyFrame, линии тяги PULL и ЦМ. При недоступности WebGL/GLB — честный 2D-фолбэк: схематическая проекция (ракурсы 3/4, сбоку, спереди: u = z·0.86 + x·0.5 / x / z, v = y), не 3D-рендер.',
                      )}
                    </li>
                    <li>
                      {L(
                        `Движок: поддержано ${engineSupport.supportedCount} суставов/DOF · extension ${engineSupport.extensionCount}. extension — кинематико-нормированный слой full-body.ts, не полная обратная динамика для 28 новых суставов / 73 proposed.`,
                        `Engine: supported ${engineSupport.supportedCount} joints/DOFs · extension ${engineSupport.extensionCount}. extension — a kinematic-normalized layer of full-body.ts, not full inverse dynamics for 28 new joints / 73 proposed.`,
                      )}
                    </li>
                  </ul>
                  {modelNote && <p className="bm-note">{modelNote}</p>}
                </div>
                <div className="bm-card">
                  <div className="bm-card-kicker">
                    {L(
                      `Покрытие тела ${coverage.list.length}/${coverage.total}`,
                      `Body coverage ${coverage.list.length}/${coverage.total}`,
                    )}
                  </div>
                  <div className="bm-badges">
                    {coverage.list.map((r) => (
                      <span key={r} className="bm-badge">
                        {regionLabel(r, locale)}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="bm-card">
                  <div className="bm-card-kicker">
                    {L(
                      `Движок: поддержано ${engineSupport.supportedCount} · расширение ${engineSupport.extensionCount}`,
                      `Engine: supported ${engineSupport.supportedCount} · extension ${engineSupport.extensionCount}`,
                    )}
                  </div>
                  <div className="bm-mono bm-muted">
                    {L(
                      `поддержано: ${engineSupport.supportedList.length ? engineSupport.supportedList.join(', ') : '—'}`,
                      `supported: ${engineSupport.supportedList.length ? engineSupport.supportedList.join(', ') : '—'}`,
                    )}
                  </div>
                  <div className="bm-mono bm-muted">
                    extension: {engineSupport.extensionList.length ? engineSupport.extensionList.join(', ') : '—'}
                  </div>
                </div>
                {assumptions.length > 0 && (
                  <div className="bm-card">
                    <div className="bm-card-kicker">{motionEn(locale, 'Допущения спецификации')}</div>
                    <ul className="bm-list">
                      {assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {limitations.length > 0 && (
                  <div className="bm-card">
                    <div className="bm-card-kicker">{motionEn(locale, 'Ограничения спецификации')}</div>
                    <ul className="bm-list">
                      {limitations.map((lim, i) => (
                        <li key={i}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="bm-card">
                  <div className="bm-card-kicker">{motionEn(locale, 'Кинематическая цепь и контакты')}</div>
                  <div className="bm-chain">
                    {specEntry.kineticChain.length ? specEntry.kineticChain.join(' → ') : '—'}
                  </div>
                  {contacts.length > 0 && (
                    <p className="bm-note">
                      {L(`Опора/контакт: ${contacts.join('; ')}`, `Support/contact: ${contacts.join('; ')}`)}
                    </p>
                  )}
                  {sourceText && (
                    <p className="bm-note">{L(`Описание: ${sourceText}`, `Description: ${sourceText}`)}</p>
                  )}
                </div>
              </div>
            </aside>
          </div>

          {/* Таймлайн-транспорт */}
          <div className="bm-timeline" data-testid="motion-timeline">
            <div className="bm-tl-top">
              <div className="bm-tl-phase">
                <span className="bm-kicker">{L('Таймлайн')}</span>
                <span className="bm-tl-current">{phaseLabel}</span>
                <span className="bm-mono bm-cyan">{Math.round(phasePct)}%</span>
              </div>
              <div className="bm-tl-time bm-mono">
                t {tSec.toFixed(2)} {L('с')} / {durationSec.toFixed(2)} {L('с')}
              </div>
            </div>
            <div className="bm-tl-slider-wrap">
              <label className="bm-field-label" htmlFor={sliderId}>
                {L('Таймлайн фазы движения, 0–100% (шаг 1)')}
              </label>
              <input
                id={sliderId}
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(phasePct)}
                onChange={(e) => setPhasePct(Number(e.target.value))}
                className="bm-range bm-range--big"
                aria-label={L('Фаза движения полного тела, процент')}
                aria-valuetext={`${Math.round(phasePct)}%, ${phaseLabel}`}
                data-testid="motion-slider"
              />
              <div className="bm-tl-ticks" aria-hidden="true">
                {phases.map((p) => (
                  <span key={p.id}>{p.phasePct}%</span>
                ))}
              </div>
            </div>
            <div className="bm-tl-controls">
              <div className="bm-tl-row">
                <button
                  type="button"
                  data-testid="motion-play"
                  aria-pressed={playing}
                  aria-label={playing ? L('Пауза симуляции движения') : L('Воспроизвести симуляцию движения')}
                  className={playing ? 'bm-btn bm-btn--amber bm-btn--on' : 'bm-btn bm-btn--amber'}
                  onClick={() => setPlaying((v) => !v)}
                >
                  {playing ? L('⏸ Пауза') : L('▶ Воспроизвести')}
                </button>
                <button
                  type="button"
                  className="bm-btn"
                  aria-label={L('Назад на 1 процент')}
                  onClick={() => setPhasePct((p) => Math.max(0, Math.round(p) - 1))}
                >
                  −1%
                </button>
                <button
                  type="button"
                  className="bm-btn"
                  aria-label={L('Вперёд на 1 процент')}
                  onClick={() => setPhasePct((p) => Math.min(100, Math.round(p) + 1))}
                >
                  +1%
                </button>
                <span className="bm-tl-label">{L('Скорость:')}</span>
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    data-testid={`motion-speed-${s}`}
                    aria-pressed={speed === s}
                    className={speed === s ? 'bm-btn bm-btn--on' : 'bm-btn'}
                    onClick={() => setSpeed(s)}
                  >
                    {s}x
                  </button>
                ))}
              </div>
              <div className="bm-tl-phases" role="group" aria-label={L('Фазы движения')}>
                {phases.map((ph, idx) => {
                  const active = idx === activePhaseIndex;
                  return (
                    <button
                      key={ph.id}
                      type="button"
                      data-testid={`motion-phase-btn-${ph.id}`}
                      data-motion-phase-pct={ph.phasePct}
                      aria-pressed={active}
                      className={active ? 'bm-phase-chip bm-phase-chip--on' : 'bm-phase-chip'}
                      onClick={() => onPhaseClick(ph)}
                    >
                      <span className="bm-phase-chip-pct">{ph.phasePct}%</span>
                      <span className="bm-phase-chip-label">{phaseText(ph)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {reducedMotion && (
              <div className="bm-reduced" role="note">
                {L(
                  'Режим уменьшенной анимации (prefers-reduced-motion): автозапуск отключён, шаг воспроизведения — 2%.',
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Постоянный футер-статус: каталог, движок, границы модели, режим/время */}
      <footer className="bm-status" aria-label={L('Статус модели и каталога')}>
        <div className="bm-status-cell" data-testid="motion-catalog">
          <div className="bm-status-k">{L('Каталог')}</div>
          <div className="bm-status-v bm-mono">
            {catalogCounts.joints}/{catalogCounts.muscles}
          </div>
          <div className="bm-status-sub">
            {L(
              `суставы/пучки · регионы ${coverage.list.length || coverage.total}/${coverage.total} · заявлено суставов/DOF: ${angleRows.length} · записей кадра ${frame ? `${frame.joints.length}/${frame.muscles.length}` : '—'}`,
              `joints/bundles · regions ${coverage.list.length || coverage.total}/${coverage.total} · declared joints/DOF: ${angleRows.length} · frame records ${frame ? `${frame.joints.length}/${frame.muscles.length}` : '—'}`,
            )}
          </div>
        </div>
        <div className="bm-status-cell" data-testid="motion-engine-support">
          <div className="bm-status-k">{L('Движок')}</div>
          <div className="bm-status-v">
            {L(
              `Движок: поддержано ${engineSupport.supportedCount} · расширение ${engineSupport.extensionCount}`,
              `Engine: supported ${engineSupport.supportedCount} · extension ${engineSupport.extensionCount}`,
            )}
          </div>
          <div className="bm-status-sub bm-mono">
            engine {engineSupport.supportedCount}/{engineSupport.supportedCount + engineSupport.extensionCount} ·
            extension {engineSupport.extensionCount}
          </div>
        </div>
        <div className="bm-status-cell">
          <div className="bm-status-k">{L('Режим')}</div>
          <div className="bm-status-v bm-mono">{modelScope}</div>
          <div className="bm-status-sub bm-mono">
            {durationSec.toFixed(2)} {L('с')} · t {tSec.toFixed(2)} {L('с')}
          </div>
        </div>
        <div className="bm-status-cell bm-status-cell--wide" data-testid="motion-model-note">
          <div className="bm-status-k">{L('Границы модели')}</div>
          {modelNote && <div className="bm-status-note">modelNote: {modelNote}</div>}
          <div className="bm-status-note">
            {L(
              'Модельная оценка / скрининг, не диагноз и не медицинская рекомендация. Углы, натяжения и активации — условные значения иллюстративной спецификации; решения по тренировкам принимает специалист. При боли или травме остановитесь и обратитесь к врачу.',
            )}
          </div>
        </div>
      </footer>
    </section>
  );
};
