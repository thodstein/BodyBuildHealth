/**
 * strength-sport-plan-edit.engine.ts — волна 16/17/18: правки плана ТА/стронга.
 *
 * Чистые действия (immutable, без Date/random, вход не мутируется):
 *  - applyExerciseToWeeks: применить упражнение из недели/дня ко всем/последующим
 *    неделям плана (полная копия workSets/warmupSets/сетов/веса/темпа/отдыха/
 *    комментария/характера; id/name — исходного упражнения). В целевой неделе
 *    берётся сессия того же дня; если такого дня нет — первая сессия недели
 *    с честным warning, что день не найден (волна 17); если упражнения там нет —
 *    неделя пропускается с warning (новые упражнения не создаются). Если в
 *    целевой сессии id встречается несколько раз — обновляются все вхождения;
 *    если дубль id в исходной сессии — error «правка неоднозначна» (волна 17),
 *    кроме случая, когда loc.occurrence явно задаёт 0-based вхождение среди
 *    дублей (тогда источником берётся именно оно; в целевых неделях по-прежнему
 *    обновляются все вхождения этого id).
 *    Сравнение «уже совпадает» — нормализованное глубокое (без учёта порядка
 *    ключей), чтобы не было ложного «изменено»; копия весов в deload/taper-неделю
 *    сопровождается warning «веса скопированы как есть (включая deload/taper)».
 *    scope='later' на последней неделе — отдельный warning «Позже недель нет».
 *  - removeExerciseFromPlan: удалить упражнение из сессии (единственное упражнение
 *    сессии удалить нельзя; дубль id в сессии — неоднозначная правка → error,
 *    если loc.occurrence не задан; с occurrence удаляется ровно выбранное вхождение).
 *  - addExerciseToSession (волна 17/18): добавить упражнение из каталога ТА/стронга
 *    в сессию (loc задаёт неделю/день; loc.exerciseId не используется, новое
 *    упражнение — третий аргумент). Каталог — listInstructionIds() ∪ SS_EX_META.
 *    Волна 18: перед добавлением проверяется доступность в контексте плана
 *    (inputSnapshot.equipment/excludedExercises/injuries/mobilityRestrictions и
 *    режим plan.mode: стронг-ивенты в weightlifting недоступны, «недоступно для ТА»;
 *    спецснаряды без hasSpecialtyEquipment — «нужны спецснаряды» (кроме канонического
 *    фолбэка переносок farmers_walk_heavy — как в pool.equipmentAllows); dumbbell/machine/
 *    cable/barbell при явном equipment — «нужно оборудование: …»; исключённые —
 *    «исключено в настройках»; жёсткие травмы/мобильность — error по тем же
 *    фильтрам builder filterByInjury/isMobilityRestricted). При мягких травмах
 *    (injuries непустой, но не заблокировано) — честный warning «Ограничения/травмы
 *    не проверены автоматически — убедитесь, что упражнение допустимо».
 *    Соревновательные/сильные id (isOly || isStrong) получают primary-параметры
 *    builder: role='primary', isCompetitionLift=true, sets/reps/rest/tempo как
 *    для isPrimary (restForSS/tempoForSS с 'тяж', repsForSS(..., isPrimary), сетов
 *    4 в рабочей фазе), character deload-недели = 'лёг'; workSets.tempo у oly-
 *    движений получает суффикс ` · RPE ${10 - rir}` как builder:422-423. Обычные
 *    аксессуары — прежние параметры (role='accessory', 'памп', 3 сета и т.д.).
 *    Вес — только при реальном ПМ (basePmFallbackKey === null) через
 *    resolveStrengthSportWeight; bodyweight — вес 0/pct 0; иначе вес 0, pct не
 *    пишем, warning «ПМ не задан — задай вес вручную». Неизвестный id, дубль id в
 *    сессии или отсутствующая сессия → error (дубль выбран error'ом, чтобы не
 *    плодить коллизии key={ex.id}/replaceKey и предупреждение живой валидации).
 *  - searchAddableExercisesSS (волна 17/18): детерминированный поиск по каталогу
 *    (id/русское имя/каталожное имя/why.what/pattern/group/алиасы из
 *    EXERCISE_ALIAS_MAP и EXERCISE_ID_MAP); пустой запрос — первые limit по
 *    стабильному порядку id; без Date/random. Волна 18: третий аргумент plan
 *    добавляет к опциям available/reason (та же доступность, что у
 *    addExerciseToSession: оборудование — по replacementEquipment/подсказкам
 *    каталога + hasSpecialtyEquipment; режим — strong-движения в WL; исключения;
 *    жёсткие травмы/мобильность). Без plan все опции available:true. Недоступные
 *    опции НЕ отфильтровываются — возвращаются с available:false и reason, чтобы
 *    UI показал disabled-строку с причиной; limit применяется к итоговому списку.
 *  - duplicateWeekInPlan (волна 18): глубокая копия недели loc.week вставляется
 *    сразу после исходной в weeksData. Копия получает week = source.week + 1;
 *    все существующие недели с week > source.week сдвигаются +1 (week и
 *    session.week); если после перенумерации есть дубли номеров — error без
 *    изменения плана. plan.weeks = weeksData.length; inputSnapshot.weeks (если
 *    inputSnapshot — объект) тоже = weeksData.length, чтобы reload/гидратация
 *    мастера не откатывали длину плана. Валидные ISO-даты (isIsoDate,
 *    без UTC-ловушек): у копии +7 дней, у сдвинутых недель +7 дней; невалидные/
 *    отсутствующие даты не трогаем. mockMeetWeek/mockMeet.week/strongmanMock.week
 *    (если число > source.week) сдвигаются +1 — карточка указывает ту же неделю.
 *    startDate/competitionDate/rationale не меняются (replan-маркер
 *    rationale и так меняет sig сам; derived может обновить mock-строку).
 *    recomputeWeekTotals для копии и сдвинутых недель, refreshStrengthSportDerived.
 *    changedWeeks — отсортированные номера реально затронутых недель (новая копия
 *    + все сдвинутые). Warnings: deload/taper-источник — «Фаза/делод/тапер
 *    скопированы как есть…»; источник — последняя неделя плана — «Последняя неделя
 *    продублирована — проверьте taper/mock-старт»; plan.weeks до операции ≥ 16
 *    (или итог > 16) — «Длина плана N недель превышает типичный диапазон мастера
 *    (2..16)» (не запрет).
 *  - duplicateDayInPlan (волна 18): глубокая копия сессии loc.week/loc.day
 *    добавляется В КОНЕЦ week.sessions; day = max(существующих day) + 1 (без дублей
 *    day), session.week = номер недели. Дата НЕ выдумывается: копия остаётся на
 *    дате исходной сессии, поэтому при наличии даты — warning «Дата дублированной
 *    сессии совпадает с исходной — при необходимости поправьте даты/сдвигом плана».
 *    character/focus/durationMin/loadScore/exercises копируются как есть.
 *    recomputeWeekTotals недели, refreshStrengthSportDerived, changedWeeks: [week].
 *    Warnings: deload/taper-неделя; mock/taper-неделя (mockMeetWeek/mockMeet.week/
 *    strongmanMock.week/week.taper) — «проверьте taper/mock-старт».
 *  - copyExerciseToSession (волна 18): глубокая копия упражнения src (с поддержкой
 *    src.occurrence через locateExercise) добавляется В КОНЕЦ exercises целевой
 *    сессии dst. Та же сессия (та же неделя/день) — no-op: ok:true, changedWeeks: [],
 *    warning «Упражнение уже в этой сессии» (возвращается глубокая копия плана).
 *    Другая сессия, где уже есть упражнение с тем же exerciseId — ok:false, error
 *    «Упражнение уже есть в этой сессии» (как addExerciseToSession, без дублей id).
 *    Иначе — копируются все поля упражнения; recomputeWeekTotals целевой недели,
 *    refreshStrengthSportDerived; changedWeeks: [целевая неделя]. Warnings: целевая
 *    deload/taper-неделя — «Веса скопированы как есть (deload/taper)…»; character
 *    копии отличается от character целевой сессии — «Характер сессии другой —
 *    проверьте RIR/отдых».
 *
 * После правок: recomputeWeekTotals только изменённых недель и
 * refreshStrengthSportDerived(copy) (аудиты/валидация/placeholder/производные).
 * rationale не дописываем (в отличие от replanRemainder маркеров нет).
 */
import type {
  StrengthSportExercise,
  StrengthSportInput,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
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
import { isIsoDate, shiftIsoDate } from '../../core/local-date';
import { getExerciseByIdFull } from '../../core/exercise-catalog';
import { EXERCISE_ALIAS_MAP } from '../../data/lms-cycles/exercise-alias-map';
import { EXERCISE_ID_MAP } from '../../data/exercise-id-mapping';

export type PlanEditScope = 'all' | 'later';

export interface PlanEditLoc {
  week: number;
  day: number;
  exerciseId: string;
  /**
   * 0-based индекс среди вхождений exerciseId в сессии (для импортированных
   * планов с дублями id). Не задан → при дублях ошибка «правка неоднозначна».
   */
  occurrence?: number;
}

export interface PlanEditResult {
  ok: boolean;
  /** Новый план (вход не мутирован); отсутствует при ошибке. */
  plan?: StrengthSportPlan;
  /** Отсортированные номера реально изменённых недель. */
  changedWeeks: number[];
  warnings: string[];
  error?: string;
  /** Волна 17: человекочитаемое имя упражнения (addExerciseToSession). */
  exerciseName?: string;
  /** Волна 17: упражнение реально добавлено в сессию. */
  added?: boolean;
}

const ERROR_NOT_FOUND = 'Упражнение/сессия не найдены в плане';
const ERROR_LAST_EXERCISE = 'Нельзя удалить единственное упражнение сессии';
const ERROR_AMBIGUOUS = 'Упражнение встречается в сессии несколько раз — правка неоднозначна';
const ERROR_SESSION_NOT_FOUND = 'Сессия (неделя/день) не найдена в плане';
const ERROR_UNKNOWN_EXERCISE = 'Упражнение не найдено в каталоге ТА/стронга';
const ERROR_DUPLICATE_EXERCISE = 'Упражнение уже есть в этой сессии';
const ERROR_WEEK_NOT_FOUND = 'Неделя не найдена в плане';
const ERROR_DUPLICATE_WEEK_NUMBER = 'После дублирования недели возникли дубли номеров недель — правка отменена';

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function cloneValue<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // План — сериализуемые данные; ниже JSON-фолбэк.
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Глубокое сравнение данных плана: порядок ключей объектов не важен
 * (JSON.stringify давал ложное «изменено» при другом порядке ключей).
 * Ключи со значением undefined считаются отсутствующими (как в JSON).
 */
function deepEqualPlanValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a === 'number' && Number.isNaN(a) && Number.isNaN(b)) return true;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqualPlanValue(a[i], b[i])) return false;
    }
    return true;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const aKeys = Object.keys(ao).filter((k) => ao[k] !== undefined);
  const bKeys = Object.keys(bo).filter((k) => bo[k] !== undefined);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(bo, k)) return false;
    if (!deepEqualPlanValue(ao[k], bo[k])) return false;
  }
  return true;
}

function hasLaterWeeks(weeksData: StrengthSportWeek[], srcWeekNo: number): boolean {
  for (const wk of Array.isArray(weeksData) ? weeksData : []) {
    if (!wk || typeof wk !== 'object') continue;
    const n = finiteNum(wk.week);
    if (n !== null && n > srcWeekNo) return true;
  }
  return false;
}

function isDeloadOrTaperWeek(week: StrengthSportWeek): boolean {
  return week.deload === true || (week as any).taper === true || String(week.phase || '') === 'deload';
}

interface LocatedExercise {
  weekIndex: number;
  sessionIndex: number;
  exerciseIndex: number;
  week: StrengthSportWeek;
  session: StrengthSportSession;
  exercise: StrengthSportExercise;
}

type LocateOutcome = { found: LocatedExercise; ambiguous: false } | { found: null; ambiguous: boolean };

function locateExercise(
  plan: StrengthSportPlan | null | undefined,
  loc: Partial<PlanEditLoc> | null | undefined,
): LocateOutcome {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData) || !loc) {
    return { found: null, ambiguous: false };
  }
  const weekNum = finiteNum(loc.week);
  const dayNum = finiteNum(loc.day);
  const exId = typeof loc.exerciseId === 'string' ? loc.exerciseId : '';
  if (weekNum === null || dayNum === null || !exId) return { found: null, ambiguous: false };
  const weekIndex = plan.weeksData.findIndex((w) => w && typeof w === 'object' && finiteNum(w.week) === weekNum);
  if (weekIndex < 0) return { found: null, ambiguous: false };
  const week = plan.weeksData[weekIndex];
  if (!Array.isArray(week.sessions)) return { found: null, ambiguous: false };
  const sessionIndex = week.sessions.findIndex((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
  if (sessionIndex < 0) return { found: null, ambiguous: false };
  const session = week.sessions[sessionIndex];
  if (!Array.isArray(session.exercises)) return { found: null, ambiguous: false };
  const matches: number[] = [];
  for (let i = 0; i < session.exercises.length; i++) {
    const e = session.exercises[i];
    if (e && typeof e === 'object' && e.id === exId) matches.push(i);
  }
  if (matches.length === 0) return { found: null, ambiguous: false };
  let exerciseIndex: number;
  if (loc.occurrence !== undefined && loc.occurrence !== null) {
    // Явно выбрано вхождение (0-based среди вхождений этого id в сессии):
    // дубли не ломают правку импортированных планов. Вне диапазона/нецелое —
    // упражнение не найдено.
    const occ = finiteNum(loc.occurrence);
    if (occ === null || !Number.isInteger(occ) || occ < 0 || occ >= matches.length) {
      return { found: null, ambiguous: false };
    }
    exerciseIndex = matches[occ];
  } else {
    if (matches.length > 1) return { found: null, ambiguous: true };
    exerciseIndex = matches[0];
  }
  return {
    found: {
      weekIndex,
      sessionIndex,
      exerciseIndex,
      week,
      session,
      exercise: session.exercises[exerciseIndex],
    },
    ambiguous: false,
  };
}

function fail(error: string): PlanEditResult {
  return { ok: false, changedWeeks: [], warnings: [], error };
}

/** Нормализация строки поиска: нижний регистр, ё→е, `_`/`-` → пробел, схлопывание пробелов. */
function normalizeSearchTextSS(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface AddableExerciseOptionSS {
  id: string;
  name: string;
  /** Волна 18: доступно ли упражнение в контексте переданного плана; без plan — true. */
  available: boolean;
  /** Волна 18: причина недоступности (только при available:false). */
  reason?: string;
}

const ADDABLE_LIMIT_DEFAULT = 12;

/**
 * Детерминированный каталог для добавления упражнений: union listInstructionIds()
 * и SS_EX_META, порядок — сортировка по id. Hay-строка включает id (и его
 * пробельную форму), русское/каталожное имя, why.what, pattern/group и алиасы из
 * существующих карт EXERCISE_ALIAS_MAP / EXERCISE_ID_MAP.
 */
const ADDABLE_CATALOG: Array<{ id: string; name: string; hay: string }> = (() => {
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

const ADDABLE_BY_ID = new Map(ADDABLE_CATALOG.map((e) => [e.id, e]));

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
  const out: AddableExerciseOptionSS[] = [];
  for (const entry of ADDABLE_CATALOG) {
    if (tokens.every((t) => entry.hay.includes(t))) {
      out.push(toAddableOptionSS(entry, ctx));
      if (out.length >= max) break;
    }
  }
  return out;
}

/**
 * Применить упражнение loc к другим неделям плана.
 * scope='all' — все недели кроме исходной; scope='later' — только недели с week > loc.week.
 * loc.occurrence выбирает конкретное вхождение при дублях id в исходной сессии;
 * в целевых неделях обновляются ВСЕ вхождения этого id (как раньше).
 */
export function applyExerciseToWeeks(
  plan: StrengthSportPlan,
  loc: PlanEditLoc,
  scope: PlanEditScope = 'all',
): PlanEditResult {
  const located = locateExercise(plan, loc);
  if (located.ambiguous) return fail(ERROR_AMBIGUOUS);
  const src = located.found;
  if (!src) return fail(ERROR_NOT_FOUND);

  const copy = cloneValue(plan);
  const srcWeekNo = finiteNum(src.week.week) as number;
  const dayNum = finiteNum(loc.day) as number;
  const sourceExercise = src.exercise;
  const sourceId = sourceExercise.id;
  const sourceName = sourceExercise.name;

  const warnings: string[] = [];
  const changed = new Set<number>();

  for (let i = 0; i < copy.weeksData.length; i++) {
    const week = copy.weeksData[i];
    if (!week || typeof week !== 'object') continue;
    const weekNo = finiteNum(week.week);
    if (weekNo === null) continue;
    if (scope === 'later') {
      if (!(weekNo > srcWeekNo)) continue;
    } else if (i === src.weekIndex) {
      continue;
    }

    const sessions = Array.isArray(week.sessions) ? week.sessions : [];
    const matched = sessions.find((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
    const session = matched ?? sessions[0];
    if (!session || typeof session !== 'object' || !Array.isArray(session.exercises)) {
      warnings.push(`Нед ${weekNo}: сессия дня ${dayNum} не найдена — упражнение «${sourceName}» пропущено`);
      continue;
    }
    if (!matched) {
      const firstDay = finiteNum(session.day);
      warnings.push(
        `Нед ${weekNo}: день ${dayNum} не найден в неделе — упражнение «${sourceName}» применено к первой сессии${
          firstDay !== null ? ` (день ${firstDay})` : ''
        }`,
      );
    }
    const hits: number[] = [];
    for (let ei = 0; ei < session.exercises.length; ei++) {
      const e = session.exercises[ei];
      if (e && typeof e === 'object' && e.id === sourceId) hits.push(ei);
    }
    if (hits.length === 0) {
      warnings.push(`Нед ${weekNo}: упражнение «${sourceName}» не найдено в сессии дня ${dayNum} — пропущено`);
      continue;
    }
    let weekChanged = false;
    for (const exIdx of hits) {
      const existing = session.exercises[exIdx];
      const nextEx = cloneValue(sourceExercise);
      nextEx.id = sourceId;
      nextEx.name = sourceName;
      if (deepEqualPlanValue(existing, nextEx)) continue;
      session.exercises[exIdx] = nextEx;
      weekChanged = true;
    }
    if (!weekChanged) continue;
    recomputeWeekTotals(week);
    changed.add(weekNo);
    if (isDeloadOrTaperWeek(week)) {
      warnings.push(
        `Нед ${weekNo}: веса скопированы как есть (включая deload/taper) — проверьте объём/интенсивность недели`,
      );
    }
  }

  const changedWeeks = Array.from(changed).sort((a, b) => a - b);
  if (changedWeeks.length === 0) {
    if (scope === 'later' && !hasLaterWeeks(copy.weeksData, srcWeekNo)) {
      warnings.push(
        `Позже недель нет: неделя ${srcWeekNo} — последняя в плане; упражнение «${sourceName}» не применено`,
      );
    } else {
      warnings.push(`Изменений нет: упражнение «${sourceName}» уже совпадает в целевых неделях или не найдено там`);
    }
    return { ok: true, plan: copy, changedWeeks, warnings };
  }

  refreshStrengthSportDerived(copy);
  return { ok: true, plan: copy, changedWeeks, warnings };
}

/**
 * Удалить упражнение из сессии плана. Единственное упражнение сессии удалить нельзя;
 * если упражнение больше не встречается в плане — warning.
 * loc.occurrence выбирает конкретное вхождение при дублях id — удаляется только оно.
 */
export function removeExerciseFromPlan(plan: StrengthSportPlan, loc: PlanEditLoc): PlanEditResult {
  const located = locateExercise(plan, loc);
  if (located.ambiguous) return fail(ERROR_AMBIGUOUS);
  const src = located.found;
  if (!src) return fail(ERROR_NOT_FOUND);
  if (src.session.exercises.length <= 1) return fail(ERROR_LAST_EXERCISE);

  const copy = cloneValue(plan);
  const week = copy.weeksData[src.weekIndex];
  const session = week.sessions[src.sessionIndex];
  const removed = session.exercises[src.exerciseIndex];
  session.exercises = session.exercises.filter((_, i) => i !== src.exerciseIndex);
  recomputeWeekTotals(week);
  refreshStrengthSportDerived(copy);

  const weekNo = finiteNum(week.week) ?? (finiteNum(loc.week) as number);
  const warnings: string[] = [];
  let remains = false;
  for (const wk of Array.isArray(copy.weeksData) ? copy.weeksData : []) {
    if (!wk || typeof wk !== 'object') continue;
    for (const s of Array.isArray(wk.sessions) ? wk.sessions : []) {
      if (!s || typeof s !== 'object') continue;
      for (const e of Array.isArray(s.exercises) ? s.exercises : []) {
        if (e && typeof e === 'object' && e.id === removed.id) {
          remains = true;
          break;
        }
      }
      if (remains) break;
    }
    if (remains) break;
  }
  if (!remains) warnings.push(`Упражнение «${removed.name}» больше не встречается в плане`);

  return { ok: true, plan: copy, changedWeeks: [weekNo], warnings };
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

  const meta = getExerciseMeta(rawId) || {
    name: entry.name,
    group: 'legs',
    pattern: 'unknown',
    equipment: 'barbell',
  };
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
      warnings.push(`ПМ не задан — задай вес вручную: «${name}» добавлено с весом 0`);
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

// ── Волна 18: дублирование недель/дней и копирование упражнения в сессию ──────

function findWeekIndexSS(plan: StrengthSportPlan | null | undefined, week: number): number {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return -1;
  return plan.weeksData.findIndex((w) => w && typeof w === 'object' && finiteNum(w.week) === week);
}

/** Сдвиг ISO-даты на N дней только для валидной календарной YYYY-MM-DD; иначе значение не трогаем. */
function shiftIsoDateValueSS(value: unknown, days: number): unknown {
  if (typeof value !== 'string' || !isIsoDate(value)) return value;
  const next = shiftIsoDate(value, days);
  return next || value;
}

function shiftWeekSessionDatesSS(week: StrengthSportWeek, days: number): void {
  if (!week || typeof week !== 'object' || !Array.isArray(week.sessions)) return;
  for (const sess of week.sessions) {
    if (!sess || typeof sess !== 'object') continue;
    const next = shiftIsoDateValueSS(sess.date, days);
    if (typeof next === 'string' && next !== sess.date) sess.date = next;
  }
}

function setWeekNumberSS(week: StrengthSportWeek, weekNo: number): void {
  week.week = weekNo;
  if (Array.isArray(week.sessions)) {
    for (const sess of week.sessions) {
      if (sess && typeof sess === 'object') sess.week = weekNo;
    }
  }
}

/**
 * Волна 18: продублировать неделю плана (глубокая копия сразу после исходной).
 * Копия получает week = source.week + 1; существующие недели с week > source.week
 * сдвигаются +1 (week и session.week). При дублях номеров после перенумерации —
 * error, план не меняется. Валидные ISO-даты: копии и сдвинутым неделям +7 дней;
 * невалидные/отсутствующие даты не трогаем. plan.weeks = weeksData.length.
 * mockMeetWeek/mockMeet.week/strongmanMock.week (> source.week) сдвигаются +1.
 * changedWeeks — отсортированные номера затронутых недель (копия + сдвинутые).
 */
export function duplicateWeekInPlan(plan: StrengthSportPlan, loc: { week: number }): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_WEEK_NOT_FOUND);
  const weekNum = finiteNum(loc?.week);
  if (weekNum === null) return fail(ERROR_WEEK_NOT_FOUND);
  const sourceIndex = findWeekIndexSS(plan, weekNum);
  if (sourceIndex < 0) return fail(ERROR_WEEK_NOT_FOUND);
  const sourceInput = plan.weeksData[sourceIndex];
  if (!sourceInput || typeof sourceInput !== 'object') return fail(ERROR_WEEK_NOT_FOUND);
  const sourceWeekNo = finiteNum(sourceInput.week);
  if (sourceWeekNo === null) return fail(ERROR_WEEK_NOT_FOUND);

  const copy = cloneValue(plan);
  const sourceWeek = copy.weeksData[sourceIndex];
  if (!sourceWeek || typeof sourceWeek !== 'object') return fail(ERROR_WEEK_NOT_FOUND);

  const dupWeek = cloneValue(sourceWeek);
  const dupWeekNo = sourceWeekNo + 1;
  setWeekNumberSS(dupWeek, dupWeekNo);
  shiftWeekSessionDatesSS(dupWeek, 7);

  const shiftedWeeks: StrengthSportWeek[] = [];
  const changed = new Set<number>();
  changed.add(dupWeekNo);
  for (const wk of copy.weeksData) {
    if (!wk || typeof wk !== 'object') continue;
    const wkNo = finiteNum(wk.week);
    if (wkNo === null || !(wkNo > sourceWeekNo)) continue;
    const newNo = wkNo + 1;
    setWeekNumberSS(wk, newNo);
    shiftWeekSessionDatesSS(wk, 7);
    shiftedWeeks.push(wk);
    changed.add(newNo);
  }

  copy.weeksData.splice(sourceIndex + 1, 0, dupWeek);

  // Для строго возрастающей уникальной нумерации дублей не возникает; битую
  // нумерацию исходного плана не «лечим» молча — отменяем правку с error.
  const seenWeekNos = new Set<number>();
  for (const wk of copy.weeksData) {
    if (!wk || typeof wk !== 'object') continue;
    const n = finiteNum(wk.week);
    if (n === null) continue;
    if (seenWeekNos.has(n)) return fail(ERROR_DUPLICATE_WEEK_NUMBER);
    seenWeekNos.add(n);
  }

  copy.weeks = copy.weeksData.length;
  // Снимок мастера тоже хранит длину плана: иначе reload/гидратация (приоритет
  // inputSnapshot.weeks над plan.weeks) откатит слайдер и следующая сборка потеряет дубль.
  if (copy.inputSnapshot && typeof copy.inputSnapshot === 'object' && !Array.isArray(copy.inputSnapshot)) {
    copy.inputSnapshot.weeks = copy.weeksData.length;
  }

  // Ссылки mock-карточек на номер недели-источника сдвигаем вместе с неделями
  // (только если поле — конечное число > source.week).
  const shiftWeekRef = (v: unknown): number | undefined => {
    if (typeof v !== 'number' || !Number.isFinite(v) || !(v > sourceWeekNo)) return undefined;
    return v + 1;
  };
  const nextMockMeetWeek = shiftWeekRef((copy as any).mockMeetWeek);
  if (nextMockMeetWeek !== undefined) (copy as any).mockMeetWeek = nextMockMeetWeek;
  if ((copy as any).mockMeet && typeof (copy as any).mockMeet === 'object') {
    const nextWeek = shiftWeekRef((copy as any).mockMeet.week);
    if (nextWeek !== undefined) (copy as any).mockMeet.week = nextWeek;
  }
  if ((copy as any).strongmanMock && typeof (copy as any).strongmanMock === 'object') {
    const nextWeek = shiftWeekRef((copy as any).strongmanMock.week);
    if (nextWeek !== undefined) (copy as any).strongmanMock.week = nextWeek;
  }

  for (const wk of [dupWeek, ...shiftedWeeks]) recomputeWeekTotals(wk);

  const warnings: string[] = [];
  if (isDeloadOrTaperWeek(sourceWeek)) {
    warnings.push('Фаза/делод/тапер скопированы как есть — проверьте taper/mock-старт');
  }
  if (!hasLaterWeeks(plan.weeksData, sourceWeekNo)) {
    warnings.push('Последняя неделя продублирована — проверьте taper/mock-старт');
  }
  const declaredBefore = finiteNum((plan as any).weeks);
  const weeksBefore = declaredBefore !== null ? declaredBefore : plan.weeksData.length;
  const nextLength = copy.weeksData.length;
  if (weeksBefore >= 16 || nextLength > 16) {
    const shown = nextLength > 16 ? nextLength : weeksBefore + 1;
    warnings.push(`Длина плана ${shown} недель превышает типичный диапазон мастера (2..16)`);
  }

  refreshStrengthSportDerived(copy);
  const changedWeeks = Array.from(changed).sort((a, b) => a - b);
  return { ok: true, plan: copy, changedWeeks, warnings };
}

/**
 * Волна 18: продублировать день (сессию) недели. Копия сессии добавляется В КОНЕЦ
 * week.sessions; day = max(существующих day) + 1, session.week = номер недели.
 * Дата не выдумывается (копия остаётся на дате исходной) — если дата есть,
 * возвращается честный warning. character/focus/durationMin/loadScore/exercises
 * копируются; пересчитываются totals недели и derived; changedWeeks: [week].
 */
export function duplicateDayInPlan(plan: StrengthSportPlan, loc: { week: number; day: number }): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_SESSION_NOT_FOUND);
  const weekNum = finiteNum(loc?.week);
  const dayNum = finiteNum(loc?.day);
  if (weekNum === null || dayNum === null) return fail(ERROR_SESSION_NOT_FOUND);
  const weekIndex = findWeekIndexSS(plan, weekNum);
  if (weekIndex < 0) return fail(ERROR_WEEK_NOT_FOUND);
  const weekInput = plan.weeksData[weekIndex];
  if (!weekInput || typeof weekInput !== 'object' || !Array.isArray(weekInput.sessions)) {
    return fail(ERROR_SESSION_NOT_FOUND);
  }
  const sessionIndex = weekInput.sessions.findIndex((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
  if (sessionIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const sourceSessionInput = weekInput.sessions[sessionIndex];
  if (!sourceSessionInput || typeof sourceSessionInput !== 'object') return fail(ERROR_SESSION_NOT_FOUND);
  const weekNo = finiteNum(weekInput.week) ?? weekNum;

  const copy = cloneValue(plan);
  const week = copy.weeksData[weekIndex];
  if (!week || typeof week !== 'object' || !Array.isArray(week.sessions)) return fail(ERROR_SESSION_NOT_FOUND);
  const sourceSession = week.sessions[sessionIndex];
  if (!sourceSession || typeof sourceSession !== 'object') return fail(ERROR_SESSION_NOT_FOUND);
  const dupSession = cloneValue(sourceSession);

  const existingDays: number[] = [];
  for (const s of week.sessions) {
    if (!s || typeof s !== 'object') continue;
    const n = finiteNum(s.day);
    if (n !== null) existingDays.push(n);
  }
  const newDay = existingDays.length ? Math.max(...existingDays) + 1 : 1;
  dupSession.day = newDay;
  dupSession.week = weekNo;
  // Дату не выдумываем: копия остаётся на дате исходной сессии.
  const hasDate = typeof dupSession.date === 'string' && dupSession.date.trim() !== '';
  week.sessions.push(dupSession);
  recomputeWeekTotals(week);

  const warnings: string[] = [];
  if (hasDate) {
    warnings.push('Дата дублированной сессии совпадает с исходной — при необходимости поправьте даты/сдвигом плана');
  }
  if (isDeloadOrTaperWeek(week)) {
    warnings.push(`Нед ${weekNo}: deload/taper-неделя — день продублирован как есть, проверьте taper/mock-старт`);
  }
  const isMockWeek =
    (typeof plan.mockMeetWeek === 'number' && plan.mockMeetWeek === weekNo) ||
    (typeof plan.mockMeet?.week === 'number' && plan.mockMeet?.week === weekNo) ||
    (typeof plan.strongmanMock?.week === 'number' && plan.strongmanMock?.week === weekNo) ||
    (week as any).taper === true;
  if (isMockWeek) {
    warnings.push(`Нед ${weekNo}: mock/taper-неделя — дубль дня, проверьте taper/mock-старт`);
  }

  refreshStrengthSportDerived(copy);
  return { ok: true, plan: copy, changedWeeks: [weekNo], warnings };
}

/**
 * Волна 18: скопировать упражнение src (с поддержкой occurrence) в конец exercises
 * целевой сессии dst. Та же сессия — no-op (ok:true, changedWeeks: [], warning
 * «Упражнение уже в этой сессии», возвращается глубокая копия плана). Другая
 * сессия с тем же exerciseId — error (без дублей id). Иначе — полная глубокая
 * копия упражнения; пересчёт totals целевой недели и derived; changedWeeks:
 * [целевая неделя]; warnings про deload/taper и иной character сессии.
 */
export function copyExerciseToSession(
  plan: StrengthSportPlan,
  src: PlanEditLoc,
  dst: { week: number; day: number },
): PlanEditResult {
  const located = locateExercise(plan, src);
  if (located.ambiguous) return fail(ERROR_AMBIGUOUS);
  const source = located.found;
  if (!source) return fail(ERROR_NOT_FOUND);
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_SESSION_NOT_FOUND);

  const dstWeekNum = finiteNum(dst?.week);
  const dstDayNum = finiteNum(dst?.day);
  if (dstWeekNum === null || dstDayNum === null) return fail(ERROR_SESSION_NOT_FOUND);
  const dstWeekIndex = findWeekIndexSS(plan, dstWeekNum);
  if (dstWeekIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const dstWeekInput = plan.weeksData[dstWeekIndex];
  if (!dstWeekInput || typeof dstWeekInput !== 'object' || !Array.isArray(dstWeekInput.sessions)) {
    return fail(ERROR_SESSION_NOT_FOUND);
  }
  const dstSessionIndex = dstWeekInput.sessions.findIndex(
    (s) => s && typeof s === 'object' && finiteNum(s.day) === dstDayNum,
  );
  if (dstSessionIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const dstSessionInput = dstWeekInput.sessions[dstSessionIndex];
  if (!dstSessionInput || typeof dstSessionInput !== 'object' || !Array.isArray(dstSessionInput.exercises)) {
    return fail(ERROR_SESSION_NOT_FOUND);
  }

  const sameSession = dstWeekIndex === source.weekIndex && dstSessionIndex === source.sessionIndex;
  if (sameSession) {
    return {
      ok: true,
      plan: cloneValue(plan),
      changedWeeks: [],
      warnings: ['Упражнение уже в этой сессии'],
    };
  }
  if (dstSessionInput.exercises.some((e) => e && typeof e === 'object' && e.id === source.exercise.id)) {
    return fail(ERROR_DUPLICATE_EXERCISE);
  }

  const copy = cloneValue(plan);
  const dstWeek = copy.weeksData[dstWeekIndex];
  const dstSession = dstWeek.sessions[dstSessionIndex];
  dstSession.exercises.push(cloneValue(source.exercise));
  recomputeWeekTotals(dstWeek);

  const weekNo = finiteNum(dstWeek.week) ?? dstWeekNum;
  const warnings: string[] = [];
  if (isDeloadOrTaperWeek(dstWeek)) {
    warnings.push('Веса скопированы как есть (deload/taper) — проверьте объём/интенсивность недели');
  }
  const srcCharacter = source.exercise.character ?? source.session.character;
  const dstCharacter = dstSessionInput.character;
  if (srcCharacter && dstCharacter && srcCharacter !== dstCharacter) {
    warnings.push('Характер сессии другой — проверьте RIR/отдых');
  }

  refreshStrengthSportDerived(copy);
  return { ok: true, plan: copy, changedWeeks: [weekNo], warnings };
}
