/**
 * exercises.ts — офлайн-каталог 32 конфигураций упражнений (JSON, ТЗ 8.3 / 10.1),
 * валидация, фильтрация по дисциплине/плоскости и Custom Exercise Builder
 * (сохранение пользовательских пресетов в локальный JSON-ключ).
 */
import raw from '../../data/biomechanics/exercises.json';
import { resolveAnyExerciseToBiomechConfig, resolveKnownCatalogExerciseToBiomechConfig } from './catalog-3d-adapter';
import type { DisciplineProfile, ExerciseBiomechanicsConfig, JointKey, LoadSourceType, Plane } from './types';

const CATALOG_KEY = 'he_biomech_custom_exercises_v1';
/** Ключ таблицы exercise_biomechanics_config в localStorage (совпадает со STORE_KEYS.exerciseConfigs). */
const STORED_CONFIG_KEY = 'he_biomech_exercise_configs_v1';

export interface ExerciseCatalogFile {
  schemaVersion: number;
  generatedBy: string;
  count: number;
  exercises: ExerciseBiomechanicsConfig[];
}

const BUILTIN_FILE = raw as unknown as ExerciseCatalogFile;

export function getBuiltinExercises(): ExerciseBiomechanicsConfig[] {
  return BUILTIN_FILE.exercises;
}

export function getBuiltinCatalogInfo(): { count: number; schemaVersion: number; generatedBy: string } {
  return {
    count: BUILTIN_FILE.count,
    schemaVersion: BUILTIN_FILE.schemaVersion,
    generatedBy: BUILTIN_FILE.generatedBy,
  };
}

/** Читает пользовательские пресеты из localStorage (безопасно, без падений в Node). */
export function loadCustomExercises(): ExerciseBiomechanicsConfig[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem(CATALOG_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.slug === 'string');
  } catch {
    return [];
  }
}

export function saveCustomExercises(list: ExerciseBiomechanicsConfig[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CATALOG_KEY, JSON.stringify(list));
  } catch {
    /* квота/приватный режим — не роняем UI */
  }
}

/** Конфигурации из таблицы exercise_biomechanics_config (OTA-обновления, версии). */
function loadStoredExerciseConfigs(): ExerciseBiomechanicsConfig[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const records = JSON.parse(localStorage.getItem(STORED_CONFIG_KEY) || '[]');
    if (!Array.isArray(records)) return [];
    const out: ExerciseBiomechanicsConfig[] = [];
    for (const r of records) {
      if (!r || typeof r.json_payload !== 'string') continue;
      try {
        const cfg = JSON.parse(r.json_payload) as ExerciseBiomechanicsConfig;
        if (cfg && typeof cfg.id === 'string' && typeof cfg.slug === 'string') out.push(cfg);
      } catch {
        /* битая запись пропускается */
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function getExerciseCatalog(): ExerciseBiomechanicsConfig[] {
  const merged = new Map<string, ExerciseBiomechanicsConfig>();
  for (const e of getBuiltinExercises()) merged.set(e.id, e);
  for (const e of loadCustomExercises()) merged.set(e.id, e);
  // OTA/сохранённые конфигурации применяются, если их версия не ниже текущей.
  for (const e of loadStoredExerciseConfigs()) {
    const existing = [...merged.values()].find((x) => x.id === e.id || x.slug === e.slug);
    if (!existing) {
      merged.set(e.id, e);
      continue;
    }
    if ((e.version || 0) >= (existing.version || 0)) {
      if (existing.id !== e.id) merged.delete(existing.id);
      merged.set(e.id, e);
    }
  }
  return [...merged.values()];
}

export function getExerciseBySlug(slug: string): ExerciseBiomechanicsConfig | undefined {
  const direct = getExerciseCatalog().find((e) => e.slug === slug);
  if (direct) return direct;
  return resolveKnownCatalogExerciseToBiomechConfig(slug);
}

/** Возвращает конфигурацию из каталога или гарантированно синтезирует её для любого slug/catalogId. */
export function getExerciseOrSynthesizeBySlug(slug: string): ExerciseBiomechanicsConfig {
  return getExerciseBySlug(slug) ?? resolveAnyExerciseToBiomechConfig(slug);
}

export function getExerciseById(id: string): ExerciseBiomechanicsConfig | undefined {
  return getExerciseCatalog().find((e) => e.id === id);
}

export function listExercises(filter?: {
  discipline?: DisciplineProfile;
  plane?: Plane | 'SAGITTAL' | 'FRONTAL' | 'BOTH';
  category?: string;
  customOnly?: boolean;
}): ExerciseBiomechanicsConfig[] {
  return getExerciseCatalog().filter((e) => {
    if (filter?.discipline && !e.supported_disciplines.includes(filter.discipline)) return false;
    if (filter?.plane) {
      const planes = new Set<string>([...e.planes, e.plane_support]);
      if (!planes.has(filter.plane)) return false;
    }
    if (filter?.category && e.category !== filter.category) return false;
    if (filter?.customOnly && !e.isCustom) return false;
    return true;
  });
}

export function listCategories(): Array<{ id: string; count: number }> {
  const map = new Map<string, number>();
  for (const e of getExerciseCatalog()) map.set(e.category, (map.get(e.category) || 0) + 1);
  return [...map.entries()].map(([id, count]) => ({ id, count }));
}

export interface ValidationIssue {
  field: string;
  message: string;
}
export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

const VALID_JOINTS: ReadonlySet<string> = new Set<JointKey>([
  'ANKLE',
  'KNEE',
  'HIP',
  'LUMBAR_L4_L5',
  'SHOULDER',
  'ELBOW',
  'WRIST',
]);

/** Валидация JSON-конфигурации упражнения по контракту ТЗ 8.3. */
export function validateExerciseConfig(cfg: Partial<ExerciseBiomechanicsConfig> | null | undefined): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!cfg || typeof cfg !== 'object')
    return { valid: false, issues: [{ field: '$', message: 'конфигурация не объект' }] };
  if (!cfg.id) issues.push({ field: 'id', message: 'id обязателен' });
  if (!cfg.slug) issues.push({ field: 'slug', message: 'slug обязателен' });
  if (!cfg.name_ru) issues.push({ field: 'name_ru', message: 'name_ru обязателен' });
  if (!(Number.isFinite(cfg.version) && (cfg.version as number) >= 1))
    issues.push({ field: 'version', message: 'version >= 1' });
  if (!Array.isArray(cfg.planes) || cfg.planes.length === 0)
    issues.push({ field: 'planes', message: 'planes не пуст' });
  if (!cfg.kinematic_model) issues.push({ field: 'kinematic_model', message: 'кинематическая модель обязательна' });
  if (!Array.isArray(cfg.active_joints) || cfg.active_joints.length === 0) {
    issues.push({ field: 'active_joints', message: 'нужен хотя бы один сустав' });
  } else {
    for (const [i, j] of cfg.active_joints.entries()) {
      if (!VALID_JOINTS.has(j.joint))
        issues.push({ field: `active_joints[${i}].joint`, message: `неизвестный сустав ${j.joint}` });
      if (!(j.min_deg < j.max_deg))
        issues.push({ field: `active_joints[${i}]`, message: 'min_deg должно быть < max_deg' });
      if (j.target_bottom_deg != null && (j.target_bottom_deg < j.min_deg || j.target_bottom_deg > j.max_deg)) {
        issues.push({ field: `active_joints[${i}].target_bottom_deg`, message: 'цель вне диапазона' });
      }
    }
  }
  if (!Array.isArray(cfg.muscle_bundles) || cfg.muscle_bundles.length === 0) {
    issues.push({ field: 'muscle_bundles', message: 'нужен хотя бы один мышечный пучок' });
  } else {
    for (const [i, b] of cfg.muscle_bundles.entries()) {
      if (!b.bundle_id) issues.push({ field: `muscle_bundles[${i}].bundle_id`, message: 'bundle_id обязателен' });
      if (!(b.pcsa_weight > 0)) issues.push({ field: `muscle_bundles[${i}].pcsa_weight`, message: 'pcsa_weight > 0' });
      if (!Array.isArray(b.moment_arm_curve) || b.moment_arm_curve.length === 0) {
        issues.push({ field: `muscle_bundles[${i}].moment_arm_curve`, message: 'кривая моментного плеча обязательна' });
      }
      if (!Array.isArray(b.length_tension_curve) || b.length_tension_curve.length === 0) {
        issues.push({ field: `muscle_bundles[${i}].length_tension_curve`, message: 'кривая сила–длина обязательна' });
      }
    }
  }
  const w = cfg.scoring_weights;
  if (!w) issues.push({ field: 'scoring_weights', message: 'веса обязательны' });
  else {
    const sum = w.trajectory + w.safety + w.rom + w.load_distribution + w.tempo_control;
    if (!Number.isFinite(sum) || Math.abs(sum - 1) > 0.02)
      issues.push({ field: 'scoring_weights', message: `сумма весов = ${sum}, ожидается 1.0` });
  }
  if (cfg.error_rules) {
    if (!(cfg.error_rules.butt_wink_delta_deg > 0))
      issues.push({ field: 'error_rules.butt_wink_delta_deg', message: '> 0' });
    if (!(cfg.error_rules.max_shear_force_newtons > 0))
      issues.push({ field: 'error_rules.max_shear_force_newtons', message: '> 0' });
  } else issues.push({ field: 'error_rules', message: 'error_rules обязательны' });
  if (!cfg.kinematic_model?.jointCurves?.length)
    issues.push({ field: 'kinematic_model.jointCurves', message: 'нужна хотя бы одна кривая сустава' });
  return { valid: issues.length === 0, issues };
}

export interface CustomExerciseInput {
  nameRu: string;
  baseSlug?: string;
  loadType?: LoadSourceType;
  /** Угол наклона направляющих/рычага, 0–90° (Гакк 35–50°, Смит и т.д.). */
  guideAngleDeg?: number;
  /** Координаты оси вращения рычага (см). */
  leverPivotCm?: { x: number; y: number };
  /** Точка приложения нагрузки. */
  barAttach?: ExerciseBiomechanicsConfig['kinematic_model']['barAttach'];
  /** Переопределение активных суставов/углов. */
  jointOverrides?: Array<{ joint: JointKey; startDeg: number; bottomDeg: number; endDeg: number }>;
  /** Целевые пучки для модификаторов. */
  targetBundles?: string[];
  guideSlug?: string;
}

/**
 * Custom Exercise Builder (ТЗ 3.2): создаёт пользовательский пресет на базе
 * эталонной конфигурации с линейными направляющими / осью рычага и сохраняет в JSON.
 */
export function createCustomExercise(input: CustomExerciseInput): ExerciseBiomechanicsConfig {
  const base = getExerciseBySlug(input.baseSlug || 'barbell_back_squat_high_bar') ?? getBuiltinExercises()[0];
  const slugBase = (input.nameRu || 'custom')
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const id = `ex_custom_${Date.now().toString(36)}_${Math.abs(hashString(input.nameRu + slugBase)).toString(36)}`;
  const slug = `custom_${slugBase || 'exercise'}_${Math.abs(hashString(id)).toString(36).slice(0, 5)}`;
  const guideAngleDeg = clampNum(input.guideAngleDeg, 0, 90, 45);
  const loadType = input.loadType ?? (input.guideAngleDeg != null ? 'LEVER_MACHINE' : base.load_source.type);
  const cfg: ExerciseBiomechanicsConfig = JSON.parse(JSON.stringify(base));
  cfg.id = id;
  cfg.slug = slug;
  cfg.name_ru = input.nameRu.trim() || 'Пользовательское упражнение';
  cfg.name_en = cfg.name_ru;
  cfg.category = 'custom';
  cfg.isCustom = true;
  cfg.createdAt = Date.now();
  cfg.load_source = {
    type: loadType,
    supported_types: Array.from(new Set([loadType, 'FREE_WEIGHT', 'CABLE_PULLEY', 'LEVER_MACHINE'])),
    pulley_origin_cm: input.leverPivotCm
      ? { x: input.leverPivotCm.x, y: input.leverPivotCm.y }
      : base.load_source.pulley_origin_cm,
  };
  // Угол линейных направляющих / оси рычага влияет на вектор силы (simulator.forceDirection).
  // Базовый паттерн движения (squat/hinge/...) сохраняем: от него зависят ROM/скоринг/Safe Zone.
  cfg.kinematic_model = {
    ...cfg.kinematic_model,
    pattern: base.kinematic_model.pattern,
  };
  if (input.guideAngleDeg != null) {
    cfg.kinematic_model.guideAngleDeg = guideAngleDeg;
  }
  if (input.leverPivotCm) {
    // Точка ролика/оси хранится в координатах нагрузки (см).
    cfg.load_source.pulley_origin_cm = { x: input.leverPivotCm.x, y: input.leverPivotCm.y };
  }
  if (input.barAttach) cfg.kinematic_model.barAttach = input.barAttach;
  if (input.jointOverrides?.length) {
    const byJoint = new Map(input.jointOverrides.map((j) => [j.joint, j]));
    cfg.kinematic_model.jointCurves = cfg.kinematic_model.jointCurves.map((c) => {
      const ov = byJoint.get(c.joint);
      return ov ? { ...c, startDeg: ov.startDeg, bottomDeg: ov.bottomDeg, endDeg: ov.endDeg } : c;
    });
    cfg.active_joints = cfg.active_joints.map((aj) => {
      const ov = byJoint.get(aj.joint);
      return ov ? { ...aj, target_bottom_deg: ov.bottomDeg } : aj;
    });
  }
  if (input.targetBundles?.length) {
    const wanted = new Set(input.targetBundles);
    cfg.muscle_bundles = cfg.muscle_bundles.filter((b) => wanted.has(b.bundle_id));
    if (!cfg.muscle_bundles.length) cfg.muscle_bundles = JSON.parse(JSON.stringify(base.muscle_bundles));
  }
  if (loadType === 'LEVER_MACHINE' || loadType === 'CABLE_PULLEY') {
    cfg.supported_disciplines = Array.from(
      new Set([...base.supported_disciplines, 'BODYBUILDING']),
    ) as DisciplineProfile[];
  }
  return cfg;
}

export function saveCustomExercise(cfg: ExerciseBiomechanicsConfig): ExerciseBiomechanicsConfig {
  const list = loadCustomExercises().filter((e) => e.id !== cfg.id);
  list.push(cfg);
  saveCustomExercises(list);
  return cfg;
}

export function deleteCustomExercise(id: string): boolean {
  const list = loadCustomExercises();
  const next = list.filter((e) => e.id !== id);
  if (next.length === list.length) return false;
  saveCustomExercises(next);
  return true;
}

/** Экспорт каталога (bundled + custom) в JSON-строку для бэкапа. */
export function exportCatalogJson(): string {
  return JSON.stringify(
    { schemaVersion: 1, count: getExerciseCatalog().length, exercises: getExerciseCatalog() },
    null,
    2,
  );
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}
function clampNum(v: unknown, lo: number, hi: number, fb: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
}
