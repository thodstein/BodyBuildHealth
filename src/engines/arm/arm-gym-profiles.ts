/**
 * arm-gym-profiles.ts — wave 10: профили доступного оборудования для ARM-плана
 * («Полный зал» / «Дом/минимум» / «Поездка/отель»), сводка доступности и
 * точечная адаптация одной недели без пересборки всего плана.
 *
 * Честность классификации (эвристика по каталогу, не медицинская норма):
 *  - требование выводится из поля `equipment` каталога ARM_EXERCISES:
 *    cable/barbell/dumbbell/band/bodyweight → одноимённый токен;
 *    grip_tool/machine/kettlebell → токен `special` (спец-снаряды хвата,
 *    тренажёры, гиря — не входят в «дом/минимум» и «поездку»);
 *  - `bodyweight` с упоминанием перекладины/полотенца/подтягиваний/виса
 *    в id/названии/технике/комментарии → токен `pullup` (нужен турник);
 *  - упражнение вне каталога / неизвестное оборудование → требование
 *    неизвестно: доступно только в `full_gym` (консервативно, не угадываем).
 *
 * Чистый детерминированный модуль: без Date/random/storage/UI; вход не мутируется.
 */
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import type { Exercise } from '../../core/types';
import { armExerciseQuality } from './arm-exercise-quality';
import { syncArmExerciseWorkSets } from './arm-sets-integrity.engine';

export type ArmGymProfileId = 'full_gym' | 'home_minimal' | 'travel';

export interface ArmGymProfile {
  id: ArmGymProfileId;
  label: string;
  description: string;
  /** Разрешённые токены оборудования (bodyweight/band/pullup/dumbbell/barbell/cable/special). */
  equipment: string[];
  travel: boolean;
  notes: string[];
}

export interface ArmGymUnavailableItem {
  week: number;
  exerciseName: string;
  muscle?: string;
}

export interface ArmGymReplacementItem {
  week: number;
  exerciseName: string;
  /** Название замены из каталога ARM; '' — доступной замены той же мышцы нет. */
  suggestion: string;
}

export interface ArmGymFitSummary {
  profileId: ArmGymProfileId;
  total: number;
  available: number;
  unavailable: ArmGymUnavailableItem[];
  replacements: ArmGymReplacementItem[];
}

export interface ArmTravelWeekResult {
  week: any | null;
  changed: number;
  removed: number;
  notes: string[];
}

export const ARM_GYM_PROFILES: ArmGymProfile[] = [
  {
    id: 'full_gym',
    label: 'Полный зал',
    description: 'Всё оборудование зала: штанги, гантели, блоки, тренажёры, спец-снаряды хвата, турник.',
    equipment: ['bodyweight', 'band', 'pullup', 'dumbbell', 'barbell', 'cable', 'special'],
    travel: false,
    notes: [
      'Доступно любое упражнение каталога (включая grip_tool/тренажёры/гирю).',
      'Упражнения вне каталога считаются доступными только в полном зале (оборудование не подтверждено).',
    ],
  },
  {
    id: 'home_minimal',
    label: 'Дом/минимум',
    description: 'Дом или минимальный инвентарь: гантели, резинки, турник, свой вес.',
    equipment: ['bodyweight', 'band', 'pullup', 'dumbbell'],
    travel: false,
    notes: [
      'Без штанги, блока, тренажёров и спец-снарядов хвата (grip_tool) — они помечаются недоступными с заменой по мышце.',
      'Гантельные варианты и резинки — база домашнего плана; перекладина (турник) нужна для висов/подтягиваний.',
    ],
  },
  {
    id: 'travel',
    label: 'Поездка/отель',
    description: 'В дороге или в отеле: только свой вес и резинки (без гантелей, турника и зала).',
    equipment: ['bodyweight', 'band'],
    travel: true,
    notes: [
      'Допустимы только упражнения со своим весом (без перекладины) и резинками.',
      'Гантели, штанга, блок, турник и спец-снаряды недоступны — замены ищутся в той же мышце среди резинок/своего веса, иначе упражнение снимается.',
    ],
  },
];

const FULL_GYM = ARM_GYM_PROFILES[0];

/** Безопасный поиск профиля: неизвестный id / prototype-мусор → null (без исключений). */
export function armGymProfile(id: string): ArmGymProfile | null {
  if (typeof id !== 'string') return null;
  const found = ARM_GYM_PROFILES.find((p) => p.id === id);
  return found || null;
}

/** Профиль по id с безопасным дефолтом «Полный зал» (неизвестный id → full_gym). */
export function armGymProfileOrDefault(id: string | null | undefined): ArmGymProfile {
  if (typeof id !== 'string') return FULL_GYM;
  return ARM_GYM_PROFILES.find((p) => p.id === id) || FULL_GYM;
}

const ARM_BY_ID = new Map<string, Exercise>();
const ARM_BY_NAME = new Map<string, Exercise>();
for (const ex of ARM_EXERCISES) {
  if (!ex || typeof ex !== 'object' || typeof ex.id !== 'string') continue;
  if (!ARM_BY_ID.has(ex.id)) ARM_BY_ID.set(ex.id, ex);
  const nm = typeof ex.name === 'string' ? ex.name.trim() : '';
  if (nm && !ARM_BY_NAME.has(nm)) ARM_BY_NAME.set(nm, ex);
}

/** Упоминание перекладины/полотенца/подтягиваний/виса — упражнению нужен турник. */
const PULLUP_TEXT_RE = /перекладин|полотенц|подтягив|вис\s+на|towel|pull[\s-]?up|dead\s*hang/i;

function requirementFromEquipment(rawEq: unknown, text: string): string[] | null {
  const raw = String(rawEq ?? '')
    .trim()
    .toLowerCase();
  if (!raw) return null;
  if (raw === 'bodyweight' || raw === 'bw' || raw === 'свой вес') {
    return PULLUP_TEXT_RE.test(text) ? ['pullup'] : ['bodyweight'];
  }
  if (raw === 'band' || raw === 'bands' || raw === 'резина') return ['band'];
  if (raw === 'dumbbell' || raw === 'db' || raw === 'гантель' || raw === 'гантели') return ['dumbbell'];
  if (raw === 'barbell' || raw === 'bb' || raw === 'штанга') return ['barbell'];
  if (raw === 'cable' || raw === 'блок' || raw === 'трос') return ['cable'];
  if (
    raw === 'grip_tool' ||
    raw === 'machine' ||
    raw === 'kettlebell' ||
    raw === 'special' ||
    raw === 'тренажёр' ||
    raw === 'гиря'
  ) {
    return ['special'];
  }
  if (raw === 'pullup' || raw === 'перекладина' || raw === 'турник') return ['pullup'];
  return null;
}

function catalogText(ex: Exercise): string {
  const anyEx = ex as any;
  return `${ex.id || ''} ${ex.name || ''} ${anyEx.technique || ''} ${anyEx.comments || ''}`;
}

function catalogRequirement(ex: Exercise | null | undefined): string[] | null {
  if (!ex || typeof ex !== 'object') return null;
  return requirementFromEquipment(ex.equipment, catalogText(ex));
}

function isRequirementAllowed(req: string[] | null, profile: ArmGymProfile): boolean {
  if (!req || req.length === 0) return profile.id === 'full_gym';
  return req.every((t) => profile.equipment.includes(t));
}

function resolveCatalogForPlanExercise(ex: any): Exercise | null {
  try {
    if (!ex || typeof ex !== 'object') return null;
    const id = typeof ex.exerciseId === 'string' ? ex.exerciseId.trim() : '';
    if (id && ARM_BY_ID.has(id)) return ARM_BY_ID.get(id) || null;
    const name = typeof ex.name === 'string' ? ex.name.trim() : '';
    if (name && ARM_BY_NAME.has(name)) return ARM_BY_NAME.get(name) || null;
  } catch {
    /* malformed */
  }
  return null;
}

function requirementForPlanExercise(ex: any, cat: Exercise | null): string[] | null {
  if (cat) return catalogRequirement(cat);
  if (!ex || typeof ex !== 'object') return null;
  const raw = typeof ex.equipment === 'string' ? ex.equipment : '';
  if (!raw.trim()) return null;
  return requirementFromEquipment(raw, `${ex.exerciseId || ''} ${ex.name || ''} ${ex.comment || ''}`);
}

/**
 * true — упражнение каталога доступно в профиле.
 * Неизвестный id/оборудование: доступно только в full_gym (консервативно);
 * неизвестный профиль трактуется как full_gym (armGymProfileOrDefault).
 */
export function armExerciseAllowedForProfile(exerciseId: string, profileId: ArmGymProfileId): boolean {
  try {
    const profile = armGymProfileOrDefault(profileId);
    const id = typeof exerciseId === 'string' ? exerciseId.trim() : '';
    if (!id) return profile.id === 'full_gym';
    const cat = ARM_BY_ID.get(id);
    if (!cat) return profile.id === 'full_gym';
    return isRequirementAllowed(catalogRequirement(cat), profile);
  } catch {
    return false;
  }
}

/** substitutionGroup-семьи каталога по ARM-мышце (паритет с swapCandidatesFor конструктора). */
const MUSCLE_FALLBACK_GROUPS: Record<string, string[]> = {
  wrist_flexors: ['cup_iso'],
  wrist_extensors: ['wrist_ext'],
  pronators: ['pronation'],
  supinators: ['supination'],
  brachialis: ['hammer'],
  grip_support: ['grip_support'],
  grip_pinch: ['grip_pinch'],
  grip_crush: ['grip_crush'],
  risers: ['rising'],
  side_pressure: ['side_press'],
  back_pressure: ['back_drag'],
  thumb: ['grip_pinch', 'thumb_iso'],
  shoulder_stab: ['shoulder_int', 'shoulder_ext'],
  core_anchor: ['core_anti'],
  ulnar_deviators: ['ulnar_iso'],
  radial_deviators: ['radial_iso'],
  biceps_long: ['bicep_curl', 'hammer'],
  brachioradialis: ['hammer', 'reverse_curl'],
};

const TIER_RANK: Record<string, number> = { S: 0, A: 1, B: 2, C: 3 };

function catalogQualityRank(id: string): { tier: number; sfr: number } {
  const q = armExerciseQuality(id);
  if (!q) return { tier: 9, sfr: 0 };
  return { tier: TIER_RANK[q.tier] ?? 9, sfr: q.sfr };
}

/** Сортировка по качеству: Tier S→A→B→C, затем SFR desc, затем имя/id (детерминированно). */
function sortCatalogByQuality(list: Exercise[]): Exercise[] {
  return list
    .map((c, i) => ({ c, i, k: catalogQualityRank(c.id) }))
    .sort((a, b) => {
      if (a.k.tier !== b.k.tier) return a.k.tier - b.k.tier;
      if (a.k.sfr !== b.k.sfr) return b.k.sfr - a.k.sfr;
      if (a.c.name !== b.c.name) return a.c.name < b.c.name ? -1 : 1;
      if (a.c.id !== b.c.id) return a.c.id < b.c.id ? -1 : 1;
      return a.i - b.i;
    })
    .map((x) => x.c);
}

function catalogLooksStatic(cat: Exercise): boolean {
  const id = String(cat?.id || '').toLowerCase();
  const mp = String(cat?.movementPattern || '').toLowerCase();
  return /iso|hold/.test(id) || /iso|hold/.test(mp) || /изометр/i.test(String(cat?.name || ''));
}

/**
 * 18.12.2026 (reviewer wave 10): билдер ставит `holdSeconds: 10/12` и динамическим
 * grip-упражнениям (grip_support/grip_pinch/grip_crush) — это не признак статики.
 * Класс определяется так же, как в билдере: каталог (`iso|hold` в id/паттерне) или
 * явный `isStatic:true`; без каталога — id/паттерн, но не `holdSeconds`.
 */
function planExerciseLooksStatic(ex: any, cat: Exercise | null): boolean {
  if (cat) return catalogLooksStatic(cat);
  if (ex && typeof ex === 'object') {
    if (ex.isStatic === true) return true;
    const id = String(ex.exerciseId || '').toLowerCase();
    const mp = String(ex.movementPattern || '').toLowerCase();
    if (/iso|hold/.test(id) || /iso|hold/.test(mp)) return true;
  }
  return false;
}

function sameMuscleFamily(cat: Exercise, cur: Exercise | null, planMuscleRaw: string): boolean {
  const sgCat = String(cat.substitutionGroup || '')
    .trim()
    .toLowerCase();
  if (cur) {
    const sgCur = String(cur.substitutionGroup || '')
      .trim()
      .toLowerCase();
    if (sgCur && sgCat && sgCat === sgCur) return true;
    const tmCur = String(cur.targetMuscle || '')
      .trim()
      .toLowerCase();
    const tmCat = String(cat.targetMuscle || '')
      .trim()
      .toLowerCase();
    if (tmCur && tmCat && tmCat === tmCur) return true;
  }
  const muscle = String(planMuscleRaw || '')
    .trim()
    .toLowerCase();
  if (!muscle) return false;
  const groups = Object.prototype.hasOwnProperty.call(MUSCLE_FALLBACK_GROUPS, muscle)
    ? MUSCLE_FALLBACK_GROUPS[muscle]
    : undefined;
  if (groups && groups.length) return groups.some((g) => sgCat === g || sgCat.includes(g));
  return !!sgCat && sgCat === muscle;
}

function hasExerciseIdentity(ex: any, cur: Exercise | null): boolean {
  if (cur) return true;
  if (!ex || typeof ex !== 'object') return false;
  const id = typeof ex.exerciseId === 'string' ? ex.exerciseId.trim() : '';
  const name = typeof ex.name === 'string' ? ex.name.trim() : '';
  return !!(id || name);
}

function planExerciseName(ex: any, cur: Exercise | null): string {
  const name = typeof ex?.name === 'string' ? ex.name.trim() : '';
  if (name) return name;
  if (cur && typeof cur.name === 'string') return cur.name.trim();
  return '';
}

/** Детерминированная замена из каталога: та же мышца/группа, доступна в профиле. */
function pickArmReplacement(ex: any, cur: Exercise | null, profile: ArmGymProfile): Exercise | null {
  try {
    if (!ex || typeof ex !== 'object') return null;
    const planName = String(ex.name || '').trim();
    const planMuscle = String(ex.muscle || '').trim();
    const pool = ARM_EXERCISES.filter((c) => {
      if (!c || typeof c !== 'object' || typeof c.id !== 'string') return false;
      if (cur && c.id === cur.id) return false;
      if (planName && c.name === planName) return false;
      if (!isRequirementAllowed(catalogRequirement(c), profile)) return false;
      return sameMuscleFamily(c, cur, planMuscle);
    });
    if (!pool.length) return null;
    // Только тот же класс (динамика/статика): sets/workSets/повторы сохраняются как есть,
    // иначе динамическое упражнение превратилось бы в изометрию с «6–8 повторами».
    const wantStatic = planExerciseLooksStatic(ex, cur);
    const sameClass = pool.filter((c) => catalogLooksStatic(c) === wantStatic);
    if (!sameClass.length) return null;
    return sortCatalogByQuality(sameClass)[0] || null;
  } catch {
    return null;
  }
}

function clonePlain<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => clonePlain(v)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      // Защита от prototype-pollution ключей из импортированного/битого JSON.
      if (k === '__proto__' || k === 'prototype' || k === 'constructor') continue;
      out[k] = clonePlain(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Сводка доступности плана в профиле оборудования.
 * Считает упражнения по всем неделям (каждая неделя/сессия); замены — по одному
 * предложению на каждое недоступное упражнение ('' — замены той же мышцы нет).
 * Пустой/битый план → нули без исключений.
 */
export function summarizeArmGymFit(plan: any, profileId: ArmGymProfileId): ArmGymFitSummary {
  const profile = armGymProfileOrDefault(profileId);
  const empty: ArmGymFitSummary = {
    profileId: profile.id,
    total: 0,
    available: 0,
    unavailable: [],
    replacements: [],
  };
  try {
    const weeks = plan && Array.isArray(plan.weeks) ? plan.weeks : [];
    if (!weeks.length) return empty;
    const unavailable: ArmGymUnavailableItem[] = [];
    const replacements: ArmGymReplacementItem[] = [];
    let total = 0;
    let available = 0;
    weeks.forEach((wk: any, wi: number) => {
      if (!wk || typeof wk !== 'object') return;
      const rawWeek = Number(wk.week);
      const weekNo = Number.isFinite(rawWeek) && rawWeek > 0 ? Math.round(rawWeek) : wi + 1;
      const sessions = Array.isArray(wk.sessions) ? wk.sessions : [];
      for (const sess of sessions) {
        if (!sess || typeof sess !== 'object') continue;
        const exercises = Array.isArray(sess.exercises) ? sess.exercises : [];
        for (const ex of exercises) {
          if (!ex || typeof ex !== 'object') continue;
          const cur = resolveCatalogForPlanExercise(ex);
          if (!hasExerciseIdentity(ex, cur)) continue;
          const exName = planExerciseName(ex, cur);
          if (!exName) continue;
          total += 1;
          const req = requirementForPlanExercise(ex, cur);
          if (isRequirementAllowed(req, profile)) {
            available += 1;
            continue;
          }
          const muscle = typeof ex.muscle === 'string' && ex.muscle.trim() ? ex.muscle.trim() : undefined;
          unavailable.push({ week: weekNo, exerciseName: exName, ...(muscle ? { muscle } : {}) });
          const repl = pickArmReplacement(ex, cur, profile);
          replacements.push({ week: weekNo, exerciseName: exName, suggestion: repl ? repl.name : '' });
        }
      }
    });
    return { profileId: profile.id, total, available, unavailable, replacements };
  } catch {
    return empty;
  }
}

/** Тот же критерий «стол», что в arm-builder (substitutionGroup/id), не материал снаряда. */
function catalogIsTable(cat: Exercise): boolean {
  const sg = String(cat.substitutionGroup || '');
  const id = String(cat.id || '');
  return (
    sg.includes('pronation') ||
    sg.includes('supination') ||
    sg === 'cup_iso' ||
    id.includes('hook') ||
    id.includes('lat_drag') ||
    sg === 'rising' ||
    id.includes('table')
  );
}

function replacementExercise(ex: any, cat: Exercise, profile: ArmGymProfile): any {
  const staticCat = catalogLooksStatic(cat);
  const catMode = cat.equipment === 'bodyweight' ? 'bodyweight' : cat.equipment === 'band' ? 'band' : 'tool';
  const loadMode = catMode === 'tool' && staticCat ? 'isometric' : catMode;
  const noKg = catMode === 'bodyweight' || catMode === 'band';
  const next: any = {
    ...ex,
    name: cat.name,
    exerciseId: cat.id,
    equipment: cat.equipment,
    movementPattern: cat.movementPattern,
    substitutionGroup: cat.substitutionGroup,
    loadMode,
    isTable: catalogIsTable(cat),
    comment:
      `🔄 Замена по доступному оборудованию (${profile.label}): ${cat.name}.${cat.technique ? ` ${cat.technique}` : ''}`.trim(),
    provenance: 'manual',
    provenanceSource: 'arm-gym-profiles',
  };
  // Разминочные подходы старого снаряда (кг) не переносим на резину/свой вес и статику.
  if (noKg || staticCat) delete next.warmupSets;
  if (staticCat) {
    // Контракт статики как у билдера: reps [1,1], isStatic, техника isometric.
    next.isStatic = true;
    next.repsRange = [1, 1];
    const hold = Number(next.holdSeconds);
    next.holdSeconds = Number.isFinite(hold) && hold > 0 ? hold : 10;
    next.technique = 'isometric';
  } else {
    next.isStatic = false;
  }
  const srcSets = Array.isArray(ex?.workSets) ? ex.workSets : [];
  next.workSets = srcSets.map((ws: any) => {
    if (!ws || typeof ws !== 'object') return ws;
    const o: any = { ...ws };
    if (staticCat) {
      o.reps = 1;
      o.technique = 'isometric';
      o.holdSeconds = next.holdSeconds;
    }
    if (noKg) o.weight = 0;
    return o;
  });
  // sets === workSets.length (валидатор/экспорт не должны получить рассинхрон).
  try {
    return syncArmExerciseWorkSets(next);
  } catch {
    return next;
  }
}

/**
 * Адаптация одной недели под профиль оборудования: возвращает НОВЫЙ объект недели
 * (вход не мутируется). Недоступные упражнения заменяются доступными той же мышцы
 * (sets/workSets/повторы сохраняются; вес для резинки/своего веса — 0), при отсутствии
 * замены упражнение снимается из сессии (removed). Неделя не найдена/битый план →
 * { week: null, changed: 0, removed: 0, notes: ['неделя не найдена'] }.
 */
export function buildArmTravelWeek(plan: any, weekNumber: number, profileId: ArmGymProfileId): ArmTravelWeekResult {
  const notFound: ArmTravelWeekResult = { week: null, changed: 0, removed: 0, notes: ['неделя не найдена'] };
  try {
    const profile = armGymProfileOrDefault(profileId);
    const weeks = plan && Array.isArray(plan.weeks) ? plan.weeks : [];
    const targetNum = Number(weekNumber);
    if (!Number.isFinite(targetNum) || !weeks.length) return notFound;
    const srcWeek = weeks.find((w: any) => w && typeof w === 'object' && Number(w.week) === targetNum);
    if (!srcWeek) return notFound;
    const week = clonePlain(srcWeek);
    let changed = 0;
    let removed = 0;
    const sessions = Array.isArray(week.sessions) ? week.sessions : [];
    for (const sess of sessions) {
      if (!sess || typeof sess !== 'object' || !Array.isArray(sess.exercises)) continue;
      const nextExercises: any[] = [];
      for (const ex of sess.exercises) {
        if (!ex || typeof ex !== 'object') {
          nextExercises.push(ex);
          continue;
        }
        const cur = resolveCatalogForPlanExercise(ex);
        if (!hasExerciseIdentity(ex, cur)) {
          nextExercises.push(ex);
          continue;
        }
        const req = requirementForPlanExercise(ex, cur);
        if (isRequirementAllowed(req, profile)) {
          nextExercises.push(ex);
          continue;
        }
        const repl = pickArmReplacement(ex, cur, profile);
        if (repl) {
          nextExercises.push(replacementExercise(ex, repl, profile));
          changed += 1;
        } else {
          removed += 1;
        }
      }
      sess.exercises = nextExercises;
    }
    const notes: string[] = [];
    if (changed > 0) {
      notes.push(
        `Замена по доступному оборудованию (${profile.label}): ${changed} упр. — вес ориентир, пересчитайте под новый снаряд.`,
      );
    }
    if (removed > 0) {
      notes.push(
        `Снято без замены: ${removed} упр. — в профиле «${profile.label}» нет доступного упражнения той же мышцы.`,
      );
    }
    if (changed === 0 && removed === 0) {
      notes.push(`Неделя ${targetNum} уже доступна для профиля «${profile.label}» — замен не требуется.`);
    }
    return { week, changed, removed, notes };
  } catch {
    return notFound;
  }
}
