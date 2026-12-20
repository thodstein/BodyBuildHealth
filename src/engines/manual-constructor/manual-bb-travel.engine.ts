/**
 * manual-bb-travel.engine.ts — командировочная адаптация недели ручной ББ/hybrid-программы.
 *
 * Переносит логику `adaptWeekForTravel` (bb-gym-profiles.engine.ts) в ручной контур
 * `UserWeek[]`:
 *  - упражнения, чьё оборудование не подходит выбранному инвентарю, заменяются на
 *    доступные из `EXERCISE_CATALOG` по той же мышце (с учётом уровня, травм,
 *    мобильности, осевой нагрузки и исключённых упражнений);
 *  - bodyweight-замена: вес рабочих сетов → 0, разминка очищается, `isBodyweight=true`;
 *  - не-bodyweight замена: положительные kg-веса ×0.7 (мин 2 кг, шаг 0.5), pct/0/undefined
 *    не трогаются, разминка не масштабируется (как в BB-авто);
 *  - идемпотентность: `travelAdaptedWeek/travelAdaptedEquipment` на `UserBlock`;
 *    повтор с тем же инвентарём — no-op (`replaced: 0`).
 *  - диапазон недель N–M (`adaptUserWeeksRangeForTravel`, `collectTravelRangePlan`):
 *    нормализует порядок from/to, адаптирует каждую неделю диапазона через
 *    `adaptUserWeekForTravel`, суммирует `replaced/changedIds`, прочие недели не трогает;
 *    повтор с тем же инвентарём идемпотентен; пустой диапазон/нет недель → `replaced: 0`.
 *
 * Вход не мутируется: все функции возвращают новые недели/неделю.
 */
import type { UserBlock, UserWeek } from '../user-program/user-program.types';
import type { Injury } from '../manual-plan-builder';
import { getExcludedMuscles } from '../manual-plan-builder';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import type { Exercise } from '../../core/types';
import { eqMatchesCatalog, isBodyweightCatalogItem } from '../bb/bb-gym-profiles.engine';
import { isCandidateAllowed } from '../bb/bb-exercise-levels.engine';
import { trueMuscleOf } from '../movement-pattern';
import { isMobilityRestricted, resolveInjurySyndromeFilters } from '../bb/bb-mobility.engine';
import { normalizeBBMuscle } from '../bb/bb-volume.engine';
import { localIsoDate } from '../../core/local-date';

export interface TravelAdaptOptions {
  /** Уровень атлета (beginner/intermediate/advanced/enhanced); по умолчанию intermediate. */
  level?: string;
  /** Исключённые упражнения (id или отображаемое имя). */
  excludedExercises?: string[];
  /** Ограничения мобильности профиля (shoulder/hip/ankle/knee/lower_back/wrist). */
  mobilityRestrictions?: string[];
  /** Травмы профиля (формат Injury, как inputSnapshot.injuries в BB-авто). */
  injuries?: Injury[];
  avoidAxialLoad?: boolean;
  /** Дата для фильтров травм (ISO yyyy-mm-dd); по умолчанию — локальная сегодня. */
  weekStartIso?: string;
  /** Для collectTravelPlan: ограничить анализ одной неделей (номер недели). */
  week?: number;
}

export interface TravelPlanItem {
  week: number;
  sessionId: string;
  sessionName: string;
  blockId: string;
  exerciseName: string;
  muscle: string;
  targetMuscle: string;
  replacementName: string | null;
  replacementId: string | null;
  bodyweight: boolean;
}

export interface TravelPlanPreview {
  week: number | null;
  items: TravelPlanItem[];
  /** Сколько блоков будет реально заменено (для них найден кандидат). */
  count: number;
  /** Несовместимые блоки, для которых подходящая замена не найдена. */
  unmatched: number;
  rationale: string;
}

export interface TravelAdaptResult {
  weeks: UserWeek[];
  replaced: number;
  rationale: string;
  changedIds: string[];
}

export interface TravelAdaptWeekResult {
  week: UserWeek;
  replaced: number;
  rationale: string;
  changedIds: string[];
}

export interface TravelRangePlanPreview extends TravelPlanPreview {
  /** Нормализованная граница диапазона (from <= to). */
  fromWeek: number;
  toWeek: number;
  /** Сколько недель программы реально попало в диапазон. */
  weeksCount: number;
}

interface TravelContext {
  level: string;
  allowExotic: boolean;
  excludedExercises: string[];
  mobilityRestrictions: string[];
  avoidAxialLoad: boolean;
  bannedLower: string[];
  injuredMuscles: Set<string>;
}

interface TravelDecision extends TravelPlanItem {
  sessionIndex: number;
  blockIndex: number;
  pick: Exercise | null;
}

const HEAD_TO_PARENT: Record<string, string> = {
  chest_upper: 'chest',
  chest_lower: 'chest',
  back_width: 'back',
  back_thickness: 'back',
  delt_front: 'shoulders',
  delt_mid: 'shoulders',
  delt_rear: 'shoulders',
};

function buildTravelContext(opts: TravelAdaptOptions): TravelContext {
  const weekStartDate = opts.weekStartIso || localIsoDate();
  const injuries = (Array.isArray(opts.injuries) ? opts.injuries : []) as Injury[];
  const baseMobility = Array.isArray(opts.mobilityRestrictions) ? opts.mobilityRestrictions : [];
  const synFilters = resolveInjurySyndromeFilters(injuries, weekStartDate, baseMobility);
  const injuredMuscles = getExcludedMuscles(injuries, weekStartDate);
  const level = String(opts.level || 'intermediate');
  return {
    level,
    allowExotic: level === 'advanced' || level === 'enhanced',
    excludedExercises: Array.isArray(opts.excludedExercises) ? opts.excludedExercises : [],
    mobilityRestrictions: synFilters.mobilityRestrictions,
    avoidAxialLoad: !!opts.avoidAxialLoad || synFilters.avoidAxialLoad,
    bannedLower: synFilters.syndromeBannedNeedles.map((s) => s.toLowerCase()),
    injuredMuscles,
  };
}

function findCatalogExercise(name: string): Exercise | undefined {
  const raw = String(name || '');
  if (!raw) return undefined;
  const norm = raw.toLowerCase().trim();
  const list = EXERCISE_CATALOG as Exercise[];
  return (
    list.find((c) => c.id === raw || c.name === raw) ||
    list.find(
      (c) =>
        String(c.id || '')
          .toLowerCase()
          .trim() === norm ||
        String(c.name || '')
          .toLowerCase()
          .trim() === norm,
    )
  );
}

/** Эвристика оборудования по имени — 1:1 с BB-авто (для имён вне каталога). */
function inferEquipmentFromName(name: string): string {
  return /штанга|гриф|barbell|ссб|ssb|ez/i.test(name)
    ? 'barbell'
    : /гантел/i.test(name)
      ? 'dumbbell'
      : /блок|кросс|тяга верх/i.test(name)
        ? 'cable'
        : /тренаж|гакк|смит|хаммер/i.test(name)
          ? 'machine'
          : 'bodyweight';
}

function resolveTargetMuscle(block: UserBlock, curCat?: Exercise): string {
  let m = normalizeBBMuscle(block.muscle || '');
  if (HEAD_TO_PARENT[m]) m = HEAD_TO_PARENT[m];
  if (m && m !== 'other') return m;
  if (curCat) {
    const tm = trueMuscleOf(curCat);
    if (tm) return tm;
    const g = normalizeBBMuscle(String(curCat.group || ''));
    if (g && g !== 'other') return g;
  }
  return m;
}

/** Блоки недели, несовместимые с инвентарём, и подобранные замены (без мутаций). */
function computeTravelDecisions(
  week: UserWeek,
  weekNumber: number,
  equipment: string[],
  ctx: TravelContext,
): TravelDecision[] {
  const out: TravelDecision[] = [];
  if (!week || !Array.isArray(week.sessions) || !Array.isArray(equipment) || equipment.length === 0) return out;
  for (let sessionIndex = 0; sessionIndex < week.sessions.length; sessionIndex++) {
    const session = week.sessions[sessionIndex];
    if (!session) continue;
    const blocks = Array.isArray(session.blocks) ? session.blocks : [];
    const usedNames = new Set(
      blocks
        .map((b) =>
          String(b?.exerciseName || '')
            .toLowerCase()
            .trim(),
        )
        .filter(Boolean),
    );
    for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
      const block = blocks[blockIndex];
      if (!block || block.warmupActivator === true) continue;
      if (
        block.travelAdaptedWeek === weekNumber &&
        JSON.stringify(block.travelAdaptedEquipment || []) === JSON.stringify(equipment)
      ) {
        continue;
      }
      const prevName = String(block.exerciseName || '');
      const curCat = findCatalogExercise(prevName);
      if (curCat && eqMatchesCatalog(equipment, curCat.equipment, curCat.name)) continue;
      if (!curCat) {
        const inferredEq = (block as unknown as { equipment?: string }).equipment || inferEquipmentFromName(prevName);
        if (eqMatchesCatalog(equipment, inferredEq, prevName)) continue;
      }

      const targetMuscle = resolveTargetMuscle(block, curCat);
      const candidates = (EXERCISE_CATALOG as Exercise[]).filter((c: Exercise) => {
        if (!eqMatchesCatalog(equipment, c.equipment, c.name)) return false;
        if (isMobilityRestricted(c, ctx.mobilityRestrictions)) return false;
        const cNameLow = String(c.name || '').toLowerCase();
        const cIdLow = String(c.id || '').toLowerCase();
        if (ctx.bannedLower.some((n) => cNameLow.includes(n) || cIdLow.includes(n))) return false;
        const tm = trueMuscleOf(c);
        if (tm && ctx.injuredMuscles.has(tm)) return false;
        const matchesMuscle = tm === targetMuscle || String(c.group || '').toLowerCase() === targetMuscle;
        if (!matchesMuscle) return false;
        return isCandidateAllowed(c, {
          level: ctx.level,
          strictLevel: false,
          equipment,
          excludedExercises: ctx.excludedExercises,
          avoidAxialLoad: ctx.avoidAxialLoad,
          mobilityRestrictions: ctx.mobilityRestrictions,
          maxTier: ctx.allowExotic ? 3 : 2,
        });
      });

      const pick =
        candidates.find(
          (c) =>
            !usedNames.has(
              String(c.name || '')
                .toLowerCase()
                .trim(),
            ),
        ) ||
        candidates[0] ||
        null;
      if (pick)
        usedNames.add(
          String(pick.name || '')
            .toLowerCase()
            .trim(),
        );

      out.push({
        week: weekNumber,
        sessionId: session.id || '',
        sessionName: session.name || '',
        blockId: block.id || '',
        exerciseName: prevName,
        muscle: String(block.muscle || ''),
        targetMuscle,
        replacementName: pick ? String(pick.name) : null,
        replacementId: pick ? String(pick.id || '') : null,
        bodyweight: pick ? isBodyweightCatalogItem(pick) : false,
        sessionIndex,
        blockIndex,
        pick,
      });
    }
  }
  return out;
}

function travelRationale(weekNumber: number, equipment: string[], replaced: number): string {
  const eqLabel = equipment.join(', ');
  return replaced > 0
    ? `✈️ Неделя ${weekNumber} адаптирована под инвентарь [${eqLabel}]: заменено ${replaced} упр.`
    : `✈️ Неделя ${weekNumber} уже совместима с инвентарём [${eqLabel}].`;
}

function adaptWeekInPlace(
  week: UserWeek,
  weekNumber: number,
  equipment: string[],
  ctx: TravelContext,
): { replaced: number; changedIds: string[] } {
  const decisions = computeTravelDecisions(week, weekNumber, equipment, ctx);
  let replaced = 0;
  const changedIds: string[] = [];
  for (const d of decisions) {
    const pick = d.pick;
    if (!pick) continue;
    const block = week.sessions?.[d.sessionIndex]?.blocks?.[d.blockIndex];
    if (!block) continue;
    const prevName = String(block.exerciseName || d.exerciseName || '');
    block.exerciseName = String(pick.name);
    if (pick.type === 'compound' || pick.type === 'isolation' || pick.type === 'accessory') {
      block.type = pick.type;
    }

    const bwZero = isBodyweightCatalogItem(pick);
    if (bwZero) {
      for (const set of block.sets || []) {
        if (set) set.weight = 0;
      }
      block.warmupSets = [];
      block.isBodyweight = true;
    } else {
      for (const set of block.sets || []) {
        // pct-сеты (`weightMode:'pct'`) и legacy %1RM без weightMode не масштабируем:
        // иначе вес и процент разойдутся (то же правило, что в manual-autoreg/weight-calibration).
        const isPctLike =
          set &&
          (set.weightMode === 'pct' ||
            (set.weightMode == null && typeof set.pctOf1RM === 'number' && set.pctOf1RM > 0));
        if (set && !isPctLike && typeof set.weight === 'number' && Number.isFinite(set.weight) && set.weight > 0) {
          set.weight = Math.max(2, Math.round(set.weight * 0.7 * 2) / 2);
        }
      }
      if (block.isBodyweight === true) delete block.isBodyweight;
    }

    block.travelAdaptedWeek = weekNumber;
    block.travelAdaptedEquipment = [...equipment];

    const setsNum = block.sets?.length || 2;
    const repsLabel = Array.isArray(block.repsRange)
      ? `${block.repsRange[0]}–${block.repsRange[1]}`
      : `${block.sets?.[0]?.reps || 12}`;
    const rir = block.sets?.[0]?.rir ?? 2;
    const note = `✈️ Замена под инвентарь недели ${weekNumber} (вместо «${prevName}»)`;
    const cue = bwZero
      ? `${setsNum}×${repsLabel} со своим весом/резиной @ RIR ${rir} — работайте в полной амплитуде без рывков.`
      : `${setsNum}×${repsLabel} @ RIR ${rir} — адаптировано под инвентарь [${equipment.join(', ')}].`;
    block.comment = `${note} · ${cue}`;
    block.rationale = note;
    replaced++;
    changedIds.push(block.id);
  }
  return { replaced, changedIds };
}

/**
 * Превью: какие блоки недели(й) будут заменены под выбранный инвентарь.
 * `opts.week` ограничивает одной неделей; без него — по всем неделям.
 */
export function collectTravelPlan(
  weeks: UserWeek[],
  equipment: string[],
  opts: TravelAdaptOptions = {},
): TravelPlanPreview {
  const weekFilter = opts.week != null && Number.isFinite(Number(opts.week)) ? Number(opts.week) : null;
  const items: TravelPlanItem[] = [];
  if (!Array.isArray(weeks) || !Array.isArray(equipment) || equipment.length === 0) {
    return {
      week: weekFilter,
      items,
      count: 0,
      unmatched: 0,
      rationale: 'Адаптация недели не потребовалась.',
    };
  }
  const ctx = buildTravelContext(opts);
  for (const w of weeks) {
    if (!w) continue;
    if (weekFilter != null && w.week !== weekFilter) continue;
    const decisions = computeTravelDecisions(w, w.week, equipment, ctx);
    for (const d of decisions) {
      items.push({
        week: d.week,
        sessionId: d.sessionId,
        sessionName: d.sessionName,
        blockId: d.blockId,
        exerciseName: d.exerciseName,
        muscle: d.muscle,
        targetMuscle: d.targetMuscle,
        replacementName: d.replacementName,
        replacementId: d.replacementId,
        bodyweight: d.bodyweight,
      });
    }
  }
  const count = items.filter((i) => i.replacementName != null).length;
  const unmatched = items.length - count;
  const rationale =
    count > 0
      ? `✈️ Будет заменено: ${count} упр.${unmatched > 0 ? ` (без замены: ${unmatched})` : ''}`
      : unmatched > 0
        ? `✈️ Несовместимых упражнений: ${unmatched}, подходящих замен не найдено.`
        : '✈️ Замен не требуется — упражнения совместимы с инвентарём.';
  return { week: weekFilter, items, count, unmatched, rationale };
}

/**
 * Адаптировать одну неделю (`weekNumber`) в массиве недель. Вход не мутируется.
 * Если неделя не найдена или инвентарь пуст — возвращает клон без изменений.
 */
export function adaptUserWeeksForTravel(
  weeks: UserWeek[],
  weekNumber: number,
  equipment: string[],
  opts: TravelAdaptOptions = {},
): TravelAdaptResult {
  const cloned: UserWeek[] = Array.isArray(weeks) ? structuredClone(weeks) : [];
  if (!Array.isArray(equipment) || equipment.length === 0) {
    return { weeks: cloned, replaced: 0, rationale: 'Адаптация недели не потребовалась.', changedIds: [] };
  }
  const target = cloned.find((w) => w && w.week === weekNumber);
  if (!target) {
    return { weeks: cloned, replaced: 0, rationale: 'Адаптация недели не потребовалась.', changedIds: [] };
  }
  const ctx = buildTravelContext(opts);
  const res = adaptWeekInPlace(target, weekNumber, equipment, ctx);
  return {
    weeks: cloned,
    replaced: res.replaced,
    rationale: travelRationale(weekNumber, equipment, res.replaced),
    changedIds: res.changedIds,
  };
}

/**
 * Адаптировать одну переданную неделю (без поиска в массиве). Вход не мутируется.
 * `weekNumber` используется для маркера идемпотентности и текста rationale.
 */
export function adaptUserWeekForTravel(
  week: UserWeek,
  weekNumber: number,
  equipment: string[],
  opts: TravelAdaptOptions = {},
): TravelAdaptWeekResult {
  if (!week) {
    return {
      week,
      replaced: 0,
      rationale: 'Адаптация недели не потребовалась.',
      changedIds: [],
    };
  }
  const cloned: UserWeek = structuredClone(week);
  if (!Array.isArray(equipment) || equipment.length === 0) {
    return { week: cloned, replaced: 0, rationale: 'Адаптация недели не потребовалась.', changedIds: [] };
  }
  const targetNum = Number.isFinite(Number(weekNumber)) ? Number(weekNumber) : cloned.week;
  const ctx = buildTravelContext(opts);
  const res = adaptWeekInPlace(cloned, targetNum, equipment, ctx);
  return {
    week: cloned,
    replaced: res.replaced,
    rationale: travelRationale(targetNum, equipment, res.replaced),
    changedIds: res.changedIds,
  };
}

/* ───────────────────────── Диапазон недель N–M ───────────────────────── */

interface TravelWeekRange {
  lo: number;
  hi: number;
}

/** Нормализовать [from..to] (from может быть > to); нечисловое → null. */
function normalizeTravelWeekRange(fromWeek: number, toWeek: number): TravelWeekRange | null {
  const a = Number(fromWeek);
  const b = Number(toWeek);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return { lo: Math.min(a, b), hi: Math.max(a, b) };
}

function weeksInTravelRange(weeks: UserWeek[], lo: number, hi: number): UserWeek[] {
  if (!Array.isArray(weeks)) return [];
  return weeks.filter((w) => w && Number.isFinite(Number(w.week)) && Number(w.week) >= lo && Number(w.week) <= hi);
}

function travelRangeRationale(lo: number, hi: number, equipment: string[], replaced: number): string {
  const eqLabel = equipment.join(', ');
  return replaced > 0
    ? `✈️ Недели ${lo}–${hi} адаптированы под инвентарь [${eqLabel}]: заменено ${replaced} упр.`
    : `✈️ Недели ${lo}–${hi} уже совместимы с инвентарём [${eqLabel}].`;
}

/**
 * Адаптировать каждую неделю из диапазона [fromWeek..toWeek] (from/to нормализуются).
 * Недели вне диапазона возвращаются без изменений (клон); вход не мутируется.
 * Каждая неделя проходит существующую логику `adaptUserWeekForTravel` (маркер недели,
 * вес ×0.7 / bodyweight→0, pct/legacy-%1RM не трогаются). `replaced/changedIds` суммируются,
 * повтор с тем же инвентарём → `replaced: 0` («уже совместимы»).
 */
export function adaptUserWeeksRangeForTravel(
  weeks: UserWeek[],
  fromWeek: number,
  toWeek: number,
  equipment: string[],
  opts: TravelAdaptOptions = {},
): TravelAdaptResult {
  const cloned: UserWeek[] = Array.isArray(weeks) ? structuredClone(weeks) : [];
  const range = normalizeTravelWeekRange(fromWeek, toWeek);
  if (!range) {
    return {
      weeks: cloned,
      replaced: 0,
      rationale: 'Адаптация недель не потребовалась: некорректный диапазон недель.',
      changedIds: [],
    };
  }
  const { lo, hi } = range;
  if (!Array.isArray(equipment) || equipment.length === 0) {
    return { weeks: cloned, replaced: 0, rationale: 'Адаптация недели не потребовалась.', changedIds: [] };
  }
  const indices: number[] = [];
  cloned.forEach((w, idx) => {
    if (w && Number.isFinite(Number(w.week)) && Number(w.week) >= lo && Number(w.week) <= hi) indices.push(idx);
  });
  if (indices.length === 0) {
    return {
      weeks: cloned,
      replaced: 0,
      rationale: `✈️ Недели ${lo}–${hi}: в диапазоне нет недель для адаптации.`,
      changedIds: [],
    };
  }
  let replaced = 0;
  const changedIds: string[] = [];
  for (const idx of indices) {
    const current = cloned[idx];
    const res = adaptUserWeekForTravel(current, Number(current.week), equipment, opts);
    cloned[idx] = res.week;
    replaced += res.replaced;
    changedIds.push(...res.changedIds);
  }
  return {
    weeks: cloned,
    replaced,
    rationale: travelRangeRationale(lo, hi, equipment, replaced),
    changedIds,
  };
}

/**
 * Превью диапазона недель: суммарные `count/unmatched` по неделям [fromWeek..toWeek]
 * (from/to нормализуются). Возвращает `weeksCount` — число недель программы в диапазоне.
 */
export function collectTravelRangePlan(
  weeks: UserWeek[],
  fromWeek: number,
  toWeek: number,
  equipment: string[],
  opts: TravelAdaptOptions = {},
): TravelRangePlanPreview {
  const range = normalizeTravelWeekRange(fromWeek, toWeek);
  if (!range) {
    return {
      week: null,
      items: [],
      count: 0,
      unmatched: 0,
      rationale: 'Адаптация недель не потребовалась: некорректный диапазон недель.',
      fromWeek: Number(fromWeek),
      toWeek: Number(toWeek),
      weeksCount: 0,
    };
  }
  const { lo, hi } = range;
  const inRange = weeksInTravelRange(weeks, lo, hi);
  if (inRange.length === 0) {
    return {
      week: null,
      items: [],
      count: 0,
      unmatched: 0,
      rationale: `✈️ Недели ${lo}–${hi}: в диапазоне нет недель для адаптации.`,
      fromWeek: lo,
      toWeek: hi,
      weeksCount: 0,
    };
  }
  if (!Array.isArray(equipment) || equipment.length === 0) {
    return {
      week: null,
      items: [],
      count: 0,
      unmatched: 0,
      rationale: 'Адаптация недели не потребовалась.',
      fromWeek: lo,
      toWeek: hi,
      weeksCount: inRange.length,
    };
  }
  const base = collectTravelPlan(inRange, equipment, { ...opts, week: undefined });
  const rationale =
    base.count > 0
      ? `✈️ Недели ${lo}–${hi}: будет заменено ${base.count} упр.${
          base.unmatched > 0 ? ` (без замены: ${base.unmatched})` : ''
        }`
      : base.unmatched > 0
        ? `✈️ Недели ${lo}–${hi}: несовместимых упражнений: ${base.unmatched}, подходящих замен не найдено.`
        : `✈️ Недели ${lo}–${hi}: замен не требуется — упражнения совместимы с инвентарём.`;
  return { ...base, week: null, rationale, fromWeek: lo, toWeek: hi, weeksCount: inRange.length };
}
