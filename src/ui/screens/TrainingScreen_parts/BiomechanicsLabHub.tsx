/**
 * BiomechanicsLabHub.tsx — новый инструмент в «Интеллектуальных тренировках»:
 * «Биомеханика · пучки · CV». Объединяет (ТЗ Разделы 1–10):
 *  - 3D-симулятор Dark Blueprint (Three.js PBR .glb, 32 упражнения, силы, траектория, Ghost, What-If,
 *    мобильность/IK, кастомный конструктор, Safe Zone, Heatmap пучков, 3D Raycast);
 *  - «Моё видео» (on-device CV, VBT, дефекты, оценка, вердикт, Split-Screen, экспорт);
 *  - Дневник биомеханики + мультиреп утомление + Golden Reference + Closed-Loop + SyncManager;
 *  - What-If оптимизатор и Safe Zone/Rehab;
 *  - Biomechanical Matchmaker и 2-фото архетип атлета (Ape Index).
 * Offline-First: все данные и вычисления локальны, сеть — строго опциональна.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getProfile } from '../../../core/profile-manager';
import { getPoseLandmarker, nextPoseTimestampMs } from '../../../engines/cv/pose-engine';
import { defaultAnthropometry } from '../../../engines/biomechanics/anthropometry';
import {
  MUSCLE_CATALOG,
  buildBundleCard,
  getBundleDef,
  heatmapColor,
  type BundleCard,
} from '../../../engines/biomechanics/muscles';
import {
  createCustomExercise,
  deleteCustomExercise,
  exportCatalogJson,
  getExerciseById,
  getExerciseBySlug,
  getExerciseCatalog,
  loadCustomExercises,
  saveCustomExercise,
} from '../../../engines/biomechanics/exercises';
import {
  barTrajectoryCm,
  simulateExercise,
  simulateExerciseCurve,
  type BottomToTopProfile,
  type SimulationCurve,
  type SimulationFrame,
} from '../../../engines/biomechanics/simulator';
import { dtw } from '../../../engines/biomechanics/dtw';
import { computeTechniqueScore, type TechniqueSample } from '../../../engines/biomechanics/scoring';
import { optimizeWhatIf, type WhatIfGoal, type WhatIfResult } from '../../../engines/biomechanics/whatif';
import { evaluateSafeZoneFrames, resolveSafeZoneLimits } from '../../../engines/biomechanics/safe-zone';
import { rankExercisesForTarget } from '../../../engines/biomechanics/matchmaker';
import { scanTwoPhotos, type ArchetypeCard } from '../../../engines/biomechanics/archetype';

interface PhotoScanData {
  landmarks: any[];
  worldLandmarks?: any[];
  imageWidth: number;
  imageHeight: number;
}
import {
  buildAutoregApplyPayload,
  buildClosedLoopContract,
  buildVolumeApplyPayload,
  closedLoopSummaryLines,
  saveClosedLoopContract,
  type ClosedLoopContract,
} from '../../../engines/biomechanics/closed-loop';
import { applyToPlanner } from './planner-bridge';
import { solveSquatGeometryForDepth } from '../../../engines/biomechanics/kinematics';
import {
  buildLoopSummary,
  clearGoldenReference,
  compareSessions,
  computeVbtAutoregulation,
  deleteSession,
  exportBiomechBackup,
  getAnthropometryRecord,
  getGoldenReference,
  loadDiaryEntries,
  loadSessions,
  migrateBiomechStore,
  saveAnalysisSession,
  saveAnthropometryRecord,
  saveMobilityLimits,
  saveRehabRestrictions,
  setGoldenReference,
  anthropometryFromRecord,
  type BiomechDiaryEntry,
} from '../../../engines/biomechanics/store';
import {
  createBiomechanicsSyncManager,
  type BiomechanicsSyncManager,
  type SyncState,
} from '../../../engines/biomechanics/sync';
import {
  buildBiomechanicsPdf,
  buildReportSvg,
  buildSummaryFromAnalysis,
  shareBiomechFile,
  type ReportSummary,
} from '../../../engines/biomechanics/export';
import {
  getEquipmentArchetypeForExercise,
  listAll3DBiomechExercises,
  resolveAnyExerciseToBiomechConfig,
  type Catalog3DDiscipline,
  type EquipmentArchetype3D,
} from '../../../engines/biomechanics/catalog-3d-adapter';
import {
  analyzeWeightliftingLift,
  computeBbSessionReport,
  evaluatePlJudgeLights,
  rateExerciseBiomechanics,
} from '../../../engines/biomechanics/disciplines';
import {
  assessPelvicHipBiomechanics,
  computeAchillesSplit,
  computeFullSpineMoments,
  computeScapulothoracicRhythm,
} from '../../../engines/biomechanics/inverse-dynamics';
import { planPlCompetitionCommands, speakCueQueue } from '../../../engines/biomechanics/live';
import { Biomechanics3DView, type CameraPreset3D, type RenderMode3D } from './Biomechanics3DView';
import { BiomechanicsRadarChart, type BiomechanicsRadarScores } from './BiomechanicsVideoStage';

// 3D-анимация TalkToFit (MIT) — ленивый чанк: грузится только при переключении источника 3D упражнения.
const BiomechanicsTalkToFit3D = React.lazy(() =>
  import('./BiomechanicsTalkToFit3D').then((m) => ({ default: m.BiomechanicsTalkToFit3D })),
);
import {
  AdvancedPhysicsCard,
  BbProDashboard,
  BiomechanicsVideoPanel,
  ExerciseRatingCard,
  FootCop6Card,
  PlProDashboard,
  WlProDashboard,
} from './BiomechanicsVideoPanel';
import { liveCueSpeakLang } from './biomechanics-cv-en';
import { BiomechanicsMotionSim } from './BiomechanicsMotionSim';
import { BiomechanicsClipEditor } from './BiomechanicsClipEditor';
import { BiomechanicsPosesPanel } from './BiomechanicsPosesPanel';
import { BiomechanicsAnatomyPanel } from './BiomechanicsAnatomyPanel';
import { BiomechanicsMediaLibrary } from './BiomechanicsMediaLibrary';
import { VIDEO_HUB_CONTEXT_EVENT } from '../../../engines/cv/video-hub-bridge';
import { useBiomechT } from './BiomechanicsI18n';
import {
  bundleDisplayInfo,
  bundleDisplayName,
  exerciseDisplayName,
  labhubT,
  labhubUnit,
  translateArchetype,
  translateCoachVerdict,
  translateDefects,
  translateLabhubMessage,
  translateMatchmaker,
  translateSafeZone,
  translateWhatIfMessage,
} from './biomechanics-labhub-en';

// Вкладки «Армрестлинг» и «Армлифтинг» — ленивые чанки: грузятся только при открытии секции (офлайн, без сети).
const BiomechanicsArmwrestlingPanel = React.lazy(() =>
  import('./BiomechanicsArmwrestlingPanel').then((m) => ({ default: m.BiomechanicsArmwrestlingPanel })),
);
const BiomechanicsArmliftingPanel = React.lazy(() =>
  import('./BiomechanicsArmliftingPanel').then((m) => ({ default: m.BiomechanicsArmliftingPanel })),
);
import type {
  Anthropometry,
  DisciplineProfile,
  EquipmentConfig,
  LoadSourceType,
  MobilityLimits,
  RehabRestrictions,
} from '../../../engines/biomechanics/types';

export type SectionId =
  'sim' | 'video' | 'clip' | 'poses' | 'anatomy' | 'diary' | 'optimize' | 'match' | 'wrestling' | 'armlift';

/** Подрежимы секции «Моё видео»: единая Видео-студия (CV + 8 видов спорта + What-If) и Медиатека упражнений. */
export type BiomechanicsVideoMode = 'cv' | 'media';

export interface BiomechanicsLabHubProps {
  /** Начальная секция (deep-link из TrainingScreen: video_lab_hub → video). */
  initialSection?: SectionId;
  /** Начальный подрежим видео-секции (по умолчанию единая Видео-студия). */
  initialVideoMode?: BiomechanicsVideoMode;
  /** Монотонный счётчик внешних переходов (чтобы повторный deep-link переключал секцию даже без ремонтирования). */
  openRequestId?: number;
}

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}
interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}
function currentFullscreenElement(): Element | null {
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}
function requireFullscreenEnter(): void {
  const el = document.documentElement as FullscreenElement;
  if (el.requestFullscreen) void Promise.resolve(el.requestFullscreen()).catch(() => undefined);
  else if (el.webkitRequestFullscreen) void Promise.resolve(el.webkitRequestFullscreen()).catch(() => undefined);
}
function requireFullscreenExit(): void {
  if (!currentFullscreenElement()) return;
  const doc = document as FullscreenDocument;
  if (doc.exitFullscreen) void Promise.resolve(doc.exitFullscreen()).catch(() => undefined);
  else if (doc.webkitExitFullscreen) void Promise.resolve(doc.webkitExitFullscreen()).catch(() => undefined);
}

const IMAGE_LOAD_TIMEOUT_MS = 10_000;

/** Загрузка изображения из objectURL с таймаутом и отменой; обработчики/таймер всегда снимаются. */
function loadImageWithTimeout(
  src: string,
  opts?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('Image is unavailable'));
      return;
    }
    const img = new Image();
    const signal = opts?.signal;
    const timeoutMs = opts?.timeoutMs ?? IMAGE_LOAD_TIMEOUT_MS;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let abortHandler: (() => void) | null = null;
    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      img.onload = null;
      img.onerror = null;
      if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
    };
    const finish = (ok: boolean, err?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (ok) resolve(img);
      else reject(err ?? new Error('image load failed'));
    };
    abortHandler = () => {
      try {
        img.src = '';
      } catch {
        /* ignore */
      }
      finish(false, new Error('image load aborted'));
    };
    if (signal?.aborted) {
      abortHandler();
      return;
    }
    signal?.addEventListener('abort', abortHandler, { once: true });
    timer = setTimeout(() => finish(false, new Error('image load timeout')), timeoutMs);
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    try {
      img.src = src;
    } catch {
      finish(false);
    }
  });
}

const SECTIONS: Array<{ id: SectionId; label: string; icon: string }> = [
  { id: 'sim', label: '3D-симулятор', icon: '🧊' },
  { id: 'video', label: 'Моё видео', icon: '🎥' },
  { id: 'clip', label: '3D-ролик', icon: '🎬' },
  { id: 'poses', label: 'Позы · бодибилдинг', icon: '💪' },
  { id: 'anatomy', label: 'Анатомия', icon: '🫀' },
  { id: 'diary', label: 'Дневник', icon: '📓' },
  { id: 'optimize', label: 'What-If · Safe Zone', icon: '🎯' },
  { id: 'match', label: 'Матчмейкер · Архетип', icon: '🧬' },
  { id: 'wrestling', label: 'Армрестлинг', icon: '🤼' },
  { id: 'armlift', label: 'Армлифтинг', icon: '🏋️' },
];

const DISCIPLINES: Array<{ id: DisciplineProfile; label: string }> = [
  { id: 'BODYBUILDING', label: 'ББ' },
  { id: 'POWERLIFTING', label: 'ПЛ' },
  { id: 'WEIGHTLIFTING', label: 'ТА' },
];

const BTN: React.CSSProperties = {
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 10,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--border-subtle, rgba(255,255,255,0.12))',
  background: 'var(--surface-2, rgba(255,255,255,0.06))',
  color: 'var(--text, #f8fafc)',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};
const BTN_ON: React.CSSProperties = { ...BTN, borderColor: 'var(--accent, #00e68a)', color: 'var(--accent, #00e68a)' };
const CARD: React.CSSProperties = {
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
  background: 'var(--surface-1, rgba(255,255,255,0.04))',
  borderRadius: 14,
  padding: 12,
  marginBottom: 10,
};
const H: React.CSSProperties = { fontSize: 13, fontWeight: 800, color: 'var(--accent, #00e68a)', margin: '0 0 6px' };
const SMALL: React.CSSProperties = { fontSize: 11, color: 'var(--text-muted, #94a3b8)', lineHeight: 1.45 };
const ROW: React.CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' };
const INPUT: React.CSSProperties = {
  minHeight: 44,
  minWidth: 72,
  padding: '6px 10px',
  borderRadius: 10,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.14))',
  background: 'var(--surface-2, rgba(255,255,255,0.05))',
  color: 'var(--text, #f8fafc)',
  fontSize: 12,
};

function initialAnthropometry(): Anthropometry {
  try {
    const rec = getAnthropometryRecord();
    const fromRec = anthropometryFromRecord(rec).anthropometry;
    if (fromRec) return defaultAnthropometry({ ...fromRec });
  } catch {
    /* ignore */
  }
  try {
    const p: any = (getProfile as any)?.()?.settings || {};
    const personal = p.personal || {};
    const rawSex = String(personal.sex || '').toLowerCase();
    return defaultAnthropometry({
      sex: rawSex.includes('f') ? 'FEMALE' : 'MALE',
      heightCm: Number(personal.height) || 178,
      bodyWeightKg: Number(personal.weight) || 80,
    });
  } catch {
    return defaultAnthropometry({});
  }
}

function initialMobility(): MobilityLimits {
  try {
    const rec = getAnthropometryRecord();
    const parsed = anthropometryFromRecord(rec).mobility;
    if (parsed) return parsed;
  } catch {
    /* ignore */
  }
  return { ankleDorsiflexionDeg: 30, hipFlexionMaxDeg: 125, thoracicShoulderMobilityDeg: 150 };
}

function initialRehab(): RehabRestrictions {
  try {
    const rec = getAnthropometryRecord();
    const parsed = anthropometryFromRecord(rec).rehab;
    if (parsed)
      return {
        maxShearForceRehabN: 1200,
        maxKneeFlexionRehabDeg: 95,
        ...parsed,
        zones: parsed.zones ?? [],
        active: parsed.active ?? false,
      };
  } catch {
    /* ignore */
  }
  return { zones: [], active: false, maxShearForceRehabN: 1200, maxKneeFlexionRehabDeg: 95 };
}

const SLIDER_LABEL: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  fontSize: 11,
  color: 'var(--text-muted, #94a3b8)',
};

export const BiomechanicsLabHub: React.FC<BiomechanicsLabHubProps> = ({
  initialSection = 'sim',
  initialVideoMode = 'cv',
  openRequestId,
}) => {
  const { locale, L } = useBiomechT();
  const t = useCallback((ru: string) => labhubT(locale, ru), [locale]);
  const u = useCallback((ruUnit: string) => labhubUnit(locale, ruUnit), [locale]);
  // ── Глобальные настройки инструмента ──
  const [discipline, setDiscipline] = useState<DisciplineProfile>('BODYBUILDING');
  const [section, setSection] = useState<SectionId>(initialSection);
  const [videoMode, setVideoMode] = useState<BiomechanicsVideoMode>(initialVideoMode);
  const [pendingRefVideo, setPendingRefVideo] = useState<{
    url: string;
    fileName: string;
    exerciseSlug?: string | null;
    nonce: number;
  } | null>(null);
  const openVideoAnalyze = useCallback((payload: { url: string; fileName: string; exerciseSlug?: string | null }) => {
    if (payload.exerciseSlug) setExerciseSlug(payload.exerciseSlug);
    setPendingRefVideo((prev) => ({ ...payload, nonce: (prev?.nonce ?? 0) + 1 }));
    setSection('video');
    setVideoMode('cv');
  }, []);
  const prevOpenRequestRef = useRef(openRequestId);
  useEffect(() => {
    if (openRequestId === undefined || openRequestId === prevOpenRequestRef.current) return;
    prevOpenRequestRef.current = openRequestId;
    setSection(initialSection);
    if (initialSection === 'video') setVideoMode('cv');
  }, [openRequestId, initialSection]);
  useEffect(() => {
    const onVideoCtx = () => {
      setSection('video');
      setVideoMode('cv');
    };
    window.addEventListener(VIDEO_HUB_CONTEXT_EVENT, onVideoCtx);
    return () => window.removeEventListener(VIDEO_HUB_CONTEXT_EVENT, onVideoCtx);
  }, []);
  const [anthropometry, setAnthropometry] = useState<Anthropometry>(() => initialAnthropometry());
  const [mobility, setMobility] = useState<MobilityLimits>(() => initialMobility());
  const [rehab, setRehab] = useState<RehabRestrictions>(() => initialRehab());

  // ── Симулятор: состояние ──
  const [exerciseSlug, setExerciseSlug] = useState('barbell_back_squat_high_bar');
  const [browserSearch, setBrowserSearch] = useState('');
  const [browserDisc, setBrowserDisc] = useState<'flagship' | 'all' | Catalog3DDiscipline>('flagship');
  const [browserMuscle, setBrowserMuscle] = useState<'all' | 'chest' | 'back' | 'shoulders' | 'legs' | 'arms' | 'core'>(
    'all',
  );
  const [browserLimit, setBrowserLimit] = useState(80);
  const [lengthenedPartials, setLengthenedPartials] = useState(false);
  const [simMode, setSimMode] = useState<'fullbody' | 'exercise'>('fullbody');
  // Источник 3D упражнения: наш риггированный симулятор (legacy SimulationFrame) или живая 3D-анимация TalkToFit (MIT).
  const [exercise3dSource, setExercise3dSource] = useState<'own' | 'talktofit'>('own');
  const [customVersion, setCustomVersion] = useState(0);
  const [phase, setPhase] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const [loadKg, setLoadKg] = useState(100);
  const [equipment, setEquipment] = useState<EquipmentConfig>({
    heelElevationCm: 0,
    stanceWidth: 'SHOULDER_WIDTH',
    footFlareDeg: 15,
    barPosition: 'HIGH_BAR',
    forearmRotation: 'NEUTRAL',
    gripWidthCm: 72,
    benchInclineDeg: 0,
  });
  const [pulleyOrigin, setPulleyOrigin] = useState({ x: -25, y: 210 });
  const [loadType, setLoadType] = useState<LoadSourceType | null>(null);
  const [renderMode, setRenderMode] = useState<RenderMode3D>('MUSCLES_3D_PBR');
  const [layerDepth, setLayerDepth] = useState<0 | 1 | 2 | 3>(2);
  const [showForces, setShowForces] = useState(true);
  const [showTrajectory, setShowTrajectory] = useState(true);
  const [showGhost, setShowGhost] = useState(false);
  const [isolateSelected, setIsolateSelected] = useState(false);
  const [peelSuperficial, setPeelSuperficial] = useState(false);
  const [ghostFrame, setGhostFrame] = useState<SimulationFrame | null>(null);
  const [ghostCurve, setGhostCurve] = useState<SimulationCurve | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('SAGITTAL_LEFT');
  const [showSetup, setShowSetup] = useState(true);
  const [selectedBundle, setSelectedBundle] = useState<string | null>(null);
  const [immersive, setImmersive] = useState(false);
  const [pdfMsg, setPdfMsg] = useState('');

  // ── Кастомный конструктор ──
  const [customName, setCustomName] = useState('');
  const [customAngle, setCustomAngle] = useState(45);
  const [customPivot, setCustomPivot] = useState({ x: -30, y: 20 });

  // ── What-If / Safe Zone ──
  const [whatIfGoal, setWhatIfGoal] = useState<WhatIfGoal>('quadriceps');
  const [whatIfResult, setWhatIfResult] = useState<WhatIfResult | null>(null);
  const [whatIfBusy, setWhatIfBusy] = useState(false);
  const [whatIfMsg, setWhatIfMsg] = useState('');

  // ── Дневник / Closed-Loop / Sync ──
  const [diaryVersion, setDiaryVersion] = useState(0);
  const [compareA, setCompareA] = useState<string>('');
  const [compareB, setCompareB] = useState<string>('');
  const [diaryDtwPct, setDiaryDtwPct] = useState(50);
  const [diaryMsg, setDiaryMsg] = useState('');
  const syncRef = useRef<BiomechanicsSyncManager | null>(null);
  if (!syncRef.current) syncRef.current = createBiomechanicsSyncManager();
  const [syncStatus, setSyncState] = useState<SyncState | null>(null);
  const [syncMsg, setSyncMsg] = useState('');
  const [loopContract, setLoopContract] = useState<ClosedLoopContract | null>(null);
  const [loopMsg, setLoopMsg] = useState('');

  // ── Matchmaker / Архетип ──
  const [targetBundle, setTargetBundle] = useState('vastus_lateralis');
  const [archetype, setArchetype] = useState<ArchetypeCard | null>(null);
  const [archetypeMsg, setArchetypeMsg] = useState('');
  const [frontLandmarks, setFrontLandmarks] = useState<PhotoScanData | null>(null);
  const [sideLandmarks, setSideLandmarks] = useState<PhotoScanData | null>(null);

  // ── Отмена отложенных задач/сканов при размонтировании и смене запроса ──
  const mountedRef = useRef(true);
  const photoScanSeqRef = useRef(0);
  const photoAbortRef = useRef<AbortController | null>(null);
  const whatIfTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      photoScanSeqRef.current += 1;
      photoAbortRef.current?.abort();
      photoAbortRef.current = null;
      if (whatIfTimerRef.current !== null) {
        clearTimeout(whatIfTimerRef.current);
        whatIfTimerRef.current = null;
      }
    };
  }, []);

  // ── Инициализация / миграция БД ──
  useEffect(() => {
    try {
      migrateBiomechStore();
      const rec = getAnthropometryRecord();
      if (!rec) {
        saveAnthropometryRecord({ anthropometry, mobility, rehab });
      } else {
        const parsed = anthropometryFromRecord(rec);
        if (parsed.anthropometry) setAnthropometry(defaultAnthropometry({ ...parsed.anthropometry }));
        if (parsed.mobility) setMobility({ ...parsed.mobility });
        if (parsed.rehab)
          setRehab({ ...parsed.rehab, zones: parsed.rehab.zones ?? [], active: parsed.rehab.active ?? false });
      }
      setSyncState(syncRef.current?.status() ?? null);
    } catch {
      /* локальное хранилище может быть недоступно */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Анимация фазы (только пока секция sim смонтирована) ──
  useEffect(() => {
    if (!playing || section !== 'sim') return;
    const id = setInterval(() => {
      setPhase((p) => {
        const next = p + 0.9 * speed;
        return next >= 100 ? 0 : next;
      });
    }, 50);
    return () => clearInterval(id);
  }, [playing, speed, section]);

  // ── Каталог (64+ базовых + 627+ универсальных 3D упражнений) и текущее упражнение ──
  const catalog = useMemo(() => {
    void customVersion;
    return getExerciseCatalog();
  }, [customVersion]);
  const all3dExercises = useMemo(() => {
    void customVersion;
    return listAll3DBiomechExercises();
  }, [customVersion]);
  const exercise = useMemo(() => {
    const direct = catalog.find((e) => e.slug === exerciseSlug);
    if (direct) return direct;
    try {
      return resolveAnyExerciseToBiomechConfig(exerciseSlug);
    } catch {
      return getExerciseBySlug('barbell_back_squat_high_bar') ?? catalog[0];
    }
  }, [catalog, exerciseSlug]);
  const activeEquipmentArchetype = useMemo<EquipmentArchetype3D>(
    () => getEquipmentArchetypeForExercise(exercise),
    [exercise],
  );
  // При смене упражнения подставляем его штатную точку ролика (если задана), не ломая последующий drag слайдера.
  const prevPulleySlugRef = useRef(exercise.slug);
  useEffect(() => {
    if (prevPulleySlugRef.current === exercise.slug) return;
    prevPulleySlugRef.current = exercise.slug;
    if (exercise.load_source.pulley_origin_cm) {
      setPulleyOrigin(exercise.load_source.pulley_origin_cm);
    }
  }, [exercise]);
  const customExercises = useMemo(() => {
    void customVersion;
    return loadCustomExercises();
  }, [customVersion]);

  const filtered3dEntries = useMemo(() => {
    const q = browserSearch.trim().toLowerCase();
    const customEntries = customExercises.map((c) => ({
      id: c.id,
      slug: c.slug,
      nameRu: c.name_ru,
      nameEn: c.name_en ?? c.name_ru,
      discipline: 'BODYBUILDING' as Catalog3DDiscipline,
      pattern: c.kinematic_model.pattern,
      muscleGroup: 'legs',
      equipmentArchetype: getEquipmentArchetypeForExercise(c),
      isFlagship: true,
      isUnilateral: c.kinematic_model.bilateral === false,
    }));
    const seen = new Set(customEntries.map((c) => c.slug));
    const merged = [...customEntries, ...all3dExercises.filter((e) => !seen.has(e.slug))];
    return merged.filter((e) => {
      if (q) {
        const hay = `${e.nameRu} ${e.nameEn} ${e.slug} ${e.equipmentArchetype} ${e.pattern}`.toLowerCase();
        if (!hay.includes(q)) return false;
      } else if (browserDisc === 'flagship' && !e.isFlagship) {
        return false;
      }
      if (browserDisc !== 'flagship' && browserDisc !== 'all' && e.discipline !== browserDisc) return false;
      if (browserMuscle !== 'all' && e.muscleGroup !== browserMuscle) return false;
      return true;
    });
  }, [all3dExercises, browserDisc, browserMuscle, browserSearch, customExercises]);

  // ── Симуляция ──
  const simExercise = useMemo(() => {
    const currentType = loadType ?? exercise.load_source.type;
    if (currentType === exercise.load_source.type) return exercise;
    return { ...exercise, load_source: { ...exercise.load_source, type: currentType } };
  }, [exercise, loadType]);

  const simFrame = useMemo(
    () =>
      simulateExercise({
        exercise: simExercise,
        anthropometry,
        phasePct: phase,
        loadKg,
        discipline,
        equipment,
        mobility,
        pulleyOriginCm: pulleyOrigin,
      }),
    [simExercise, anthropometry, phase, loadKg, discipline, equipment, mobility, pulleyOrigin],
  );

  const curve = useMemo(
    () =>
      simulateExerciseCurve({
        exercise: simExercise,
        anthropometry,
        loadKg,
        discipline,
        equipment,
        mobility,
        pulleyOriginCm: pulleyOrigin,
        stepPct: 5,
        cycleDurationSec: 4,
      }),
    [simExercise, anthropometry, loadKg, discipline, equipment, mobility, pulleyOrigin],
  );

  const trajectory = useMemo(
    () => barTrajectoryCm({ exercise: simExercise, anthropometry, equipment, loadKg, mobility, stepPct: 4 }),
    [simExercise, anthropometry, equipment, loadKg, mobility],
  );

  const simScore = useMemo(() => {
    const samples: TechniqueSample[] = curve.frames.map((f) => ({
      phasePct: f.phasePct,
      barDriftCm: f.bar.driftCm,
      barVyMps: f.bar.vy,
      barAyMps2: f.bar.ay,
      kneeDeg: f.pose.angles.kneeDeg,
      hipDeg: f.pose.angles.hipDeg,
      ankleDeg: f.pose.angles.ankleDeg,
      lumbarDeg: f.pose.angles.lumbarDeg,
      lumbarDeltaDeg: 0,
      kneeValgusDeg: 0,
      heelLiftCm: 0,
      shearN: f.dynamics.l4l5.shearN,
      compressionN: f.dynamics.l4l5.compressionN,
      hipMomentNm: f.dynamics.joints.HIP.momentNm,
      kneeMomentNm: f.dynamics.joints.KNEE.momentNm,
    }));
    const kneeBottom = exercise.kinematic_model.jointCurves.find((c) => c.joint === 'KNEE')?.bottomDeg ?? 90;
    const maxBarAccel = Math.max(0, ...curve.frames.map((f) => f.bar.ay));
    return computeTechniqueScore(simExercise, samples, {
      discipline,
      planeView: 'SAGITTAL',
      rehabActive: !!rehab.active,
      rehabMaxShearN: rehab.maxShearForceRehabN,
      rehabMaxKneeFlexDeg: rehab.maxKneeFlexionRehabDeg,
      tempo: { eccentricSec: curve.eccentricDurationSec, bounceAccelMps2: maxBarAccel },
    });
  }, [curve, simExercise, discipline, rehab]);

  const safeEval = useMemo(() => evaluateSafeZoneFrames(simExercise, curve.frames, rehab), [simExercise, curve, rehab]);
  const safeLimits = useMemo(() => resolveSafeZoneLimits(simExercise, rehab), [simExercise, rehab]);
  const simVerdict = useMemo(() => translateCoachVerdict(simScore.verdict, locale), [simScore, locale]);
  const safeView = useMemo(() => translateSafeZone(safeEval, locale), [safeEval, locale]);

  // ── Wave 3: MuscleView 5-Star Rating & OpenSim Advanced Full-Body Physics ──
  const exerciseRating = useMemo(() => rateExerciseBiomechanics(exercise), [exercise]);
  const simAdvancedPhysics = useMemo(() => {
    const kneeFlex = Math.max(0, 180 - simFrame.pose.angles.kneeDeg);
    const achilles = computeAchillesSplit(kneeFlex, simFrame.dynamics.joints.ANKLE.momentNm);
    const shoulderAbd = Math.max(0, 180 - simFrame.pose.angles.shoulderDeg);
    const scapula = computeScapulothoracicRhythm(shoulderAbd, 0);
    const hipFlex = Math.max(0, 180 - simFrame.pose.angles.hipDeg);
    const pelvicHip = assessPelvicHipBiomechanics(0, hipFlex, 0);
    const spine = computeFullSpineMoments({
      l4l5MomentNm: simFrame.dynamics.l4l5.momentNm,
      l4l5CompressionN: simFrame.dynamics.l4l5.compressionN,
      l4l5ShearN: simFrame.dynamics.l4l5.shearN,
      trunkLeanDeg: simFrame.pose.angles.trunkFromVerticalDeg,
      bodyMassKg: anthropometry.bodyWeightKg,
      loadKg,
    });
    return { achilles, scapula, pelvicHip, spine };
  }, [anthropometry.bodyWeightKg, loadKg, simFrame]);

  // ── Wave 2: Единые Pro-дашборды дисциплин (ББ / ПЛ / ТА) для 3D-симулятора ──
  const simBbReport = useMemo(() => {
    if (discipline !== 'BODYBUILDING') return null;
    try {
      return computeBbSessionReport({
        curve,
        loadKg,
        bodyWeightKg: anthropometry.bodyWeightKg,
        lengthenedPartials,
      });
    } catch {
      return null;
    }
  }, [anthropometry.bodyWeightKg, curve, discipline, lengthenedPartials, loadKg]);

  const simPlReport = useMemo(() => {
    if (discipline !== 'POWERLIFTING') return null;
    try {
      return evaluatePlJudgeLights({
        exerciseSlug: exercise.slug,
        curve,
        loadKg,
        bodyWeightKg: anthropometry.bodyWeightKg,
        mcvMps: curve.peakBarVelocityMps > 0 ? curve.peakBarVelocityMps * 0.72 : 0.45,
      });
    } catch {
      return null;
    }
  }, [anthropometry.bodyWeightKg, curve, discipline, exercise.slug, loadKg]);

  const simWlReport = useMemo(() => {
    if (discipline !== 'WEIGHTLIFTING') return null;
    try {
      const slug = exercise.slug.toLowerCase();
      const lift = slug.includes('jerk')
        ? 'split_jerk'
        : slug.includes('push_press')
          ? 'push_press'
          : slug.includes('clean')
            ? 'clean'
            : 'snatch';
      const samples = curve.frames.map((f, idx) => ({
        tMs: idx * 120,
        xCm: f.bar.driftCm,
        yCm: f.bar.heightCm,
        elbowDeg: f.pose.angles.elbowDeg,
        kneeDeg: f.pose.angles.kneeDeg,
        hipDeg: f.pose.angles.hipDeg,
        shoulderDeg: f.pose.angles.shoulderDeg,
        torsoLeanDeg: f.pose.angles.trunkFromVerticalDeg,
      }));
      return analyzeWeightliftingLift({
        lift,
        samples,
        loadKg,
        bodyWeightKg: anthropometry.bodyWeightKg,
        heightCm: anthropometry.heightCm,
      });
    } catch {
      return null;
    }
  }, [anthropometry.bodyWeightKg, anthropometry.heightCm, curve.frames, discipline, exercise.slug, loadKg]);

  const speakSimPlCommands = useCallback(() => {
    const plan = planPlCompetitionCommands(
      exercise.slug,
      phase < 10 ? 'HOLD_START' : phase < 55 ? 'PAUSE' : 'LOCKOUT',
      {
        barVyMps: Math.abs(simFrame.bar.vy),
        locale,
      },
    );
    if (plan.speakQueue.length > 0) {
      speakCueQueue(plan.speakQueue, { lang: liveCueSpeakLang(locale) });
    }
  }, [exercise.slug, locale, phase, simFrame.bar.vy]);

  const targetKneeFlexDeg = useMemo(() => {
    const k = exercise.kinematic_model.jointCurves.find((c) => c.joint === 'KNEE');
    return k ? Math.max(0, 180 - k.bottomDeg) : 100;
  }, [exercise]);
  const ikSolution = useMemo(
    () => solveSquatGeometryForDepth(anthropometry, targetKneeFlexDeg, mobility),
    [anthropometry, targetKneeFlexDeg, mobility],
  );

  const topBundles = useMemo(
    () =>
      Object.values(curve.muscleSummaries)
        .sort((a, b) => b.peakActivation - a.peakActivation)
        .slice(0, 10),
    [curve],
  );

  const selectedCard: BundleCard | null = useMemo(() => {
    if (!selectedBundle) return null;
    const live = simFrame.activations.bundles[selectedBundle];
    const peak = curve.muscleSummaries[selectedBundle];
    return buildBundleCard(selectedBundle, {
      activation: live?.activation ?? 0,
      peakActivation: peak?.peakActivation,
      peakAngleDeg: peak?.peakAngleDeg,
      mode: live?.mode,
      contributionNm: live?.contributionNm,
      normLength: live?.normLength,
    });
  }, [selectedBundle, simFrame, curve]);

  const poseCompare = useMemo(() => {
    if (!ghostFrame) return null;
    return {
      hipLeverDeltaCm:
        Math.round((simFrame.dynamics.joints.HIP.leverArmCm - ghostFrame.dynamics.joints.HIP.leverArmCm) * 10) / 10,
      kneeLeverDeltaCm:
        Math.round((simFrame.dynamics.joints.KNEE.leverArmCm - ghostFrame.dynamics.joints.KNEE.leverArmCm) * 10) / 10,
      momentDeltaNm:
        Math.round((simFrame.dynamics.joints.KNEE.momentNm - ghostFrame.dynamics.joints.KNEE.momentNm) * 10) / 10,
    };
  }, [ghostFrame, simFrame]);

  // ── Дневник / Loop ──
  /** Имя упражнения в дневнике: EN — `name_en` каталога (fallback — сохранённое имя), RU — как сохранено. */
  const diaryExerciseName = useCallback(
    (e: BiomechDiaryEntry): string => {
      if (locale !== 'en') return e.exerciseName;
      const ex = getExerciseById(e.exerciseId) ?? getExerciseBySlug(e.exerciseId);
      return ex ? exerciseDisplayName(locale, ex) : e.exerciseName;
    },
    [locale],
  );
  const diaryEntries: BiomechDiaryEntry[] = useMemo(() => {
    void diaryVersion;
    try {
      return loadDiaryEntries();
    } catch {
      return [];
    }
  }, [diaryVersion]);
  const loopSummary = useMemo(() => {
    void diaryVersion;
    try {
      return buildLoopSummary();
    } catch {
      return null;
    }
  }, [diaryVersion]);
  const golden = useMemo(() => {
    void diaryVersion;
    return getGoldenReference();
  }, [diaryVersion]);
  const comparison = useMemo(
    () => (compareA && compareB ? compareSessions(compareA, compareB) : null),
    [compareA, compareB, diaryVersion],
  );

  // ── Matchmaker (считаем только на вкладке) ──
  const matchResults = useMemo(() => {
    if (section !== 'match') return null;
    try {
      return rankExercisesForTarget({
        targetBundleId: targetBundle,
        anthropometry,
        restrictions: rehab,
        mobility,
        discipline,
        limit: 8,
      });
    } catch {
      return null;
    }
  }, [section, targetBundle, anthropometry, rehab, mobility, discipline]);
  const matchView = useMemo(
    () => (matchResults ? translateMatchmaker(matchResults, locale) : null),
    [matchResults, locale],
  );
  const archetypeView = useMemo(() => (archetype ? translateArchetype(archetype, locale) : null), [archetype, locale]);

  // ── Действия ──
  const updateEquipment = useCallback((patch: Partial<EquipmentConfig>) => {
    setEquipment((eq) => ({ ...eq, ...patch }));
    // Изменение геометрии/инвентаря делает прежний What-If неактуальным.
    setWhatIfResult(null);
  }, []);

  const applyMobility = useCallback((patch: Partial<MobilityLimits>) => {
    setMobility((m) => {
      const next = { ...m, ...patch };
      try {
        saveMobilityLimits(next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const saveRehab = useCallback((next: RehabRestrictions) => {
    setRehab(next);
    try {
      saveRehabRestrictions(next);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleRehabZone = useCallback(
    (zone: NonNullable<RehabRestrictions['zones']>[number]) => {
      const has = rehab.zones.includes(zone);
      const zones = has ? rehab.zones.filter((z) => z !== zone) : [...rehab.zones, zone];
      saveRehab({ ...rehab, zones, active: zones.length > 0 ? true : rehab.active });
    },
    [rehab, saveRehab],
  );

  const runWhatIf = useCallback(() => {
    if (whatIfTimerRef.current !== null) {
      clearTimeout(whatIfTimerRef.current);
      whatIfTimerRef.current = null;
    }
    setWhatIfBusy(true);
    setWhatIfMsg('');
    whatIfTimerRef.current = setTimeout(() => {
      whatIfTimerRef.current = null;
      if (!mountedRef.current) return;
      try {
        const res = optimizeWhatIf({
          exercise: simExercise,
          anthropometry,
          goal: whatIfGoal,
          loadKg,
          discipline,
          equipment,
          mobility,
          pulleyOriginCm: pulleyOrigin,
          rehabActive: !!rehab.active,
          rehabMaxShearN: rehab.maxShearForceRehabN ?? 1200,
          rehabMaxKneeFlexDeg: rehab.maxKneeFlexionRehabDeg ?? 95,
          targetBundleId: targetBundle,
        });
        setWhatIfResult(res);
        setWhatIfMsg(res.recommendation);
      } catch (e) {
        setWhatIfMsg(`Не удалось выполнить оптимизацию: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setWhatIfBusy(false);
      }
    }, 10);
  }, [
    anthropometry,
    discipline,
    equipment,
    simExercise,
    loadKg,
    mobility,
    pulleyOrigin,
    rehab,
    targetBundle,
    whatIfGoal,
  ]);

  useEffect(() => {
    setGhostCurve(null);
  }, [exerciseSlug]);

  const applyWhatIfBest = useCallback(() => {
    if (!whatIfResult) return;
    setEquipment((eq) => ({ ...eq, ...whatIfResult.ghost.bestEquipment }));
    if (whatIfResult.ghost.baselineEquipment) {
      // Ghost: фиксируем текущую позу и профиль нагрузки как «базовые» для сравнения.
      setGhostFrame(simFrame);
      setGhostCurve(curve);
      setShowGhost(true);
    }
    setWhatIfMsg('Лучшая конфигурация применена; в 3D включён Ghost Overlay (базовая поза → новая).');
  }, [curve, simFrame, whatIfResult]);

  const captureGhost = useCallback(() => {
    setGhostFrame(simFrame);
    setGhostCurve(curve);
    setShowGhost(true);
  }, [curve, simFrame]);

  const createCustom = useCallback(() => {
    if (!customName.trim()) return;
    try {
      const cfg = createCustomExercise({
        nameRu: customName.trim(),
        baseSlug: exercise.slug,
        loadType: 'LEVER_MACHINE',
        guideAngleDeg: customAngle,
        leverPivotCm: customPivot,
        barAttach: exercise.kinematic_model.barAttach,
      });
      saveCustomExercise(cfg);
      setCustomVersion((v) => v + 1);
      setExerciseSlug(cfg.slug);
      setCustomName('');
      setPdfMsg(`Пользовательский пресет сохранён локально: ${cfg.name_ru}`);
    } catch (e) {
      setPdfMsg(`Ошибка конструктора: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [customAngle, customName, customPivot, exercise.kinematic_model.barAttach, exercise.slug]);

  const removeCustom = useCallback(
    (id: string) => {
      deleteCustomExercise(id);
      setCustomVersion((v) => v + 1);
      if (getExerciseBySlug(exerciseSlug) == null) setExerciseSlug('barbell_back_squat_high_bar');
    },
    [exerciseSlug],
  );

  const exportSimulatorReport = useCallback(
    async (kind: 'pdf' | 'svg') => {
      try {
        const en = locale === 'en';
        const exName = en ? exerciseDisplayName('en', exercise) : exercise.name_ru;
        const reportDiscipline = en
          ? discipline === 'BODYBUILDING'
            ? 'Bodybuilding (BB)'
            : discipline === 'POWERLIFTING'
              ? 'Powerlifting (PL)'
              : 'Weightlifting (WL)'
          : discipline;
        const heat = topBundles.slice(0, 8).map((b) => {
          const nameRu = getBundleDef(b.bundleId)?.nameRu ?? b.bundleId;
          return {
            name: en ? bundleDisplayName('en', b.bundleId, nameRu) : nameRu,
            activationPct: Math.round(b.peakActivation * 100),
            color: heatmapColor(b.peakActivation),
          };
        });
        const summary: ReportSummary = {
          title: en ? `Biomechanics profile · ${exName}` : `Биомеханический профиль · ${exercise.name_ru}`,
          exerciseName: exName,
          discipline: reportDiscipline,
          totalScore: simScore.total,
          grade: simScore.grade,
          components: simScore.components,
          verdict: en ? translateCoachVerdict(simScore.verdict, 'en') : simScore.verdict,
          vbt: {
            mcv: 0,
            pcv: curve.peakBarVelocityMps,
            velocityLossPct: 0,
            rir: 0,
            oneRmKg: loadKg,
            reps: 1,
          },
          defects: (en ? translateDefects(simScore.defects, 'en') : simScore.defects).map((d) => ({
            message: d.message,
            cue: d.cue,
            severity: d.severity,
          })),
          muscleHeat: heat,
          generatedAt: Date.now(),
        };
        if (kind === 'svg')
          await shareBiomechFile(
            `biomech_${exercise.slug}_profile.svg`,
            buildReportSvg(summary, locale),
            'image/svg+xml',
          );
        else
          await shareBiomechFile(
            `biomech_${exercise.slug}_profile.pdf`,
            buildBiomechanicsPdf(summary),
            'application/pdf',
          );
        setPdfMsg(`Отчёт ${kind.toUpperCase()} сформирован локально (офлайн).`);
      } catch (e) {
        setPdfMsg(`Ошибка экспорта: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    [discipline, exercise, loadKg, locale, simScore, topBundles, curve.peakBarVelocityMps],
  );

  /** Выход из нативного fullscreen (если активен); безопасно для WebView без API. */
  const exitNativeFullscreen = useCallback(() => {
    try {
      requireFullscreenExit();
    } catch {
      /* fullscreen недоступен в WebView */
    }
  }, []);

  const toggleImmersive = useCallback(() => {
    setImmersive((v) => {
      const next = !v;
      try {
        if (next) requireFullscreenEnter();
        else requireFullscreenExit();
      } catch {
        /* fullscreen недоступен в WebView */
      }
      return next;
    });
  }, []);

  /** Переключение режима симулятора: immersive сбрасываем, чтобы fullbody не остался fixed-оболочкой без кнопки выхода. */
  const changeSimMode = useCallback(
    (mode: 'fullbody' | 'exercise') => {
      setSimMode(mode);
      setImmersive(false);
      exitNativeFullscreen();
    },
    [exitNativeFullscreen],
  );

  /** Переключение источника 3D: при уходе в TalkToFit immersive сбрасываем (кнопки выхода в панели TalkToFit нет). */
  const changeExercise3dSource = useCallback(
    (source: 'own' | 'talktofit') => {
      setExercise3dSource(source);
      if (source === 'talktofit') {
        setImmersive(false);
        exitNativeFullscreen();
      }
    },
    [exitNativeFullscreen],
  );

  // Синхронизация с нативным fullscreen (ESC/жест) и гарантированная очистка при размонтировании.
  useEffect(() => {
    const onChange = () => {
      try {
        if (!currentFullscreenElement()) setImmersive(false);
      } catch {
        /* ignore */
      }
    };
    try {
      document.addEventListener('fullscreenchange', onChange);
      document.addEventListener('webkitfullscreenchange', onChange);
    } catch {
      /* ignore */
    }
    return () => {
      try {
        document.removeEventListener('fullscreenchange', onChange);
        document.removeEventListener('webkitfullscreenchange', onChange);
      } catch {
        /* ignore */
      }
      exitNativeFullscreen();
    };
  }, [exitNativeFullscreen]);

  // ── Дневник действия ──
  const refreshDiary = useCallback(() => {
    setDiaryVersion((v) => v + 1);
    try {
      setLoopContract(buildClosedLoopContract());
    } catch {
      setLoopContract(null);
    }
  }, []);

  /** Передать VBT-авторегуляцию (объём/RIR) в планировщик через planner-bridge (ББ и ПЛ). */
  const applyLoopAutoreg = useCallback(() => {
    try {
      const contract = buildClosedLoopContract();
      saveClosedLoopContract(contract);
      setLoopContract(contract);
      const payload = buildAutoregApplyPayload(contract);
      applyToPlanner({ kind: payload.kind, label: payload.label, data: payload.data, source: 'intellectual' });
      setLoopMsg(
        `Передано в планировщик: ${payload.label}. План пересчитан при следующем применении в редакторе (событие planner-apply).`,
      );
    } catch (e) {
      setLoopMsg(`Не удалось передать корректировку: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, []);

  /** Передать фактическое распределение тоннажа по пучкам как сеты (BB volume apply). */
  const applyLoopVolume = useCallback(() => {
    try {
      const contract = buildClosedLoopContract();
      saveClosedLoopContract(contract);
      setLoopContract(contract);
      const payload = buildVolumeApplyPayload(contract);
      if (!payload) {
        setLoopMsg('Нет сессий/тоннажа по пучкам: объём передавать нечего.');
        return;
      }
      applyToPlanner({
        kind: 'volume',
        label: payload.label,
        data: payload.data,
        source: 'intellectual',
      });
      setLoopMsg(`Передано распределение объёма по фактическим пучкам: ${payload.label}.`);
    } catch (e) {
      setLoopMsg(`Не удалось передать объём: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, []);

  const makeGolden = useCallback(
    (sessionId: string) => {
      if (setGoldenReference(sessionId)) {
        setDiaryMsg('Подход закреплён как личный «Золотой эталон» — будущие подходы сравниваются с ним через DTW.');
        refreshDiary();
      }
    },
    [refreshDiary],
  );

  const removeSession = useCallback(
    (sessionId: string) => {
      if (deleteSession(sessionId)) {
        setDiaryMsg('Сессия удалена из локального дневника биомеханики.');
        refreshDiary();
      }
    },
    [refreshDiary],
  );

  const runSync = useCallback(async () => {
    const mgr = syncRef.current;
    if (!mgr) return;
    setSyncMsg('Проверка сети…');
    try {
      const res = await mgr.syncAll();
      setSyncState(res.status);
      if (!res.status.enabled) setSyncMsg('Синхронизация выключена — приложение полностью работает офлайн.');
      else if (!res.status.online)
        setSyncMsg('Нет сети — синхронизация пропущена (Graceful Offline Handling), данные остались локально.');
      else
        setSyncMsg(
          `Синхронизация завершена: сессий отправлено ${res.reports?.synced ?? 0}, OTA обновлено ${res.ota?.applied.length ?? 0}.`,
        );
    } catch (e) {
      setSyncMsg(`Синхронизация недоступна: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, []);

  const toggleSyncEnabled = useCallback(() => {
    const mgr = syncRef.current;
    if (!mgr) return;
    const next = !mgr.getSettings().enabled;
    mgr.setSettings({ enabled: next });
    setSyncState(mgr.status());
    setSyncMsg(next ? 'Онлайн-слой включён (опционально).' : 'Онлайн-слой выключен — 100% офлайн.');
  }, []);

  const toggleVideoBackup = useCallback(() => {
    const mgr = syncRef.current;
    if (!mgr) return;
    const next = !mgr.getSettings().videoBackupEnabled;
    mgr.setSettings({ videoBackupEnabled: next });
    setSyncState(mgr.status());
    setSyncMsg(
      next
        ? 'Резервное копирование видеоархива разрешено явно (по Wi-Fi).'
        : 'Видео не выгружается в сеть (только JSON-метаданные).',
    );
  }, []);

  // ── Архетип: 2 фото ──
  const landmarkFromImageFile = useCallback(async (file: File, signal?: AbortSignal): Promise<PhotoScanData | null> => {
    let url: string | null = null;
    try {
      url = URL.createObjectURL(file);
      const img = await loadImageWithTimeout(url, { timeoutMs: IMAGE_LOAD_TIMEOUT_MS, signal });
      if (signal?.aborted) return null;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 720 / Math.max(img.width, img.height || 1));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const lm = await getPoseLandmarker();
      if (!lm || signal?.aborted) return null;
      // Landmarker приложения — runningMode='VIDEO': для кадра изображения используем detectForVideo
      // с монотонным PTS, detect() оставляем только как fallback.
      let res: any;
      if (typeof lm.detectForVideo === 'function') {
        try {
          res = await lm.detectForVideo(canvas, nextPoseTimestampMs());
        } catch (videoErr) {
          if (signal?.aborted) return null;
          if (typeof lm.detect === 'function') res = await lm.detect(canvas);
          else throw videoErr;
        }
      } else if (typeof lm.detect === 'function') {
        res = await lm.detect(canvas);
      } else {
        return null;
      }
      if (signal?.aborted) return null;
      const arr = res?.landmarks?.[0];
      if (!Array.isArray(arr) || arr.length < 33) return null;
      const world = res?.worldLandmarks?.[0];
      const norm = (list: any[]) =>
        list.map((l) => ({
          x: Number(l.x) || 0,
          y: Number(l.y) || 0,
          z: Number(l.z) || 0,
          visibility: Number.isFinite(l.visibility) ? Number(l.visibility) : 0.9,
          presence: Number.isFinite(l.presence) ? Number(l.presence) : 0.9,
        }));
      return {
        landmarks: norm(arr),
        worldLandmarks: Array.isArray(world) && world.length >= 33 ? norm(world) : undefined,
        imageWidth: canvas.width,
        imageHeight: canvas.height,
      };
    } catch {
      return null;
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }, []);

  const onPhotoPicked = useCallback(
    async (kind: 'front' | 'side', file: File | undefined) => {
      if (!file) return;
      // Новый выбор отменяет прежний незавершённый скан: старый ответ не должен перезаписать состояние.
      photoAbortRef.current?.abort();
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      photoAbortRef.current = controller;
      const scanSeq = ++photoScanSeqRef.current;
      const isCurrent = () => mountedRef.current && scanSeq === photoScanSeqRef.current && !controller?.signal.aborted;
      setArchetypeMsg('Распознавание пропорций (MediaPipe Pose, on-device)…');
      const scanData = await landmarkFromImageFile(file, controller?.signal);
      if (controller && photoAbortRef.current === controller) photoAbortRef.current = null;
      if (!isCurrent()) return;
      if (!scanData) {
        setArchetypeMsg('Поза не распознана на фото: нужен рост в полный рост, фронтально/сбоку, ровный свет.');
        return;
      }
      const nextFront = kind === 'front' ? scanData : frontLandmarks;
      const nextSide = kind === 'side' ? scanData : sideLandmarks;
      if (kind === 'front') setFrontLandmarks(scanData);
      else setSideLandmarks(scanData);
      if (nextFront) {
        const scan = scanTwoPhotos({
          frontalLandmarks: nextFront.landmarks,
          frontalWorldLandmarks: nextFront.worldLandmarks,
          frontalImageWidth: nextFront.imageWidth,
          frontalImageHeight: nextFront.imageHeight,
          sagittalLandmarks: nextSide?.landmarks,
          sagittalWorldLandmarks: nextSide?.worldLandmarks,
          sagittalImageWidth: nextSide?.imageWidth,
          sagittalImageHeight: nextSide?.imageHeight,
          heightCm: anthropometry.heightCm,
          sex: anthropometry.sex,
          bodyWeightKg: anthropometry.bodyWeightKg,
        });
        if (!scan) {
          setArchetypeMsg('Недостаточно точек для расчёта пропорций — переснимите в полный рост.');
          return;
        }
        setArchetype(scan.card);
        // Сохраняем рост/вес/пол из профиля; длины звеньев — из нормализованного CV-скана.
        const anthro = defaultAnthropometry({
          sex: anthropometry.sex,
          heightCm: anthropometry.heightCm,
          bodyWeightKg: anthropometry.bodyWeightKg,
          shankCm: scan.anthropometry.shankCm,
          thighCm: scan.anthropometry.thighCm,
          torsoCm: scan.anthropometry.torsoCm,
          upperArmCm: scan.anthropometry.upperArmCm,
          forearmCm: scan.anthropometry.forearmCm,
          shoulderWidthCm: scan.anthropometry.shoulderWidthCm,
        });
        const finalAnthro = { ...anthro, apeIndex: scan.anthropometry.apeIndex, source: 'CV_CALIBRATED' as const };
        setAnthropometry(finalAnthro);
        try {
          saveAnthropometryRecord({
            anthropometry: finalAnthro,
            mobility,
            rehab,
            archetype: {
              archetypeId: scan.card.archetypeId,
              titleRu: scan.card.titleRu,
              summary: scan.card.summary,
              ratios: scan.card.ratios as unknown as Record<string, number>,
              recommendations: scan.card.recommendations as unknown as Record<string, unknown>,
            },
          });
        } catch {
          /* ignore */
        }
        setArchetypeMsg(
          `Архетип: ${scan.card.titleRu} · Ape Index ${scan.measurements.apeIndexRatio} (${scan.measurements.apeIndexCm > 0 ? '+' : ''}${scan.measurements.apeIndexCm} см) · Femur/Torso ${scan.measurements.femurToTorso}`,
        );
      } else {
        setArchetypeMsg('Фронтальное фото принято. Добавьте сагиттальное (сбоку) для уточнения бедра/торса.');
      }
    },
    [anthropometry, frontLandmarks, landmarkFromImageFile, mobility, rehab, sideLandmarks],
  );

  const selectTab = useCallback(
    (id: SectionId) => {
      setSection(id);
      if (id !== 'sim') {
        setImmersive(false);
        exitNativeFullscreen();
      }
      if (id === 'diary') {
        refreshDiary();
        setSyncState(syncRef.current?.status() ?? null);
      }
    },
    [exitNativeFullscreen, refreshDiary],
  );

  /** Переход из медиатеки к 3D-разбору любого из 627+ упражнений (секция sim, режим «Упражнение · 3D-симулятор»). */
  const openExercise3D = useCallback(
    (slug: string) => {
      if (slug.trim()) setExerciseSlug(slug);
      setLoadType(null);
      setExercise3dSource('own');
      changeSimMode('exercise');
      selectTab('sim');
    },
    [changeSimMode, selectTab],
  );

  const activeExerciseIndex = Math.max(
    0,
    all3dExercises.findIndex((e) => e.slug === exercise.slug),
  );

  const loopPreview = useMemo(() => {
    try {
      return loopContract ?? (loopSummary ? buildClosedLoopContract(loopSummary) : null);
    } catch {
      return null;
    }
  }, [loopContract, loopSummary]);

  const shellStyle: React.CSSProperties = immersive
    ? {
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: '#0B0F19',
        overflow: 'auto',
        // Учитываем вырезы/жесты Android WebView (safe-area), чтобы контент не уходил под статус-бар/навигацию.
        paddingTop: 'max(10px, env(safe-area-inset-top))',
        paddingRight: 'max(10px, env(safe-area-inset-right))',
        paddingBottom: 'max(96px, calc(env(safe-area-inset-bottom) + 88px))',
        paddingLeft: 'max(10px, env(safe-area-inset-left))',
      }
    : { padding: '8px 10px 104px', color: 'var(--text, #f8fafc)' };

  return (
    <div data-testid="biomechanics-lab-hub" style={shellStyle}>
      {/* Заголовок и профиль дисциплины */}
      <div style={{ ...CARD, marginBottom: 8 }}>
        <div
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        >
          <div>
            <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text, #f8fafc)' }}>
              {L('🧬 Биомеханика · пучки мышц · видеоанализ')}
            </div>
            <div style={SMALL}>
              Offline-First · {all3dExercises.length}+ {L('упражнений в 3D', '3D exercises')} ·{' '}
              {L('3D-анатомия (147 структур / 41 группа мышц)')} · {L('CV на устройстве')} · {anthropometry.heightCm}{' '}
              {L('см')} / {anthropometry.bodyWeightKg} {L('кг')} / {anthropometry.sex === 'FEMALE' ? L('Ж') : L('М')}
            </div>
          </div>
          <div style={{ ...ROW, gap: 4 }} role="group" aria-label={L('Профиль дисциплины')}>
            {DISCIPLINES.map((d) => (
              <button
                key={d.id}
                type="button"
                data-biomech-discipline={d.id}
                aria-pressed={discipline === d.id}
                style={discipline === d.id ? BTN_ON : BTN}
                onClick={() => setDiscipline(d.id)}
              >
                {L(d.label)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Навигация секций */}
      <div
        style={{
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          paddingBottom: 6,
          marginBottom: 8,
          scrollbarWidth: 'none',
        }}
      >
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            data-biomech-section={s.id}
            aria-pressed={section === s.id}
            style={{ ...(section === s.id ? BTN_ON : BTN), whiteSpace: 'nowrap', flex: '0 0 auto' }}
            onClick={() => selectTab(s.id)}
          >
            {s.icon} {L(s.label)}
          </button>
        ))}
      </div>

      {/* ══════════════════ СЕКЦИЯ: 3D-СИМУЛЯТОР ══════════════════ */}
      {section === 'sim' && (
        <>
          {/* Режим симулятора: один WebGL-компонент активен одновременно (переключение → unmount → dispose) */}
          <div style={CARD} data-testid="biomech-sim-mode-card">
            <div style={{ ...ROW, justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={H}>{L('Режим симулятора')}</div>
              <div style={SMALL}>{L('Один активный WebGL-контекст · переключение освобождает GPU-ресурсы')}</div>
            </div>
            <div style={ROW} role="group" aria-label={L('Режим симулятора')}>
              <button
                type="button"
                data-testid="biomech-sim-mode-fullbody"
                aria-pressed={simMode === 'fullbody'}
                style={simMode === 'fullbody' ? BTN_ON : BTN}
                onClick={() => changeSimMode('fullbody')}
              >
                {L('Полное тело · Motion Studio')}
              </button>
              <button
                type="button"
                data-testid="biomech-sim-mode-exercise"
                aria-pressed={simMode === 'exercise'}
                style={simMode === 'exercise' ? BTN_ON : BTN}
                onClick={() => changeSimMode('exercise')}
              >
                {L('Упражнение · 3D-симулятор')}
              </button>
              <button
                type="button"
                style={showSetup ? BTN_ON : BTN}
                aria-pressed={showSetup}
                onClick={() => setShowSetup((v) => !v)}
              >
                {L('⚙ Точки настройки')}
              </button>
            </div>
            <div style={{ ...SMALL, marginTop: 6 }}>
              {simMode === 'fullbody'
                ? L(
                    '3D-анатомия · HD: 147 структур / 41 группа мышц, Heatmap по группам из FullBodyFrame; «Кинематика» — прежняя риггированная схема anatomy_athlete.glb. Анатомическая справка, не диагноз. 3D-вьюер упражнения не смонтирован — один WebGL-контекст.',
                  )
                : L(
                    '3D-вьюер упражнения: anatomy_athlete.glb (35 костей / 107 пучков), Heatmap, силы/GRF, траектория, Ghost и слои. Motion Studio размонтирован — один WebGL-контекст. Источник 3D переключается на «3D-анимацию упражнения» (офлайн, живая анимация по ключевым позам).',
                  )}
            </div>
          </div>

          {simMode === 'fullbody' ? (
            <div data-biomech-motion-sim-block="true">
              <BiomechanicsMotionSim anthropometry={anthropometry} />
            </div>
          ) : (
            <>
              <div style={CARD}>
                <div style={{ ...ROW, justifyContent: 'space-between', marginBottom: 6 }}>
                  <div style={H}>
                    {t('3D-сцена Dark Blueprint')} · {exerciseDisplayName(locale, exercise)}
                  </div>
                  <div style={{ ...SMALL }}>
                    {activeExerciseIndex + 1} {t('из')} {all3dExercises.length} ·{' '}
                    <span data-testid="biomech-active-equipment">{activeEquipmentArchetype}</span> ·{' '}
                    {discipline === 'BODYBUILDING'
                      ? t('Бодибилдинг')
                      : discipline === 'POWERLIFTING'
                        ? t('Пауэрлифтинг')
                        : t('Тяжёлая атлетика')}
                  </div>
                </div>
                <div
                  style={{ ...ROW, marginBottom: 6 }}
                  role="group"
                  aria-label={t('Источник 3D-визуализации упражнения')}
                >
                  <button
                    type="button"
                    data-testid="biomech-3d-source-own"
                    aria-pressed={exercise3dSource === 'own'}
                    style={exercise3dSource === 'own' ? BTN_ON : BTN}
                    onClick={() => changeExercise3dSource('own')}
                  >
                    {t('Наш 3D-симулятор')}
                  </button>
                  <button
                    type="button"
                    data-testid="biomech-3d-source-talktofit"
                    aria-pressed={exercise3dSource === 'talktofit'}
                    style={exercise3dSource === 'talktofit' ? BTN_ON : BTN}
                    onClick={() => changeExercise3dSource('talktofit')}
                  >
                    {t('🧊 3D-анимация')}
                  </button>
                  <span style={SMALL}>{t('один WebGL-контекст: переключение размонтирует другой вид')}</span>
                </div>
                {exercise3dSource === 'own' ? (
                  <Biomechanics3DView
                    simulation={simFrame}
                    equipment={equipment}
                    exerciseSlug={exercise.slug}
                    exercisePattern={exercise.kinematic_model.pattern}
                    equipmentArchetype={activeEquipmentArchetype}
                    stanceWidth={equipment.stanceWidth}
                    loadSourceType={loadType ?? exercise.load_source.type}
                    pulleyOriginCm={pulleyOrigin}
                    benchInclineDeg={equipment.benchInclineDeg}
                    footCop6={simFrame.cop.sixPoint?.weights01 ?? null}
                    active={section === 'sim'}
                    renderMode={renderMode}
                    layerDepth={layerDepth}
                    showForces={showForces}
                    showTrajectory={showTrajectory}
                    showGhost={showGhost}
                    ghostSimulation={ghostFrame}
                    cameraPreset={cameraPreset}
                    trajectory={trajectory}
                    onSelectBundle={(id) => setSelectedBundle(id)}
                    selectedBundleId={selectedBundle}
                    isolateSelected={isolateSelected}
                    peelSuperficial={peelSuperficial}
                    height={
                      immersive
                        ? Math.max(340, Math.round((typeof window !== 'undefined' ? window.innerHeight : 800) * 0.62))
                        : 360
                    }
                  />
                ) : (
                  <React.Suspense
                    fallback={
                      <div style={SMALL} data-testid="talktofit-lazy-fallback">
                        {t('Загрузка 3D-анимации…')}
                      </div>
                    }
                  >
                    <BiomechanicsTalkToFit3D
                      slug={exercise.slug}
                      phasePct={phase}
                      active={section === 'sim' && simMode === 'exercise'}
                    />
                  </React.Suspense>
                )}
                {exercise3dSource === 'own' && (
                  <>
                    <div style={{ ...ROW, marginTop: 8 }}>
                      <button
                        type="button"
                        style={immersive ? BTN_ON : BTN}
                        onClick={toggleImmersive}
                        data-testid="biomech-fullscreen"
                      >
                        {t('⛶ На всё окно')}
                      </button>
                      <button
                        type="button"
                        style={showForces || renderMode === 'COMBINED_3D_FORCES' ? BTN_ON : BTN}
                        onClick={() => setShowForces((v) => !v)}
                      >
                        {t('Силы')}
                      </button>
                      <button
                        type="button"
                        style={showTrajectory ? BTN_ON : BTN}
                        onClick={() => setShowTrajectory((v) => !v)}
                      >
                        {L('Траектория')}
                      </button>
                      <button
                        type="button"
                        style={showGhost ? BTN_ON : BTN}
                        onClick={() => setShowGhost((v) => !v)}
                        disabled={!ghostFrame}
                      >
                        {t('Призрак')}
                      </button>
                      <button
                        type="button"
                        data-testid="biomech-3d-isolate"
                        aria-pressed={isolateSelected}
                        style={isolateSelected ? BTN_ON : BTN}
                        onClick={() => setIsolateSelected((v) => !v)}
                      >
                        {L('🎯 Изолировать мышцу', '🎯 Isolate muscle')}
                      </button>
                      <button
                        type="button"
                        data-testid="biomech-3d-peel"
                        aria-pressed={peelSuperficial}
                        style={peelSuperficial ? BTN_ON : BTN}
                        onClick={() => setPeelSuperficial((v) => !v)}
                      >
                        {L('🔬 Снять поверхностный слой', '🔬 Peel superficial layer')}
                      </button>
                    </div>
                    <div style={{ ...ROW, marginTop: 6 }}>
                      {(
                        [
                          ['MUSCLES_3D_PBR', 'Мышцы и пучки (PBR)'],
                          ['COMBINED_3D_FORCES', 'Комбинированный + силы'],
                          ['SKELETON_3D', '3D-скелет и суставы'],
                          ['CAD_SCHEMATIC', 'CAD-схема'],
                        ] as Array<[RenderMode3D, string]>
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          style={renderMode === mode ? BTN_ON : BTN}
                          aria-pressed={renderMode === mode}
                          onClick={() => setRenderMode(mode)}
                        >
                          {t(label)}
                        </button>
                      ))}
                    </div>
                    <div style={{ ...ROW, marginTop: 6 }}>
                      {(['SAGITTAL_LEFT', 'FRONTAL', 'THREE_QUARTER', 'POSTERIOR'] as CameraPreset3D[]).map(
                        (preset) => (
                          <button
                            key={preset}
                            type="button"
                            style={cameraPreset === preset ? BTN_ON : BTN}
                            onClick={() => setCameraPreset(preset)}
                          >
                            {preset === 'SAGITTAL_LEFT'
                              ? t('Сагиттальная')
                              : preset === 'FRONTAL'
                                ? t('Фронтальная')
                                : preset === 'THREE_QUARTER'
                                  ? '3/4'
                                  : t('Сзади')}
                          </button>
                        ),
                      )}
                      <span style={{ ...SMALL, marginLeft: 4 }}>{t('Слои:')}</span>
                      {([0, 1, 2, 3] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          style={layerDepth === d ? BTN_ON : BTN}
                          onClick={() => setLayerDepth(d)}
                        >
                          {d === 0 ? t('Кожа') : d === 1 ? t('Поверхностные') : d === 2 ? t('Глубокие') : t('Скелет')}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Фаза и воспроизведение */}
              <div style={CARD}>
                <div style={SLIDER_LABEL}>
                  <span>{t('Фаза выполнения')}</span>
                  <span>
                    {Math.round(phase)}% · {t('колено')} {Math.round(simFrame.pose.angles.kneeDeg)}° · {t('ТБС')}{' '}
                    {Math.round(simFrame.pose.angles.hipDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={phase}
                  onChange={(e) => setPhase(Number(e.target.value))}
                  style={{ width: '100%', minHeight: 44 }}
                  aria-label={t('Фаза выполнения упражнения')}
                  data-testid="biomech-phase"
                />
                <div style={{ ...ROW }}>
                  <button type="button" style={BTN} onClick={() => setPhase((p) => Math.max(0, p - 1))}>
                    |&lt; −1%
                  </button>
                  <button
                    type="button"
                    style={playing ? BTN_ON : BTN}
                    onClick={() => setPlaying((v) => !v)}
                    data-testid="biomech-play"
                  >
                    {playing ? L('⏸ Пауза') : L('▶ Воспроизвести')}
                  </button>
                  <button type="button" style={BTN} onClick={() => setPhase((p) => Math.min(100, p + 1))}>
                    +1% &gt;|
                  </button>
                  {([0.25, 0.5, 1] as const).map((s) => (
                    <button key={s} type="button" style={speed === s ? BTN_ON : BTN} onClick={() => setSpeed(s)}>
                      {s}x
                    </button>
                  ))}
                  <button type="button" style={BTN} onClick={() => setPhase(50)}>
                    {t('Яма 50%')}
                  </button>
                </div>
                <div style={{ ...ROW, marginTop: 6 }}>
                  <button type="button" style={BTN} onClick={captureGhost}>
                    {t('👻 Зафиксировать Позу А')}
                  </button>
                  {ghostFrame && poseCompare && (
                    <span style={SMALL}>
                      {t('Ghost: Δ плеча ТБС')} {poseCompare.hipLeverDeltaCm > 0 ? '+' : ''}
                      {poseCompare.hipLeverDeltaCm} {u('см')} · {t('Δ плеча колена')}{' '}
                      {poseCompare.kneeLeverDeltaCm > 0 ? '+' : ''}
                      {poseCompare.kneeLeverDeltaCm} {u('см')} · {t('Δ момента')}{' '}
                      {poseCompare.momentDeltaNm > 0 ? '+' : ''}
                      {poseCompare.momentDeltaNm} {u('Н·м')}
                    </span>
                  )}
                  {ghostFrame && (
                    <button
                      type="button"
                      style={BTN}
                      onClick={() => {
                        setGhostFrame(null);
                        setGhostCurve(null);
                        setShowGhost(false);
                      }}
                    >
                      {t('Очистить призрак')}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Универсальный 3D-браузер упражнений (64+ базовых + 627+ из всего каталога) */}
          <div style={CARD} data-testid="biomech-exercise-browser">
            <div style={SLIDER_LABEL}>
              <span style={{ fontWeight: 700 }}>{t('Селектор упражнений (офлайн-каталог)')}</span>
              <span>
                {filtered3dEntries.length} / {all3dExercises.length}{' '}
                {L('в 3D · поиск RU/EN по всей базе', 'in 3D · RU/EN full-catalog search')}
              </span>
            </div>
            <div style={{ ...ROW, marginTop: 6 }}>
              <input
                type="search"
                data-testid="biomech-exercise-search"
                value={browserSearch}
                onChange={(e) => {
                  setBrowserSearch(e.target.value);
                  setBrowserLimit(80);
                }}
                placeholder={L('Поиск по 627+ упражнениям (RU / EN)…', 'Search 627+ exercises (RU / EN)…')}
                aria-label={L('Поиск упражнений 3D', 'Search 3D exercises')}
                style={{ ...INPUT, flex: '1 1 200px', minHeight: 44 }}
              />
              {browserSearch && (
                <button type="button" style={BTN} onClick={() => setBrowserSearch('')}>
                  {L('Сброс', 'Clear')}
                </button>
              )}
            </div>
            <div
              style={{ ...ROW, marginTop: 6 }}
              role="group"
              aria-label={L('Фильтр дисциплины 3D', '3D discipline filter')}
            >
              {(
                [
                  ['flagship', L('Базовые', 'Flagship')],
                  ['all', L('Все', 'All')],
                  ['BODYBUILDING', L('ББ', 'BB')],
                  ['POWERLIFTING', L('ПЛ', 'PL')],
                  ['WEIGHTLIFTING', L('ТА', 'WL')],
                  ['STRONGMAN', L('Стронгмен', 'Strongman')],
                  ['ARM', L('Арм', 'Arm')],
                  ['REHAB', L('Реаб', 'Rehab')],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-biomech-browser-disc={id}
                  aria-pressed={browserDisc === id}
                  style={browserDisc === id ? BTN_ON : BTN}
                  onClick={() => {
                    setBrowserDisc(id);
                    setBrowserLimit(80);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              style={{ ...ROW, marginTop: 4 }}
              role="group"
              aria-label={L('Фильтр мышечной группы', 'Muscle group filter')}
            >
              {(
                [
                  ['all', L('Все группы', 'All groups')],
                  ['chest', L('Грудь', 'Chest')],
                  ['back', L('Спина', 'Back')],
                  ['shoulders', L('Плечи', 'Shoulders')],
                  ['legs', L('Ноги', 'Legs')],
                  ['arms', L('Руки', 'Arms')],
                  ['core', L('Кор', 'Core')],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-biomech-browser-muscle={id}
                  aria-pressed={browserMuscle === id}
                  style={browserMuscle === id ? BTN_ON : BTN}
                  onClick={() => {
                    setBrowserMuscle(id);
                    setBrowserLimit(80);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div style={{ maxHeight: 200, overflowY: 'auto', marginTop: 6 }}>
              <div style={ROW}>
                {filtered3dEntries.slice(0, browserLimit).map((e) => (
                  <button
                    key={e.slug}
                    type="button"
                    data-biomech-exercise={e.slug}
                    data-equipment={e.equipmentArchetype}
                    aria-pressed={exercise.slug === e.slug}
                    style={exercise.slug === e.slug ? BTN_ON : BTN}
                    onClick={() => {
                      setExerciseSlug(e.slug);
                      setLoadType(null);
                      setWhatIfResult(null);
                      setSelectedBundle(null);
                    }}
                  >
                    {locale === 'en' ? e.nameEn : e.nameRu}
                  </button>
                ))}
              </div>
              {filtered3dEntries.length > browserLimit && (
                <button
                  type="button"
                  data-testid="biomech-browser-more"
                  style={{ ...BTN, marginTop: 6 }}
                  onClick={() => setBrowserLimit((n) => n + 64)}
                >
                  {L(
                    `Показать ещё (${filtered3dEntries.length - browserLimit})`,
                    `Show more (${filtered3dEntries.length - browserLimit})`,
                  )}
                </button>
              )}
            </div>
          </div>

          {showSetup && (
            <div style={CARD}>
              <div style={H}>{t('Точки настройки и антропометрия')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                <div>
                  <div style={SLIDER_LABEL}>
                    <span>{t('Вес снаряда')}</span>
                    <span>
                      {loadKg} {u('кг')}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={300}
                    step={2.5}
                    value={loadKg}
                    onChange={(e) => {
                      setLoadKg(Number(e.target.value));
                      setWhatIfResult(null);
                    }}
                    style={{ width: '100%', minHeight: 44 }}
                    aria-label={t('Вес снаряда')}
                  />
                </div>
                <div>
                  <div style={SLIDER_LABEL}>
                    <span>{t('Высота каблука/подпятника')}</span>
                    <span>
                      {equipment.heelElevationCm ?? 0} {u('см')}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3.5}
                    step={0.5}
                    value={equipment.heelElevationCm ?? 0}
                    onChange={(e) => updateEquipment({ heelElevationCm: Number(e.target.value) })}
                    style={{ width: '100%', minHeight: 44 }}
                    aria-label={t('Высота каблука')}
                  />
                </div>
                <div>
                  <div style={SLIDER_LABEL}>
                    <span>{t('Угол ротации носков')}</span>
                    <span>{equipment.footFlareDeg ?? 0}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    step={5}
                    value={equipment.footFlareDeg ?? 0}
                    onChange={(e) => updateEquipment({ footFlareDeg: Number(e.target.value) })}
                    style={{ width: '100%', minHeight: 44 }}
                    aria-label={t('Угол носков')}
                  />
                </div>
                <div>
                  <div style={SLIDER_LABEL}>
                    <span>{t('Наклон скамьи')}</span>
                    <span>{equipment.benchInclineDeg ?? 0}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={75}
                    step={5}
                    value={equipment.benchInclineDeg ?? 0}
                    onChange={(e) => updateEquipment({ benchInclineDeg: Number(e.target.value) })}
                    style={{ width: '100%', minHeight: 44 }}
                    aria-label={t('Наклон скамьи')}
                  />
                </div>
                <div>
                  <div style={SLIDER_LABEL}>
                    <span>{t('Ширина хвата')}</span>
                    <span>
                      {equipment.gripWidthCm ?? 72} {u('см')}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={110}
                    step={5}
                    value={equipment.gripWidthCm ?? 72}
                    onChange={(e) => updateEquipment({ gripWidthCm: Number(e.target.value) })}
                    style={{ width: '100%', minHeight: 44 }}
                    aria-label={t('Ширина хвата')}
                  />
                </div>
                <div>
                  <div style={SLIDER_LABEL}>
                    <span>{t('Дорсифлексия голеностопа (лимит)')}</span>
                    <span>{mobility.ankleDorsiflexionDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={50}
                    step={1}
                    value={mobility.ankleDorsiflexionDeg}
                    onChange={(e) => applyMobility({ ankleDorsiflexionDeg: Number(e.target.value) })}
                    style={{ width: '100%', minHeight: 44 }}
                    aria-label={t('Дорсифлексия')}
                  />
                </div>
                <div>
                  <div style={SLIDER_LABEL}>
                    <span>{t('Сгибание ТБС (лимит)')}</span>
                    <span>{mobility.hipFlexionMaxDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={180}
                    step={5}
                    value={mobility.hipFlexionMaxDeg}
                    onChange={(e) => applyMobility({ hipFlexionMaxDeg: Number(e.target.value) })}
                    style={{ width: '100%', minHeight: 44 }}
                    aria-label={t('Сгибание ТБС')}
                  />
                </div>
                <div>
                  <div style={SLIDER_LABEL}>
                    <span>{t('Грудной отдел / плечевой пояс')}</span>
                    <span>{mobility.thoracicShoulderMobilityDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={180}
                    step={5}
                    value={mobility.thoracicShoulderMobilityDeg}
                    onChange={(e) => applyMobility({ thoracicShoulderMobilityDeg: Number(e.target.value) })}
                    style={{ width: '100%', minHeight: 44 }}
                    aria-label={t('Мобильность грудного отдела')}
                  />
                </div>
              </div>
              <div style={{ ...ROW, marginTop: 8 }}>
                <span style={SMALL}>{t('Постановка стоп:')}</span>
                {(['NARROW', 'SHOULDER_WIDTH', 'WIDE'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    style={(equipment.stanceWidth ?? 'SHOULDER_WIDTH') === s ? BTN_ON : BTN}
                    onClick={() => updateEquipment({ stanceWidth: s })}
                  >
                    {s === 'NARROW' ? t('Узкая') : s === 'WIDE' ? t('Широкая') : t('На ширине плеч')}
                  </button>
                ))}
              </div>
              <div style={{ ...ROW, marginTop: 6 }}>
                <span style={SMALL}>{t('Положение грифа:')}</span>
                {['HIGH_BAR', 'LOW_BAR', 'FRONT'].map((bp) => (
                  <button
                    key={bp}
                    type="button"
                    style={(equipment.barPosition ?? 'HIGH_BAR') === bp ? BTN_ON : BTN}
                    onClick={() => updateEquipment({ barPosition: bp })}
                  >
                    {bp === 'HIGH_BAR'
                      ? t('Трапеция (High-Bar)')
                      : bp === 'LOW_BAR'
                        ? t('Задние дельты (Low-Bar)')
                        : t('Ключицы (Front)')}
                  </button>
                ))}
              </div>
              <div style={{ ...ROW, marginTop: 6 }}>
                <span style={SMALL}>{t('Ротация предплечья:')}</span>
                {(['SUPINATED', 'NEUTRAL', 'PRONATED'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    style={(equipment.forearmRotation ?? 'NEUTRAL') === r ? BTN_ON : BTN}
                    onClick={() => updateEquipment({ forearmRotation: r })}
                  >
                    {r === 'SUPINATED' ? t('Супинация') : r === 'PRONATED' ? t('Пронация') : t('Нейтраль')}
                  </button>
                ))}
              </div>
              <div style={{ ...ROW, marginTop: 6 }}>
                <span style={SMALL}>{t('Источник нагрузки:')}</span>
                {(['FREE_WEIGHT', 'CABLE_PULLEY', 'LEVER_MACHINE'] as const).map((lt) => (
                  <button
                    key={lt}
                    type="button"
                    style={(loadType ?? exercise.load_source.type) === lt ? BTN_ON : BTN}
                    onClick={() => {
                      setLoadType(lt);
                      setWhatIfResult(null);
                    }}
                  >
                    {lt === 'FREE_WEIGHT'
                      ? t('Свободный вес')
                      : lt === 'CABLE_PULLEY'
                        ? t('Трос / блок')
                        : t('Рычажный тренажёр')}
                  </button>
                ))}
              </div>
              {(loadType ?? exercise.load_source.type) !== 'FREE_WEIGHT' && (
                <>
                  <div style={{ ...ROW, marginTop: 6 }}>
                    <span style={SMALL}>
                      {t('Точка ролика/оси (см):')} X {pulleyOrigin.x}, Y {pulleyOrigin.y}
                    </span>
                  </div>
                  <div style={ROW}>
                    <input
                      type="range"
                      min={-150}
                      max={150}
                      step={5}
                      value={pulleyOrigin.x}
                      onChange={(e) => setPulleyOrigin((p) => ({ ...p, x: Number(e.target.value) }))}
                      style={{ minHeight: 44 }}
                      aria-label={t('Ролик X')}
                    />
                    <input
                      type="range"
                      min={0}
                      max={280}
                      step={5}
                      value={pulleyOrigin.y}
                      onChange={(e) => setPulleyOrigin((p) => ({ ...p, y: Number(e.target.value) }))}
                      style={{ minHeight: 44 }}
                      aria-label={t('Ролик Y')}
                    />
                  </div>
                  <div style={SMALL}>
                    {t('Вектор силы направлен строго по линии троса к точке ролика; плечи и Heatmap пересчитаны.')}
                    {simBbReport ? ` · SMH ${Math.round(simBbReport.smh.smhIndex)}/100` : ''}
                  </div>
                </>
              )}
              <div style={{ ...ROW, marginTop: 6 }}>
                <span style={SMALL}>{t('Экипировка:')}</span>
                <button
                  type="button"
                  style={equipment.belt ? BTN_ON : BTN}
                  onClick={() => updateEquipment({ belt: !equipment.belt })}
                >
                  {t('Тяжелоатлетический пояс')}
                </button>
                <button
                  type="button"
                  style={equipment.kneeSleeves ? BTN_ON : BTN}
                  onClick={() => updateEquipment({ kneeSleeves: !equipment.kneeSleeves })}
                >
                  {t('Наколенники/бинты')}
                </button>
                <button
                  type="button"
                  style={equipment.wristStraps ? BTN_ON : BTN}
                  onClick={() => updateEquipment({ wristStraps: !equipment.wristStraps })}
                >
                  {t('Кистевые лямки')}
                </button>
              </div>
              <div style={{ ...ROW, marginTop: 6 }}>
                <span style={SMALL}>{t('Бар:')}</span>
                {(['STIFF_POWER_BAR', 'DEADLIFT_WHIP_BAR', 'WL_OLYMPIC_BAR'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    style={equipment.barType === b ? BTN_ON : BTN}
                    onClick={() => updateEquipment({ barType: b })}
                  >
                    {b === 'STIFF_POWER_BAR'
                      ? t('Жёсткий пауэрлифтерский')
                      : b === 'DEADLIFT_WHIP_BAR'
                        ? t('Тяговый гриф (whip)')
                        : t('Тяжелоатлетический')}
                  </button>
                ))}
              </div>
              <div style={{ ...ROW, marginTop: 8 }}>
                <div style={H}>{t('IK-солвер мобильности:')}</div>
                <span style={SMALL}>
                  {t('требуемая дорсифлексия')} {ikSolution.requiredDorsiflexionDeg}° · {t('доступно')}{' '}
                  {ikSolution.availableDorsiflexionDeg}° · {t('мин. каблук')} {ikSolution.minHeelElevationCm.toFixed(1)}{' '}
                  {u('см')} · {t('наклон таза/бедра')} {ikSolution.thighAngleFromVerticalDeg}°
                </span>
                <button
                  type="button"
                  style={BTN}
                  onClick={() =>
                    updateEquipment({
                      heelElevationCm: Math.min(3.5, Math.max(0, ihSolutionHeel(ikSolution.minHeelElevationCm))),
                    })
                  }
                >
                  {t('Применить каблук')} {ikSolution.minHeelElevationCm} {u('см')}
                </button>
              </div>
            </div>
          )}

          {simMode === 'exercise' && (
            <>
              {/* Метрики и оценка */}
              <div style={CARD}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={H}>{t('Биомеханика момента · оценка техники')}</div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      color: simScore.total >= 80 ? '#22c55e' : simScore.total >= 65 ? '#eab308' : '#ef4444',
                    }}
                  >
                    {Math.round(simScore.total)}{' '}
                    <span style={{ fontSize: 12, color: 'var(--text-muted, #94a3b8)' }}>/100 · {simScore.grade}</span>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 6 }}>
                  <MetricBox
                    label={t('L4–L5 момент')}
                    value={`${Math.round(simFrame.dynamics.l4l5.momentNm)} ${u('Н·м')}`}
                  />
                  <MetricBox
                    label={t('L4–L5 сдвиг')}
                    value={`${Math.round(simFrame.dynamics.l4l5.shearN)} ${u('Н')}`}
                  />
                  <MetricBox
                    label={t('L4–L5 компрессия')}
                    value={`${Math.round(simFrame.dynamics.l4l5.compressionN)} ${u('Н')}`}
                  />
                  <MetricBox
                    label={t('Колено момент')}
                    value={`${Math.round(simFrame.dynamics.joints.KNEE.momentNm)} ${u('Н·м')}`}
                  />
                  <MetricBox
                    label={t('ТБС момент')}
                    value={`${Math.round(simFrame.dynamics.joints.HIP.momentNm)} ${u('Н·м')}`}
                  />
                  <MetricBox
                    label={t('Голеностоп момент')}
                    value={`${Math.round(simFrame.dynamics.joints.ANKLE.momentNm)} ${u('Н·м')}`}
                  />
                  <MetricBox
                    label={t('PFJ (надколенник)')}
                    value={`${Math.round(simFrame.dynamics.knee.pfjN)} ${u('Н')}`}
                  />
                  <MetricBox
                    label="Tibiofemoral shear"
                    value={`${Math.round(simFrame.dynamics.knee.tibiofemoralShearN)} ${u('Н')}`}
                  />
                  <MetricBox
                    label={t('ЦМ от середины стопы')}
                    value={`${simFrame.com.offsetFromFootMidCm.toFixed(1)} ${u('см')}`}
                  />
                  <MetricBox
                    label={t('CoP пятка/носок')}
                    value={`${Math.round(simFrame.cop.heelLoadPct)}% / ${Math.round(simFrame.cop.toeLoadPct)}%`}
                  />
                  <MetricBox
                    label={t('Гриф (высота/дрейф)')}
                    value={`${Math.round(simFrame.bar.heightCm)} ${u('см')} / ${Math.abs(simFrame.bar.driftCm).toFixed(1)} ${u('см')}`}
                  />
                  <MetricBox
                    label={t('Пик скорости грифа')}
                    value={`${curve.peakBarVelocityMps.toFixed(2)} ${u('м/с')}`}
                  />
                  <MetricBox
                    label={t('Bar Whip поправка')}
                    value={`${simFrame.dynamics.barWhipCorrectionCm} ${u('см')}`}
                  />
                  <MetricBox
                    label="Safe Zone"
                    value={
                      safeEval.active
                        ? safeEval.passed
                          ? t('В коридоре')
                          : `${safeEval.flags.length} ${t('фаз-риск')}`
                        : t('Выкл')
                    }
                  />
                </div>
                <div style={{ marginTop: 8 }} data-testid="biomech-sim-verdict">
                  <div style={{ ...SMALL, color: '#22c55e' }}>+ {simVerdict.plus}</div>
                  <div style={{ ...SMALL, color: '#f59e0b' }}>! {simVerdict.loss}</div>
                  <div style={{ ...SMALL, color: '#38bdf8' }}>→ {simVerdict.cue}</div>
                </div>
                <div style={{ ...ROW, marginTop: 8 }}>
                  <button type="button" style={BTN} onClick={() => exportSimulatorReport('pdf')}>
                    {t('PDF профиль')}
                  </button>
                  <button type="button" style={BTN} onClick={() => exportSimulatorReport('svg')}>
                    {t('SVG профиль')}
                  </button>
                  {pdfMsg && <span style={SMALL}>{translateLabhubMessage(pdfMsg, locale)}</span>}
                </div>
              </div>

              {/* Wave 2 + Wave 3: 5-осевой радар, MuscleView 5★ рейтинг, 6-точечный CoP, расширенная физика и Pro-дашборды */}
              <BiomechanicsRadarChart
                scores={simScore.components}
                primaryLabel={exerciseDisplayName(locale, exercise)}
              />
              <ExerciseRatingCard rating={exerciseRating} />
              {simFrame.cop.sixPoint && <FootCop6Card cop={simFrame.cop.sixPoint} />}
              <AdvancedPhysicsCard
                achilles={simAdvancedPhysics.achilles}
                scapula={simAdvancedPhysics.scapula}
                pelvicHip={simAdvancedPhysics.pelvicHip}
                spine={simAdvancedPhysics.spine}
              />
              {simBbReport && (
                <BbProDashboard
                  report={simBbReport}
                  lengthenedPartials={lengthenedPartials}
                  onToggleLengthened={() => setLengthenedPartials((v) => !v)}
                />
              )}
              {simPlReport && (
                <PlProDashboard
                  report={simPlReport}
                  onOpenAccessory={(slug) => {
                    setExerciseSlug(slug);
                    setLoadType(null);
                    setWhatIfResult(null);
                    setSelectedBundle(null);
                  }}
                  onSpeakCommands={speakSimPlCommands}
                />
              )}
              {simWlReport && <WlProDashboard report={simWlReport} />}

              {/* Heatmap пучков */}
              <div style={CARD}>
                <div style={H}>{t('Мышцы и пучки · Heatmap активации (пик за амплитуду)')}</div>
                {topBundles.map((b) => {
                  const def = getBundleDef(b.bundleId);
                  const live = simFrame.activations.bundles[b.bundleId];
                  const color = heatmapColor(b.peakActivation);
                  return (
                    <button
                      key={b.bundleId}
                      type="button"
                      data-biomech-bundle={b.bundleId}
                      onClick={() => setSelectedBundle(b.bundleId)}
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        minHeight: 44,
                        background: 'transparent',
                        border: 'none',
                        color: 'inherit',
                        cursor: 'pointer',
                        padding: '4px 0',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                        <span>
                          <span
                            style={{
                              display: 'inline-block',
                              width: 9,
                              height: 9,
                              borderRadius: 99,
                              background: color,
                              marginRight: 6,
                            }}
                          />
                          {bundleDisplayName(locale, b.bundleId, def?.nameRu ?? b.bundleId)}{' '}
                          <span style={{ color: 'var(--text-muted, #64748b)' }}>({def?.nameLatin})</span> ·{' '}
                          {def?.layer === 'DEEP' ? t('глубокий') : t('поверхн.')}
                        </span>
                        <span>
                          {t('пик')} {Math.round(b.peakActivation * 100)}% · {t('сейчас')}{' '}
                          {Math.round((live?.activation ?? 0) * 100)}%
                        </span>
                      </div>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 99,
                          background: 'rgba(255,255,255,0.07)',
                          marginTop: 3,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{ width: `${Math.round(b.peakActivation * 100)}%`, height: '100%', background: color }}
                        />
                      </div>
                    </button>
                  );
                })}
                <div style={{ ...SMALL, marginTop: 6 }}>
                  {t(
                    'Палитра: 0–20% графит #334155 · 21–45% бирюза #0EA5E9 · 46–70% янтарь #F59E0B · 71–85% оранжевый #F97316 · 86–100% красный #EF4444. Тап по пучку в 3D или списке открывает карточку.',
                  )}
                </div>
              </div>

              <BottomToTopProfileCard
                profile={curve.bottomToTopProfile}
                ghostProfile={ghostCurve?.bottomToTopProfile ?? null}
                phasePct={phase}
                selectedBundle={selectedBundle}
                onSelectBundle={(id) => setSelectedBundle(id)}
              />

              {selectedCard && (
                <div style={{ ...CARD, borderColor: selectedCard.color }} data-testid="biomech-bundle-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={H}>{bundleDisplayName(locale, selectedCard.bundleId, selectedCard.nameRu)}</div>
                    <button type="button" style={BTN} onClick={() => setSelectedBundle(null)}>
                      {t('Закрыть')}
                    </button>
                  </div>
                  <div style={SMALL}>
                    {selectedCard.nameLatin} · {t('группа')} {selectedCard.groupId} · {t('слой')}{' '}
                    {selectedCard.layer === 'DEEP' ? t('глубокий') : t('поверхностный')}
                  </div>
                  <div style={{ ...ROW, marginTop: 6 }}>
                    <MetricBox label={t('Сейчас')} value={`${selectedCard.activationPct}%`} />
                    <MetricBox
                      label={t('Пик')}
                      value={`${selectedCard.peakPct}% ${t('при')} ${selectedCard.peakAngleDeg}°`}
                    />
                    <MetricBox
                      label={t('Режим')}
                      value={
                        selectedCard.mode === 'ECCENTRIC'
                          ? t('Эксцентрический')
                          : selectedCard.mode === 'CONCENTRIC'
                            ? t('Концентрический')
                            : t('Изометрический')
                      }
                    />
                    <MetricBox label={t('Вклад в момент')} value={`${selectedCard.contributionNm} ${u('Н·м')}`} />
                    <MetricBox label={t('Длина волокна')} value={`${selectedCard.normLengthPct}%`} />
                  </div>
                  <div style={{ ...SMALL, marginTop: 6 }}>
                    {bundleDisplayInfo(locale, selectedCard.bundleId, selectedCard.infoRu)}
                  </div>
                </div>
              )}

              {/* Конструктор пользовательских упражнений */}
              <div style={CARD}>
                <div style={H}>{t('Конструктор пользовательских упражнений и тренажёров')}</div>
                <div style={{ ...ROW }}>
                  <input
                    type="text"
                    placeholder={t('Название пресета (например, Гакк-машина 45°)')}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    style={{ ...INPUT, flex: 1, minWidth: 180 }}
                    aria-label={t('Название пресета')}
                  />
                  <label style={{ ...SMALL, display: 'flex', alignItems: 'center', gap: 6 }}>
                    {t('Угол направляющих/рычага:')} {customAngle}°
                    <input
                      type="range"
                      min={0}
                      max={90}
                      step={5}
                      value={customAngle}
                      onChange={(e) => setCustomAngle(Number(e.target.value))}
                      style={{ minHeight: 44 }}
                      aria-label={t('Угол направляющих')}
                    />
                  </label>
                  <label style={{ ...SMALL, display: 'flex', alignItems: 'center', gap: 4 }}>
                    {t('Ось X')}
                    <input
                      type="number"
                      value={customPivot.x}
                      onChange={(e) => setCustomPivot((p) => ({ ...p, x: Number(e.target.value) || 0 }))}
                      style={{ ...INPUT, width: 72 }}
                      aria-label={t('Ось рычага X')}
                    />
                  </label>
                  <label style={{ ...SMALL, display: 'flex', alignItems: 'center', gap: 4 }}>
                    Y
                    <input
                      type="number"
                      value={customPivot.y}
                      onChange={(e) => setCustomPivot((p) => ({ ...p, y: Number(e.target.value) || 0 }))}
                      style={{ ...INPUT, width: 72 }}
                      aria-label={t('Ось рычага Y')}
                    />
                  </label>
                  <button
                    type="button"
                    style={{ ...BTN, borderColor: 'var(--accent, #00e68a)' }}
                    onClick={createCustom}
                    data-testid="biomech-custom-save"
                  >
                    {t('💾 Сохранить пресет')}
                  </button>
                  <button
                    type="button"
                    style={BTN}
                    onClick={() =>
                      shareBiomechFile('biomech_exercises_catalog.json', exportCatalogJson(), 'application/json')
                    }
                    data-testid="biomech-catalog-export"
                  >
                    {t('📤 Экспорт JSON каталога')}
                  </button>
                </div>
                {customExercises.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    {customExercises.map((c) => (
                      <div key={c.id} style={{ ...ROW, marginTop: 4 }}>
                        <button type="button" style={BTN} onClick={() => setExerciseSlug(c.slug)}>
                          {exerciseDisplayName(locale, c)}
                        </button>
                        <button type="button" style={BTN} onClick={() => removeCustom(c.id)}>
                          {t('Удалить')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ ...SMALL, marginTop: 6 }}>
                  {t(
                    'Пресеты сохраняются в локальный JSON (таблица exercise_biomechanics_config + localStorage) и доступны офлайн.',
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ══════════════════ СЕКЦИЯ: МОЁ ВИДЕО ══════════════════ */}
      {section === 'video' && (
        <div style={CARD} data-testid="biomech-video-mode-card">
          <div style={{ ...ROW, justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={H}>{L('Видео-раздел · подрежим')}</div>
            <div style={SMALL}>{L('Один активный видео-инструмент · переключение не сбрасывает CV-студию')}</div>
          </div>
          <div style={ROW} role="group" aria-label={L('Подрежим видео-раздела')}>
            <button
              type="button"
              data-testid="biomech-video-mode-cv"
              aria-pressed={videoMode === 'cv'}
              style={videoMode === 'cv' ? BTN_ON : BTN}
              onClick={() => setVideoMode('cv')}
            >
              {L('🎥 Видео-студия (CV + 8 видов спорта + What-If)')}
            </button>
            <button
              type="button"
              data-testid="biomech-video-mode-media"
              aria-pressed={videoMode === 'media'}
              style={videoMode === 'media' ? BTN_ON : BTN}
              onClick={() => setVideoMode('media')}
            >
              {L('🎞 Медиатека упражнений')}
            </button>
          </div>
          <div style={{ ...SMALL, marginTop: 6 }}>
            {videoMode === 'cv'
              ? L(
                  'Видео-студия: своё видео (MP4/MOV) или демо-треки, 8 видов спорта, ZNCC-трек блина, What-If правка углов, VBT, 3D Split-Screen, ручной ввод и архив разборов.',
                )
              : L(
                  'Медиатека упражнений: офлайн-демонстрации из каталога (видео, анимации, фото), поиск, избранное, сравнение и 3D-разбор.',
                )}
          </div>
        </div>
      )}

      {/* Единая Видео-студия остаётся смонтированной (display:none), active только в своём подрежиме. */}
      <div
        data-testid="biomech-video-cv-wrap"
        style={{ display: section === 'video' && videoMode === 'cv' ? 'block' : 'none' }}
      >
        <BiomechanicsVideoPanel
          anthropometry={anthropometry}
          discipline={discipline}
          exercise={exercise}
          equipment={equipment}
          pulleyOriginCm={pulleyOrigin}
          equipmentArchetype={activeEquipmentArchetype}
          rehab={rehab}
          active={section === 'video' && videoMode === 'cv'}
          pendingReferenceVideo={pendingRefVideo}
          onExerciseChange={(slug) => setExerciseSlug(slug)}
          onOpenAccessory3D={(slug) => {
            setExerciseSlug(slug);
            setSection('sim');
            setSimMode('exercise');
          }}
          onSaved={() => refreshDiary()}
        />
      </div>

      {/* Медиатека упражнений — монтируется только в подрежиме media. */}
      {section === 'video' && videoMode === 'media' && (
        <BiomechanicsMediaLibrary onOpen3D={openExercise3D} onAnalyzeVideo={openVideoAnalyze} />
      )}

      {/* ══════════════════ СЕКЦИЯ: 3D-РОЛИК · РЕДАКТОР КЛИПА ══════════════════ */}
      {section === 'clip' && <BiomechanicsClipEditor active={section === 'clip'} anthropometry={anthropometry} />}

      {/* ══════════════════ СЕКЦИЯ: ПОЗЫ · БОДИБИЛДИНГ ══════════════════ */}
      {section === 'poses' && <BiomechanicsPosesPanel active={section === 'poses'} />}

      {/* ══════════════════ СЕКЦИЯ: АНАТОМИЯ · 3D (Open Anatomy) ══════════════════ */}
      {section === 'anatomy' && (
        <BiomechanicsAnatomyPanel
          active={section === 'anatomy'}
          initialSex={anthropometry.sex === 'FEMALE' ? 'female' : 'male'}
          anthropometry={anthropometry}
        />
      )}

      {/* ══════════════════ СЕКЦИЯ: ДНЕВНИК ══════════════════ */}
      {section === 'diary' && (
        <>
          <div style={CARD}>
            <div style={H}>{t('Замкнутый контур с «Интеллектуальными тренировками»')}</div>
            {loopSummary ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6 }}>
                  <MetricBox label={t('Сессий в дневнике')} value={String(loopSummary.sessionsCount)} />
                  <MetricBox label={t('Средняя оценка')} value={`${loopSummary.avgScore}/100`} />
                  <MetricBox
                    label={t('Золотой эталон')}
                    value={golden ? golden.sessionId.slice(0, 14) : t('не закреплён')}
                  />
                  {loopSummary.autoregulation && (
                    <MetricBox
                      label={t('VBT-авторегуляция')}
                      value={`${loopSummary.autoregulation.recommendedLoadKg} ${u('кг')} · RIR ${loopSummary.autoregulation.recommendedRir}`}
                    />
                  )}
                </div>
                {loopSummary.scoreTrend.length > 1 && (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
                    <TrendChart
                      values={loopSummary.scoreTrend}
                      color="#00e68a"
                      label={t('Оценка техники по сессиям')}
                    />
                    {loopSummary.velocityTrend.some((v) => v > 0) && (
                      <TrendChart values={loopSummary.velocityTrend} color="#38bdf8" label={t('MCV по сессиям, м/с')} />
                    )}
                  </div>
                )}
                {loopSummary.autoregulation && (
                  <div style={{ ...SMALL, marginTop: 6 }}>
                    {translateLabhubMessage(loopSummary.autoregulation.note, locale)}
                  </div>
                )}
                <div style={{ ...SMALL, marginTop: 8, fontWeight: 700 }}>
                  {t('Фактический недельный тоннаж по пучкам (взвешенно по активации):')}
                </div>
                {Object.entries(loopSummary.weeklyBundleTonnageKg).length === 0 ? (
                  <div style={SMALL}>{t('Нет сохранённых сессий за 7 дней.')}</div>
                ) : (
                  Object.entries(loopSummary.weeklyBundleTonnageKg)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 8)
                    .map(([id, kg]) => (
                      <div key={id} style={{ ...ROW, justifyContent: 'space-between', fontSize: 11 }}>
                        <span>{bundleDisplayName(locale, id, getBundleDef(id)?.nameRu ?? id)}</span>
                        <span>
                          {kg} {t('кг·повт')}
                        </span>
                      </div>
                    ))
                )}
                {loopPreview && (
                  <div style={{ marginTop: 8 }}>
                    {closedLoopSummaryLines(loopPreview).map((line, i) => (
                      <div key={i} style={SMALL}>
                        {translateLabhubMessage(line, locale)}
                      </div>
                    ))}
                    <div style={{ ...ROW, marginTop: 6 }}>
                      <button
                        type="button"
                        style={{ ...BTN, borderColor: 'var(--accent, #00e68a)' }}
                        onClick={applyLoopAutoreg}
                        data-testid="biomech-loop-apply-autoreg"
                      >
                        {t('🔗 Применить VBT-авторегуляцию (RIR/объём) в планировщик')}
                      </button>
                      <button
                        type="button"
                        style={BTN}
                        onClick={applyLoopVolume}
                        data-testid="biomech-loop-apply-volume"
                      >
                        {t('📊 Передать объём по пучкам (ББ-план)')}
                      </button>
                    </div>
                    {loopMsg && (
                      <div style={{ ...SMALL, marginTop: 6 }} data-testid="biomech-loop-msg">
                        {translateLabhubMessage(loopMsg, locale)}
                      </div>
                    )}
                  </div>
                )}
                {golden && (
                  <button
                    type="button"
                    style={{ ...BTN, marginTop: 8 }}
                    onClick={() => {
                      clearGoldenReference();
                      refreshDiary();
                      setDiaryMsg('Золотой эталон снят.');
                    }}
                  >
                    {t('Снять золотой эталон')}
                  </button>
                )}
              </>
            ) : (
              <div style={SMALL}>{t('Дневник пуст.')}</div>
            )}
          </div>

          <div style={CARD}>
            <div style={H}>
              {t('Сессии биомеханики')} ({diaryEntries.length})
            </div>
            {diaryEntries.length >= 2 && <DiaryTrendSvg entries={diaryEntries} />}
            {diaryEntries.length === 0 && (
              <div style={SMALL}>
                {t('Проанализируйте видео подхода во вкладке «Моё видео» и нажмите «В дневник биомеханики».')}
              </div>
            )}
            {diaryEntries.map((e) => (
              <div
                key={e.id}
                style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '8px 0' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>
                    {diaryExerciseName(e)} ·{' '}
                    {new Date(e.createdAt).toLocaleDateString(locale === 'en' ? 'en-US' : 'ru-RU')} · {e.loadKg}{' '}
                    {u('кг')}
                    {e.golden ? ` · ⭐ ${t('эталон')}` : ''}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      color: e.totalScore >= 80 ? '#22c55e' : e.totalScore >= 65 ? '#eab308' : '#ef4444',
                    }}
                  >
                    {e.totalScore} / 100 ({e.grade})
                  </div>
                </div>
                <div style={SMALL}>
                  MCV {e.meanMcv} {u('м/с')} · Velocity Loss {e.velocityLossPct}% · {t('дрейф')} {e.barDriftMaxCm}{' '}
                  {u('см')} · {translateCoachVerdict(e.verdict, locale).cue}
                </div>
                <div style={{ ...ROW, marginTop: 6 }}>
                  <button
                    type="button"
                    style={BTN}
                    onClick={() => makeGolden(e.sessionId)}
                    data-testid={`biomech-golden-${e.sessionId}`}
                  >
                    {t('⭐ Золотой эталон')}
                  </button>
                  <button
                    type="button"
                    style={BTN}
                    onClick={() => removeSession(e.sessionId)}
                    data-testid={`biomech-delete-${e.sessionId}`}
                  >
                    {t('Удалить')}
                  </button>
                </div>
              </div>
            ))}
            {diaryMsg && <div style={{ ...SMALL, marginTop: 6 }}>{translateLabhubMessage(diaryMsg, locale)}</div>}
          </div>

          {diaryEntries.length >= 2 && (
            <div style={CARD}>
              <div style={H}>{t('Сравнение «До / После» (DTW-совместимость)')}</div>
              <div style={{ ...ROW }}>
                <button
                  type="button"
                  style={compareA ? BTN_ON : BTN}
                  onClick={() => setCompareA(diaryEntries[1]?.sessionId ?? '')}
                >
                  {t('До:')} {diaryEntries[1] ? diaryExerciseName(diaryEntries[1]) : ''}
                </button>
                <button
                  type="button"
                  style={compareB ? BTN_ON : BTN}
                  onClick={() => setCompareB(diaryEntries[0]?.sessionId ?? '')}
                >
                  {t('После:')} {diaryEntries[0] ? diaryExerciseName(diaryEntries[0]) : ''}
                </button>
              </div>
              {comparison && (
                <div style={{ ...SMALL, marginTop: 6 }}>
                  {t('Δ оценки')} {comparison.scoreDelta > 0 ? '+' : ''}
                  {comparison.scoreDelta} · {t('Δ скорости')} {comparison.velocityDeltaPct > 0 ? '+' : ''}
                  {comparison.velocityDeltaPct}% · {t('Δ дрейфа')} {comparison.driftDeltaCm > 0 ? '+' : ''}
                  {comparison.driftDeltaCm} {u('см')} · {t('Δ веса')} {comparison.loadDeltaKg > 0 ? '+' : ''}
                  {comparison.loadDeltaKg} {u('кг')}. {translateLabhubMessage(comparison.note, locale)}
                </div>
              )}
              {(() => {
                const allSess = loadSessions();
                const parseRadar = (id: string): BiomechanicsRadarScores | null => {
                  const rec = allSess.find((s) => s.id === id);
                  if (!rec) return null;
                  try {
                    const sub = JSON.parse(rec.sub_scores_json) as Partial<BiomechanicsRadarScores>;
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
                };
                const primaryId = compareB || diaryEntries[0]?.sessionId || '';
                const refId = compareA || golden?.sessionId || diaryEntries[1]?.sessionId || '';
                const pScores = parseRadar(primaryId);
                const rScores = refId && refId !== primaryId ? parseRadar(refId) : null;
                if (!pScores) return null;
                return (
                  <>
                    <div style={{ marginTop: 8 }}>
                      <BiomechanicsRadarChart
                        scores={pScores}
                        compareScores={rScores}
                        primaryLabel={t('После:').replace(/:$/, '')}
                        compareLabel={
                          golden && refId === golden.sessionId ? t('Золотой эталон') : t('До:').replace(/:$/, '')
                        }
                        testId="biomech-diary-radar"
                        compact
                      />
                    </div>
                    <DiaryDtwScrubber
                      beforeSession={allSess.find((s) => s.id === refId) ?? null}
                      afterSession={allSess.find((s) => s.id === primaryId) ?? null}
                      beforeLabel={
                        golden && refId === golden.sessionId ? t('Золотой эталон') : t('До:').replace(/:$/, '')
                      }
                      afterLabel={t('После:').replace(/:$/, '')}
                      phasePct={diaryDtwPct}
                      onPhaseChange={setDiaryDtwPct}
                    />
                  </>
                );
              })()}
            </div>
          )}

          <div style={CARD}>
            <div style={H}>{t('Онлайн-слой (опционально) · BiomechanicsSyncManager')}</div>
            <div style={SMALL}>
              {t('Статус:')}{' '}
              {syncStatus
                ? `${syncStatus.enabled ? t('вкл') : t('выкл')} · ${syncStatus.online ? t('сеть есть') : t('офлайн')} · ${t('ожидают')} ${syncStatus.pendingSessions}`
                : '—'}
              .{' '}
              {t(
                'Видео по умолчанию не выгружается; синхронизируются только JSON-метаданные (≤30 КБ/подход). OTA-конфиги проверяются по SHA-256.',
              )}
            </div>
            <div style={{ ...ROW, marginTop: 8 }}>
              <button type="button" style={syncStatus?.enabled ? BTN_ON : BTN} onClick={toggleSyncEnabled}>
                {syncStatus?.enabled ? t('Онлайн-слой: ВКЛ') : t('Онлайн-слой: ВЫКЛ')}
              </button>
              <button type="button" style={BTN} onClick={toggleVideoBackup}>
                {t('Видео-бэкап:')} {syncRef.current?.getSettings().videoBackupEnabled ? t('разрешён') : t('запрещён')}
              </button>
              <button type="button" style={BTN} onClick={runSync} data-testid="biomech-sync-run">
                {t('⟳ Синхронизировать (если есть сеть)')}
              </button>
              <button
                type="button"
                style={BTN}
                onClick={() => shareBiomechFile('biomech_backup.json', exportBiomechBackup(), 'application/json')}
              >
                {t('Резервная копия JSON')}
              </button>
            </div>
            {syncMsg && <div style={{ ...SMALL, marginTop: 6 }}>{translateLabhubMessage(syncMsg, locale)}</div>}
          </div>
        </>
      )}

      {/* ══════════════════ СЕКЦИЯ: WHAT-IF · SAFE ZONE ══════════════════ */}
      {section === 'optimize' && (
        <>
          <div style={CARD}>
            <div style={H}>{t('«What-If» оптимизатор техники')}</div>
            <div style={SMALL}>
              {t('Текущее:')} {exerciseDisplayName(locale, exercise)} · {t('вес')} {loadKg} {u('кг')} · {t('каблук')}{' '}
              {equipment.heelElevationCm ?? 0} {u('см')} · {t('постановка')} {equipment.stanceWidth ?? 'SHOULDER_WIDTH'}{' '}
              · {t('гриф')} {equipment.barPosition ?? 'HIGH_BAR'}
            </div>
            <div style={{ ...ROW, marginTop: 8 }}>
              {(
                [
                  ['quadriceps', 'Максимум квадрицепса'],
                  ['glutes', 'Максимум ягодичных'],
                  ['minimize_shear', 'Минимум сдвига L4–L5'],
                  ['offload_knee', 'Разгрузить колено'],
                  ['power', 'Максимум мощности'],
                ] as Array<[WhatIfGoal, string]>
              ).map(([g, label]) => (
                <button key={g} type="button" style={whatIfGoal === g ? BTN_ON : BTN} onClick={() => setWhatIfGoal(g)}>
                  {t(label)}
                </button>
              ))}
            </div>
            <div style={{ ...ROW, marginTop: 8 }}>
              <button
                type="button"
                style={{ ...BTN, borderColor: 'var(--accent, #00e68a)' }}
                onClick={runWhatIf}
                disabled={whatIfBusy}
                data-testid="biomech-whatif-run"
              >
                {whatIfBusy ? t('Поиск по сетке…') : t('🎯 Подобрать под мою цель')}
              </button>
              {whatIfResult && (
                <button type="button" style={BTN} onClick={applyWhatIfBest} data-testid="biomech-whatif-apply">
                  {t('Применить и показать Ghost')}
                </button>
              )}
            </div>
            {whatIfMsg && (
              <div
                style={{ ...SMALL, marginTop: 8, color: 'var(--text, #e2e8f0)' }}
                data-testid="biomech-whatif-result"
              >
                {translateWhatIfMessage(whatIfMsg, locale)}
              </div>
            )}
            {whatIfResult && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                  gap: 6,
                  marginTop: 8,
                }}
              >
                <MetricBox
                  label={t('Δ плечо L4–L5')}
                  value={`${whatIfResult.deltas.l4l5LeverDeltaCm > 0 ? '+' : ''}${whatIfResult.deltas.l4l5LeverDeltaCm} ${u('см')} (${whatIfResult.deltas.l4l5LeverPct}%)`}
                />
                <MetricBox
                  label={t('Δ момент L4–L5')}
                  value={`${whatIfResult.deltas.l4l5MomentDeltaNm > 0 ? '+' : ''}${whatIfResult.deltas.l4l5MomentDeltaNm} ${u('Н·м')} (${whatIfResult.deltas.l4l5MomentPct}%)`}
                />
                <MetricBox
                  label={t('Δ плечо колена')}
                  value={`${whatIfResult.deltas.kneeLeverDeltaCm > 0 ? '+' : ''}${whatIfResult.deltas.kneeLeverDeltaCm} ${u('см')} (${whatIfResult.deltas.kneeLeverPct}%)`}
                />
                <MetricBox
                  label={t('Δ активация квадрицепса')}
                  value={`${whatIfResult.deltas.quadActivationDeltaPct > 0 ? '+' : ''}${whatIfResult.deltas.quadActivationDeltaPct}%`}
                />
                <MetricBox
                  label={t('Δ активация ягодичных')}
                  value={`${whatIfResult.deltas.gluteActivationDeltaPct > 0 ? '+' : ''}${whatIfResult.deltas.gluteActivationDeltaPct}%`}
                />
                <MetricBox
                  label="Δ PFJ"
                  value={`${whatIfResult.deltas.pfjDeltaN > 0 ? '+' : ''}${whatIfResult.deltas.pfjDeltaN} ${u('Н')}`}
                />
                <MetricBox
                  label={t('Кандидатов/безопасных')}
                  value={`${whatIfResult.candidatesEvaluated} / ${whatIfResult.safeCandidates}`}
                />
              </div>
            )}
            {whatIfResult && (
              <div
                data-testid="biomech-whatif-bars"
                style={{
                  marginTop: 10,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(5, 11, 22, 0.55)',
                  border: '1px solid rgba(148, 163, 184, 0.18)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div
                  style={{
                    ...SMALL,
                    fontWeight: 700,
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 6,
                  }}
                >
                  <span>{L('Сравнение До → После', 'Before → After Comparison')}</span>
                  <span style={{ fontSize: 10.5 }}>
                    <span style={{ color: '#94a3b8' }}>■ {L('До', 'Before')}</span> ·{' '}
                    <span style={{ color: '#22c55e' }}>■ {L('После', 'After')}</span>
                  </span>
                </div>
                {(
                  [
                    {
                      label: L(`Сдвиг L4–L5 (${u('Н')})`, `L4–L5 Shear (${u('N')})`),
                      before: whatIfResult.baseline.peakL4l5ShearN,
                      after: whatIfResult.best.metrics.peakL4l5ShearN,
                      lowerIsBetter: true,
                      unit: u('Н'),
                    },
                    {
                      label: L(`PFJ колена (${u('Н')})`, `Knee PFJ (${u('N')})`),
                      before: whatIfResult.baseline.peakPfjN,
                      after: whatIfResult.best.metrics.peakPfjN,
                      lowerIsBetter: true,
                      unit: u('Н'),
                    },
                    {
                      label: L('Квадрицепс (%)', 'Quadriceps (%)'),
                      before: whatIfResult.baseline.quadActivationPct,
                      after: whatIfResult.best.metrics.quadActivationPct,
                      lowerIsBetter: false,
                      unit: '%',
                    },
                    {
                      label: L('Ягодичные (%)', 'Glutes (%)'),
                      before: whatIfResult.baseline.gluteActivationPct,
                      after: whatIfResult.best.metrics.gluteActivationPct,
                      lowerIsBetter: false,
                      unit: '%',
                    },
                  ] as const
                ).map((row) => {
                  const maxVal = Math.max(1, row.before, row.after);
                  const bPct = Math.max(2, Math.min(100, (row.before / maxVal) * 100));
                  const aPct = Math.max(2, Math.min(100, (row.after / maxVal) * 100));
                  const improved = row.lowerIsBetter ? row.after <= row.before : row.after >= row.before;
                  return (
                    <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 10.5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ color: '#cbd5e1' }}>{row.label}</span>
                        <span style={{ fontWeight: 700, color: improved ? '#22c55e' : '#f59e0b' }}>
                          {Math.round(row.before)} → {Math.round(row.after)} {row.unit}
                        </span>
                      </div>
                      <div
                        style={{
                          height: 5,
                          borderRadius: 99,
                          background: 'rgba(255,255,255,0.06)',
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ width: `${bPct.toFixed(1)}%`, height: '100%', background: '#64748b' }} />
                      </div>
                      <div
                        style={{
                          height: 5,
                          borderRadius: 99,
                          background: 'rgba(255,255,255,0.06)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${aPct.toFixed(1)}%`,
                            height: '100%',
                            background: improved ? '#22c55e' : '#f59e0b',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={CARD}>
            <div style={H}>{t('Safe Zone / Rehab · Травмы и суставные ограничения')}</div>
            <div style={{ ...ROW }}>
              <button
                type="button"
                style={rehab.active ? BTN_ON : BTN}
                onClick={() => saveRehab({ ...rehab, active: !rehab.active })}
              >
                {t('Режим Safe Zone:')} {rehab.active ? t('ВКЛ') : t('ВЫКЛ')}
              </button>
              {(
                [
                  ['L4_L5', 'Поясница L4–L5 / L5–S1'],
                  ['PATELLOFEMORAL', 'Пателлофеморальный синдром'],
                  ['KNEE', 'Колени'],
                  ['SHOULDER_IMPINGEMENT', 'Плечевой импинджмент'],
                  ['ELBOW_LIGAMENTS', 'Связки локтя'],
                ] as Array<[NonNullable<RehabRestrictions['zones']>[number], string]>
              ).map(([z, label]) => (
                <button
                  key={z}
                  type="button"
                  style={rehab.zones.includes(z) ? BTN_ON : BTN}
                  onClick={() => toggleRehabZone(z)}
                  data-testid={`biomech-rehab-${z}`}
                >
                  {t(label)}
                </button>
              ))}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 10,
                marginTop: 8,
              }}
            >
              <div>
                <div style={SLIDER_LABEL}>
                  <span>{t('Предел сдвига L4–L5 (Safe Zone)')}</span>
                  <span>
                    {rehab.maxShearForceRehabN ?? 1200} {u('Н')}
                  </span>
                </div>
                <input
                  type="range"
                  min={400}
                  max={1800}
                  step={50}
                  value={rehab.maxShearForceRehabN ?? 1200}
                  onChange={(e) => saveRehab({ ...rehab, maxShearForceRehabN: Number(e.target.value) })}
                  style={{ width: '100%', minHeight: 44 }}
                  aria-label={t('Предел сдвига Safe Zone')}
                />
              </div>
              <div>
                <div style={SLIDER_LABEL}>
                  <span>{t('Предел сгибания колена')}</span>
                  <span>{rehab.maxKneeFlexionRehabDeg ?? 95}°</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={120}
                  step={5}
                  value={rehab.maxKneeFlexionRehabDeg ?? 95}
                  onChange={(e) => saveRehab({ ...rehab, maxKneeFlexionRehabDeg: Number(e.target.value) })}
                  style={{ width: '100%', minHeight: 44 }}
                  aria-label={t('Предел сгибания колена')}
                />
              </div>
            </div>
            <div style={{ ...SMALL, marginTop: 6 }}>
              {t('Активные лимиты: сдвиг ≤')} {safeLimits.maxShearForceRehabN} {u('Н')} · {t('компрессия ≤')}{' '}
              {safeLimits.maxCompressionRehabN} {u('Н')} · {t('сгибание колена ≤')} {safeLimits.maxKneeFlexionRehabDeg}°
              · PFJ ≤ {safeLimits.maxPfjRehabN} {u('Н')}.
            </div>
            <div style={{ ...SMALL, marginTop: 6, color: safeEval.passed ? '#22c55e' : '#f59e0b' }}>
              {safeView.message}
            </div>
            {safeView.flags.slice(0, 6).map((f, i) => (
              <div key={i} style={{ ...SMALL, color: '#f59e0b' }}>
                • {f.message}
              </div>
            ))}
            {safeView.advice.map((a, i) => (
              <div key={i} style={SMALL}>
                ✓ {a}
              </div>
            ))}
          </div>
        </>
      )}

      {/* ══════════════════ СЕКЦИЯ: МАТЧМЕЙКЕР · АРХЕТИП ══════════════════ */}
      {section === 'match' && (
        <>
          <div style={CARD}>
            <div style={H}>{t('Biomechanical Matchmaker · подбор упражнений под анатомию и пучок')}</div>
            <div style={{ ...SMALL, marginBottom: 6 }}>
              {t('Целевой пучок:')}{' '}
              <b>
                {getBundleDef(targetBundle)
                  ? bundleDisplayName(locale, targetBundle, getBundleDef(targetBundle)!.nameRu)
                  : targetBundle}
              </b>{' '}
              ({getBundleDef(targetBundle)?.nameLatin})
            </div>
            <div style={{ maxHeight: 120, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {MUSCLE_CATALOG.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-biomech-target={m.id}
                  style={targetBundle === m.id ? BTN_ON : BTN}
                  onClick={() => setTargetBundle(m.id)}
                >
                  {bundleDisplayName(locale, m.id, m.nameRu)}
                </button>
              ))}
            </div>
            {matchView && (
              <>
                <div style={{ ...SMALL, marginTop: 8 }}>{matchView.note}</div>
                {matchView.results.map((r, i) => (
                  <div
                    key={r.exercise.id}
                    style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '8px 0' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>
                        {i + 1}. {exerciseDisplayName(locale, r.exercise)} {r.safe ? '✓' : '⚠'}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>{r.score}</div>
                    </div>
                    <div style={SMALL}>
                      {t('Пик активации')} {r.targetPeakActivationPct}% · SMH {r.smhIndex} · SFR {r.sfr} ·{' '}
                      {t('сдвиг L4–L5')} {r.peakL4l5ShearN} {u('Н')} · {t('момент колена')} {r.peakKneeMomentNm}{' '}
                      {u('Н·м')}
                    </div>
                    <div style={SMALL}>
                      {t('Пресет:')}{' '}
                      {[
                        r.preset.heelElevationCm != null
                          ? `${t('каблук')} ${r.preset.heelElevationCm} ${u('см')}`
                          : null,
                        r.preset.benchInclineDeg != null ? `${t('скамья')} ${r.preset.benchInclineDeg}°` : null,
                        r.preset.stanceWidth ? `${t('постановка')} ${r.preset.stanceWidth}` : null,
                        r.preset.gripWidthCm != null ? `${t('хват')} ${r.preset.gripWidthCm} ${u('см')}` : null,
                        r.preset.machineSeatHint,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      . {r.preset.note}
                    </div>
                    {r.safetyFlags.length > 0 && (
                      <div style={{ ...SMALL, color: '#f59e0b' }}>
                        {t('Ограничения:')} {r.safetyFlags.join('; ')}
                      </div>
                    )}
                    <button
                      type="button"
                      data-testid={`biomech-match-open-${r.exercise.slug}`}
                      style={{ ...BTN, marginTop: 4 }}
                      onClick={() => {
                        const patch: Partial<EquipmentConfig> = {};
                        if (r.preset.heelElevationCm != null) patch.heelElevationCm = r.preset.heelElevationCm;
                        if (
                          r.preset.stanceWidth === 'NARROW' ||
                          r.preset.stanceWidth === 'SHOULDER_WIDTH' ||
                          r.preset.stanceWidth === 'WIDE'
                        ) {
                          patch.stanceWidth = r.preset.stanceWidth;
                        }
                        if (r.preset.benchInclineDeg != null) patch.benchInclineDeg = r.preset.benchInclineDeg;
                        if (Object.keys(patch).length > 0) updateEquipment(patch);
                        setSelectedBundle(targetBundle);
                        setExerciseSlug(r.exercise.slug);
                        selectTab('sim');
                      }}
                    >
                      {t('Открыть в симуляторе')}
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>

          <div style={CARD}>
            <div style={H}>{t('2-фото антропометрический скан · «Архетип атлета»')}</div>
            <div style={SMALL}>
              {t(
                'Загрузите фронтальное и сагиттальное фото в полный рост. MediaPipe Pose измеряет звенья локально (офлайн), рассчитываются Femur/Torso, Tibia/Femur и Ape Index.',
              )}
            </div>
            <div style={{ ...ROW, marginTop: 8 }}>
              <label style={{ ...BTN, display: 'inline-flex', alignItems: 'center' }}>
                {t('📷 Фронтальное фото')}
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    // Сброс value: иначе повторный выбор того же файла не вызовет change.
                    e.target.value = '';
                    void onPhotoPicked('front', file);
                  }}
                />
              </label>
              <label style={{ ...BTN, display: 'inline-flex', alignItems: 'center' }}>
                {t('📷 Фото сбоку')}
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void onPhotoPicked('side', file);
                  }}
                />
              </label>
              <span style={SMALL}>
                {frontLandmarks ? t('✓ фронт') : t('— фронт')} · {sideLandmarks ? t('✓ сбоку') : t('— сбоку')}
              </span>
            </div>
            {archetypeMsg && (
              <div style={{ ...SMALL, marginTop: 6 }}>{translateLabhubMessage(archetypeMsg, locale)}</div>
            )}
            {archetypeView && (
              <div style={{ marginTop: 8 }} data-testid="biomech-archetype-card">
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                  {archetypeView.titleRu}
                </div>
                <div style={SMALL}>{archetypeView.summary}</div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                    gap: 6,
                    marginTop: 6,
                  }}
                >
                  <MetricBox label="Femur / Torso" value={String(archetypeView.ratios.femurToTorso)} />
                  <MetricBox label="Tibia / Femur" value={String(archetypeView.ratios.tibiaToFemur)} />
                  <MetricBox label="Ape Index" value={String(archetypeView.ratios.apeIndex)} />
                  <MetricBox label="Humerus / Torso" value={String(archetypeView.ratios.humerusToTorso)} />
                </div>
                <div style={{ ...SMALL, marginTop: 6 }}>
                  {t('Постановка:')} {archetypeView.recommendations.stanceWidth}. {t('Хват:')}{' '}
                  {archetypeView.recommendations.gripWidth}. {t('Обувь:')} {archetypeView.recommendations.shoes}.{' '}
                  {t('Скамья:')} {archetypeView.recommendations.benchIncline}. {t('ТА-упражнения:')}{' '}
                  {archetypeView.recommendations.olympicVariations.join(', ')}.
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* ══════════════════ СЕКЦИЯ: АРМРЕСТЛИНГ ══════════════════ */}
      {section === 'wrestling' && (
        <React.Suspense
          fallback={
            <div style={SMALL} data-testid="biomech-arm-lazy-fallback">
              {t('Загрузка раздела «Армрестлинг»…')}
            </div>
          }
        >
          <BiomechanicsArmwrestlingPanel />
        </React.Suspense>
      )}

      {/* ══════════════════ СЕКЦИЯ: АРМЛИФТИНГ ══════════════════ */}
      {section === 'armlift' && (
        <React.Suspense
          fallback={
            <div style={SMALL} data-testid="biomech-arm-lazy-fallback">
              {t('Загрузка раздела «Армлифтинг»…')}
            </div>
          }
        >
          <BiomechanicsArmliftingPanel sex={anthropometry.sex} />
        </React.Suspense>
      )}
    </div>
  );
};

function ihSolutionHeel(v: number): number {
  // округление до шага ползунка 0.5 см
  return Math.round(v * 2) / 2;
}

/** Мини-график адаптации (оценка/скорость по сессиям) — детерминированный SVG. */
const TrendChart: React.FC<{ values: number[]; color: string; label: string }> = ({ values, color, label }) => {
  const w = 220;
  const h = 46;
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-6, max - min);
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 8) + 4;
    const y = h - 10 - ((v - min) / span) * (h - 18);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <div>
      <div style={{ fontSize: 10, color: 'var(--text-muted, #94a3b8)', marginBottom: 2 }}>
        {label}: {min.toFixed(1)} → {max.toFixed(1)}
      </div>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} style={{ display: 'block' }}>
        <polyline fill="none" stroke={color} strokeWidth={2} points={pts.join(' ')} />
        {pts.map((p, i) => {
          const [x, y] = p.split(',').map(Number);
          return <circle key={i} cx={x} cy={y} r={2.4} fill={color} />;
        })}
      </svg>
    </div>
  );
};

const MetricBox: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div style={{ background: 'var(--surface-2, rgba(255,255,255,0.04))', borderRadius: 8, padding: '6px 8px' }}>
    <div style={{ fontSize: 10, color: 'var(--text-muted, #94a3b8)' }}>{label}</div>
    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{value}</div>
  </div>
);

const BTP_COLORS = ['#38bdf8', '#22c55e', '#f59e0b', '#f472b6'] as const;

export const BottomToTopProfileCard: React.FC<{
  profile: BottomToTopProfile;
  ghostProfile?: BottomToTopProfile | null;
  phasePct: number;
  selectedBundle: string | null;
  onSelectBundle: (bundleId: string) => void;
}> = ({ profile, ghostProfile = null, phasePct, selectedBundle, onSelectBundle }) => {
  const { locale, L } = useBiomechT();
  const ranked = profile.rankedMuscles;
  const pts = profile.romCurvePoints;
  if (!ranked.length) return null;

  const ghostById = new Map<string, number>();
  if (ghostProfile) {
    for (const r of ghostProfile.rankedMuscles) ghostById.set(r.bundleId, r.relativeSharePct);
  }

  const topZoneLeader = (zone: Record<string, number>) => {
    let bestId = '';
    let bestVal = -1;
    for (const [id, v] of Object.entries(zone)) {
      if (v > bestVal) {
        bestVal = v;
        bestId = id;
      }
    }
    if (!bestId) return '—';
    const def = getBundleDef(bestId);
    return `${bundleDisplayName(locale, bestId, def?.nameRu ?? bestId)} · ${bestVal.toFixed(1)}%`;
  };

  const plotBundles = ranked.slice(0, 4);
  const svgW = 360;
  const svgH = 150;
  const padL = 32;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const innerW = svgW - padL - padR;
  const innerH = svgH - padT - padB;
  const maxShare = Math.max(25, ...plotBundles.flatMap((b) => pts.map((p) => p.sharesPct[b.bundleId] ?? 0)));
  const playheadX = padL + Math.max(0, Math.min(1, phasePct / 100)) * innerW;

  return (
    <div style={CARD} data-testid="biomech-bottom-to-top">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div style={H}>
          {L('Профиль нагрузки Bottom → Mid → Top и доли пучков', 'Bottom → Mid → Top load profile & muscle shares')}
        </div>
        <span style={{ ...SMALL, fontWeight: 700, color: '#38bdf8' }} data-testid="biomech-bottom-to-top-sum">
          {`Σ = ${profile.totalSharePct.toFixed(1)}%`}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 6 }}>
        <div style={{ background: 'rgba(56,189,248,0.08)', borderRadius: 8, padding: '6px 8px' }}>
          <div style={{ fontSize: 10, color: '#94a3b8' }}>{L('Нижняя 0–33%', 'Bottom 0–33%')}</div>
          <div style={{ fontSize: 11, fontWeight: 700 }}>{topZoneLeader(profile.zones.bottom)}</div>
        </div>
        <div style={{ background: 'rgba(34,197,94,0.08)', borderRadius: 8, padding: '6px 8px' }}>
          <div style={{ fontSize: 10, color: '#94a3b8' }}>{L('Середина 34–66%', 'Mid 34–66%')}</div>
          <div style={{ fontSize: 11, fontWeight: 700 }}>{topZoneLeader(profile.zones.mid)}</div>
        </div>
        <div style={{ background: 'rgba(245,158,11,0.08)', borderRadius: 8, padding: '6px 8px' }}>
          <div style={{ fontSize: 10, color: '#94a3b8' }}>{L('Верхняя 67–100%', 'Top 67–100%')}</div>
          <div style={{ fontSize: 11, fontWeight: 700 }}>{topZoneLeader(profile.zones.top)}</div>
        </div>
      </div>

      {pts.length >= 2 && (
        <div style={{ marginTop: 8 }}>
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            data-testid="biomech-bottom-to-top-svg"
            role="img"
            aria-label={L('Кривые доли нагрузки по амплитуде Bottom-Mid-Top', 'Bottom-Mid-Top muscle share curves')}
            style={{ width: '100%', maxWidth: 520, height: 'auto', display: 'block' }}
          >
            {[0, 0.5, 1].map((f) => {
              const gy = padT + innerH * (1 - f);
              return (
                <g key={f}>
                  <line x1={padL} y1={gy} x2={svgW - padR} y2={gy} stroke="rgba(148,163,184,0.18)" strokeWidth={1} />
                  <text x={padL - 4} y={gy + 3} fontSize={9} fill="#94a3b8" textAnchor="end">
                    {`${Math.round(maxShare * f)}%`}
                  </text>
                </g>
              );
            })}
            <line
              x1={playheadX}
              y1={padT}
              x2={playheadX}
              y2={svgH - padB}
              stroke="rgba(248,250,252,0.55)"
              strokeDasharray="3 3"
              strokeWidth={1.2}
            />
            {plotBundles.map((b, bi) => {
              const color = BTP_COLORS[bi % BTP_COLORS.length];
              const poly = pts
                .map((p) => {
                  const x = padL + (Math.max(0, Math.min(100, p.romPct)) / 100) * innerW;
                  const val = p.sharesPct[b.bundleId] ?? 0;
                  const y = padT + innerH - Math.max(0, Math.min(1, val / maxShare)) * innerH;
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(' ');
              return <polyline key={b.bundleId} fill="none" stroke={color} strokeWidth={2} points={poly} />;
            })}
            <text x={padL} y={svgH - 8} fontSize={9} fill="#94a3b8">
              {L('Низ 0%', 'Bottom 0%')}
            </text>
            <text x={padL + innerW / 2} y={svgH - 8} fontSize={9} fill="#94a3b8" textAnchor="middle">
              {L('Середина 50%', 'Mid 50%')}
            </text>
            <text x={svgW - padR} y={svgH - 8} fontSize={9} fill="#94a3b8" textAnchor="end">
              {L('Верх 100%', 'Top 100%')}
            </text>
          </svg>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginTop: 4, fontSize: 10.5 }}>
            {plotBundles.map((b, bi) => {
              const def = getBundleDef(b.bundleId);
              return (
                <span key={b.bundleId} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span
                    style={{
                      width: 10,
                      height: 3,
                      borderRadius: 2,
                      background: BTP_COLORS[bi % BTP_COLORS.length],
                      display: 'inline-block',
                    }}
                  />
                  {bundleDisplayName(locale, b.bundleId, def?.nameRu ?? b.bundleId)}
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ ...SMALL, fontWeight: 700 }}>
          {L('Ранжирование «Больше → Меньше» (нажмите для выбора в 3D)', 'Ranked High → Low (tap to select in 3D)')}
        </div>
        {ranked.slice(0, 10).map((row) => {
          const def = getBundleDef(row.bundleId);
          const before = ghostById.get(row.bundleId);
          const delta = before != null ? Math.round((row.relativeSharePct - before) * 10) / 10 : null;
          const isSel = selectedBundle === row.bundleId;
          return (
            <button
              key={row.bundleId}
              type="button"
              data-testid={`biomech-btp-row-${row.bundleId}`}
              onClick={() => onSelectBundle(row.bundleId)}
              style={{
                minHeight: 44,
                width: '100%',
                textAlign: 'left',
                borderRadius: 8,
                padding: '6px 8px',
                borderWidth: 1,
                borderStyle: 'solid',
                borderColor: isSel ? '#38bdf8' : 'rgba(148,163,184,0.18)',
                background: isSel ? 'rgba(56,189,248,0.12)' : 'rgba(255,255,255,0.025)',
                color: 'inherit',
                cursor: 'pointer',
              }}
            >
              <div
                style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4, fontSize: 11.5 }}
              >
                <span style={{ fontWeight: 700 }}>
                  {bundleDisplayName(locale, row.bundleId, def?.nameRu ?? row.bundleId)}
                </span>
                <span style={{ fontWeight: 800, color: '#38bdf8' }}>
                  {row.relativeSharePct.toFixed(1)}%
                  {delta != null && (
                    <span
                      data-testid={`biomech-btp-delta-${row.bundleId}`}
                      style={{
                        marginLeft: 6,
                        fontSize: 10.5,
                        color: delta > 0 ? '#22c55e' : delta < 0 ? '#f97316' : '#94a3b8',
                      }}
                    >
                      {L(
                        `Было ${before!.toFixed(1)}% → ${row.relativeSharePct.toFixed(1)}% (${delta > 0 ? '+' : ''}${delta.toFixed(1)}%)`,
                        `Was ${before!.toFixed(1)}% → ${row.relativeSharePct.toFixed(1)}% (${delta > 0 ? '+' : ''}${delta.toFixed(1)}%)`,
                      )}
                    </span>
                  )}
                </span>
              </div>
              <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>
                {L(
                  `Низ ${row.bottomSharePct.toFixed(1)}% · Середина ${row.midSharePct.toFixed(1)}% · Верх ${row.topSharePct.toFixed(1)}%`,
                  `Bottom ${row.bottomSharePct.toFixed(1)}% · Mid ${row.midSharePct.toFixed(1)}% · Top ${row.topSharePct.toFixed(1)}%`,
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface ParsedTrackPoint {
  t: number;
  barX: number;
  barY: number;
  angles: Record<string, number>;
}

function parsePoseTrackSafe(raw: string | null | undefined): ParsedTrackPoint[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    const out: ParsedTrackPoint[] = [];
    for (const item of arr) {
      if (item && typeof item === 'object') {
        const rec = item as Partial<ParsedTrackPoint>;
        if (typeof rec.t === 'number' && typeof rec.barX === 'number' && typeof rec.barY === 'number') {
          out.push({
            t: rec.t,
            barX: rec.barX,
            barY: rec.barY,
            angles: rec.angles && typeof rec.angles === 'object' ? (rec.angles as Record<string, number>) : {},
          });
        }
      }
    }
    return out;
  } catch (err) {
    void err;
    return [];
  }
}

const DiaryTrendSvg: React.FC<{ entries: BiomechDiaryEntry[] }> = ({ entries }) => {
  const { L } = useBiomechT();
  const chrono = useMemo(() => [...entries].sort((a, b) => a.createdAt - b.createdAt), [entries]);
  if (chrono.length < 2) return null;
  const w = 360;
  const h = 130;
  const padL = 28;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const iw = w - padL - padR;
  const ih = h - padT - padB;
  const maxMcv = Math.max(0.8, ...chrono.map((e) => e.meanMcv || 0));
  const maxDrift = Math.max(5, ...chrono.map((e) => Math.abs(e.barDriftMaxCm || 0)));
  const toLine = (vals: number[], maxVal: number) =>
    vals
      .map((v, i) => {
        const x = padL + (chrono.length === 1 ? iw / 2 : (i / (chrono.length - 1)) * iw);
        const y = padT + ih - Math.max(0, Math.min(1, v / maxVal)) * ih;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  const scoreLine = toLine(
    chrono.map((e) => e.totalScore),
    100,
  );
  const mcvLine = toLine(
    chrono.map((e) => Math.max(0, e.meanMcv)),
    maxMcv,
  );
  const driftLine = toLine(
    chrono.map((e) => Math.abs(e.barDriftMaxCm)),
    maxDrift,
  );
  return (
    <div style={{ margin: '8px 0 10px' }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        data-testid="biomech-diary-trend-svg"
        role="img"
        aria-label={L('Динамика оценки, скорости MCV и дрейфа по сессиям', 'Score, MCV and drift progress trend')}
        style={{ width: '100%', maxWidth: 480, height: 'auto', display: 'block' }}
      >
        {[0, 50, 100].map((v) => {
          const gy = padT + ih * (1 - v / 100);
          return (
            <g key={v}>
              <line x1={padL} y1={gy} x2={w - padR} y2={gy} stroke="rgba(148,163,184,0.16)" strokeWidth={1} />
              <text x={padL - 4} y={gy + 3} fontSize={9} fill="#94a3b8" textAnchor="end">
                {v}
              </text>
            </g>
          );
        })}
        <polyline fill="none" stroke="#22c55e" strokeWidth={2.2} points={scoreLine} />
        <polyline fill="none" stroke="#38bdf8" strokeWidth={1.8} strokeDasharray="4 2" points={mcvLine} />
        <polyline fill="none" stroke="#f59e0b" strokeWidth={1.6} strokeDasharray="2 2" points={driftLine} />
        {scoreLine.split(' ').map((pt, i) => {
          const [cx, cy] = pt.split(',').map(Number);
          return <circle key={i} cx={cx} cy={cy} r={2.8} fill="#22c55e" />;
        })}
        <text x={padL} y={h - 6} fontSize={9} fill="#94a3b8">
          {L(`Сессия 1`, `Session 1`)}
        </text>
        <text x={w - padR} y={h - 6} fontSize={9} fill="#94a3b8" textAnchor="end">
          {L(`Сессия ${chrono.length}`, `Session ${chrono.length}`)}
        </text>
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 10.5, color: '#94a3b8', marginTop: 4 }}>
        <span style={{ color: '#22c55e' }}>● {L('Оценка (0–100)', 'Score (0–100)')}</span>
        <span style={{ color: '#38bdf8' }}>┄ {L('MCV (норм.)', 'MCV (norm.)')}</span>
        <span style={{ color: '#f59e0b' }}>··· {L('Дрейф грифа (норм., см)', 'Bar drift (norm., cm)')}</span>
      </div>
    </div>
  );
};

const DiaryDtwScrubber: React.FC<{
  beforeSession: ReturnType<typeof loadSessions>[number] | null;
  afterSession: ReturnType<typeof loadSessions>[number] | null;
  beforeLabel: string;
  afterLabel: string;
  phasePct: number;
  onPhaseChange: (pct: number) => void;
}> = ({ beforeSession, afterSession, beforeLabel, afterLabel, phasePct, onPhaseChange }) => {
  const { L } = useBiomechT();
  const trackA = useMemo(() => parsePoseTrackSafe(beforeSession?.pose_track_json), [beforeSession?.pose_track_json]);
  const trackB = useMemo(() => parsePoseTrackSafe(afterSession?.pose_track_json), [afterSession?.pose_track_json]);

  const aligned = useMemo(() => {
    if (trackA.length < 3 || trackB.length < 3) return null;
    const decimate = (arr: ParsedTrackPoint[], maxLen: number) => {
      if (arr.length <= maxLen) return arr;
      const step = (arr.length - 1) / (maxLen - 1);
      return Array.from({ length: maxLen }, (_, k) => arr[Math.round(k * step)]);
    };
    const a = decimate(trackA, 90);
    const b = decimate(trackB, 90);
    const res = dtw(
      a.map((p) => p.barY),
      b.map((p) => p.barY),
    );
    return { a, b, res };
  }, [trackA, trackB]);

  if (!aligned || aligned.res.path.length === 0) {
    return (
      <div style={{ ...SMALL, marginTop: 8 }} data-testid="biomech-diary-dtw-scrubber">
        {L(
          'Для синхронного DTW-скраббинга обеим сессиям нужен сохранённый трек (≥3 кадров).',
          'Both sessions need a saved trajectory track (≥3 frames) for synchronized DTW scrubbing.',
        )}
      </div>
    );
  }

  const { a, b, res } = aligned;
  const pathIdx = Math.round((Math.max(0, Math.min(100, phasePct)) / 100) * (res.path.length - 1));
  const [iA, iB] = res.path[pathIdx];
  const ptA = a[iA];
  const ptB = b[iB];

  const allX = [...a.map((p) => p.barX), ...b.map((p) => p.barX)];
  const allY = [...a.map((p) => p.barY), ...b.map((p) => p.barY)];
  const minX = Math.min(...allX);
  const maxX = Math.max(...allX);
  const minY = Math.min(...allY);
  const maxY = Math.max(...allY);
  const spanX = Math.max(10, maxX - minX);
  const spanY = Math.max(10, maxY - minY);
  const w = 260;
  const h = 140;
  const pad = 16;
  const mapX = (x: number) => pad + ((x - minX) / spanX) * (w - pad * 2);
  const mapY = (y: number) => h - pad - ((y - minY) / spanY) * (h - pad * 2);
  const polyA = a.map((p) => `${mapX(p.barX).toFixed(1)},${mapY(p.barY).toFixed(1)}`).join(' ');
  const polyB = b.map((p) => `${mapX(p.barX).toFixed(1)},${mapY(p.barY).toFixed(1)}`).join(' ');

  const angleDelta = (k: string): string => {
    const va = ptA.angles[k];
    const vb = ptB.angles[k];
    if (typeof va !== 'number' || typeof vb !== 'number') return '—';
    const d = Math.round((vb - va) * 10) / 10;
    return `${d > 0 ? '+' : ''}${d}°`;
  };
  const dx = Math.round((ptB.barX - ptA.barX) * 10) / 10;
  const dy = Math.round((ptB.barY - ptA.barY) * 10) / 10;

  return (
    <div style={{ marginTop: 10 }} data-testid="biomech-diary-dtw-scrubber">
      <div style={{ ...SMALL, fontWeight: 700, marginBottom: 4 }}>
        {L('Синхронный DTW-скраббер «До / После»', 'Synchronized Before / After DTW Scrubber')} · {L('дист.', 'dist.')}{' '}
        {res.distance.toFixed(1)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <svg
          viewBox={`0 0 ${w} ${h}`}
          role="img"
          aria-label={L('Наложение траекторий грифа До и После (DTW)', 'DTW overlaid bar paths Before and After')}
          style={{
            width: '100%',
            maxWidth: 300,
            height: 'auto',
            borderRadius: 10,
            background: 'rgba(5,11,22,0.72)',
            border: '1px solid rgba(148,163,184,0.2)',
          }}
        >
          <polyline fill="none" stroke="#94a3b8" strokeWidth={1.8} strokeDasharray="4 3" points={polyA} />
          <polyline fill="none" stroke="#22c55e" strokeWidth={2.2} points={polyB} />
          <circle cx={mapX(ptA.barX)} cy={mapY(ptA.barY)} r={4.5} fill="#94a3b8" stroke="#050b16" strokeWidth={1.2} />
          <circle cx={mapX(ptB.barX)} cy={mapY(ptB.barY)} r={4.8} fill="#22c55e" stroke="#050b16" strokeWidth={1.2} />
        </svg>
        <div style={{ flex: '1 1 180px', fontSize: 11, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ color: '#94a3b8' }}>
            ┄ {beforeLabel} · <span style={{ color: '#22c55e' }}>━ {afterLabel}</span>
          </div>
          <div>
            {L('Δ гриф', 'Δ bar')}: X {dx > 0 ? '+' : ''}
            {dx} / Y {dy > 0 ? '+' : ''}
            {dy} {L('см', 'cm')}
          </div>
          <div>
            {L('Δ углы', 'Δ angles')}: {L('ТБС', 'Hip')} {angleDelta('HIP')} · {L('Колено', 'Knee')}{' '}
            {angleDelta('KNEE')} · {L('Локоть', 'Elbow')} {angleDelta('ELBOW')}
          </div>
        </div>
      </div>
      <div style={{ marginTop: 6 }}>
        <div style={SLIDER_LABEL}>
          <span>{L('Фаза DTW', 'DTW phase')}</span>
          <span>{Math.round(phasePct)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={phasePct}
          data-testid="biomech-diary-dtw-slider"
          aria-label={L('Фаза синхронизации DTW', 'DTW sync phase')}
          onChange={(e) => onPhaseChange(Number(e.target.value))}
          style={{ width: '100%', minHeight: 44 }}
        />
      </div>
    </div>
  );
};

void getExerciseCatalog;
void loadSessions;
void saveAnalysisSession;
void computeVbtAutoregulation;

export default BiomechanicsLabHub;
