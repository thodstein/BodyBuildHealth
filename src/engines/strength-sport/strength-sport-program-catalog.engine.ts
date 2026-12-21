/**
 * strength-sport-program-catalog.engine.ts — каталог готовых программ для
 * силового планировщика (путь A: TP-A-01 / TP-A-07-движок / TP-A-10-движок).
 *
 * Чистый движок: без DOM/хранилища/таймеров/случайных чисел; входные данные
 * (`SS_CYCLES`, `LMS_CYCLES`, карта происхождения гида) не мутируются.
 * Запись каталога — производная от существующего шаблона (`meta` + раскладка
 * недель), данные не дублируются.
 *
 * Происхождение SS-циклов берётся из статической карты гида (строки «Источник:»
 * из шапок файлов циклов) либо честно помечается `not_stated`. Внешние шаблоны
 * общего реестра LMS (`runner: 'external-lms'`) — read-only витрина PL/BB:
 * запуск и адаптация SS-движком недоступны, armwrestling в SS-каталог не входит.
 * Авторы/ссылки/идентификаторы публикаций не выдумываются.
 */
import type { SSCycleTemplate } from '../../data/ss-cycles/ss-types';
import type { SRCycleMeta, SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import { SS_CYCLES, getSSCycleById } from '../../data/ss-cycles/ss-cycle-index';
import { LMS_CYCLES, normalizeCycleDirection } from '../../data/lms-cycles/lms-cycle-index';
import { CYCLES_GUIDE_NOT_STATED_SOURCE, CYCLES_GUIDE_SOURCE_MAP } from './strength-sport-cycles-guide.engine';
import { evaluateProgramForProfile, type StrengthSportGateProfile } from './strength-sport-program-gates.engine';
import { hasSpecialtyEquipment } from './strength-sport-pool.engine';

export type StrengthSportCatalogSport = 'ta' | 'pl' | 'strongman' | 'bb' | 'hybrid';
export type StrengthSportCatalogRunner = 'ss-cycle' | 'external-lms';
export type StrengthSportCatalogSourceStatus = 'explicit' | 'not_stated';
export type StrengthSportCatalogMatchFit = 'ok' | 'requires_adaptation' | 'blocked' | 'external';

export interface StrengthSportProgramProvenance {
  sourceLine: string;
  sourceStatus: StrengthSportCatalogSourceStatus;
  sourceKind?: string;
  sourceRef?: string;
  verifiedAt?: string;
}

export interface StrengthSportProgramPreviewDay {
  day: number;
  tag: string;
  exerciseCount: number;
  topExercises: string[];
}

export interface StrengthSportProgramPreviewWeek {
  week: number;
  phase?: string;
  days: StrengthSportProgramPreviewDay[];
}

export interface StrengthSportProgramCatalogItem {
  /** id каталога: `ss:<cycleId>` для SS-циклов, `lms:<cycleId>` для внешних LMS. */
  id: string;
  /** Исходный id шаблона (`meta.id`). */
  sourceId: string;
  runner: StrengthSportCatalogRunner;
  /** id исходного шаблона цикла. */
  cycleId?: string;
  title: string;
  sport: StrengthSportCatalogSport;
  /** Режим SS-цикла (`weightlifting`/`strongman`/`hybrid`); у внешних не задаётся. */
  originMode?: 'weightlifting' | 'strongman' | 'hybrid';
  /** Период/цель как подсказка (для SS — `meta.period`); канонический фильтр — `period`. */
  goal?: string;
  levels: string[];
  weeks: number;
  sessionsPerWeek: number;
  sessionsPerWeekMax?: number;
  period?: string;
  phasesCount: number;
  phaseTitles?: string[];
  deloadWeeks: number[];
  taperWeeks: number[];
  mockWeeks: number[];
  equipment: string[];
  needsSpecialty: boolean;
  bulgarian: boolean;
  tmFactor?: number;
  /** Происхождение разметки фаз SS-цикла (`meta.sourcePhaseSource`). */
  sourcePhaseSource?: 'original' | 'inferred';
  provenance: StrengthSportProgramProvenance;
  origin: 'template' | 'adapted';
  /** true только для ss-cycle (после проверки профиля может стать requires_adaptation/blocked). */
  canBuild: boolean;
  /** true только для ss-cycle. */
  canAdapt: boolean;
  plannerHint?: string;
  tags: string[];
  description: string;
  howItWorks?: string;
  conditions: string[];
  preview: StrengthSportProgramPreviewWeek[];
  searchText: string;
}

export interface StrengthSportCatalogFilter {
  sport?: StrengthSportCatalogSport | 'all';
  level?: string | 'all';
  period?: string | 'all';
  weeksMin?: number;
  weeksMax?: number;
  days?: number | 'all';
  /**
   * Доступное оборудование: программа проходит, если все её требования входят в набор
   * (case-insensitive). Пустой набор = фильтр не применяется. Если программа требует
   * спец-снаряды, а в наборе нет спец-оборудования — она не скрывается, а получает
   * fit `requires_adaptation` с причиной «нужны спец-снаряды — фолбэк».
   */
  equipment?: string[];
  query?: string;
  /** Если задан — профиль оценивается через `evaluateProgramForProfile` (только SS-циклы). */
  profile?: StrengthSportGateProfile;
}

export interface StrengthSportCatalogItemMatch {
  item: StrengthSportProgramCatalogItem;
  fit: StrengthSportCatalogMatchFit;
  reasons: string[];
  blockers: string[];
}

export interface StrengthSportProgramCompareFact {
  label: string;
  values: string[];
}

export interface StrengthSportProgramComparison {
  items: StrengthSportProgramCatalogItem[];
  facts: StrengthSportProgramCompareFact[];
  disclaimer: string;
}

export interface StrengthSportCatalogSummary {
  total: number;
  ssCycles: number;
  external: number;
  bySport: Record<string, number>;
  explicitSources: number;
  notStatedSources: number;
}

export const STRENGTH_SPORT_CATALOG_SPORT_LABEL_RU: Record<StrengthSportCatalogSport, string> = {
  ta: 'ТА',
  pl: 'Пауэрлифтинг',
  strongman: 'Стронгмен',
  bb: 'Бодибилдинг',
  hybrid: 'Гибрид',
};

export const PROGRAM_CATALOG_COMPARE_DISCLAIMER = 'Сравнение параметров, не рекомендация';

export const EXTERNAL_LMS_PLANNER_HINT =
  'Внешний шаблон LMS — не адаптирован под SS-движок; запуск — в соответствующем планировщике.';

export const EXTERNAL_LMS_PROVENANCE_SOURCE_LINE = 'Общий реестр LMS (внешний шаблон); источник — как в карточке LMS';

export const EXTERNAL_LMS_READONLY_LABEL = 'Внешний шаблон LMS (не адаптирован под SS-движок)';

export const NOT_STATED_PROVENANCE_TEXT =
  'Источник не указан — открытый шаблон/методика приложения (не индивидуальная программа)';

export const SPECIALTY_FALLBACK_REASON = 'нужны спец-снаряды — фолбэк (нет спец-оборудования)';

const SS_MODE_TO_SPORT: Record<string, StrengthSportCatalogSport> = {
  weightlifting: 'ta',
  strongman: 'strongman',
  hybrid: 'hybrid',
};

const LMS_BB_DIRECTIONS = new Set(['bodybuilding', 'hypertrophy', 'peaking_bb', 'cutting', 'contest_prep']);
const LMS_TA_DIRECTIONS = new Set(['weightlifting']);

const CORE_EQUIPMENT = new Set(['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight']);

const FIT_ORDER: Record<StrengthSportCatalogMatchFit, number> = {
  ok: 0,
  requires_adaptation: 1,
  blocked: 2,
  external: 3,
};

interface CatalogPhaseBlock {
  weekStart: number;
  weekEnd: number;
  phase?: string;
  title?: string;
}

interface PreviewDayLike {
  day?: unknown;
  tag?: unknown;
  exercises?: unknown;
}

interface PreviewExerciseLike {
  id?: unknown;
  name?: unknown;
}

type LmsMetaLoose = SRCycleMeta & {
  equipment?: unknown;
  source?: unknown;
  author?: unknown;
  sourceLine?: unknown;
  taperWeeks?: unknown;
  mockWeeks?: unknown;
  tmFactor?: unknown;
  sessionsPerWeekMax?: unknown;
};

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase().replace(/ё/g, 'е').trim() : '';
}

function firstNonEmptyString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function dedupeStrings(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

function toStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const value of raw) {
      if (value == null) continue;
      const text = String(value).trim();
      if (text) out.push(text);
    }
    return out;
  }
  if (typeof raw === 'string') {
    const text = raw.trim();
    return text ? [text] : [];
  }
  return [];
}

function toEquipmentList(raw: unknown): string[] {
  if (Array.isArray(raw)) return dedupeStrings(toStringList(raw));
  if (typeof raw === 'string') {
    const parts = raw
      .split(/[,\s]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    return dedupeStrings(parts);
  }
  return [];
}

function toNumberList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const value of raw) {
    const num = asFiniteNumber(value);
    if (num !== undefined) out.push(num);
  }
  return out;
}

function appendServiceTag(tags: string[], tag: string): void {
  const key = tag.toLowerCase();
  if (!tags.some((existing) => existing.toLowerCase() === key)) tags.push(tag);
}

function toPhaseBlocks(raw: unknown): CatalogPhaseBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: CatalogPhaseBlock[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const weekStart = asFiniteNumber(rec.weekStart);
    const weekEnd = asFiniteNumber(rec.weekEnd);
    if (weekStart === undefined || weekEnd === undefined) continue;
    out.push({
      weekStart,
      weekEnd,
      phase: typeof rec.phase === 'string' && rec.phase.trim() ? rec.phase.trim() : undefined,
      title: typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : undefined,
    });
  }
  return out;
}

function phaseTitlesFromRaw(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const label =
      (typeof rec.title === 'string' && rec.title.trim()) || (typeof rec.phase === 'string' && rec.phase.trim()) || '';
    if (label) out.push(label);
  }
  return out;
}

function phaseLabelForWeek(phases: CatalogPhaseBlock[], week: number): string | undefined {
  const hit = phases.find((p) => week >= p.weekStart && week <= p.weekEnd);
  if (!hit) return undefined;
  return hit.phase || hit.title || undefined;
}

function buildPreviewWeeks(weeksRaw: unknown, phases: CatalogPhaseBlock[]): StrengthSportProgramPreviewWeek[] {
  if (!Array.isArray(weeksRaw)) return [];
  const out: StrengthSportProgramPreviewWeek[] = [];
  const limit = Math.min(3, weeksRaw.length);
  for (let wi = 0; wi < limit; wi++) {
    const daysRaw = Array.isArray(weeksRaw[wi]) ? weeksRaw[wi] : [];
    const weekNumber = wi + 1;
    const days: StrengthSportProgramPreviewDay[] = [];
    for (let di = 0; di < daysRaw.length; di++) {
      const rawDay = daysRaw[di];
      const day = rawDay && typeof rawDay === 'object' ? (rawDay as PreviewDayLike) : {};
      const exercisesRaw = Array.isArray(day.exercises) ? day.exercises : [];
      const topExercises: string[] = [];
      for (const rawExercise of exercisesRaw) {
        if (topExercises.length >= 4) break;
        if (!rawExercise || typeof rawExercise !== 'object') continue;
        const ex = rawExercise as PreviewExerciseLike;
        const idText = typeof ex.id === 'string' ? ex.id.trim() : '';
        const nameText = typeof ex.name === 'string' ? ex.name.trim() : '';
        const label = idText || nameText;
        if (label) topExercises.push(label);
      }
      const explicitDay = asFiniteNumber(day.day);
      days.push({
        day: explicitDay !== undefined ? explicitDay : di + 1,
        tag: typeof day.tag === 'string' ? day.tag : '',
        exerciseCount: exercisesRaw.length,
        topExercises,
      });
    }
    const week: StrengthSportProgramPreviewWeek = { week: weekNumber, days };
    const phase = phaseLabelForWeek(phases, weekNumber);
    if (phase) week.phase = phase;
    out.push(week);
  }
  return out;
}

function buildSearchText(parts: Array<string | undefined | null>): string {
  return parts
    .map((part) => normalizeText(part))
    .filter(Boolean)
    .join(' ');
}

function buildProvenanceForSSCycle(cycleId: string): StrengthSportProgramProvenance {
  const raw = CYCLES_GUIDE_SOURCE_MAP[cycleId];
  const sourceStatus: StrengthSportCatalogSourceStatus = raw?.sourceStatus === 'explicit' ? 'explicit' : 'not_stated';
  const sourceLine =
    raw && typeof raw.sourceLine === 'string' && raw.sourceLine.trim()
      ? raw.sourceLine
      : CYCLES_GUIDE_NOT_STATED_SOURCE;
  return {
    sourceLine,
    sourceStatus,
    sourceKind: sourceStatus === 'explicit' ? 'open_template' : 'not_stated',
  };
}

function buildSsCatalogItem(template: SSCycleTemplate): StrengthSportProgramCatalogItem {
  const meta = template.meta;
  const sport: StrengthSportCatalogSport = SS_MODE_TO_SPORT[meta.mode] ?? 'hybrid';
  const provenance = buildProvenanceForSSCycle(meta.id);
  const rawPhases = Array.isArray(meta.phases) ? meta.phases : [];
  const phaseBlocks = toPhaseBlocks(rawPhases);
  const levels = (meta.level ?? []).map((x) => String(x));
  const equipment = (meta.equipment ?? []).map((x) => String(x));
  const conditions = (meta.conditions ?? []).map((x) => String(x));
  const tags = (meta.tags ?? []).map((x) => String(x));
  if (meta.bulgarian) appendServiceTag(tags, 'bulgarian');
  if (provenance.sourceStatus === 'not_stated') appendServiceTag(tags, 'not_stated');
  const weeksSource =
    Array.isArray(template.weeks) && template.weeks.length > 0
      ? template.weeks
      : Array.isArray(template.week1) && template.week1.length > 0
        ? [template.week1]
        : [];
  const preview = buildPreviewWeeks(weeksSource, phaseBlocks);
  const howItWorks = typeof meta.howItWorks === 'string' ? meta.howItWorks : '';
  const description = typeof meta.description === 'string' ? meta.description : '';
  const item: StrengthSportProgramCatalogItem = {
    id: `ss:${meta.id}`,
    sourceId: meta.id,
    cycleId: meta.id,
    runner: 'ss-cycle',
    title: meta.title,
    sport,
    originMode: meta.mode,
    goal: meta.period,
    levels,
    weeks: meta.weeks,
    sessionsPerWeek: meta.sessionsPerWeek,
    period: meta.period,
    phasesCount: rawPhases.length,
    phaseTitles: phaseTitlesFromRaw(rawPhases),
    deloadWeeks: [...(meta.deloadWeeks ?? [])],
    taperWeeks: [...(meta.taperWeeks ?? [])],
    mockWeeks: [...(meta.mockWeeks ?? [])],
    equipment,
    needsSpecialty: !!meta.needsSpecialty,
    bulgarian: !!meta.bulgarian,
    provenance,
    origin: 'template',
    canBuild: true,
    canAdapt: true,
    tags,
    description,
    howItWorks,
    conditions,
    preview,
    searchText: '',
  };
  if (typeof meta.sessionsPerWeekMax === 'number') item.sessionsPerWeekMax = meta.sessionsPerWeekMax;
  if (typeof meta.tmFactor === 'number') item.tmFactor = meta.tmFactor;
  if (meta.sourcePhaseSource === 'original' || meta.sourcePhaseSource === 'inferred') {
    item.sourcePhaseSource = meta.sourcePhaseSource;
  }
  item.searchText = buildSearchText([
    item.id,
    item.title,
    item.description,
    item.howItWorks,
    item.conditions.join(' '),
    item.tags.join(' '),
    item.provenance.sourceLine,
  ]);
  return item;
}

function sportForLmsDirection(direction: string): StrengthSportCatalogSport {
  if (LMS_BB_DIRECTIONS.has(direction)) return 'bb';
  if (LMS_TA_DIRECTIONS.has(direction)) return 'ta';
  const normalized = normalizeCycleDirection(direction);
  if (normalized === 'bodybuilding') return 'bb';
  if (normalized === 'strength') return 'pl';
  return 'hybrid';
}

function isLmsTemplateInSSCatalog(template: SRCycleTemplate | null | undefined): boolean {
  if (!template || !template.meta || !template.meta.id) return false;
  const direction = String(template.meta.direction ?? '');
  return direction !== 'armwrestling';
}

function buildExternalLmsItem(template: SRCycleTemplate): StrengthSportProgramCatalogItem {
  const meta = template.meta as LmsMetaLoose;
  const direction = String(meta.direction ?? '');
  const sport = sportForLmsDirection(direction);
  const rawPhases = Array.isArray(meta.phases) ? meta.phases : [];
  const phaseBlocks = toPhaseBlocks(rawPhases);
  const levels = toStringList(meta.level);
  const equipment = toEquipmentList(meta.equipment);
  const conditions = toStringList(meta.conditions);
  const deloadWeeks = toNumberList(meta.deloadWeeks);
  const taperWeeks = toNumberList(meta.taperWeeks);
  const mockWeeks = toNumberList(meta.mockWeeks);
  const weeks = asFiniteNumber(meta.weeks) ?? 0;
  const week1Days = Array.isArray(template.week1) ? template.week1.length : 0;
  const sessionsPerWeek = asFiniteNumber(meta.sessionsPerWeek) ?? week1Days;
  const sessionsPerWeekMax = asFiniteNumber(meta.sessionsPerWeekMax);
  const tmFactor = asFiniteNumber(meta.tmFactor);
  const period = typeof meta.period === 'string' && meta.period.trim() ? meta.period.trim() : undefined;
  const description = firstNonEmptyString(meta.description, meta.notes) ?? '';
  const howItWorks = firstNonEmptyString(meta.howItWorks);
  const explicitSource = firstNonEmptyString(meta.source, meta.author, meta.sourceLine);
  const provenance: StrengthSportProgramProvenance = explicitSource
    ? { sourceLine: explicitSource, sourceStatus: 'explicit' }
    : { sourceLine: EXTERNAL_LMS_PROVENANCE_SOURCE_LINE, sourceStatus: 'not_stated' };
  const tags = toStringList(meta.tags);
  appendServiceTag(tags, 'external-lms');
  if (provenance.sourceStatus === 'not_stated') appendServiceTag(tags, 'not_stated');
  const weeksSource =
    Array.isArray(template.weeks) && template.weeks.length > 0
      ? template.weeks
      : Array.isArray(template.week1) && template.week1.length > 0
        ? [template.week1]
        : [];
  const preview = buildPreviewWeeks(weeksSource, phaseBlocks);
  const item: StrengthSportProgramCatalogItem = {
    id: `lms:${meta.id}`,
    sourceId: meta.id,
    cycleId: meta.id,
    runner: 'external-lms',
    title: meta.title,
    sport,
    goal: period,
    levels,
    weeks,
    sessionsPerWeek,
    period,
    phasesCount: rawPhases.length,
    phaseTitles: phaseTitlesFromRaw(rawPhases),
    deloadWeeks,
    taperWeeks,
    mockWeeks,
    equipment,
    needsSpecialty: false,
    bulgarian: false,
    provenance,
    origin: 'template',
    canBuild: false,
    canAdapt: false,
    plannerHint: EXTERNAL_LMS_PLANNER_HINT,
    tags,
    description,
    conditions,
    preview,
    searchText: '',
  };
  if (howItWorks) item.howItWorks = howItWorks;
  if (sessionsPerWeekMax !== undefined) item.sessionsPerWeekMax = sessionsPerWeekMax;
  if (tmFactor !== undefined) item.tmFactor = tmFactor;
  item.searchText = buildSearchText([
    item.id,
    item.title,
    item.description,
    item.howItWorks,
    item.conditions.join(' '),
    item.tags.join(' '),
    item.provenance.sourceLine,
  ]);
  return item;
}

/**
 * Собрать каталог: SS-циклы в порядке `SS_CYCLES`, затем (по умолчанию) read-only
 * внешние шаблоны `LMS_CYCLES` в порядке реестра (без armwrestling). Каждый вызов
 * возвращает новые объекты/массивы; входные реестры не мутируются.
 */
export function buildStrengthSportProgramCatalog(
  opts: { includeExternal?: boolean } = {},
): StrengthSportProgramCatalogItem[] {
  const includeExternal = opts.includeExternal !== false;
  const items: StrengthSportProgramCatalogItem[] = [];
  for (const template of SS_CYCLES) items.push(buildSsCatalogItem(template));
  if (includeExternal) {
    for (const template of LMS_CYCLES) {
      if (!isLmsTemplateInSSCatalog(template)) continue;
      items.push(buildExternalLmsItem(template));
    }
  }
  return items;
}

function normalizeEquipmentTokens(raw: string[] | null | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const token = String(value ?? '')
      .trim()
      .toLowerCase();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}

function evaluateItemEquipmentFilter(
  item: StrengthSportProgramCatalogItem,
  availableRaw: string[],
): { passes: boolean; needsSpecialtyFallback: boolean } {
  const available = normalizeEquipmentTokens(availableRaw);
  if (available.length === 0) return { passes: true, needsSpecialtyFallback: false };
  const availableSet = new Set(available);
  const required = normalizeEquipmentTokens(item.equipment);
  if (required.length === 0) return { passes: true, needsSpecialtyFallback: false };

  const missingCore = required.filter((token) => CORE_EQUIPMENT.has(token) && !availableSet.has(token));
  if (missingCore.length > 0) return { passes: false, needsSpecialtyFallback: false };

  const specialtyTokens = required.filter((token) => !CORE_EQUIPMENT.has(token));
  if (specialtyTokens.length === 0) return { passes: true, needsSpecialtyFallback: false };

  const allExplicit = specialtyTokens.every((token) => availableSet.has(token));
  const hasSpecialtyCapability = hasSpecialtyEquipment(available);
  if (allExplicit || hasSpecialtyCapability) return { passes: true, needsSpecialtyFallback: false };
  if (item.needsSpecialty) return { passes: true, needsSpecialtyFallback: true };
  return { passes: false, needsSpecialtyFallback: false };
}

/**
 * Детерминированная фильтрация каталога. Без `profile` сохраняется исходный порядок
 * (SS-циклы, затем внешние LMS). С `profile` — стабильная сортировка по fit:
 * ok → requires_adaptation → blocked → external. Входы и записи не мутируются.
 */
export function filterProgramCatalog(
  catalog: StrengthSportProgramCatalogItem[],
  f: StrengthSportCatalogFilter = {},
): StrengthSportCatalogItemMatch[] {
  const source = Array.isArray(catalog) ? catalog : [];
  const filters: StrengthSportCatalogFilter = f && typeof f === 'object' ? f : {};
  const sportFilter = filters.sport && filters.sport !== 'all' ? filters.sport : undefined;
  const levelFilter =
    typeof filters.level === 'string' && filters.level.trim() && filters.level.trim() !== 'all'
      ? filters.level.trim()
      : undefined;
  const periodFilter =
    typeof filters.period === 'string' && filters.period.trim() && filters.period.trim() !== 'all'
      ? filters.period.trim()
      : undefined;
  const weeksMin = asFiniteNumber(filters.weeksMin);
  const weeksMax = asFiniteNumber(filters.weeksMax);
  const daysFilter = typeof filters.days === 'number' && Number.isFinite(filters.days) ? filters.days : undefined;
  const equipmentFilter = Array.isArray(filters.equipment) ? filters.equipment : [];
  const applyEquipment = equipmentFilter.length > 0;
  const queryTokens = normalizeText(filters.query).split(/\s+/).filter(Boolean);
  const profile = filters.profile && typeof filters.profile === 'object' ? filters.profile : undefined;

  const out: StrengthSportCatalogItemMatch[] = [];
  for (const item of source) {
    if (!item) continue;
    if (sportFilter && item.sport !== sportFilter) continue;
    if (levelFilter) {
      const target = levelFilter.toLowerCase();
      if (!item.levels.some((level) => level.toLowerCase() === target)) continue;
    }
    if (periodFilter && normalizeText(item.period ?? '') !== normalizeText(periodFilter)) continue;
    if (weeksMin !== undefined && item.weeks < weeksMin) continue;
    if (weeksMax !== undefined && item.weeks > weeksMax) continue;
    if (daysFilter !== undefined) {
      const lo = item.sessionsPerWeek;
      const hi = item.sessionsPerWeekMax ?? item.sessionsPerWeek;
      if (daysFilter < lo || daysFilter > hi) continue;
    }
    if (queryTokens.length > 0) {
      const haystack = typeof item.searchText === 'string' ? item.searchText : '';
      if (!queryTokens.every((token) => haystack.includes(token))) continue;
    }

    let needsSpecialtyFallback = false;
    if (applyEquipment) {
      const verdict = evaluateItemEquipmentFilter(item, equipmentFilter);
      if (!verdict.passes) continue;
      needsSpecialtyFallback = verdict.needsSpecialtyFallback;
    }

    const reasons: string[] = [];
    const blockers: string[] = [];
    let fit: StrengthSportCatalogMatchFit = item.runner === 'external-lms' ? 'external' : 'ok';
    if (item.runner === 'external-lms' && item.plannerHint) reasons.push(item.plannerHint);
    if (needsSpecialtyFallback) {
      if (fit !== 'external') fit = 'requires_adaptation';
      reasons.push(SPECIALTY_FALLBACK_REASON);
    }

    if (profile && item.runner === 'ss-cycle') {
      const template = item.cycleId ? getSSCycleById(item.cycleId) : undefined;
      if (template) {
        const gate = evaluateProgramForProfile(template, profile);
        for (const warning of gate.warnings) {
          if (warning && !reasons.includes(warning)) reasons.push(warning);
        }
        for (const adaptation of gate.adaptations) {
          if (adaptation?.reason && !reasons.includes(adaptation.reason)) reasons.push(adaptation.reason);
        }
        for (const blocker of gate.blockers) {
          if (blocker && !blockers.includes(blocker)) blockers.push(blocker);
        }
        if (gate.status === 'blocked') fit = 'blocked';
        else if (gate.status === 'requires_adaptation') fit = 'requires_adaptation';
      }
    }

    out.push({ item, fit, reasons, blockers });
  }

  if (profile) {
    return out
      .map((match, index) => ({ match, index }))
      .sort((a, b) => FIT_ORDER[a.match.fit] - FIT_ORDER[b.match.fit] || a.index - b.index)
      .map((entry) => entry.match);
  }
  return out;
}

function listText(values: readonly string[], empty = '—'): string {
  return values.length > 0 ? values.join(', ') : empty;
}

function numbersText(values: readonly number[]): string {
  return values.length > 0 ? values.join(', ') : '—';
}

function sessionsText(sessionsPerWeek: number, sessionsPerWeekMax?: number): string {
  return sessionsPerWeekMax != null && sessionsPerWeekMax !== sessionsPerWeek
    ? `${sessionsPerWeek}→${sessionsPerWeekMax}`
    : `${sessionsPerWeek}`;
}

function boolText(value: boolean): string {
  return value ? 'да' : 'нет';
}

/**
 * Сравнение параметров 2–3 программ: только факты (без «лучше/хуже» и без
 * рекомендаций). Входные записи не мутируются.
 */
export function compareProgramCatalog(
  a: StrengthSportProgramCatalogItem,
  b: StrengthSportProgramCatalogItem,
  c?: StrengthSportProgramCatalogItem,
): StrengthSportProgramComparison {
  const items = c ? [a, b, c] : [a, b];
  const row = (
    label: string,
    read: (item: StrengthSportProgramCatalogItem) => string,
  ): StrengthSportProgramCompareFact => ({
    label,
    values: items.map((item) => read(item)),
  });

  const facts: StrengthSportProgramCompareFact[] = [
    row('Спорт', (item) => STRENGTH_SPORT_CATALOG_SPORT_LABEL_RU[item.sport] ?? item.sport),
    row('Недели', (item) => String(item.weeks)),
    row('Дни в неделю', (item) => sessionsText(item.sessionsPerWeek, item.sessionsPerWeekMax)),
    row('Уровни', (item) => listText(item.levels)),
    row('Период', (item) => item.period || '—'),
    row('Фазы', (item) => {
      const titles = item.phaseTitles && item.phaseTitles.length > 0 ? `: ${item.phaseTitles.join('; ')}` : '';
      return `${item.phasesCount}${titles}`;
    }),
    row('Делоды', (item) => numbersText(item.deloadWeeks)),
    row('Тейпер', (item) => numbersText(item.taperWeeks)),
    row('Mock-недели', (item) => numbersText(item.mockWeeks)),
    row('Оборудование', (item) => listText(item.equipment)),
    row('Спец-снаряды', (item) => boolText(item.needsSpecialty)),
    row('Болгарский daily-max', (item) => boolText(item.bulgarian)),
    row('TM (доля ПМ)', (item) => (item.tmFactor != null ? String(item.tmFactor) : '—')),
    row(
      'Происхождение / статус',
      (item) =>
        `${item.runner === 'ss-cycle' ? 'SS-цикл' : 'внешний шаблон LMS'} · ${
          item.provenance.sourceStatus === 'explicit' ? 'источник указан' : 'источник не указан'
        }`,
    ),
    row('Источник', (item) => item.provenance.sourceLine),
    row('Сборка плана', (item) => (item.canBuild ? 'доступна' : 'недоступна')),
    row('Адаптация', (item) => (item.canAdapt ? 'доступна' : 'недоступна')),
  ];

  return { items: [...items], facts, disclaimer: PROGRAM_CATALOG_COMPARE_DISCLAIMER };
}

/** Человекочитаемое происхождение записи каталога (без выдуманных «проверено»). */
export function formatProgramProvenance(item: StrengthSportProgramCatalogItem): string {
  const provenance = item.provenance ?? {
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
    sourceStatus: 'not_stated' as const,
  };
  if (item.runner === 'external-lms') {
    const source =
      provenance.sourceStatus === 'explicit' ? `Источник: ${provenance.sourceLine}` : provenance.sourceLine;
    return `${EXTERNAL_LMS_READONLY_LABEL}. ${source}`;
  }
  if (provenance.sourceStatus === 'explicit') return `Источник: ${provenance.sourceLine}`;
  return NOT_STATED_PROVENANCE_TEXT;
}

/** Сводка по каталогу: всего / SS / внешние / по видам спорта / статусы источников. */
export function catalogSummary(catalog: StrengthSportProgramCatalogItem[]): StrengthSportCatalogSummary {
  const items = Array.isArray(catalog) ? catalog : [];
  const bySport: Record<string, number> = { ta: 0, pl: 0, strongman: 0, bb: 0, hybrid: 0 };
  let ssCycles = 0;
  let external = 0;
  let explicitSources = 0;
  let notStatedSources = 0;
  for (const item of items) {
    if (!item) continue;
    if (item.runner === 'ss-cycle') ssCycles += 1;
    if (item.runner === 'external-lms') external += 1;
    if (item.sport) bySport[item.sport] = (bySport[item.sport] ?? 0) + 1;
    const status = item.provenance?.sourceStatus;
    if (status === 'explicit') explicitSources += 1;
    else if (status === 'not_stated') notStatedSources += 1;
  }
  return { total: items.length, ssCycles, external, bySport, explicitSources, notStatedSources };
}
