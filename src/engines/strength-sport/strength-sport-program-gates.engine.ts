/**
 * strength-sport-program-gates.engine.ts — гейты профиля для готовых программ ТА/стронга
 * (путь A, TP-A-02): травмы, исключения, подвижность, оборудование, болгарский daily-max,
 * уровень/возраст, весогонка, осевая нагрузка.
 *
 * Чистый движок: без DOM/storage/Date/Math.random, входы не мутирует, порядок
 * конфликтов и замен детерминирован. Никаких новых медицинских чисел/дозировок/PMID/URL:
 * только существующие правила репозитория (isHardInjurySS/filterByInjury, gentleFactor,
 * isMobilityRestricted, hasSpecialtyEquipment, STRONG_FALLBACK, bulgarianGate,
 * suggestExerciseAlternatives, WEIGHT_CUT_DISCLAIMER).
 *
 * Исход для программы:
 *  - 'ok' — конфликтов и адаптаций нет;
 *  - 'requires_adaptation' — найдены замены/фолбэк, щадящий режим или предупреждения;
 *  - 'blocked' — болгарский гейт, гейт уровня новичка или жёсткий конфликт без замены.
 * Противопоказанное упражнение не остаётся в плане молча: либо замена с записью
 * в adaptations, либо blocker с причиной.
 */
import type { SSCycleMeta, SSCycleTemplate, SSDaySpec, SSExerciseSpec, SSSetSpec } from '../../data/ss-cycles/ss-types';
import { getExerciseByIdFull } from '../../core/exercise-catalog';
import { bulgarianGate } from './strength-sport-ss-selector.engine';
import { filterByInjury, isHardInjurySS } from './strength-sport-selection';
import { isAxialLoadExerciseSS, isMobilityRestricted } from './strength-sport-mobility';
import {
  normalizeEquipmentToken,
  replacementEquipment,
  suggestExerciseAlternatives,
  type ExerciseAlternativeOptions,
} from './strength-sport-exercise-replace.engine';
import {
  SS_EX_META,
  SS_SPECIALTY_EQUIPMENT,
  STRONG_FALLBACK,
  gentleFactor,
  getExerciseMeta,
  hasSpecialtyEquipment,
  isStrong,
} from './strength-sport-pool.engine';
import { isCarry } from './strength-sport-event-types';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { WEIGHT_CUT_DISCLAIMER } from './strength-sport-weight-cut.engine';

export interface StrengthSportGateProfile {
  injuries?: any[];
  excludedExercises?: string[];
  mobilityRestrictions?: string[];
  equipment?: string[];
  level?: string;
  age?: number;
  sex?: 'male' | 'female';
  acwrZone?: string | null;
  cycleConsent?: boolean;
  weightCutKg?: number;
  allowExotic?: boolean;
  avoidAxialLoad?: boolean;
}

export interface StrengthSportGateAdaptation {
  kind: 'safety_swap' | 'exclusion_swap' | 'mobility_swap' | 'equipment_fallback';
  fromId: string;
  toId: string;
  reason: string;
}

export interface StrengthSportProgramGateResult {
  status: 'ok' | 'requires_adaptation' | 'blocked';
  blockers: string[];
  warnings: string[];
  hardInjury: boolean;
  conflictIds: string[];
  adaptations: StrengthSportGateAdaptation[];
}

type GateConflictType = 'excluded' | 'injury' | 'mobility' | 'axial' | 'equipment';

interface GateConflictCause {
  type: GateConflictType;
  /** Токен требуемого снаряда для equipment-конфликта. */
  need?: string;
  specialty?: boolean;
}

const EQUIPMENT_LABEL: Record<string, string> = {
  barbell: 'штанга',
  dumbbell: 'гантели',
  machine: 'тренажёр',
  cable: 'трос/блок',
  bodyweight: 'вес тела',
  specialty: 'спец-снаряд',
};

function normalizeIdList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.map((x) => String(x ?? '').trim()).filter((s) => s.length > 0);
}

function normalizeEquipmentList(equipmentRaw: string[] | null | undefined): string[] {
  if (!Array.isArray(equipmentRaw)) return [];
  const out: string[] = [];
  for (const raw of equipmentRaw) {
    const token = normalizeEquipmentToken(String(raw ?? ''));
    if (token && !out.includes(token)) out.push(token);
  }
  return out;
}

function hasHardInjuryInjuries(injuries: unknown): boolean {
  return Array.isArray(injuries) && injuries.some((inj) => isHardInjurySS(inj));
}

function isKnownExerciseId(id: string): boolean {
  const key = String(id ?? '').trim();
  if (!key) return false;
  if (Object.prototype.hasOwnProperty.call(SS_EX_META, key)) return true;
  try {
    if (getExerciseByIdFull(key)) return true;
  } catch {
    /* каталог недоступен — считаем id неизвестным */
  }
  return false;
}

/**
 * Требуемый снаряд упражнения по каталогу/подсказкам замены.
 * null = неизвестное упражнение или вес тела (ограничений по инвентарю нет).
 */
function equipmentRequirementFor(id: string): string | null {
  try {
    if (isBodyweightExerciseSS(id)) return 'bodyweight';
  } catch {
    /* load-model недоступен */
  }
  if (!isKnownExerciseId(id)) return null;
  let raw: string | null = null;
  try {
    raw = replacementEquipment(id);
  } catch {
    raw = null;
  }
  if (!raw) return null;
  const token = normalizeEquipmentToken(raw);
  return token || null;
}

/**
 * Доступно ли упражнение при заданном наборе инвентаря (как filterPool/hasSpecialtyEquipment):
 * пустой список = доступно всё; вес тела — всегда; спец-снаряды — только при спец-оборудовании
 * (кроме фермера-фолбэка, который pool разрешает без спец-снарядов); неизвестное — доступно.
 */
function isEquipmentAvailableFor(id: string, equipmentRaw?: string[] | null): boolean {
  const eq = normalizeEquipmentList(equipmentRaw);
  if (eq.length === 0) return true;
  const need = equipmentRequirementFor(id);
  if (!need || need === 'bodyweight') return true;
  if (need === 'specialty') {
    if (id === 'farmers_walk_heavy') return true;
    return hasSpecialtyEquipment(eq);
  }
  // Как filterPool: стронг-ивент доступен при спец-снарядах (канон 'other' + алиасы),
  // даже если подсказка инвентаря в SS_REPLACE_EQUIPMENT_HINT — dumbbell (circus_db_*).
  if (isStrong(id) && hasSpecialtyEquipment(eq)) return true;
  if (need === 'barbell' || need === 'dumbbell' || need === 'machine' || need === 'cable') {
    return eq.includes(need);
  }
  if (SS_SPECIALTY_EQUIPMENT.has(need)) return hasSpecialtyEquipment(eq);
  // Нестандартный/неизвестный токен снаряда не блокируем.
  return true;
}

function safeGetExerciseMeta(id: string): { name?: string; group?: string; pattern?: string } | null {
  try {
    return getExerciseMeta(id) as { name?: string; group?: string; pattern?: string };
  } catch {
    return null;
  }
}

function metaNameFor(id: string): string {
  const meta = safeGetExerciseMeta(id);
  const ssMeta = SS_EX_META[id];
  return meta?.name || ssMeta?.name || id;
}

function safeIsBodyweight(id: string): boolean {
  try {
    return isBodyweightExerciseSS(id);
  } catch {
    return false;
  }
}

function isBodyweightTargetId(id: string): boolean {
  if (safeIsBodyweight(id)) return true;
  if (SS_EX_META[id]?.pattern === 'core') return true;
  return equipmentRequirementFor(id) === 'bodyweight';
}

/** Уникальные id упражнений шаблона (weeks + week1), порядок первого появления. */
export function collectTemplateExerciseIds(template: SSCycleTemplate): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const addDays = (days: SSDaySpec[] | undefined | null) => {
    if (!Array.isArray(days)) return;
    for (const day of days) {
      if (!day || !Array.isArray(day.exercises)) continue;
      for (const ex of day.exercises) {
        const id = typeof ex?.id === 'string' ? ex.id.trim() : '';
        if (!id) continue;
        const key = id.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(id);
      }
    }
  };
  if (template && Array.isArray(template.weeks)) {
    for (const week of template.weeks) addDays(week);
  }
  if (template && Array.isArray(template.week1)) addDays(template.week1);
  return out;
}

function collectTemplateNames(template: SSCycleTemplate): Map<string, string> {
  const out = new Map<string, string>();
  const addDays = (days: SSDaySpec[] | undefined | null) => {
    if (!Array.isArray(days)) return;
    for (const day of days) {
      if (!day || !Array.isArray(day.exercises)) continue;
      for (const ex of day.exercises) {
        const id = typeof ex?.id === 'string' ? ex.id.trim() : '';
        if (!id) continue;
        const key = id.toLowerCase();
        if (out.has(key)) continue;
        const name = typeof ex?.name === 'string' && ex.name.trim() ? ex.name.trim() : '';
        out.set(key, name || id);
      }
    }
  };
  if (template && Array.isArray(template.weeks)) {
    for (const week of template.weeks) addDays(week);
  }
  if (template && Array.isArray(template.week1)) addDays(template.week1);
  return out;
}

function collectConflictCauses(
  id: string,
  profile: StrengthSportGateProfile,
  excludedSet: Set<string>,
  hardInjury: boolean,
): GateConflictCause[] {
  const causes: GateConflictCause[] = [];
  const key = id.toLowerCase();
  if (excludedSet.has(key)) causes.push({ type: 'excluded' });
  if (hardInjury && filterByInjury([id], profile.injuries).length === 0) {
    causes.push({ type: 'injury' });
  }
  if (isMobilityRestricted(id, profile.mobilityRestrictions)) {
    causes.push({ type: 'mobility' });
  }
  if (profile.avoidAxialLoad && isAxialLoadExerciseSS(id)) {
    causes.push({ type: 'axial' });
  }
  if (!isEquipmentAvailableFor(id, profile.equipment)) {
    const need = equipmentRequirementFor(id) || 'specialty';
    causes.push({ type: 'equipment', need, specialty: need === 'specialty' });
  }
  return causes;
}

function primaryAdaptationKind(causes: GateConflictCause[]): StrengthSportGateAdaptation['kind'] {
  if (causes.some((c) => c.type === 'excluded')) return 'exclusion_swap';
  if (causes.some((c) => c.type === 'injury')) return 'safety_swap';
  if (causes.some((c) => c.type === 'mobility')) return 'mobility_swap';
  if (causes.some((c) => c.type === 'axial')) return 'safety_swap';
  return 'equipment_fallback';
}

/**
 * Финальная цель фолбэка спец-снаряда по STRONG_FALLBACK (как resolveFallback в pool):
 * переносы → farmers_walk_heavy, остальные идут по цепочке до не-спец-цели.
 */
function resolveSpecialtyFallback(id: string): string | null {
  if (isCarry(id) && id !== 'farmers_walk_heavy') return 'farmers_walk_heavy';
  if (id === 'farmers_walk_heavy') return STRONG_FALLBACK[id] || null;
  let cur: string | undefined = STRONG_FALLBACK[id];
  const visited = new Set<string>([id]);
  while (cur && !visited.has(cur)) {
    if (!Object.prototype.hasOwnProperty.call(STRONG_FALLBACK, cur)) return cur;
    if (isCarry(cur) && cur !== 'farmers_walk_heavy') return 'farmers_walk_heavy';
    if (cur === 'farmers_walk_heavy') return 'farmers_walk_heavy';
    visited.add(cur);
    cur = STRONG_FALLBACK[cur];
  }
  return cur || null;
}

function candidateBlocksSafety(
  targetId: string,
  profile: StrengthSportGateProfile,
  excludedSet: Set<string>,
  hardInjury: boolean,
): boolean {
  if (excludedSet.has(targetId.toLowerCase())) return true;
  if (hardInjury && filterByInjury([targetId], profile.injuries).length === 0) return true;
  if (isMobilityRestricted(targetId, profile.mobilityRestrictions)) return true;
  return false;
}

function candidateFullyAllowed(
  targetId: string,
  profile: StrengthSportGateProfile,
  excludedSet: Set<string>,
  hardInjury: boolean,
): boolean {
  if (candidateBlocksSafety(targetId, profile, excludedSet, hardInjury)) return false;
  if (profile.avoidAxialLoad && isAxialLoadExerciseSS(targetId)) return false;
  if (!isEquipmentAvailableFor(targetId, profile.equipment)) return false;
  return true;
}

interface ReplacementChoice {
  toId: string;
  via: 'strong_fallback' | 'suggest';
}

function findReplacement(
  id: string,
  fromName: string,
  causes: GateConflictCause[],
  profile: StrengthSportGateProfile,
  excludedSet: Set<string>,
  hardInjury: boolean,
  usedSuggestedTargets: Set<string>,
): ReplacementChoice | null {
  const specialtyConflict = causes.some((c) => c.type === 'equipment' && c.need === 'specialty');
  if (specialtyConflict) {
    const fb = resolveSpecialtyFallback(id);
    // P1 (ревью): фолбэк спец-снаряда тоже обязан проходить гейт оборудования профиля,
    // иначе план получит упражнение, недоступное в зале пользователя.
    // При avoidAxialLoad осевой фолбэк пропускаем и идём к неосевым альтернативам.
    if (
      fb &&
      fb.toLowerCase() !== id.toLowerCase() &&
      !(profile.avoidAxialLoad && isAxialLoadExerciseSS(fb)) &&
      candidateFullyAllowed(fb, profile, excludedSet, hardInjury)
    ) {
      return { toId: fb, via: 'strong_fallback' };
    }
  }

  const ssMeta = SS_EX_META[id];
  const meta = safeGetExerciseMeta(id);
  const exerciseForSuggest = {
    id,
    name: meta?.name || ssMeta?.name || fromName || id,
    group: ssMeta?.group || meta?.group || 'legs',
    pattern: ssMeta?.pattern || meta?.pattern || 'unknown',
  };
  const options: ExerciseAlternativeOptions = { max: 12 };
  if (Array.isArray(profile.equipment) && profile.equipment.length > 0) {
    options.equipment = profile.equipment;
  }
  if (Array.isArray(profile.injuries) && profile.injuries.length > 0) {
    options.injuries = profile.injuries as ExerciseAlternativeOptions['injuries'];
  }
  if (Array.isArray(profile.excludedExercises) && profile.excludedExercises.length > 0) {
    options.excludedExercises = profile.excludedExercises;
  }

  let alternatives: Array<{ id?: string }> = [];
  try {
    alternatives = suggestExerciseAlternatives(exerciseForSuggest, options);
  } catch {
    alternatives = [];
  }

  const originalIsBodyweight = isBodyweightTargetId(id);
  const allowed: string[] = [];
  for (const alt of alternatives) {
    const cid = typeof alt?.id === 'string' ? alt.id.trim() : '';
    if (!cid || cid.toLowerCase() === id.toLowerCase()) continue;
    if (usedSuggestedTargets.has(cid.toLowerCase())) continue;
    if (!candidateFullyAllowed(cid, profile, excludedSet, hardInjury)) continue;
    const targetIsBodyweight = isBodyweightTargetId(cid);
    // bodyweightCapability в профиль не входит: без подтверждённой возможности
    // не заменяем силовое упражнение на вис/подтягивания/кор (doc §3.3).
    if (targetIsBodyweight && !originalIsBodyweight) continue;
    allowed.push(cid);
  }
  if (allowed.length === 0) return null;

  let chosen = allowed[0];
  if (profile.avoidAxialLoad) {
    const nonAxial = allowed.find((cid) => !isAxialLoadExerciseSS(cid));
    if (nonAxial) chosen = nonAxial;
  }
  usedSuggestedTargets.add(chosen.toLowerCase());
  return { toId: chosen, via: 'suggest' };
}

function adaptationReason(
  kind: StrengthSportGateAdaptation['kind'],
  fromId: string,
  fromName: string,
  toId: string,
  toName: string,
  causes: GateConflictCause[],
  via: ReplacementChoice['via'],
): string {
  if (kind === 'exclusion_swap') {
    return `Исключено пользователем: «${fromName}» (${fromId}) → «${toName}» (${toId})`;
  }
  if (kind === 'safety_swap') {
    if (causes.some((c) => c.type === 'axial') && !causes.some((c) => c.type === 'injury')) {
      return `Ограничение осевой нагрузки: «${fromName}» (${fromId}) → «${toName}» (${toId})`;
    }
    return `Жёсткая травма: «${fromName}» (${fromId}) → «${toName}» (${toId})`;
  }
  if (kind === 'mobility_swap') {
    return `Ограничение подвижности: «${fromName}» (${fromId}) → «${toName}» (${toId})`;
  }
  const eq = causes.find((c) => c.type === 'equipment');
  const label = EQUIPMENT_LABEL[eq?.need || ''] || eq?.need || 'оборудование';
  if (via === 'strong_fallback' || eq?.specialty) {
    return `Нет спец-снаряда: «${fromName}» (${fromId}) → «${toName}» (${toId}) (фолбэк)`;
  }
  return `Нет оборудования (${label}): «${fromName}» (${fromId}) → «${toName}» (${toId})`;
}

function blockerReason(type: 'excluded' | 'injury' | 'mobility', fromId: string, fromName: string): string {
  if (type === 'excluded') {
    return `Исключено пользователем: «${fromName}» (${fromId}) — безопасная замена не найдена`;
  }
  if (type === 'injury') {
    return `Жёсткая травма: «${fromName}» (${fromId}) — безопасная замена не найдена`;
  }
  return `Ограничение подвижности: «${fromName}» (${fromId}) — безопасная замена не найдена`;
}

function cloneMeta(meta: SSCycleMeta): SSCycleMeta {
  const out: SSCycleMeta = { ...meta };
  if (Array.isArray(meta.equipment)) out.equipment = meta.equipment.map((x) => String(x));
  if (Array.isArray(meta.level)) out.level = meta.level.map((x) => x);
  if (Array.isArray(meta.conditions)) out.conditions = meta.conditions.map((x) => String(x));
  if (Array.isArray(meta.tags)) out.tags = meta.tags.map((x) => String(x));
  if (Array.isArray(meta.phases)) out.phases = meta.phases.map((p) => ({ ...p }));
  if (Array.isArray(meta.deloadWeeks)) out.deloadWeeks = meta.deloadWeeks.map((x) => Number(x));
  if (Array.isArray(meta.taperWeeks)) out.taperWeeks = meta.taperWeeks.map((x) => Number(x));
  if (Array.isArray(meta.mockWeeks)) out.mockWeeks = meta.mockWeeks.map((x) => Number(x));
  return out;
}

function cloneDay(day: SSDaySpec): SSDaySpec {
  if (!day || typeof day !== 'object') return day;
  return {
    ...day,
    exercises: Array.isArray(day.exercises)
      ? day.exercises.map((ex) => ({
          ...ex,
          sets: Array.isArray(ex?.sets) ? ex.sets.map((s) => ({ ...s }) as SSSetSpec) : [],
        }))
      : [],
  };
}

function cloneTemplate(template: SSCycleTemplate): SSCycleTemplate {
  if (!template || typeof template !== 'object') return template;
  const meta = template.meta ? cloneMeta(template.meta) : template.meta;
  const week1 = Array.isArray(template.week1) ? template.week1.map(cloneDay) : [];
  const weeks = Array.isArray(template.weeks)
    ? template.weeks.map((week) => (Array.isArray(week) ? week.map(cloneDay) : []))
    : [];
  return { meta, week1, weeks };
}

function applySwapToExerciseSpec(ex: SSExerciseSpec, adaptation: StrengthSportGateAdaptation): SSExerciseSpec {
  const toId = adaptation.toId;
  const meta = safeGetExerciseMeta(toId);
  const ssMeta = SS_EX_META[toId];
  const name = meta?.name || ssMeta?.name || ex.name || toId;
  const group = meta?.group || ssMeta?.group || ex.group;
  const next: SSExerciseSpec = { ...ex, id: toId, name, group };
  // base/baseMult относились к старому движению — не наследуем чужую базу ПМ.
  delete next.base;
  delete next.baseMult;
  const targetIsBodyweight = isBodyweightTargetId(toId);
  if (targetIsBodyweight) {
    next.bodyweight = true;
    next.sets = (Array.isArray(next.sets) ? next.sets : []).map((s) => ({ ...s, pct: 0 }));
  } else {
    delete next.bodyweight;
  }
  return next;
}

/**
 * Проверить упражнение против профиля (исключения/жёсткая травма/подвижность/оборудование).
 * Мягкая травма не запрещает упражнение (щадящий режим применяет сборка через gentleFactor).
 */
export function evaluateExerciseSafetyForProfile(
  exerciseId: string,
  profile: StrengthSportGateProfile | undefined,
): { allowed: boolean; reason?: string } {
  const p: StrengthSportGateProfile = profile && typeof profile === 'object' ? profile : {};
  const id = typeof exerciseId === 'string' ? exerciseId.trim() : '';
  if (!id) return { allowed: false, reason: 'Не указан id упражнения' };
  const excludedSet = new Set(normalizeIdList(p.excludedExercises).map((s) => s.toLowerCase()));
  if (excludedSet.has(id.toLowerCase())) {
    return { allowed: false, reason: `Исключено пользователем: ${id}` };
  }
  const hardInjury = hasHardInjuryInjuries(p.injuries);
  if (hardInjury && filterByInjury([id], p.injuries).length === 0) {
    return { allowed: false, reason: `Жёсткая травма: ${id}` };
  }
  if (isMobilityRestricted(id, p.mobilityRestrictions)) {
    return { allowed: false, reason: `Ограничение подвижности: ${id}` };
  }
  if (!isEquipmentAvailableFor(id, p.equipment)) {
    const need = equipmentRequirementFor(id) || '';
    const label = EQUIPMENT_LABEL[need] || need || 'оборудование';
    return { allowed: false, reason: `Нет оборудования (${label}): ${id}` };
  }
  return { allowed: true };
}

/**
 * Оценить программу-шаблон под профиль пользователя.
 * Возвращает статус, причины блокировки/предупреждения, список конфликтных упражнений
 * и план замен (adaptations). Шаблон и профиль не мутируются.
 */
export function evaluateProgramForProfile(
  template: SSCycleTemplate,
  profile: StrengthSportGateProfile | undefined,
): StrengthSportProgramGateResult {
  const p: StrengthSportGateProfile = profile && typeof profile === 'object' ? profile : {};
  const blockers: string[] = [];
  const warnings: string[] = [];
  const adaptations: StrengthSportGateAdaptation[] = [];
  const conflictIds: string[] = [];
  const hardInjury = hasHardInjuryInjuries(p.injuries);

  if (!template || !template.meta) {
    return {
      status: 'blocked',
      blockers: ['Шаблон программы не передан'],
      warnings: [],
      hardInjury,
      conflictIds: [],
      adaptations: [],
    };
  }

  const meta = template.meta;
  const metaLevel = Array.isArray(meta.level) ? meta.level : [];

  // Болгарский daily-max — fail-closed, как bulgarianGate в селекторе и сборке.
  if (meta.bulgarian) {
    const block = bulgarianGate({
      mode: meta.mode,
      level: p.level ?? '',
      daysPerWeek: meta.sessionsPerWeek,
      weeks: meta.weeks,
      acwrZone: p.acwrZone ?? null,
      cycleConsent: !!p.cycleConsent,
      age: p.age,
    });
    if (block) blockers.push(block);
  }

  // Гейт уровня: новичку недоступны циклы без beginner в meta.level (как rankSSCycle).
  if (p.level === 'beginner' && !metaLevel.includes('beginner')) {
    blockers.push(`Цикл для ${metaLevel.join('/')} — новичку недоступен (гейт уровня)`);
  }

  // Masters 40+ на 6-дневном цикле — предупреждение (порог/правило rankSSCycle).
  if (typeof p.age === 'number' && p.age >= 40 && meta.sessionsPerWeek >= 6) {
    warnings.push(
      `Masters 40+: цикл ${meta.sessionsPerWeek} д/нед — высокий недельный объём, следите за восстановлением`,
    );
  }

  const eqRaw = Array.isArray(p.equipment) ? p.equipment : undefined;
  if (meta.needsSpecialty && eqRaw && eqRaw.length > 0 && !hasSpecialtyEquipment(eqRaw)) {
    warnings.push('Цикл требует спец-снаряды — спец-оборудование не отмечено, применяется фолбэк (STRONG_FALLBACK)');
  }

  if (typeof p.weightCutKg === 'number' && Number.isFinite(p.weightCutKg) && p.weightCutKg > 0) {
    warnings.push(`Весогонка −${p.weightCutKg} кг: ${WEIGHT_CUT_DISCLAIMER}`);
  }

  const ids = collectTemplateExerciseIds(template);
  const nameById = collectTemplateNames(template);

  if (p.avoidAxialLoad) {
    const axial = ids.filter((id) => isAxialLoadExerciseSS(id));
    if (axial.length > 0) {
      warnings.push(
        `Ограничение осевой нагрузки (avoidAxialLoad): ${axial.join(', ')} — движок предпочтёт неосевые варианты`,
      );
    }
  }

  const excludedSet = new Set(normalizeIdList(p.excludedExercises).map((s) => s.toLowerCase()));
  const gentleAffected: string[] = [];
  const usedSuggestedTargets = new Set<string>();
  const unknownEquipmentWarned = new Set<string>();

  for (const id of ids) {
    const fromName = nameById.get(id.toLowerCase()) || metaNameFor(id) || id;
    // Неизвестное каталогу SS упражнение при явном списке инвентаря — fail-open,
    // но честно предупреждаем, что проверка оборудования для него не выполнялась.
    if (eqRaw && eqRaw.length > 0 && !isKnownExerciseId(id)) {
      const key = id.toLowerCase();
      if (!unknownEquipmentWarned.has(key)) {
        unknownEquipmentWarned.add(key);
        warnings.push(
          `Оборудование для «${fromName}» (${id}) не указано в каталоге SS — проверка инвентаря пропущена (не блок)`,
        );
      }
    }
    const causes = collectConflictCauses(id, p, excludedSet, hardInjury);
    if (causes.length > 0) {
      conflictIds.push(id);
      const kind = primaryAdaptationKind(causes);
      const replacement = findReplacement(id, fromName, causes, p, excludedSet, hardInjury, usedSuggestedTargets);
      if (replacement) {
        const toName = metaNameFor(replacement.toId) || replacement.toId;
        adaptations.push({
          kind,
          fromId: id,
          toId: replacement.toId,
          reason: adaptationReason(kind, id, fromName, replacement.toId, toName, causes, replacement.via),
        });
      } else {
        const blocking = causes.find(
          (c): c is GateConflictCause & { type: 'excluded' | 'injury' | 'mobility' } =>
            c.type === 'excluded' || c.type === 'injury' || c.type === 'mobility',
        );
        if (blocking) {
          blockers.push(blockerReason(blocking.type, id, fromName));
        } else if (causes.some((c) => c.type === 'axial') && !causes.some((c) => c.type === 'equipment')) {
          // Осевая нагрузка — предпочтение (как preferNonAxial в пуле): без неосевой
          // замены упражнение остаётся, но не блокирует программу.
          warnings.push(
            `Ограничение осевой нагрузки (avoidAxialLoad): «${fromName}» (${id}) — неосевая замена не найдена, упражнение оставлено; проверьте профиль/инвентарь`,
          );
        } else {
          const eqCause = causes.find((c) => c.type === 'equipment');
          if (eqCause?.specialty && meta.needsSpecialty) {
            blockers.push(`Нет спец-снаряда для «${fromName}» (${id}) — фолбэк не найден`);
          } else {
            const label = EQUIPMENT_LABEL[eqCause?.need || ''] || eqCause?.need || 'оборудование';
            warnings.push(
              `Нет оборудования (${label}) для «${fromName}» (${id}) — замена не найдена, проверьте инвентарь`,
            );
          }
        }
      }
    } else {
      // Мягкая травма: не блок, а щадящий режим (gentleFactor в сборке) + пометка.
      let gentle = 1;
      try {
        gentle = gentleFactor(id, p.injuries as any);
      } catch {
        gentle = 1;
      }
      if (gentle < 1) gentleAffected.push(id);
    }
  }

  if (gentleAffected.length > 0) {
    const list = gentleAffected.map((id) => `${nameById.get(id.toLowerCase()) || id} (${id})`).join(', ');
    warnings.push(`Щадящий режим по травме (gentleFactor): ${list} — вес/RIR будут скорректированы`);
  }

  const status: StrengthSportProgramGateResult['status'] =
    blockers.length > 0
      ? 'blocked'
      : conflictIds.length > 0 || adaptations.length > 0 || warnings.length > 0
        ? 'requires_adaptation'
        : 'ok';

  return { status, blockers, warnings, hardInjury, conflictIds, adaptations };
}

/**
 * Глубокая копия шаблона с применением замен (adaptations) из evaluateProgramForProfile.
 * Входной шаблон не мутируется. Если есть blockers — возвращается копия исходного
 * шаблона без замен (вызывающий решает: блок/другой цикл); planned-adaptations
 * остаются в ответе для отображения.
 */
export function adaptSSCycleTemplateForProfile(
  template: SSCycleTemplate,
  profile: StrengthSportGateProfile | undefined,
): {
  template: SSCycleTemplate;
  adaptations: StrengthSportGateAdaptation[];
  blockers: string[];
  warnings: string[];
} {
  const evaluation = evaluateProgramForProfile(template, profile);
  const cloned = cloneTemplate(template);
  if (evaluation.blockers.length > 0) {
    return {
      template: cloned,
      adaptations: evaluation.adaptations,
      blockers: evaluation.blockers,
      warnings: evaluation.warnings,
    };
  }

  const adaptationByFrom = new Map<string, StrengthSportGateAdaptation>();
  for (const a of evaluation.adaptations) {
    if (!a || !a.fromId || !a.toId) continue;
    const key = a.fromId.toLowerCase();
    if (!adaptationByFrom.has(key)) adaptationByFrom.set(key, a);
  }

  if (adaptationByFrom.size > 0) {
    const swapDays = (days: SSDaySpec[]) => {
      if (!Array.isArray(days)) return;
      for (const day of days) {
        if (!day || !Array.isArray(day.exercises)) continue;
        // Сначала применяем замены, затем схлопываем возможные дубли id в сессии
        // (замена могла совпасть с упражнением, уже стоящим в этом дне).
        const mapped = day.exercises.map((ex) => {
          if (!ex || typeof ex.id !== 'string') return { ex, swapped: false };
          const a = adaptationByFrom.get(ex.id.toLowerCase());
          if (!a) return { ex, swapped: false };
          return { ex: applySwapToExerciseSpec(ex, a), swapped: true };
        });
        if (!mapped.some((m) => m.swapped)) {
          day.exercises = mapped.map((m) => m.ex);
          continue;
        }
        const seen = new Set<string>();
        const kept: SSExerciseSpec[] = [];
        // Не-swapped оригиналы имеют приоритет: если swapped-замена совпала с уже
        // стоящим упражнением дня, дубль отбрасываем (оригинал остаётся один раз).
        for (let i = 0; i < mapped.length; i++) {
          const m = mapped[i];
          const k = typeof m.ex?.id === 'string' ? m.ex.id.toLowerCase() : '';
          if (!k) {
            kept.push(m.ex);
            continue;
          }
          if (seen.has(k)) continue;
          if (m.swapped) {
            const hasOriginalLater = mapped.some(
              (o, j) => j > i && !o.swapped && typeof o.ex?.id === 'string' && o.ex.id.toLowerCase() === k,
            );
            if (hasOriginalLater) continue;
          }
          seen.add(k);
          kept.push(m.ex);
        }
        // Если все упражнения дня схлопнулись в один дубль — оставляем хотя бы одно.
        day.exercises = kept.length ? kept : mapped.map((m) => m.ex);
      }
    };
    if (Array.isArray(cloned.weeks)) {
      for (const week of cloned.weeks) {
        if (Array.isArray(week)) swapDays(week);
      }
    }
    if (Array.isArray(cloned.week1)) swapDays(cloned.week1);
  }

  return {
    template: cloned,
    adaptations: evaluation.adaptations,
    blockers: [],
    warnings: evaluation.warnings,
  };
}
