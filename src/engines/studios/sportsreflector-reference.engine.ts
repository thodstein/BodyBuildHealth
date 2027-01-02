/**
 * sportsreflector-reference.engine.ts — VX-02/VX-03: справочник SportsReflector Open (108 упражнений).
 *
 * Источник данных: src/data/sportsreflector/form-faults.json и exercise-substitutions.json
 * (benjaminpires/sportsreflector-open-biomechanics, CC BY 4.0) + снимок полного набора медиа
 * src/data/sportsreflector/media-index.json (benjaminpires/sportsreflector-open-gym-animations,
 * CC BY 4.0: 108 оригинальных MP4 720×1280 + 108 постеров; public/exercise-media/sportsreflector/).
 *
 * Всё здесь — ОРИЕНТИР для тренера/каталога: golden ROM, правила ошибок (углы MediaPipe) и
 * сходство замен — эвристики донора, не физиологическая норма, не диагноз и не автоматическая
 * оценка техники пользователя. Модуль чистый: без сети, без чтения диска, без Date/Math.random;
 * данные статически импортированы и провалидированы при загрузке, функции возвращают копии.
 *
 * VX-03 (advisory integration): явная карта алиасов `SPORTSREFLECTOR_BME_SLUG_ALIASES` связывает
 * slug упражнений биомеханики (snake_case, 69 в src/data/biomechanics/exercises.json) со slug
 * справочника SportsReflector (kebab-case, 108) — точное пересечение slug равно 0. Карта только
 * для уверенных соответствий (движение + оборудование); несопоставленные slug остаются без
 * ориентира. `getSportsReflectorForBiomechanicsSlug` отдаёт копии faults/substitutes/упражнения
 * исключительно для справочной карточки в UI: математика оценки техники и What-If не меняется.
 */
import rawFormFaults from '../../data/sportsreflector/form-faults.json';
import rawSubstitutions from '../../data/sportsreflector/exercise-substitutions.json';
import rawMediaIndex from '../../data/sportsreflector/media-index.json';

export const SPORTSREFLECTOR_MEDIA_BASE = '/exercise-media/sportsreflector';
export const SPORTSREFLECTOR_SUBSTITUTION_DEFAULT_LIMIT = 5;

export interface SportsReflectorRomRange {
  min: number;
  max: number;
  rom: number;
}

export interface SportsReflectorFault {
  fault_id: string;
  name: string;
  /** low | medium | high по данным донора (неизвестное значение сохраняется как есть). */
  severity: string;
  primary_joint: string;
  golden_baseline_deg: Record<string, number>;
  detection_rule: string;
  visual_cue: string;
  coaching_fix: string;
  injury_risk_area: string;
  regression_slug: string;
}

export interface SportsReflectorSubstitute {
  slug: string;
  exercise: string;
  equipment: string;
  group: string;
  movement_pattern: string;
  similarity_score: number;
  biomechanical_rom_similarity: number;
  muscle_overlap_score: number;
  swap_tags: string[];
  page_url: string;
  embed_url: string;
}

export interface SportsReflectorExercise {
  slug: string;
  exercise: string;
  equipment: string;
  group: string;
  movement_pattern: string;
  primary_highlight: string;
  page_url: string;
  embed_url: string;
  ai_form_score_url: string;
  golden_rom_deg: Record<string, SportsReflectorRomRange>;
  faults: SportsReflectorFault[];
  substitutes: SportsReflectorSubstitute[];
}

export interface SportsReflectorMediaItem {
  slug: string;
  exercise: string;
  category: string;
  equipment: string;
  group: string;
  camera: string;
  primaryHighlight: string;
  secondaryHighlight: string;
  /** Относительный путь внутри public/exercise-media/sportsreflector (например, videos/<slug>.mp4). */
  video: string;
  poster: string;
  /** Готовый URL для <video src>/<img src> (от корня приложения). */
  videoUrl: string;
  posterUrl: string;
  videoBytes: number;
  posterBytes: number;
  pageUrl: string;
  license: string;
  attribution: string;
}

export interface SportsReflectorSubstitutionOptions {
  /** Максимум замен (по умолчанию 5; 0 → пусто; отрицательное → пусто). */
  limit?: number;
  /** Фильтр по swap_tags (точное совпадение тега, регистр не важен). */
  swapTag?: string;
}

export interface SportsReflectorStats {
  exercises: number;
  faults: number;
  substitutions: number;
  patterns: number;
}

export interface SportsReflectorProvenance {
  readonly name: string;
  readonly donorRepo: string;
  readonly donorRepoUrl: string;
  readonly mediaRepo: string;
  readonly mediaRepoUrl: string;
  readonly sourceUrl: string;
  readonly license: string;
  readonly licenseUrl: string;
  readonly attribution: string;
  readonly disclaimer: string;
  readonly disclaimerShort: string;
}

export const SPORTSREFLECTOR_PROVENANCE: SportsReflectorProvenance = Object.freeze({
  name: 'SportsReflector Open',
  donorRepo: 'benjaminpires/sportsreflector-open-biomechanics',
  donorRepoUrl: 'https://github.com/benjaminpires/sportsreflector-open-biomechanics',
  mediaRepo: 'benjaminpires/sportsreflector-open-gym-animations',
  mediaRepoUrl: 'https://github.com/benjaminpires/sportsreflector-open-gym-animations',
  sourceUrl: 'https://sportsreflector.com/animations',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: '3D Exercise Animations by SportsReflector (https://sportsreflector.com/animations) — CC BY 4.0',
  disclaimer: 'Ориентир SportsReflector Open (CC BY 4.0); не диагноз и не автоматическая оценка техники.',
  disclaimerShort: 'ориентир, не диагноз и не оценка',
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sanitizeRomRange(raw: unknown): SportsReflectorRomRange | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.min !== 'number' || typeof raw.max !== 'number') return null;
  if (!Number.isFinite(raw.min) || !Number.isFinite(raw.max)) return null;
  const derivedRom = Math.abs(raw.max - raw.min);
  const rom = typeof raw.rom === 'number' && Number.isFinite(raw.rom) ? raw.rom : derivedRom;
  return { min: raw.min, max: raw.max, rom };
}

function sanitizeGoldenRomMap(raw: unknown): Record<string, SportsReflectorRomRange> {
  if (!isRecord(raw)) return {};
  const out: Record<string, SportsReflectorRomRange> = {};
  for (const key of Object.keys(raw)) {
    const range = sanitizeRomRange(raw[key]);
    if (range) out[key] = range;
  }
  return out;
}

function sanitizeBaselineDeg(raw: unknown): Record<string, number> {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  for (const key of Object.keys(raw)) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

function sanitizeFault(raw: unknown): SportsReflectorFault | null {
  if (!isRecord(raw)) return null;
  const faultId = asString(raw.fault_id);
  const name = asString(raw.name);
  if (!faultId && !name) return null;
  return {
    fault_id: faultId,
    name,
    severity: asString(raw.severity),
    primary_joint: asString(raw.primary_joint),
    golden_baseline_deg: sanitizeBaselineDeg(raw.golden_baseline_deg),
    detection_rule: asString(raw.detection_rule),
    visual_cue: asString(raw.visual_cue),
    coaching_fix: asString(raw.coaching_fix),
    injury_risk_area: asString(raw.injury_risk_area),
    regression_slug: asString(raw.regression_slug),
  };
}

function sanitizeSubstitute(raw: unknown): SportsReflectorSubstitute | null {
  if (!isRecord(raw)) return null;
  const slug = asString(raw.slug).trim();
  if (!slug) return null;
  return {
    slug,
    exercise: asString(raw.exercise, slug),
    equipment: asString(raw.equipment),
    group: asString(raw.group),
    movement_pattern: asString(raw.movement_pattern),
    similarity_score: asFiniteNumber(raw.similarity_score),
    biomechanical_rom_similarity: asFiniteNumber(raw.biomechanical_rom_similarity),
    muscle_overlap_score: asFiniteNumber(raw.muscle_overlap_score),
    swap_tags: asStringArray(raw.swap_tags),
    page_url: asString(raw.page_url),
    embed_url: asString(raw.embed_url),
  };
}

function emptyExercise(slug: string): SportsReflectorExercise {
  return {
    slug,
    exercise: slug,
    equipment: '',
    group: '',
    movement_pattern: '',
    primary_highlight: '',
    page_url: '',
    embed_url: '',
    ai_form_score_url: '',
    golden_rom_deg: {},
    faults: [],
    substitutes: [],
  };
}

interface SportsReflectorDataset {
  exercises: SportsReflectorExercise[];
  bySlug: Map<string, SportsReflectorExercise>;
  searchText: Map<string, string>;
  patterns: string[];
  faults: number;
  substitutions: number;
}

function buildDataset(rawFaults: unknown, rawSubs: unknown): SportsReflectorDataset {
  const bySlug = new Map<string, SportsReflectorExercise>();

  if (Array.isArray(rawFaults)) {
    for (const item of rawFaults) {
      if (!isRecord(item)) continue;
      const slug = asString(item.slug).trim();
      if (!slug || bySlug.has(slug)) continue;
      const faults: SportsReflectorFault[] = [];
      if (Array.isArray(item.faults)) {
        for (const rawFault of item.faults) {
          const fault = sanitizeFault(rawFault);
          if (fault) faults.push(fault);
        }
      }
      bySlug.set(slug, {
        slug,
        exercise: asString(item.exercise, slug),
        equipment: asString(item.equipment),
        group: asString(item.group),
        movement_pattern: asString(item.movement_pattern),
        primary_highlight: '',
        page_url: asString(item.page_url),
        embed_url: asString(item.embed_url),
        ai_form_score_url: asString(item.ai_form_score_url),
        golden_rom_deg: sanitizeGoldenRomMap(item.golden_rom_deg),
        faults,
        substitutes: [],
      });
    }
  }

  if (Array.isArray(rawSubs)) {
    for (const item of rawSubs) {
      if (!isRecord(item)) continue;
      const slug = asString(item.slug).trim();
      if (!slug) continue;
      let ex = bySlug.get(slug);
      if (!ex) {
        ex = emptyExercise(slug);
        ex.exercise = asString(item.exercise, slug);
        ex.equipment = asString(item.equipment);
        ex.group = asString(item.group);
        ex.movement_pattern = asString(item.movement_pattern);
        ex.page_url = asString(item.page_url);
        bySlug.set(slug, ex);
      } else {
        if (!ex.exercise || ex.exercise === slug) ex.exercise = asString(item.exercise, ex.exercise);
        if (!ex.equipment) ex.equipment = asString(item.equipment);
        if (!ex.group) ex.group = asString(item.group);
        if (!ex.movement_pattern) ex.movement_pattern = asString(item.movement_pattern);
        if (!ex.page_url) ex.page_url = asString(item.page_url);
      }
      ex.primary_highlight = asString(item.primary_highlight);
      const substitutes: SportsReflectorSubstitute[] = [];
      if (Array.isArray(item.substitutes)) {
        for (const rawSub of item.substitutes) {
          const sub = sanitizeSubstitute(rawSub);
          if (sub) substitutes.push(sub);
        }
      }
      ex.substitutes = substitutes;
    }
  }

  const exercises = Array.from(bySlug.values()).sort((a, b) => {
    const byName = compareText(a.exercise.toLowerCase(), b.exercise.toLowerCase());
    if (byName !== 0) return byName;
    return compareText(a.slug, b.slug);
  });
  const bySlugSorted = new Map<string, SportsReflectorExercise>();
  const searchText = new Map<string, string>();
  const patternSet = new Set<string>();
  let faults = 0;
  let substitutions = 0;
  for (const ex of exercises) {
    bySlugSorted.set(ex.slug, ex);
    faults += ex.faults.length;
    substitutions += ex.substitutes.length;
    if (ex.movement_pattern) patternSet.add(ex.movement_pattern);
    const haystackParts = [
      ex.slug,
      ex.exercise,
      ex.equipment,
      ex.group,
      ex.movement_pattern,
      ex.primary_highlight,
      ...ex.faults.map((f) => `${f.fault_id} ${f.name}`),
    ];
    searchText.set(ex.slug, normalizeSportsReflectorQuery(haystackParts.join(' ')));
  }
  const patterns = Array.from(patternSet).sort(compareText);
  return { exercises, bySlug: bySlugSorted, searchText, patterns, faults, substitutions };
}

const DATASET = buildDataset(rawFormFaults as unknown, rawSubstitutions as unknown);

function cloneFault(fault: SportsReflectorFault): SportsReflectorFault {
  return { ...fault, golden_baseline_deg: { ...fault.golden_baseline_deg } };
}

function cloneSubstitute(sub: SportsReflectorSubstitute): SportsReflectorSubstitute {
  return { ...sub, swap_tags: [...sub.swap_tags] };
}

function cloneExercise(ex: SportsReflectorExercise): SportsReflectorExercise {
  const golden: Record<string, SportsReflectorRomRange> = {};
  for (const key of Object.keys(ex.golden_rom_deg)) golden[key] = { ...ex.golden_rom_deg[key] };
  return {
    ...ex,
    golden_rom_deg: golden,
    faults: ex.faults.map(cloneFault),
    substitutes: ex.substitutes.map(cloneSubstitute),
  };
}

function sanitizeMediaItem(raw: unknown): SportsReflectorMediaItem | null {
  if (!isRecord(raw)) return null;
  const slug = asString(raw.slug).trim();
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) return null;
  const fallbackVideo = `videos/${slug}.mp4`;
  const fallbackPoster = `posters/${slug}.jpg`;
  const rawVideo = asString(raw.video).trim();
  const rawPoster = asString(raw.poster).trim();
  const video = rawVideo && !rawVideo.includes('..') && !rawVideo.startsWith('/') ? rawVideo : fallbackVideo;
  const poster = rawPoster && !rawPoster.includes('..') && !rawPoster.startsWith('/') ? rawPoster : fallbackPoster;
  const videoUrl = asString(raw.videoUrl, `${SPORTSREFLECTOR_MEDIA_BASE}/${video}`);
  const posterUrl = asString(raw.posterUrl, `${SPORTSREFLECTOR_MEDIA_BASE}/${poster}`);
  return {
    slug,
    exercise: asString(raw.exercise, slug),
    category: asString(raw.category),
    equipment: asString(raw.equipment),
    group: asString(raw.group),
    camera: asString(raw.camera),
    primaryHighlight: asString(raw.primaryHighlight),
    secondaryHighlight: asString(raw.secondaryHighlight),
    video,
    poster,
    videoUrl,
    posterUrl,
    videoBytes: asFiniteNumber(raw.videoBytes),
    posterBytes: asFiniteNumber(raw.posterBytes),
    pageUrl: asString(raw.pageUrl),
    license: asString(raw.license, SPORTSREFLECTOR_PROVENANCE.license),
    attribution: asString(raw.attribution, SPORTSREFLECTOR_PROVENANCE.attribution),
  };
}

function buildMediaIndex(raw: unknown): {
  items: SportsReflectorMediaItem[];
  bySlug: Map<string, SportsReflectorMediaItem>;
} {
  const rawItems = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.items) ? raw.items : [];
  const bySlug = new Map<string, SportsReflectorMediaItem>();
  for (const entry of rawItems) {
    const item = sanitizeMediaItem(entry);
    if (item && !bySlug.has(item.slug)) bySlug.set(item.slug, item);
  }
  const items = Array.from(bySlug.values()).sort((a, b) => {
    const byName = compareText(a.exercise.toLowerCase(), b.exercise.toLowerCase());
    if (byName !== 0) return byName;
    return compareText(a.slug, b.slug);
  });
  return { items, bySlug };
}

const MEDIA_INDEX = buildMediaIndex(rawMediaIndex as unknown);

/**
 * Нормализация поисковой строки: нижний регистр, ё→е, дефисы/подчёркивания/слэши → пробел,
 * пунктуация убирается, повторные пробелы сжимаются. Детерминирована, без locale-зависимости.
 */
export function normalizeSportsReflectorQuery(input: string): string {
  if (typeof input !== 'string') return '';
  return input
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\-_/]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function lookup(slug: string): SportsReflectorExercise | undefined {
  if (typeof slug !== 'string') return undefined;
  return DATASET.bySlug.get(slug.trim());
}

/** Все 108 упражнений (копии, детерминированный порядок: название → slug). */
export function listSportsReflectorExercises(): SportsReflectorExercise[] {
  return DATASET.exercises.map(cloneExercise);
}

/** Упражнение по slug или null (копия). */
export function getSportsReflectorExercise(slug: string): SportsReflectorExercise | null {
  const ex = lookup(slug);
  return ex ? cloneExercise(ex) : null;
}

/** Типовые ошибки техники упражнения (копии); неизвестный slug → []. */
export function getSportsReflectorFaults(slug: string): SportsReflectorFault[] {
  const ex = lookup(slug);
  return ex ? ex.faults.map(cloneFault) : [];
}

/**
 * Замены упражнения (копии), отсортированы по similarity_score → ROM-сходству → пересечению
 * мышц → slug. Default limit = 5 (как в UI), swapTag фильтрует по точному тегу swap_tags.
 */
export function getSportsReflectorSubstitutions(
  slug: string,
  opts?: SportsReflectorSubstitutionOptions,
): SportsReflectorSubstitute[] {
  const ex = lookup(slug);
  if (!ex) return [];
  const rawLimit = opts?.limit;
  const limit =
    typeof rawLimit === 'number' && Number.isFinite(rawLimit)
      ? Math.max(0, Math.floor(rawLimit))
      : SPORTSREFLECTOR_SUBSTITUTION_DEFAULT_LIMIT;
  if (limit === 0) return [];
  const swapTag = typeof opts?.swapTag === 'string' ? opts.swapTag.trim().toLowerCase() : '';
  let list = ex.substitutes.map(cloneSubstitute);
  if (swapTag) {
    list = list.filter((s) => s.swap_tags.some((tag) => tag.toLowerCase() === swapTag));
  }
  list.sort((a, b) => {
    const bySim = b.similarity_score - a.similarity_score;
    if (bySim !== 0) return bySim;
    const byRom = b.biomechanical_rom_similarity - a.biomechanical_rom_similarity;
    if (byRom !== 0) return byRom;
    const byMuscle = b.muscle_overlap_score - a.muscle_overlap_score;
    if (byMuscle !== 0) return byMuscle;
    return compareText(a.slug, b.slug);
  });
  return list.slice(0, limit);
}

/**
 * Поиск по 108 упражнениям: нормализованные токены (все должны встретиться) в slug, названии,
 * оборудовании, группе, паттерне, акценте и названиях ошибок. Пустой запрос → все 108.
 */
export function searchSportsReflector(query: string): SportsReflectorExercise[] {
  const normalized = normalizeSportsReflectorQuery(query);
  if (!normalized) return listSportsReflectorExercises();
  const tokens = normalized.split(' ');
  const matched: SportsReflectorExercise[] = [];
  for (const ex of DATASET.exercises) {
    const haystack = DATASET.searchText.get(ex.slug) ?? '';
    if (tokens.every((token) => haystack.includes(token))) matched.push(cloneExercise(ex));
  }
  return matched;
}

/** Уникальные паттерны движения (отсортированы). */
export function movementPatterns(): string[] {
  return [...DATASET.patterns];
}

/** Сводка справочника: 108 упражнений, 304 ошибки, 648 замен, 17 паттернов. */
export function sportsReflectorStats(): SportsReflectorStats {
  return {
    exercises: DATASET.exercises.length,
    faults: DATASET.faults,
    substitutions: DATASET.substitutions,
    patterns: DATASET.patterns.length,
  };
}

/** Полный локальный набор медиа (108 оригинальных клипов + 108 постеров из снимка media-index.json), копии. */
export function listSportsReflectorMedia(): SportsReflectorMediaItem[] {
  return MEDIA_INDEX.items.map((item) => ({ ...item }));
}

/** Локальное медиа для slug (оригинальные MP4+постер) или null, если slug неизвестен/нет в индексе. */
export function getSportsReflectorMedia(slug: string): SportsReflectorMediaItem | null {
  if (typeof slug !== 'string') return null;
  const found = MEDIA_INDEX.bySlug.get(slug.trim());
  return found ? { ...found } : null;
}

/** Алиас getSportsReflectorMedia для UI/интеграций (slug → video/poster этого упражнения или null). */
export function sportsReflectorMediaFor(slug: string): SportsReflectorMediaItem | null {
  return getSportsReflectorMedia(slug);
}

// ── VX-03: карта алиасов «slug биомеханики → slug SportsReflector» (advisory-only) ──────────────

/**
 * Явная карта соответствий между slug упражнений биомеханики (snake_case, 69 в
 * src/data/biomechanics/exercises.json) и slug справочника SportsReflector (kebab-case, 108).
 * Точное пересечение slug = 0, поэтому связь задана вручную по названию/движению/оборудованию.
 *
 * Принципы отбора:
 * - только уверенные соответствия: то же движение и (где донор различает) то же оборудование;
 * - варианты хвата/навески, которых у донора два (pushdown bar/rope, lat pulldown wide/close),
 *   сведены к каноническому донорскому slug — наборы ошибок у пары идентичны;
 * - паузные соревновательные варианты (paused_back_squat, competition_bench_press_paused)
 *   сопоставлены с базовыми barbell-упражнениями донора (отдельных паузных записей нет);
 * - НЕ сопоставлены намеренно: упражнения без аналога у донора (board_press, snatch_pull,
 *   clean_pull, deficit_deadlift, block_pull_deadlift, hyperextension_45, hanging_leg_raise,
 *   atlas_stone_load, strongman_log_press, rolling_thunder_lift, pronation_belt_pull,
 *   barbell_wrist_curl, apollon_axle_deadlift, clean, split_jerk, push_press, push_jerk,
 *   hang_snatch, power_clean, t_bar_row, upright_row_barbell, skullcrusher_ez,
 *   dumbbell_bench_press_flat), при несовпадении оборудования/варианта (barbell_curl_standing,
 *   preacher_curl_ez, barbell_shrug, standing_calf_raise, seated_calf_raise, hip_thrust_barbell)
 *   и при неоднозначном направлении/варианте (cable_crossover_fly: у донора только high-to-low
 *   и low-to-high, в нашей записи направление не задано).
 */
export const SPORTSREFLECTOR_BME_SLUG_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  // Приседания
  barbell_back_squat_high_bar: 'barbell-squat',
  barbell_back_squat_low_bar: 'barbell-squat',
  front_squat: 'barbell-front-squat',
  paused_back_squat: 'barbell-squat',
  goblet_squat: 'db-goblet-squat',
  hack_squat_machine: 'machine-hack-squat',
  leg_press_45: 'machine-leg-press',
  bulgarian_split_squat_dumbbell: 'db-bulgarian-split-squat',
  walking_lunge_dumbbell: 'db-lunge',
  step_up_dumbbell: 'db-step-ups',
  // Тяги / hinge
  conventional_deadlift: 'barbell-deadlift',
  sumo_deadlift: 'barbell-sumo-deadlift',
  romanian_deadlift: 'barbell-rdl',
  barbell_row_bent_over: 'barbell-row',
  dumbbell_one_arm_row: 'db-row',
  seated_cable_row: 'cable-seated-row',
  lat_pulldown_chest: 'machine-lat-pulldown-wide',
  pull_up_pronated: 'bw-pullup',
  // Жимы / грудь
  barbell_bench_press_flat: 'barbell-bench',
  competition_bench_press_paused: 'barbell-bench',
  incline_bench_press_30_45: 'barbell-incline-bench',
  decline_bench_press: 'barbell-decline-bench',
  dumbbell_incline_press: 'db-incline-press',
  dumbbell_chest_fly: 'db-chest-fly',
  pec_deck_fly: 'machine-pec-deck',
  overhead_press_standing: 'barbell-ohp',
  parallel_bar_dip: 'bw-dip',
  // Плечи / руки / трицепс / бицепс
  dumbbell_lateral_raise: 'db-lateral-raise',
  cable_lateral_raise_lower_wrist: 'cable-lateral-raise',
  rear_delt_fly_dumbbell: 'db-rear-delt-fly',
  face_pull_cable: 'cable-face-pull',
  dumbbell_biceps_curl: 'db-curl',
  hammer_curl_dumbbell: 'db-hammer-curl',
  triceps_pushdown_cable: 'cable-pushdown-bar',
  overhead_triceps_extension_cable: 'cable-overhead-extension',
  // Ноги (изоляция)
  leg_extension_machine: 'machine-leg-extension',
  leg_curl_seated: 'machine-seated-leg-curl',
  leg_curl_lying: 'machine-lying-leg-curl',
  // Тяжёлая атлетика
  snatch: 'barbell-snatch',
});

/** Количество уверенных соответствий биомеханика → SportsReflector (для тестов/отчётов). */
export const SPORTSREFLECTOR_BME_ALIAS_COUNT: number = Object.keys(SPORTSREFLECTOR_BME_SLUG_ALIASES).length;

/** Справочная (advisory-only) привязка упражнения биомеханики к записи SportsReflector (копии). */
export interface SportsReflectorBiomechanicsReference {
  srSlug: string;
  exercise: SportsReflectorExercise;
  faults: SportsReflectorFault[];
  substitutes: SportsReflectorSubstitute[];
}

/**
 * Ориентир SportsReflector для slug упражнения биомеханики: упражнение, ошибки донора и топ-3
 * замены (копии; мутация результата не меняет канонические данные). Несопоставленный/неизвестный
 * slug → null. Используется только для справочной карточки UI: оценка техники и What-If не меняются.
 */
export function getSportsReflectorForBiomechanicsSlug(
  bmeSlug: string | null | undefined,
): SportsReflectorBiomechanicsReference | null {
  if (typeof bmeSlug !== 'string') return null;
  const key = bmeSlug.trim();
  if (!key) return null;
  if (!Object.prototype.hasOwnProperty.call(SPORTSREFLECTOR_BME_SLUG_ALIASES, key)) return null;
  const srSlug = SPORTSREFLECTOR_BME_SLUG_ALIASES[key];
  if (typeof srSlug !== 'string' || !srSlug) return null;
  const exercise = getSportsReflectorExercise(srSlug);
  if (!exercise) return null;
  return {
    srSlug,
    exercise,
    faults: getSportsReflectorFaults(srSlug),
    substitutes: getSportsReflectorSubstitutions(srSlug, { limit: 3 }),
  };
}
