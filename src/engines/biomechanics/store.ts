/**
 * store.ts — локальное Offline-First хранилище (ТЗ 8.1): 4 таблицы схемы
 * (athlete_anthropometry, exercise_biomechanics_config, video_analysis_sessions, rep_metrics),
 * Golden Reference, атомарная запись сессия+повторы, дневник и Closed-Loop агрегаты.
 */
import { computeSmhIndex, momentumWarningFromVbt } from './disciplines';
import { loadCustomExercises } from './exercises';
import { defaultAnthropometry } from './anthropometry';
import type { CvAnalysisResult } from './cv-pipeline';
import type { SimulationCurve } from './simulator';
import type {
  Anthropometry,
  DisciplineProfile,
  EquipmentConfig,
  ExerciseBiomechanicsConfig,
  JointKey,
  MobilityLimits,
  RehabRestrictions,
  Sex,
  SyncStatus,
} from './types';
import { velocityLossPct } from './vbt';

// Расширяем типы для записей БД (без изменения ядра).
export interface ArchetypeSummary {
  archetypeId: string;
  titleRu: string;
  summary: string;
  ratios: Record<string, number>;
  recommendations: Record<string, unknown>;
}

export const STORE_KEYS = {
  anthropometry: 'he_biomech_athlete_anthropometry_v1',
  exerciseConfigs: 'he_biomech_exercise_configs_v1',
  sessions: 'he_biomech_video_sessions_v1',
  reps: 'he_biomech_rep_metrics_v1',
  golden: 'he_biomech_golden_reference_v1',
  diary: 'he_biomech_diary_v1',
  schemaVersion: 'he_biomech_schema_version',
  migrationBackup: 'he_biomech_migration_backup_v0',
} as const;

export const BIOMECH_SCHEMA_VERSION = 2;

export interface AnthropometryRecord {
  id: string;
  user_id: string;
  sex: Sex;
  height_cm: number;
  body_weight_kg: number;
  shank_cm: number;
  thigh_cm: number;
  torso_cm: number;
  upper_arm_cm: number;
  forearm_cm: number;
  shoulder_width_cm?: number | null;
  hip_width_cm?: number | null;
  foot_length_cm?: number | null;
  mobility_limits_json: string | null;
  rehab_restrictions_json: string | null;
  ape_index: number | null;
  archetype_summary_json: string | null;
  source: 'MANUAL' | 'CV_CALIBRATED';
  updated_at: number;
}

export interface ExerciseConfigRecord {
  id: string;
  slug: string;
  version: number;
  plane_support: string;
  json_payload: string;
  is_bundled: number;
  is_custom_user_preset: number;
  updated_at: number;
}

export interface VideoAnalysisSessionRecord {
  id: string;
  exercise_id: string;
  workout_log_id: string | null;
  video_local_uri: string;
  secondary_video_local_uri: string | null;
  plane: string;
  discipline_profile: DisciplineProfile;
  is_lengthened_partials: number;
  load_weight_kg: number;
  total_score: number;
  sub_scores_json: string;
  pose_track_json: string;
  detected_errors_json: string;
  vbt_summary_json: string;
  muscle_load_summary_json: string;
  discipline_metrics_json: string | null;
  equipment_json: string | null;
  manual_overrides_json: string | null;
  frame_timestamps_mode: 'PTS_VFR';
  created_at: number;
  sync_status: SyncStatus;
  is_golden_reference: number;
  bilateral_asymmetry_json: string | null;
  cop_balance_json: string | null;
  coach_verdict_json: string | null;
}

export interface RepMetricRecord {
  id: string;
  session_id: string;
  rep_index: number;
  start_ms: number;
  bottom_ms: number;
  end_ms: number;
  eccentric_ms: number | null;
  pause_bottom_ms: number | null;
  concentric_ms: number | null;
  mcv_mps: number;
  pcv_mps: number;
  peak_power_watts: number | null;
  sticking_point_pct: number;
  bar_drift_cm: number;
  rom_deg: number;
  smh_index: number | null;
  momentum_ratio: number | null;
  judge_verdict: string | null;
  rep_score: number;
}

export interface BiomechDiaryEntry {
  id: string;
  sessionId: string;
  exerciseId: string;
  exerciseName: string;
  createdAt: number;
  totalScore: number;
  grade: string;
  loadKg: number;
  meanMcv: number;
  velocityLossPct: number;
  barDriftMaxCm: number;
  golden: boolean;
  verdict: { plus: string; loss: string; cue: string };
}

export interface BiomechLoopSummary {
  weeklyBundleTonnageKg: Record<string, number>;
  sessionsCount: number;
  avgScore: number;
  scoreTrend: number[];
  velocityTrend: number[];
  goldenSessionId: string | null;
  autoregulation: { recommendedLoadKg: number; recommendedRir: number; deltaPct: number; note: string } | null;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Миграция схемы: сохраняет резервную копию v0 и обновляет версию (идемпотентно). */
export function migrateBiomechStore(): { from: number; to: number; migrated: boolean } {
  const current = Number(readJson<number>(STORE_KEYS.schemaVersion, 0)) || 0;
  if (current >= BIOMECH_SCHEMA_VERSION) return { from: current, to: current, migrated: false };
  try {
    if (typeof localStorage !== 'undefined' && current === 0) {
      const backup = {
        anthropometry: localStorage.getItem(STORE_KEYS.anthropometry),
        sessions: localStorage.getItem(STORE_KEYS.sessions),
        reps: localStorage.getItem(STORE_KEYS.reps),
        schemaVersion: current,
      };
      localStorage.setItem(STORE_KEYS.migrationBackup, JSON.stringify(backup));
    }
  } catch {
    /* резервная копия не критична */
  }
  // Приведение записей: гарантируем массив сессий/повторов.
  const sessions = readJson<VideoAnalysisSessionRecord[]>(STORE_KEYS.sessions, []);
  if (!Array.isArray(sessions)) writeJson(STORE_KEYS.sessions, []);
  const reps = readJson<RepMetricRecord[]>(STORE_KEYS.reps, []);
  if (!Array.isArray(reps)) writeJson(STORE_KEYS.reps, []);
  writeJson(STORE_KEYS.schemaVersion, BIOMECH_SCHEMA_VERSION);
  return { from: current, to: BIOMECH_SCHEMA_VERSION, migrated: true };
}

// ── athlete_anthropometry ───────────────────────────────────────────────

export function saveAnthropometryRecord(input: {
  userId?: string;
  anthropometry: Anthropometry;
  mobility?: MobilityLimits;
  rehab?: RehabRestrictions;
  archetype?: ArchetypeSummary | null;
  id?: string;
}): AnthropometryRecord {
  const now = Date.now();
  const list = loadAnthropometryRecords();
  const userId = input.userId ?? 'local';
  const existing = list.find((r) => r.user_id === userId) ?? null;
  const rec: AnthropometryRecord = {
    id: input.id ?? existing?.id ?? `anth_${userId}`,
    user_id: userId,
    sex: input.anthropometry.sex,
    height_cm: input.anthropometry.heightCm,
    body_weight_kg: input.anthropometry.bodyWeightKg,
    shank_cm: input.anthropometry.shankCm,
    thigh_cm: input.anthropometry.thighCm,
    torso_cm: input.anthropometry.torsoCm,
    upper_arm_cm: input.anthropometry.upperArmCm,
    forearm_cm: input.anthropometry.forearmCm,
    shoulder_width_cm: input.anthropometry.shoulderWidthCm ?? existing?.shoulder_width_cm ?? null,
    hip_width_cm: input.anthropometry.hipWidthCm ?? existing?.hip_width_cm ?? null,
    foot_length_cm: input.anthropometry.footLengthCm ?? existing?.foot_length_cm ?? null,
    mobility_limits_json: input.mobility ? JSON.stringify(input.mobility) : (existing?.mobility_limits_json ?? null),
    rehab_restrictions_json: input.rehab ? JSON.stringify(input.rehab) : (existing?.rehab_restrictions_json ?? null),
    ape_index: input.anthropometry.apeIndex ?? input.archetype?.ratios?.apeIndex ?? existing?.ape_index ?? null,
    archetype_summary_json: input.archetype
      ? JSON.stringify(input.archetype)
      : (existing?.archetype_summary_json ?? null),
    source: input.anthropometry.source ?? 'MANUAL',
    updated_at: now,
  };
  const next = [...list.filter((r) => r.id !== rec.id), rec];
  if (!writeJson(STORE_KEYS.anthropometry, next)) {
    throw new Error('Не удалось сохранить антропометрию: локальное хранилище недоступно или переполнено.');
  }
  return rec;
}

export function loadAnthropometryRecords(): AnthropometryRecord[] {
  const raw = readJson<AnthropometryRecord[]>(STORE_KEYS.anthropometry, []);
  return Array.isArray(raw) ? raw : [];
}

export function getAnthropometryRecord(userId = 'local'): AnthropometryRecord | null {
  return loadAnthropometryRecords().find((r) => r.user_id === userId) ?? loadAnthropometryRecords()[0] ?? null;
}

export function anthropometryFromRecord(rec: AnthropometryRecord | null): {
  anthropometry: Anthropometry | null;
  mobility: MobilityLimits | null;
  rehab: RehabRestrictions | null;
} {
  if (!rec) return { anthropometry: null, mobility: null, rehab: null };
  const parse = <T>(s: string | null): T | null => {
    if (!s) return null;
    try {
      return JSON.parse(s) as T;
    } catch {
      return null;
    }
  };
  return {
    anthropometry: {
      sex: rec.sex,
      heightCm: rec.height_cm,
      bodyWeightKg: rec.body_weight_kg,
      shankCm: rec.shank_cm,
      thighCm: rec.thigh_cm,
      torsoCm: rec.torso_cm,
      upperArmCm: rec.upper_arm_cm,
      forearmCm: rec.forearm_cm,
      shoulderWidthCm: rec.shoulder_width_cm ?? undefined,
      hipWidthCm: rec.hip_width_cm ?? undefined,
      footLengthCm: rec.foot_length_cm ?? undefined,
      apeIndex: rec.ape_index,
      source: rec.source,
      updatedAt: rec.updated_at,
    },
    mobility: parse<MobilityLimits>(rec.mobility_limits_json),
    rehab: parse<RehabRestrictions>(rec.rehab_restrictions_json),
  };
}

function upsertAnthropometryRecordForLimits(
  userId: string,
  patch: { mobility?: MobilityLimits; rehab?: RehabRestrictions },
): void {
  const list = loadAnthropometryRecords();
  let rec = list.find((r) => r.user_id === userId);
  if (!rec) {
    // Записи антропометрии ещё нет (пользователь начал с ограничений) — создаём
    // с честными дефолтами, чтобы mobility/rehab не терялись.
    const base = defaultAnthropometry({ sex: 'MALE' });
    rec = {
      id: `anth_${userId}`,
      user_id: userId,
      sex: base.sex,
      height_cm: base.heightCm,
      body_weight_kg: base.bodyWeightKg,
      shank_cm: base.shankCm,
      thigh_cm: base.thighCm,
      torso_cm: base.torsoCm,
      upper_arm_cm: base.upperArmCm,
      forearm_cm: base.forearmCm,
      shoulder_width_cm: base.shoulderWidthCm ?? null,
      hip_width_cm: base.hipWidthCm ?? null,
      foot_length_cm: base.footLengthCm ?? null,
      mobility_limits_json: null,
      rehab_restrictions_json: null,
      ape_index: base.apeIndex ?? null,
      archetype_summary_json: null,
      source: 'MANUAL',
      updated_at: Date.now(),
    };
    list.push(rec);
  }
  if (patch.mobility) rec.mobility_limits_json = JSON.stringify(patch.mobility);
  if (patch.rehab) rec.rehab_restrictions_json = JSON.stringify(patch.rehab);
  rec.updated_at = Date.now();
  if (!writeJson(STORE_KEYS.anthropometry, list)) {
    throw new Error('Не удалось сохранить ограничения: локальное хранилище переполнено или недоступно.');
  }
}

export function saveMobilityLimits(mobility: MobilityLimits, userId = 'local'): void {
  upsertAnthropometryRecordForLimits(userId, { mobility });
}

export function saveRehabRestrictions(rehab: RehabRestrictions, userId = 'local'): void {
  upsertAnthropometryRecordForLimits(userId, { rehab });
}

// ── exercise_biomechanics_config ────────────────────────────────────────

export function saveExerciseConfigRecord(cfg: ExerciseBiomechanicsConfig, bundled = false): ExerciseConfigRecord {
  const list = loadExerciseConfigRecords();
  const rec: ExerciseConfigRecord = {
    id: cfg.id,
    slug: cfg.slug,
    version: cfg.version,
    plane_support: cfg.plane_support,
    json_payload: JSON.stringify(cfg),
    is_bundled: bundled || !cfg.isCustom ? 1 : 0,
    is_custom_user_preset: cfg.isCustom ? 1 : 0,
    updated_at: Date.now(),
  };
  const next = [...list.filter((r) => r.id !== rec.id), rec];
  writeJson(STORE_KEYS.exerciseConfigs, next);
  return rec;
}

export function loadExerciseConfigRecords(): ExerciseConfigRecord[] {
  const raw = readJson<ExerciseConfigRecord[]>(STORE_KEYS.exerciseConfigs, []);
  return Array.isArray(raw) ? raw : [];
}

export function loadExerciseConfigsFromStore(): ExerciseBiomechanicsConfig[] {
  const out: ExerciseBiomechanicsConfig[] = [];
  for (const r of loadExerciseConfigRecords()) {
    try {
      out.push(JSON.parse(r.json_payload) as ExerciseBiomechanicsConfig);
    } catch {
      /* пропускаем битую запись */
    }
  }
  // Плюс пользовательские пресеты из каталога (если ещё не сохранены в таблицу).
  const custom = loadCustomExercises();
  for (const c of custom) if (!out.some((o) => o.id === c.id)) out.push(c);
  return out;
}

// ── video_analysis_sessions + rep_metrics ───────────────────────────────

export function loadSessions(): VideoAnalysisSessionRecord[] {
  const raw = readJson<VideoAnalysisSessionRecord[]>(STORE_KEYS.sessions, []);
  return Array.isArray(raw) ? raw : [];
}

export function loadRepMetrics(sessionId?: string): RepMetricRecord[] {
  const raw = readJson<RepMetricRecord[]>(STORE_KEYS.reps, []);
  const list = Array.isArray(raw) ? raw : [];
  return sessionId ? list.filter((r) => r.session_id === sessionId) : list;
}

export function getSession(id: string): { session: VideoAnalysisSessionRecord; reps: RepMetricRecord[] } | null {
  const session = loadSessions().find((s) => s.id === id);
  if (!session) return null;
  return { session, reps: loadRepMetrics(id) };
}

export interface SaveAnalysisInput {
  result: CvAnalysisResult;
  exercise: ExerciseBiomechanicsConfig;
  videoLocalUri: string;
  secondaryVideoLocalUri?: string | null;
  plane: string;
  discipline: DisciplineProfile;
  lengthenedPartials?: boolean;
  loadWeightKg: number;
  equipment?: EquipmentConfig;
  workoutLogId?: string | null;
  manualOverrides?: unknown;
  id?: string;
  disciplineMetrics?: unknown;
  createdAt?: number;
  golden?: boolean;
}

function primaryJointForPattern(pattern: string): JointKey {
  if (pattern === 'squat' || pattern === 'hinge' || pattern === 'lunge') return 'KNEE';
  if (pattern === 'push' || pattern === 'pull') return 'ELBOW';
  return 'KNEE';
}

/**
 * Компактная сериализация позы/трека для localStorage: прореживание до ≤720 точек,
 * округление значений и жёсткий предел размера JSON (защита от квоты на длинных видео).
 */
export function serializePoseTrack(frames: CvAnalysisResult['frames']): string {
  const maxPoints = 720;
  const maxChars = 96_000;
  const build = (stride: number) => {
    const out: Array<{ t: number; barX: number; barY: number; angles: Partial<Record<string, number>> }> = [];
    for (let i = 0; i < frames.length; i += stride) {
      const f = frames[i];
      const angles: Record<string, number> = {};
      for (const [k, v] of Object.entries(f.angles)) {
        if (typeof v === 'number' && Number.isFinite(v)) angles[k] = Math.round(v * 10) / 10;
      }
      out.push({
        t: Math.round(f.tMs),
        barX: Math.round(f.barXCm * 10) / 10,
        barY: Math.round(f.barYCm * 10) / 10,
        angles,
      });
    }
    return out;
  };
  let stride = Math.max(1, Math.ceil(frames.length / maxPoints));
  let compact = build(stride);
  let json = JSON.stringify(compact);
  // Если даже после прореживания JSON превышает бюджет — увеличиваем шаг.
  while (json.length > maxChars && compact.length > 1) {
    stride = Math.ceil(stride * Math.max(1.25, json.length / maxChars));
    compact = build(stride);
    json = JSON.stringify(compact);
  }
  return json;
}

export function saveAnalysisSession(input: SaveAnalysisInput): {
  session: VideoAnalysisSessionRecord;
  reps: RepMetricRecord[];
} {
  migrateBiomechStore();
  const now = input.createdAt ?? Date.now();
  const id = input.id ?? `bio_ses_${now}_${Math.floor(input.loadWeightKg * 10)}`;
  const muscleSummary: Record<string, number> = {};
  for (const f of input.result.frames) {
    for (const [b, a] of Object.entries(f.activations)) {
      muscleSummary[b] = Math.max(muscleSummary[b] ?? 0, a);
    }
  }
  const session: VideoAnalysisSessionRecord = {
    id,
    exercise_id: input.exercise.id,
    workout_log_id: input.workoutLogId ?? null,
    video_local_uri: input.videoLocalUri,
    secondary_video_local_uri: input.secondaryVideoLocalUri ?? null,
    plane: input.plane,
    discipline_profile: input.discipline,
    is_lengthened_partials: input.lengthenedPartials ? 1 : 0,
    load_weight_kg: input.loadWeightKg,
    total_score: input.result.score.total,
    sub_scores_json: JSON.stringify(input.result.score.components),
    pose_track_json: serializePoseTrack(input.result.frames),
    detected_errors_json: JSON.stringify(input.result.defects),
    vbt_summary_json: JSON.stringify({
      meanConcentricVelocityMps: input.result.vbt.meanConcentricVelocityMps,
      peakConcentricVelocityMps: input.result.vbt.peakConcentricVelocityMps,
      velocityLossPct: input.result.vbt.velocityLossPct,
      estimated1RMKg: input.result.vbt.estimated1RMKg,
      rirEstimate: input.result.vbt.rirEstimate,
      reps: input.result.vbt.reps.length,
    }),
    muscle_load_summary_json: JSON.stringify(muscleSummary),
    discipline_metrics_json: input.disciplineMetrics ? JSON.stringify(input.disciplineMetrics) : null,
    equipment_json: input.equipment ? JSON.stringify(input.equipment) : null,
    manual_overrides_json: input.manualOverrides ? JSON.stringify(input.manualOverrides) : null,
    frame_timestamps_mode: 'PTS_VFR',
    created_at: now,
    sync_status: 'LOCAL_ONLY',
    is_golden_reference: input.golden ? 1 : 0,
    bilateral_asymmetry_json: JSON.stringify(input.result.bilateral),
    cop_balance_json: JSON.stringify(input.result.cop),
    coach_verdict_json: JSON.stringify(input.result.verdict),
  };

  const reps: RepMetricRecord[] = input.result.vbt.reps.map((r) => {
    const repFrames = input.result.frames.filter((f) => f.tMs >= r.startMs && f.tMs <= r.endMs);
    // Реальная угловая амплитуда повтора по основному суставу паттерна (без синтетических переводов см→°).
    const primaryJoint = primaryJointForPattern(input.exercise.kinematic_model.pattern);
    const jointAngles = repFrames
      .map((f) => f.angles[primaryJoint])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const romDeg =
      jointAngles.length > 1 ? Math.round((Math.max(...jointAngles) - Math.min(...jointAngles)) * 10) / 10 : 0;
    // SMH по реальным normLength пучка с максимальной средней активацией в окне повтора.
    let targetSmh: number | null = null;
    if (repFrames.length && input.exercise.muscle_bundles.length) {
      let bestBundle: string | null = null;
      let bestAct = -1;
      for (const b of input.exercise.muscle_bundles) {
        const mean = repFrames.reduce((s, f) => s + (f.activations[b.bundle_id] ?? 0), 0) / repFrames.length;
        if (mean > bestAct) {
          bestAct = mean;
          bestBundle = b.bundle_id;
        }
      }
      if (bestBundle) {
        const samples = repFrames
          .filter((f) => typeof f.bundleNormLengths?.[bestBundle as string] === 'number')
          .map((f) => ({
            phasePct: f.phasePct,
            timestampMs: f.tMs,
            activation: f.activations[bestBundle as string] ?? 0,
            normLength: f.bundleNormLengths![bestBundle as string],
            momentNm: f.dynamics.joints.KNEE.momentNm || f.dynamics.joints.HIP.momentNm,
          }));
        if (samples.length) {
          targetSmh = computeSmhIndex(samples, input.exercise.bb_profile.smh_fiber_length_threshold).smhIndex;
        }
      }
    }
    const mom = momentumWarningFromVbt(r, input.exercise.bb_profile.max_momentum_ratio_pct);
    return {
      id: `${id}_rep_${r.repIndex}`,
      session_id: id,
      rep_index: r.repIndex,
      start_ms: Math.round(r.startMs),
      bottom_ms: Math.round(r.bottomMs),
      end_ms: Math.round(r.endMs),
      eccentric_ms: r.eccentricMs,
      pause_bottom_ms: r.pauseBottomMs,
      concentric_ms: r.concentricMs,
      mcv_mps: r.mcvMps,
      pcv_mps: r.pcvMps,
      peak_power_watts: r.peakPowerW,
      sticking_point_pct: r.stickingPointPct,
      bar_drift_cm: r.barDriftCm,
      rom_deg: romDeg,
      smh_index: targetSmh,
      momentum_ratio: mom.ratioPct,
      judge_verdict: input.result.score.total >= 80 ? 'GOOD_LIFT' : 'NEEDS_WORK',
      rep_score: input.result.score.total,
    };
  });

  // Атомарная запись: сессия + повторы (rollback при ошибке квоты).
  const prevSessionsRaw = safeGet(STORE_KEYS.sessions);
  const prevRepsRaw = safeGet(STORE_KEYS.reps);
  try {
    const sessions = [...loadSessions().filter((s) => s.id !== id), session];
    const allReps = [...loadRepMetrics().filter((r) => r.session_id !== id), ...reps];
    localStorage.setItem(STORE_KEYS.sessions, JSON.stringify(sessions));
    localStorage.setItem(STORE_KEYS.reps, JSON.stringify(allReps));
  } catch (e) {
    try {
      if (prevSessionsRaw == null) localStorage.removeItem(STORE_KEYS.sessions);
      else localStorage.setItem(STORE_KEYS.sessions, prevSessionsRaw);
      if (prevRepsRaw == null) localStorage.removeItem(STORE_KEYS.reps);
      else localStorage.setItem(STORE_KEYS.reps, prevRepsRaw);
    } catch {
      /* rollback невозможен */
    }
    throw e;
  }
  appendDiaryEntry({ session, reps, exerciseName: input.exercise.name_ru });
  if (input.golden) setGoldenReference(id);
  return { session, reps };
}

function safeGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function deleteSession(id: string): boolean {
  const sessions = loadSessions();
  const next = sessions.filter((s) => s.id !== id);
  if (next.length === sessions.length) return false;
  writeJson(STORE_KEYS.sessions, next);
  writeJson(
    STORE_KEYS.reps,
    loadRepMetrics().filter((r) => r.session_id !== id),
  );
  if (getGoldenReference()?.sessionId === id) clearGoldenReference();
  writeJson(
    STORE_KEYS.diary,
    loadDiaryEntries().filter((d) => d.sessionId !== id),
  );
  return true;
}

export function updateSessionSyncStatus(id: string, status: SyncStatus): boolean {
  const sessions = loadSessions();
  const s = sessions.find((x) => x.id === id);
  if (!s) return false;
  s.sync_status = status;
  return writeJson(STORE_KEYS.sessions, sessions);
}

// ── Golden Reference ────────────────────────────────────────────────────

export function setGoldenReference(sessionId: string): boolean {
  const sessions = loadSessions();
  if (!sessions.some((s) => s.id === sessionId)) return false;
  for (const s of sessions) s.is_golden_reference = s.id === sessionId ? 1 : 0;
  writeJson(STORE_KEYS.sessions, sessions);
  writeJson(STORE_KEYS.golden, { sessionId, setAt: Date.now() });
  return true;
}

export function getGoldenReference(): { sessionId: string; setAt: number } | null {
  const g = readJson<{ sessionId: string; setAt: number } | null>(STORE_KEYS.golden, null);
  if (g && loadSessions().some((s) => s.id === g.sessionId)) return g;
  const fromSession = loadSessions().find((s) => s.is_golden_reference === 1);
  return fromSession ? { sessionId: fromSession.id, setAt: fromSession.created_at } : null;
}

export function clearGoldenReference(): void {
  writeJson(STORE_KEYS.golden, null);
  const sessions = loadSessions();
  for (const s of sessions) s.is_golden_reference = 0;
  writeJson(STORE_KEYS.sessions, sessions);
}

// ── Дневник биомеханики ────────────────────────────────────────────────

function appendDiaryEntry(input: {
  session: VideoAnalysisSessionRecord;
  reps: RepMetricRecord[];
  exerciseName?: string;
}): void {
  const entries = loadDiaryEntries();
  const entry: BiomechDiaryEntry = {
    id: `diary_${input.session.id}`,
    sessionId: input.session.id,
    exerciseId: input.session.exercise_id,
    exerciseName: input.exerciseName || input.session.exercise_id,
    createdAt: input.session.created_at,
    totalScore: input.session.total_score,
    grade:
      input.session.total_score >= 90
        ? 'A'
        : input.session.total_score >= 80
          ? 'B'
          : input.session.total_score >= 65
            ? 'C'
            : 'D',
    loadKg: input.session.load_weight_kg,
    meanMcv: input.reps.length
      ? Math.round((input.reps.reduce((s, r) => s + r.mcv_mps, 0) / input.reps.length) * 100) / 100
      : 0,
    velocityLossPct:
      input.reps.length > 1 ? velocityLossPct(input.reps[0].mcv_mps, input.reps[input.reps.length - 1].mcv_mps) : 0,
    barDriftMaxCm: Math.max(0, ...input.reps.map((r) => r.bar_drift_cm)),
    golden: input.session.is_golden_reference === 1,
    verdict: parseVerdict(input.session.coach_verdict_json),
  };
  writeJson(
    STORE_KEYS.diary,
    [...entries.filter((e) => e.sessionId !== entry.sessionId), entry].sort((a, b) => b.createdAt - a.createdAt),
  );
}

function parseVerdict(s: string | null): { plus: string; loss: string; cue: string } {
  if (!s) return { plus: '', loss: '', cue: '' };
  try {
    const v = JSON.parse(s);
    return { plus: v.plus ?? '', loss: v.loss ?? '', cue: v.cue ?? '' };
  } catch {
    return { plus: '', loss: '', cue: '' };
  }
}

export function loadDiaryEntries(): BiomechDiaryEntry[] {
  const raw = readJson<BiomechDiaryEntry[]>(STORE_KEYS.diary, []);
  return Array.isArray(raw) ? raw : [];
}

// ── Closed-Loop с «Интеллектуальными тренировками» (ТЗ 7.8) ─────────────

/**
 * Фактический недельный тоннаж по пучкам: сессия * вес * повторы * доля активации пучка
 * (взвешенные коэффициенты нагрузки на конкретные пучки, а не номинальная карточка).
 */
export function computeWeeklyBundleTonnage(sinceMs?: number): Record<string, number> {
  const cutoff = sinceMs ?? Date.now() - 7 * 24 * 3600 * 1000;
  const sessions = loadSessions().filter((s) => s.created_at >= cutoff);
  const out: Record<string, number> = {};
  for (const s of sessions) {
    const reps = loadRepMetrics(s.id);
    const repCount = Math.max(1, reps.length);
    let muscle: Record<string, number> = {};
    try {
      muscle = JSON.parse(s.muscle_load_summary_json || '{}');
    } catch {
      muscle = {};
    }
    for (const [bundle, act] of Object.entries(muscle)) {
      const a = Math.max(0, Math.min(1, Number(act) || 0));
      if (a <= 0) continue;
      out[bundle] = (out[bundle] ?? 0) + s.load_weight_kg * repCount * a;
    }
  }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 10) / 10;
  return out;
}

/** Авторегуляция по VBT: Velocity Loss % и «1ПМ дня» → рекомендация веса/повторов/RIR. */
export function computeVbtAutoregulation(input: {
  currentLoadKg: number;
  velocityLossPct: number;
  estimated1RMKg?: number;
  targetRir?: number;
}): { recommendedLoadKg: number; recommendedRir: number; deltaPct: number; note: string } {
  const vl = Math.max(0, input.velocityLossPct);
  const targetRir = input.targetRir ?? 2;
  let deltaPct = 0;
  if (vl > 30) deltaPct = -7.5;
  else if (vl > 22) deltaPct = -5;
  else if (vl > 15) deltaPct = -2.5;
  else if (vl < 8) deltaPct = 2.5;
  else deltaPct = 0;
  let recommendedLoadKg = Math.round((input.currentLoadKg * (1 + deltaPct / 100)) / 2.5) * 2.5;
  if (input.estimated1RMKg && input.estimated1RMKg > 0 && recommendedLoadKg > input.estimated1RMKg * 0.95) {
    recommendedLoadKg = Math.floor((input.estimated1RMKg * 0.95) / 2.5) * 2.5;
  }
  const recommendedRir = Math.min(4, targetRir + (vl > 25 ? 1 : 0));
  return {
    recommendedLoadKg,
    recommendedRir,
    deltaPct,
    note:
      vl > 22
        ? `Потеря скорости ${vl.toFixed(0)}% — снизить вес на ${Math.abs(deltaPct)}% и/или убрать повтор`
        : vl < 8
          ? `Потеря скорости ${vl.toFixed(0)}% — запас велик, можно добавить ${deltaPct}% веса`
          : `Потеря скорости ${vl.toFixed(0)}% в целевом коридоре — вес оставить`,
  };
}

/** Сводка замкнутого контура: тоннаж по пучкам, тренд оценок/скорости, авторегуляция. */
export function buildLoopSummary(): BiomechLoopSummary {
  const sessions = [...loadSessions()].sort((a, b) => a.created_at - b.created_at);
  const weekly = computeWeeklyBundleTonnage();
  const scores = sessions.map((s) => s.total_score);
  const velocities = sessions.map((s) => {
    try {
      return Number(JSON.parse(s.vbt_summary_json || '{}').meanConcentricVelocityMps) || 0;
    } catch {
      return 0;
    }
  });
  let autoregulation: BiomechLoopSummary['autoregulation'] = null;
  const last = sessions[sessions.length - 1];
  if (last) {
    let vbt: Record<string, number> = {};
    try {
      vbt = JSON.parse(last.vbt_summary_json || '{}');
    } catch {
      vbt = {};
    }
    autoregulation = computeVbtAutoregulation({
      currentLoadKg: last.load_weight_kg,
      velocityLossPct: vbt.velocityLossPct ?? 0,
      estimated1RMKg: vbt.estimated1RMKg,
    });
  }
  return {
    weeklyBundleTonnageKg: weekly,
    sessionsCount: sessions.length,
    avgScore: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0,
    scoreTrend: scores,
    velocityTrend: velocities.map((v) => Math.round(v * 100) / 100),
    goldenSessionId: getGoldenReference()?.sessionId ?? null,
    autoregulation,
  };
}

/** Сравнение «До/После» по двум сессиям (ТЗ 7.5). */
export function compareSessions(
  beforeId: string,
  afterId: string,
): {
  scoreDelta: number;
  velocityDeltaPct: number;
  driftDeltaCm: number;
  loadDeltaKg: number;
  note: string;
} | null {
  const before = getSession(beforeId);
  const after = getSession(afterId);
  if (!before || !after) return null;
  const parseM = (s: string) => {
    try {
      return Number(JSON.parse(s || '{}').meanConcentricVelocityMps) || 0;
    } catch {
      return 0;
    }
  };
  const vBefore = parseM(before.session.vbt_summary_json);
  const vAfter = parseM(after.session.vbt_summary_json);
  const driftBefore = Math.max(0, ...before.reps.map((r) => r.bar_drift_cm));
  const driftAfter = Math.max(0, ...after.reps.map((r) => r.bar_drift_cm));
  return {
    scoreDelta: Math.round((after.session.total_score - before.session.total_score) * 10) / 10,
    velocityDeltaPct: vBefore > 0 ? Math.round(((vAfter - vBefore) / vBefore) * 1000) / 10 : 0,
    driftDeltaCm: Math.round((driftAfter - driftBefore) * 10) / 10,
    loadDeltaKg: Math.round((after.session.load_weight_kg - before.session.load_weight_kg) * 10) / 10,
    note: 'Сравнение сессий: разные веса/ракурсы учитывайте при интерпретации динамики.',
  };
}

/** Резервная копия/восстановление биомеханики (локально, без сети). */
export function exportBiomechBackup(): string {
  return JSON.stringify({
    schemaVersion: BIOMECH_SCHEMA_VERSION,
    exportedAt: Date.now(),
    anthropometry: loadAnthropometryRecords(),
    sessions: loadSessions(),
    reps: loadRepMetrics(),
    diary: loadDiaryEntries(),
    golden: getGoldenReference(),
    exerciseConfigs: loadExerciseConfigRecords(),
  });
}

export function importBiomechBackup(json: string): boolean {
  try {
    const data = JSON.parse(json) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    if (typeof data.schemaVersion === 'number' && data.schemaVersion > BIOMECH_SCHEMA_VERSION) {
      return false; // бэкап из будущей версии схемы несовместим
    }
    const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
    const validArray = (v: unknown, check: (r: Record<string, unknown>) => boolean): v is unknown[] =>
      Array.isArray(v) && v.every((item) => isRecord(item) && check(item));
    const writes: Array<{ key: string; value: unknown }> = [];
    if (data.anthropometry !== undefined) {
      if (
        !validArray(
          data.anthropometry,
          (r) =>
            typeof r.user_id === 'string' &&
            typeof r.height_cm === 'number' &&
            Number.isFinite(r.height_cm) &&
            typeof r.body_weight_kg === 'number' &&
            Number.isFinite(r.body_weight_kg),
        )
      )
        return false;
      writes.push({ key: STORE_KEYS.anthropometry, value: data.anthropometry });
    }
    if (data.sessions !== undefined) {
      if (
        !validArray(
          data.sessions,
          (r) =>
            typeof r.id === 'string' &&
            typeof r.exercise_id === 'string' &&
            typeof r.created_at === 'number' &&
            typeof r.pose_track_json === 'string',
        )
      )
        return false;
      writes.push({ key: STORE_KEYS.sessions, value: data.sessions });
    }
    if (data.reps !== undefined) {
      if (!validArray(data.reps, (r) => typeof r.id === 'string' && typeof r.session_id === 'string')) return false;
      writes.push({ key: STORE_KEYS.reps, value: data.reps });
    }
    if (data.diary !== undefined) {
      if (!validArray(data.diary, (r) => typeof r.id === 'string' && typeof r.sessionId === 'string')) return false;
      writes.push({ key: STORE_KEYS.diary, value: data.diary });
    }
    if (data.golden !== undefined && data.golden !== null) {
      if (!isRecord(data.golden) || typeof data.golden.sessionId !== 'string') return false;
      writes.push({ key: STORE_KEYS.golden, value: data.golden });
    }
    if (data.exerciseConfigs !== undefined) {
      if (
        !validArray(
          data.exerciseConfigs,
          (r) => typeof r.id === 'string' && typeof r.slug === 'string' && typeof r.json_payload === 'string',
        )
      )
        return false;
      writes.push({ key: STORE_KEYS.exerciseConfigs, value: data.exerciseConfigs });
    }
    if (!writes.length) return false;
    // Атомарность: снимаем снимки предыдущих значений и откатываем при неудачной записи/квоте.
    const prev = writes.map((w) => ({ key: w.key, raw: safeGet(w.key) }));
    for (const w of writes) {
      if (!writeJson(w.key, w.value)) {
        for (const p of prev) {
          try {
            if (p.raw == null) localStorage.removeItem(p.key);
            else localStorage.setItem(p.key, p.raw);
          } catch {
            /* rollback невозможен */
          }
        }
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

// Совместимость с типами, используемыми в UI-симуляторе (без хранения).
export function summarizeCurveForDiary(curve: SimulationCurve): {
  peakKneeMomentNm: number;
  peakHipMomentNm: number;
  peakShearN: number;
  topBundleId: string | null;
} {
  let topId: string | null = null;
  let topVal = 0;
  for (const [id, s] of Object.entries(curve.muscleSummaries)) {
    if (s.peakActivation > topVal) {
      topVal = s.peakActivation;
      topId = id;
    }
  }
  return {
    peakKneeMomentNm: curve.peakKneeMomentNm,
    peakHipMomentNm: curve.peakHipMomentNm,
    peakShearN: curve.peakL4l5ShearN,
    topBundleId: topId,
  };
}
