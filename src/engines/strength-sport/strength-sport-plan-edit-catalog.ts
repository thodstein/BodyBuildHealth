import type {
  StrengthSportExercise,
  StrengthSportInput,
  StrengthSportPlan,
  StrengthSportSet,
} from './strength-sport.types';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { refreshStrengthSportDerived } from './strength-sport-derived.engine';
import {
  SS_EX_META,
  SS_SPECIALTY_EQUIPMENT,
  basePmFallbackKey,
  getExerciseMeta,
  hasSpecialtyEquipment,
  isOly,
  isStrong,
  resolveStrengthSportWeight,
} from './strength-sport-pool.engine';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { listInstructionIds } from './strength-sport-exercise-instructions.engine';
import { exerciseWhy } from './strength-sport-exercise-why';
import { pctForSS, repsForSS, restForSS, tempoForSS, type DayCharacter } from './strength-sport-loading';
import { rirForWeek } from './strength-sport-progression';
import { EVENT_META, isCarry } from './strength-sport-event-types';
import { filterByInjury } from './strength-sport-selection';
import { isMobilityRestricted } from './strength-sport-mobility';
import { replacementEquipment } from './strength-sport-exercise-replace.engine';
import { getExerciseByIdFull } from '../../core/exercise-catalog';
import { EXERCISE_ALIAS_MAP } from '../../data/lms-cycles/exercise-alias-map';
import { EXERCISE_ID_MAP } from '../../data/exercise-id-mapping';
import {
  cloneValue,
  ERROR_DUPLICATE_EXERCISE,
  ERROR_SESSION_NOT_FOUND,
  ERROR_UNKNOWN_EXERCISE,
  fail,
  finiteNum,
  normalizeSearchTextSS,
  type PlanEditLoc,
  type PlanEditResult,
} from './strength-sport-plan-edit-shared';

export interface AddableExerciseOptionSS {
  id: string;
  name: string;
  /** Волна 18: доступно ли упражнение в контексте переданного плана; без plan — true. */
  available: boolean;
  /** Волна 18: причина недоступности (только при available:false). */
  reason?: string;
}

export const ADDABLE_LIMIT_DEFAULT = 12;

/**
 * Детерминированный каталог для добавления упражнений: union listInstructionIds()
 * и SS_EX_META, порядок — сортировка по id. Hay-строка включает id (и его
 * пробельную форму), русское/каталожное имя, why.what, pattern/group и алиасы из
 * существующих карт EXERCISE_ALIAS_MAP / EXERCISE_ID_MAP.
 */
export const ADDABLE_CATALOG: Array<{ id: string; name: string; hay: string }> = (() => {
  const ids = Array.from(new Set([...listInstructionIds(), ...Object.keys(SS_EX_META)])).sort();
  const aliasesById = new Map<string, string[]>();
  const addAlias = (target: string, alias: string) => {
    if (!target || !alias) return;
    const list = aliasesById.get(target);
    if (list) list.push(alias);
    else aliasesById.set(target, [alias]);
  };
  for (const [alias, target] of Object.entries(EXERCISE_ALIAS_MAP)) addAlias(target, alias);
  for (const [id, mapRow] of Object.entries(EXERCISE_ID_MAP)) {
    if (!mapRow || typeof mapRow !== 'object') continue;
    for (const v of Object.values(mapRow as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) addAlias(id, v);
    }
  }
  return ids.map((id) => {
    const meta = getExerciseMeta(id);
    const ssName = SS_EX_META[id]?.name || '';
    const name = meta?.name || ssName || id;
    const why = exerciseWhy(id);
    const catalogName = (() => {
      try {
        return getExerciseByIdFull(id)?.name || '';
      } catch {
        return '';
      }
    })();
    const hay = normalizeSearchTextSS(
      [
        id,
        id.replace(/_/g, ' '),
        name,
        ssName,
        meta?.pattern || '',
        meta?.group || '',
        catalogName,
        why?.what || '',
        ...(aliasesById.get(id) || []),
      ].join(' '),
    );
    return { id, name, hay };
  });
})();

export const ADDABLE_BY_ID = new Map(ADDABLE_CATALOG.map((e) => [e.id, e]));

// ── Волна 18: доступность упражнений каталога в контексте плана ──────────────

/**
 * Канонический токен оборудования (семантика pool.hasSpecialtyEquipment:
 * `other`/legacy-алиасы спецснарядов → specialty; `db`/`dumbbells` → dumbbell).
 */
function canonicalEquipmentTokenSS(raw: unknown): string {
  const t = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!t) return '';
  if (SS_SPECIALTY_EQUIPMENT.has(t)) return 'specialty';
  if (t === 'db' || t === 'dumbbells') return 'dumbbell';
  if (t === 'barbell' || t === 'dumbbell' || t === 'machine' || t === 'cable' || t === 'bodyweight') return t;
  if (t === 'other' || t === 'specialty' || t === 'plate' || t === 'strongman') return 'specialty';
  return t;
}

const RESTRICTED_EQUIPMENT_REQ: ReadonlySet<string> = new Set(['barbell', 'dumbbell', 'machine', 'cable']);
const EQUIPMENT_NEED_LABEL: Record<string, string> = {
  barbell: 'штанга',
  dumbbell: 'гантели',
  machine: 'тренажёр',
  cable: 'блок',
};

interface ExerciseRequirementSS {
  /** specialty / barbell / dumbbell / machine / cable; null — ограничений по инвентарю нет. */
  equipmentReq: string | null;
  strong: boolean;
  oly: boolean;
}

const REQUIREMENT_CACHE_SS = new Map<string, ExerciseRequirementSS>();

/**
 * Требование к инвентарю — единая эвристика каталога замены (`replacementEquipment`:
 * bodyweight load-model, подсказки SS_REPLACE_EQUIPMENT_HINT, иначе
 * getExerciseMeta().equipment), чтобы disabled-каталог и addExerciseToSession
 * не расходились с suggestExerciseAlternativesForPlan.
 */
function requirementForExerciseSS(id: string): ExerciseRequirementSS {
  const cached = REQUIREMENT_CACHE_SS.get(id);
  if (cached) return cached;
  let req: string | null = null;
  try {
    req = canonicalEquipmentTokenSS(replacementEquipment(id)) || null;
  } catch {
    req = null;
  }
  if (req === 'bodyweight' || req === 'unknown' || req === 'universal' || req === 'none') req = null;
  const out: ExerciseRequirementSS = { equipmentReq: req, strong: isStrong(id), oly: isOly(id) };
  REQUIREMENT_CACHE_SS.set(id, out);
  return out;
}

interface PlanAvailabilityContextSS {
  mode: string;
  hasEquipment: boolean;
  hasSpecialty: boolean;
  allowedEquipment: Set<string>;
  excluded: Set<string>;
  injuries: unknown[];
  mobilityRestrictions: string[];
}

function planAvailabilityContextSS(plan: StrengthSportPlan | null | undefined): PlanAvailabilityContextSS | null {
  if (!plan || typeof plan !== 'object') return null;
  const snapRaw: any = (plan as any).inputSnapshot;
  const snap: any = snapRaw && typeof snapRaw === 'object' ? snapRaw : {};
  const rawEquipment: unknown[] = Array.isArray(snap.equipment) ? snap.equipment : [];
  const allowedEquipment = new Set<string>();
  const normalizedEquipment: string[] = [];
  for (const raw of rawEquipment) {
    const token = canonicalEquipmentTokenSS(raw);
    if (!token) continue;
    allowedEquipment.add(token);
    normalizedEquipment.push(String(raw ?? ''));
  }
  const hasEquipment = allowedEquipment.size > 0;
  const hasSpecialty = hasEquipment ? hasSpecialtyEquipment(normalizedEquipment) : true;
  const excluded = new Set<string>();
  if (Array.isArray(snap.excludedExercises)) {
    for (const raw of snap.excludedExercises) {
      const key = String(raw ?? '')
        .trim()
        .toLowerCase();
      if (key) excluded.add(key);
    }
  }
  const injuries: unknown[] = Array.isArray(snap.injuries) ? snap.injuries : [];
  const mobilityRestrictions: string[] = Array.isArray(snap.mobilityRestrictions)
    ? snap.mobilityRestrictions.map((x: unknown) => String(x ?? '')).filter(Boolean)
    : [];
  const mode = typeof (plan as any).mode === 'string' ? String((plan as any).mode) : '';
  return { mode, hasEquipment, hasSpecialty, allowedEquipment, excluded, injuries, mobilityRestrictions };
}

interface AvailabilitySS {
  available: boolean;
  reason?: string;
}

/**
 * Доступность упражнения в контексте плана (волна 18). Порядок причин
 * детерминирован: исключение пользователем → режим (strong-ивент в WL-плане) →
 * жёсткая травма (filterByInjury builder) → мобильность (isMobilityRestricted) →
 * оборудование (спецснаряды → hasSpecialtyEquipment; barbell/dumbbell/machine/cable
 * — при явно заданном непустом equipment; пустой список = «доступно всё»).
 */
function assessExerciseAvailabilitySS(id: string, ctx: PlanAvailabilityContextSS): AvailabilitySS {
  const key = String(id ?? '')
    .trim()
    .toLowerCase();
  if (ctx.excluded.has(key)) return { available: false, reason: 'исключено в настройках' };
  const reqInfo = requirementForExerciseSS(id);
  // Стронг-ивенты (isStrong, не oly) в плане ТА не предусмотрены пулами/билдером;
  // oly-движения в стронге НЕ блокируем — overhead_day/strongman реально использует
  // push_jerk/pause_jerk/jerk_recovery/behind_neck_jerk/push_press.
  if (reqInfo.strong && !reqInfo.oly && ctx.mode === 'weightlifting') {
    return { available: false, reason: 'недоступно для ТА' };
  }
  if (ctx.injuries.length > 0) {
    try {
      if (filterByInjury([id], ctx.injuries as any[]).length === 0) {
        return { available: false, reason: 'ограничение по травме' };
      }
    } catch {
      /* фильтр травм недоступен — не блокируем */
    }
  }
  if (ctx.mobilityRestrictions.length > 0 && isMobilityRestricted(id, ctx.mobilityRestrictions)) {
    return { available: false, reason: 'ограничение по мобильности' };
  }
  if (ctx.hasEquipment) {
    const req = reqInfo.equipmentReq;
    if (req === 'specialty') {
      // Канонический фолбэк переносок «фермер» доступен без спецснарядов (семантика
      // pool.equipmentAllows: hasOther || id === 'farmers_walk_heavy'): билдер сам
      // ставит его в strongman/travel-план, каталог не должен ложно блокировать.
      if (!ctx.hasSpecialty && key !== 'farmers_walk_heavy') {
        return { available: false, reason: 'нужны спецснаряды' };
      }
    } else if (req && RESTRICTED_EQUIPMENT_REQ.has(req)) {
      if (!ctx.allowedEquipment.has(req)) {
        return { available: false, reason: `нужно оборудование: ${EQUIPMENT_NEED_LABEL[req] || req}` };
      }
    }
  }
  return { available: true };
}

/** Человекочитаемая ошибка добавления по причине недоступности (волна 18). */
function availabilityErrorTextSS(reason: string | undefined): string {
  const r = String(reason ?? '').trim();
  if (r === 'исключено в настройках') return 'Упражнение исключено в настройках — добавление невозможно';
  if (r === 'недоступно для ТА') return 'Упражнение недоступно для ТА — добавление невозможно';
  if (r === 'ограничение по травме') return 'Упражнение несовместимо с ограничениями по травме — добавление невозможно';
  if (r === 'ограничение по мобильности') return 'Упражнение ограничено по мобильности — добавление невозможно';
  return `Упражнение недоступно: ${r || 'нет данных о доступности'}`;
}

function toAddableOptionSS(
  entry: { id: string; name: string },
  ctx: PlanAvailabilityContextSS | null,
): AddableExerciseOptionSS {
  if (!ctx) return { id: entry.id, name: entry.name, available: true };
  const av = assessExerciseAvailabilitySS(entry.id, ctx);
  if (av.available) return { id: entry.id, name: entry.name, available: true };
  return { id: entry.id, name: entry.name, available: false, reason: av.reason };
}

/**
 * Поиск упражнений, доступных для добавления в сессию плана.
 * Детерминированно (без Date/random): пустой запрос — первые limit по
 * стабильному порядку id; иначе все токены запроса (AND) — подстроки hay
 * (русское/английское имя, id, паттерн/группа, алиасы существующих карт).
 * Волна 18: опциональный plan добавляет available/reason (недоступные опции
 * остаются в выдаче с available:false — UI показывает причину; limit общий).
 * Без plan (или plan=null) — все available:true, прежнее поведение.
 */
export function searchAddableExercisesSS(
  query: string,
  limit?: number,
  plan?: StrengthSportPlan | null,
): AddableExerciseOptionSS[] {
  const rawLimit = typeof limit === 'number' && Number.isFinite(limit) ? Math.floor(limit) : ADDABLE_LIMIT_DEFAULT;
  const max = Math.max(0, Math.min(rawLimit, ADDABLE_CATALOG.length));
  if (max === 0) return [];
  const ctx = planAvailabilityContextSS(plan);
  const q = normalizeSearchTextSS(query);
  if (!q) return ADDABLE_CATALOG.slice(0, max).map((entry) => toAddableOptionSS(entry, ctx));
  const tokens = q.split(' ').filter(Boolean);
  if (tokens.length === 0) return ADDABLE_CATALOG.slice(0, max).map((entry) => toAddableOptionSS(entry, ctx));
  // 2026-12-27: среди совпадений сначала точные id/имя и префиксы, затем подстроки —
  // иначе на 159 упражнениях запрос «snatch» терял само упражнение snatch за списком *_snatch (лимит 12).
  const ranked: Array<{ entry: (typeof ADDABLE_CATALOG)[number]; rank: number; order: number }> = [];
  for (let i = 0; i < ADDABLE_CATALOG.length; i++) {
    const entry = ADDABLE_CATALOG[i];
    if (!tokens.every((t) => entry.hay.includes(t))) continue;
    const idSpace = entry.id.replace(/_/g, ' ');
    const nameNorm = normalizeSearchTextSS(entry.name);
    let rank = 4;
    if (entry.id === q || idSpace === q || nameNorm === q) rank = 0;
    else if (entry.id.startsWith(q) || idSpace.startsWith(q)) rank = 1;
    else if (nameNorm.startsWith(q)) rank = 2;
    else if (entry.hay.startsWith(q)) rank = 3;
    ranked.push({ entry, rank, order: i });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return ranked.slice(0, max).map(({ entry }) => toAddableOptionSS(entry, ctx));
}

/**
 * Волна 19 (B-10): мета для добавления упражнения. Приоритет — SS_EX_META,
 * затем полный каталог/алиасы (getExerciseMeta читает EXERCISE_CATALOG_FULL и
 * EXERCISE_ALIAS_MAP), иначе — честный generic 'unknown' (значения не выдумываются).
 */
export function resolveAddableExerciseMetaSS(
  id: string,
  fallbackName: string,
): { name: string; group: string; pattern: string } {
  const meta = getExerciseMeta(id);
  if (meta) {
    return {
      name: String(meta.name || '').trim() || fallbackName || id,
      group: String(meta.group || '').trim() || 'legs',
      pattern: String(meta.pattern || '').trim() || 'unknown',
    };
  }
  return { name: fallbackName || id, group: 'legs', pattern: 'unknown' };
}

/**
 * Волна 17/18: добавить упражнение из каталога ТА/стронга в сессию плана.
 * loc задаёт неделю/день (loc.exerciseId не используется — id нового упражнения
 * передаётся третьим аргументом). Вход не мутируется; totals недели и derived
 * пересчитываются. Волна 18: доступность проверяется в контексте плана (та же
 * логика, что у searchAddableExercisesSS: оборудование/режим/исключения/жёсткие
 * травмы/мобильность) — недоступное упражнение → error, план не меняется; при
 * непустых injuries без жёсткого блока — честный warning. Соревновательные/сильные
 * id (isOly || isStrong) получают primary-параметры builder (role/rest/tempo/RPE/
 * сеты), аксессуары — прежние. Дубль id в сессии / неизвестный id / нет сессии → error.
 */
export function addExerciseToSession(
  plan: StrengthSportPlan,
  loc: PlanEditLoc | Pick<PlanEditLoc, 'week' | 'day'>,
  exerciseId: string,
): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_SESSION_NOT_FOUND);
  const rawId = typeof exerciseId === 'string' ? exerciseId.trim() : '';
  if (!rawId) return fail(ERROR_UNKNOWN_EXERCISE);
  const entry = ADDABLE_BY_ID.get(rawId);
  if (!entry) return fail(ERROR_UNKNOWN_EXERCISE);

  const weekNum = finiteNum(loc?.week);
  const dayNum = finiteNum(loc?.day);
  if (weekNum === null || dayNum === null) return fail(ERROR_SESSION_NOT_FOUND);
  const weekIndex = plan.weeksData.findIndex((w) => w && typeof w === 'object' && finiteNum(w.week) === weekNum);
  if (weekIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const srcWeek = plan.weeksData[weekIndex];
  if (!Array.isArray(srcWeek.sessions)) return fail(ERROR_SESSION_NOT_FOUND);
  const sessionIndex = srcWeek.sessions.findIndex((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
  if (sessionIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const srcSession = srcWeek.sessions[sessionIndex];
  if (!Array.isArray(srcSession.exercises)) return fail(ERROR_SESSION_NOT_FOUND);

  // Волна 18: доступность по плану — до мутации; план при отказе не меняется.
  const availabilityCtx = planAvailabilityContextSS(plan);
  if (availabilityCtx) {
    const av = assessExerciseAvailabilitySS(rawId, availabilityCtx);
    if (!av.available) return fail(availabilityErrorTextSS(av.reason));
  }
  if (srcSession.exercises.some((e) => e && typeof e === 'object' && e.id === rawId)) {
    return fail(ERROR_DUPLICATE_EXERCISE);
  }

  const copy = cloneValue(plan);
  const week = copy.weeksData[weekIndex];
  const session = week.sessions[sessionIndex];

  const meta = resolveAddableExerciseMetaSS(rawId, entry.name);
  const name = meta.name || entry.name;
  const goal = String(plan.goal || 'strength');
  const rawPhase = String(week.phase || 'accumulation');
  const phaseKnown = ['accumulation', 'intensification', 'integration', 'peaking', 'deload', 'transition'].includes(
    rawPhase,
  )
    ? rawPhase
    : 'accumulation';
  const tag = String(session.sessionTag || 'strength_day');
  const character: DayCharacter =
    session.character === 'лёг' || session.character === 'памп' || session.character === 'тяж'
      ? session.character
      : 'тяж';
  const isBodyweight = isBodyweightExerciseSS(rawId);
  const oly = isOly(rawId);
  const strong = isStrong(rawId);
  // Волна 18: олимпийские и силовые (стронг) движения — «соревновательные»:
  // builder назначает им primary-параметры (отдых/темп/сеты/репы как isPrimary).
  const isPrimary = oly || strong;
  const loadingCharacter: DayCharacter = isPrimary ? 'тяж' : 'памп';
  const exerciseCharacter: DayCharacter = week.deload === true || phaseKnown === 'deload' ? 'лёг' : character;
  const totalWeeks = Number(plan.weeks) > 0 ? Number(plan.weeks) : copy.weeksData.length;
  const weekForCalc = weekNum > 0 ? weekNum : 1;

  // Сеты — формула builder buildExerciseSets: oly и event_day свои ветки, иначе
  // primary получает 4 в рабочей фазе (аксессуар — 3).
  let sets = 3;
  if (oly) sets = phaseKnown === 'peaking' ? 5 : phaseKnown === 'deload' ? 3 : 5;
  else if (tag === 'event_day') sets = phaseKnown === 'deload' ? (rawId === 'tire_flip' ? 1 : 2) : 3;
  else sets = phaseKnown === 'peaking' ? 4 : phaseKnown === 'deload' ? 2 : isPrimary ? 4 : 3;

  const repsRange = repsForSS(tag, phaseKnown, goal, isPrimary);
  const pctFraction = pctForSS(phaseKnown, goal, tag);
  const pctPercent = Math.round(pctFraction * 100);
  const tempo = tempoForSS(rawId, loadingCharacter, phaseKnown);
  const rest = restForSS(loadingCharacter, isPrimary, rawId, pctFraction);
  let rir = rirForWeek(weekForCalc, totalWeeks, goal, oly);
  if (phaseKnown === 'deload') rir = 4;

  const wm = plan.workMax || {};
  const knownLift = Object.prototype.hasOwnProperty.call(SS_EX_META, rawId);
  const fallbackKey = knownLift && !isBodyweight ? basePmFallbackKey(rawId, wm) : null;
  const hasRealPm = knownLift && !isBodyweight && fallbackKey == null;
  const warnings: string[] = [];
  if (availabilityCtx && availabilityCtx.injuries.length > 0) {
    warnings.push('Ограничения/травмы не проверены автоматически — убедитесь, что упражнение допустимо');
  }
  let weight = 0;
  if (isBodyweight) {
    weight = 0;
  } else if (hasRealPm) {
    const snapAny: any = plan.inputSnapshot && typeof plan.inputSnapshot === 'object' ? plan.inputSnapshot : {};
    const weightInput = {
      ...snapAny,
      weeks: totalWeeks,
      level: snapAny.level ?? plan.level,
      goal: snapAny.goal ?? plan.goal,
      workMax: wm,
    } as StrengthSportInput;
    const resolved = resolveStrengthSportWeight(rawId, weightInput, pctFraction, weekForCalc);
    if (resolved > 0) {
      weight = resolved;
    } else {
      // Реальный ПМ есть (basePmFallbackKey === null), но расчёт/округление дали 0 —
      // это не «ПМ не задан», формулировка должна быть честной.
      warnings.push(`Вес не рассчитан по ПМ — задай вес вручную: «${name}» добавлено с весом 0`);
    }
  } else {
    const keyText = fallbackKey ? ` (${fallbackKey})` : '';
    warnings.push(`ПМ не задан — задай вес вручную: «${name}»${keyText} добавлено с весом 0`);
  }

  const carry = isCarry(rawId);
  const evMeta = EVENT_META[rawId] as any;
  const lengthM = carry ? Number(evMeta?.defaultDistanceM) || 20 : 0;
  const repCount = carry ? 1 : Math.round((repsRange[0] + repsRange[1]) / 2);
  // Builder:422-423 — только у oly-движений workSets.tempo получает суффикс RPE
  // (ex.tempo остаётся базовым темпом фазы, как ex.tempo у builder).
  const rpe = 10 - rir;
  let wsTempo = tempo;
  if (oly && wsTempo && !wsTempo.includes('RPE')) wsTempo += ` · RPE ${rpe}`;
  const wsBase: any = {
    reps: repCount,
    rir,
    weight,
    tempo: wsTempo,
    restSeconds: rest,
  };
  if (isBodyweight) wsBase.pct = 0;
  else if (weight > 0) wsBase.pct = pctPercent;
  if (carry) {
    wsBase.distanceM = lengthM;
  }
  // distanceM/timeCapS из EVENT_META — для любого ивент-упражнения, как builder
  // (не только carry: tire_flip, conan_wheel, atlas_stone_load, viking_press…).
  if (evMeta?.defaultDistanceM) wsBase.distanceM = evMeta.defaultDistanceM;
  if (evMeta?.defaultTimeCapS) wsBase.timeCapS = evMeta.defaultTimeCapS;
  const workSets: StrengthSportSet[] = Array.from({ length: sets }, () => ({ ...wsBase }));

  const newExercise: StrengthSportExercise = {
    id: rawId,
    name,
    group: meta.group || 'legs',
    pattern: meta.pattern || 'unknown',
    role: isPrimary ? 'primary' : 'accessory',
    character: exerciseCharacter,
    sets,
    reps: carry ? `${sets}×${lengthM}м` : `${repsRange[0]}-${repsRange[1]}`,
    rir,
    weight,
    workSets,
    warmupSets: [],
    tempo,
    restSeconds: rest,
    isCompetitionLift: isPrimary,
  };

  session.exercises.push(newExercise);
  recomputeWeekTotals(week);
  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;

  const weekNo = finiteNum(week.week) ?? weekNum;
  return {
    ok: true,
    plan: copy,
    changedWeeks: [weekNo],
    warnings,
    exerciseName: name,
    added: true,
  };
}
