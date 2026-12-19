/**
 * program-editor-logic.ts — чистые функции бизнес-логики редактора программ.
 *
 * Выделено из ProgramEditorComponents.tsx для изолированного тестирования.
 * Все функции не зависят от React и DOM, работают с чистыми данными.
 */
import type {
  Phase,
  UserWeek,
  UserBlock,
  UserSession,
  UserSet,
  UserProgram,
  ProgramMeta,
  PLDay,
  PLExercise,
  PLWeek,
} from '../../../engines/user-program/user-program.types';
import type { TrainingProfile } from './training-profile';
import { newId } from '../../../engines/user-program/user-program.types';
import { getReferencedCycle } from '../../../engines/user-program/program-store';
import { muscleAwareSets, makeSetsFromTemplate, suggestExercisesForGroup } from '../../../engines/manual-constructor';
import { TRAINING_DAY_ORDER, trainingDayForIndex } from './manual-plan-params';

export { TRAINING_DAY_ORDER, trainingDayForIndex } from './manual-plan-params';

/** Лимит упражнений в одном дне — тот же, что в validateProgram (DAY_CAP_EXCEEDED).
 *  Сверх лимита программа не сохраняется, поэтому добавление ограничиваем и здесь. */
export const MAX_BLOCKS_PER_DAY = 10;

export function sessionDayOfWeek(session: Pick<UserSession, 'dayOfWeek'>, index: number): number {
  return Number.isInteger(session.dayOfWeek) && session.dayOfWeek! >= 0 && session.dayOfWeek! <= 6
    ? session.dayOfWeek!
    : trainingDayForIndex(index);
}

/** Сессия стоит на рекомендованном дне для своего индекса. Без дня/невалидный день → true. */
export function sessionUsesRecommendedDay(session: Pick<UserSession, 'dayOfWeek'>, index: number): boolean {
  const dw = session.dayOfWeek;
  if (dw == null || !Number.isInteger(dw) || dw < 0 || dw > 6) return true;
  return dw === trainingDayForIndex(index);
}

/** «Та же сессия» между неделями: id при клонировании пересоздаются, поэтому
 *  сравниваем имя (пустое имя — legacy, тогда позиция и есть идентификатор). */
function sameSessionAcrossWeeks(source: UserSession, candidate: UserSession | undefined): candidate is UserSession {
  if (!candidate) return false;
  const a = (source.name ?? '').trim().toLowerCase();
  const b = (candidate.name ?? '').trim().toLowerCase();
  if (!a || !b) return true;
  return a === b;
}

/** Перенос сессии (по индексу) на день недели ВО ВСЕ недели (шаблон повторяется).
 *  Не мутирует исходные недели; несуществующий индекс — без изменений.
 *  Применяется только к неделям, где на этом индексе та же сессия (имя), и только
 *  если целевой день свободен: иначе в неделе появились бы два дня с одним dayOfWeek. */
export function moveWeekScheduleDay(weeks: UserWeek[], sessionIdx: number, dayOfWeek: number): UserWeek[] {
  if (!Number.isInteger(sessionIdx) || sessionIdx < 0) return weeks;
  const normalized =
    Number.isInteger(dayOfWeek) && dayOfWeek >= 0 && dayOfWeek <= 6 ? dayOfWeek : trainingDayForIndex(sessionIdx);
  const source = weeks.find((w) => (w.sessions ?? [])[sessionIdx] != null)?.sessions[sessionIdx];
  if (!source) return weeks;
  let changed = false;
  const next = weeks.map((week) => {
    const target = week.sessions[sessionIdx];
    if (!sameSessionAcrossWeeks(source, target)) return week;
    const dayBusy = week.sessions.some(
      (session, index) => index !== sessionIdx && sessionDayOfWeek(session, index) === normalized,
    );
    const explicitDay = Number.isInteger(target.dayOfWeek) && target.dayOfWeek! >= 0 && target.dayOfWeek! <= 6;
    if (dayBusy || (explicitDay && target.dayOfWeek === normalized)) return week;
    changed = true;
    return {
      ...week,
      sessions: week.sessions.map((session, index) =>
        index === sessionIdx ? { ...session, dayOfWeek: normalized } : session,
      ),
    };
  });
  return changed ? next : weeks;
}

/** Расставить рекомендованные дни по всем сессиям всех недель. Не мутирует исходные. */
export function resetScheduleToRecommended(weeks: UserWeek[]): UserWeek[] {
  return weeks.map((w) => ({
    ...w,
    sessions: w.sessions.map((s, i) => ({ ...s, dayOfWeek: trainingDayForIndex(i) })),
  }));
}

export function firstFreeTrainingDay(sessions: Array<Pick<UserSession, 'dayOfWeek'>>): number {
  const used = new Set(sessions.map((session, index) => sessionDayOfWeek(session, index)));
  return TRAINING_DAY_ORDER.find((day) => !used.has(day)) ?? trainingDayForIndex(sessions.length);
}

/**
 * Копия дня custom-ПЛ-цикла в конец другой недели.
 *
 * Аналог `copySessionToWeek` для ББ: упражнения и их подходы клонируются
 * (объекты не разделяются), день недели — первый свободный в целевой неделе.
 * Возвращает исходный массив, если копировать некуда (та же неделя, нет дня,
 * в целевой уже 7 дней). Исходные недели не мутируются.
 */
export function copyPlDayToWeek(weeks: PLWeek[], fromWeekIdx: number, dayIdx: number, toWeekIdx: number): PLWeek[] {
  if (fromWeekIdx === toWeekIdx) return weeks;
  const sourceWeek = weeks[fromWeekIdx];
  const source = sourceWeek?.days?.[dayIdx];
  const target = weeks[toWeekIdx];
  const targetDays = target?.days ?? [];
  if (!source || !target || targetDays.length >= 7) return weeks;
  const copy: PLDay = {
    ...source,
    name: `${source.name} (копия)`,
    dayOfWeek: firstFreeTrainingDay(targetDays),
    exercises: (source.exercises ?? []).map((exercise) => ({
      ...exercise,
      sets: (exercise.sets ?? []).map((set) => ({ ...set })),
    })),
  };
  // Копия в делод-неделю обязана быть делодом: объём −30%, RIR +2, веса (%1RM) те же.
  // Источник-делод уже прошёл протокол — второй раз не режем (single owner).
  const sourceIsDeload = !!sourceWeek && (sourceWeek.deload || sourceWeek.phase === 'deload');
  if ((target.deload || target.phase === 'deload') && !sourceIsDeload) {
    copy.exercises = applyPlDeloadProtocol(copy.exercises);
  }
  return weeks.map((week, index) => (index === toWeekIdx ? { ...week, days: [...(week.days ?? []), copy] } : week));
}

/**
 * Уменьшение числа тренировок удаляет с ХВОСТА (как обещает confirm): первая
 * пустая/делод-сессия больше не вылетает вместо последней. Рост — через движок.
 * Единственный источник для редактора и чек-листа качества.
 */
export function resizeTrainingSessionsTail(sessions: UserSession[], target: number, deload = false): UserSession[] {
  const count = Math.max(1, Math.min(7, Math.round(target)));
  if (sessions.length > count) return sessions.slice(0, count);
  return resizeTrainingSessions(sessions, count, deload);
}

/** Resize a week's session list without replacing existing user content. */
export function resizeTrainingSessions(sessions: UserSession[], target: number, deload = false): UserSession[] {
  const count = Math.max(1, Math.min(7, Math.round(target)));
  const result = [...sessions];
  while (result.length < count) {
    const dayNumber = result.length + 1;
    result.push({
      id: newId('ses'),
      name: deload ? `Разгрузка ${dayNumber}` : `День ${dayNumber}`,
      dayOfWeek: firstFreeTrainingDay(result),
      focus: deload ? 'deload' : '',
      blocks: deload
        ? [
            {
              id: newId('blk'),
              type: 'accessory',
              exerciseName: '',
              muscle: '',
              role: 'accessory',
              sets: [{ reps: 15, rir: 4, weight: 0, restSec: 60 }],
            },
          ]
        : [],
    });
  }
  while (result.length > count) {
    const removable = result.findIndex((session) => session.blocks.length === 0 || session.focus === 'deload');
    result.splice(removable >= 0 ? removable : result.length - 1, 1);
  }
  return result;
}

export interface AddWeakToWeekOptions {
  weeks: UserWeek[];
  muscle: string;
  level: string;
  profile: TrainingProfile;
  maxExercisesPerWeek?: number; // сколько упражнений добавлять (по умолчанию 2)
  sessionIndex?: number; // в какую сессию добавлять (по умолчанию 0)
}

/**
 * Добавить упражнения для слабой группы во все недели (кроме deload).
 * Возвращает новый массив недель с добавленными блоками.
 * Каждый блок получает уникальный id (newId).
 */
export function addWeakToWeekLogic(opts: AddWeakToWeekOptions): UserWeek[] {
  const { weeks, muscle, level, profile, maxExercisesPerWeek = 2, sessionIndex = 0 } = opts;

  const equipment = (profile.equipment ?? []) as string[];
  const weakPoints = (profile.weakPoints ?? []) as string[];
  const avoidAxialLoad = profile.avoidAxialLoad ?? false;
  const favoriteExercises = (profile.favoriteExercises ?? []) as string[];
  const excludedExercises = (profile.excludedExercises ?? []) as string[];
  const workMax = profile.workMax ?? {};

  const recs = suggestExercisesForGroup(
    muscle,
    level,
    maxExercisesPerWeek,
    equipment,
    weakPoints,
    [],
    avoidAxialLoad,
    favoriteExercises,
    excludedExercises,
  );
  if (recs.length === 0) return weeks;

  const makeBlocks = (count: number): UserBlock[] =>
    recs.slice(0, count).map((r) => ({
      id: newId('blk'),
      type: 'accessory' as const,
      exerciseName: r.name,
      muscle,
      role: 'accessory' as const,
      sets: makeSetsFromTemplate(muscleAwareSets(muscle, level), (workMax as Record<string, number>)[muscle] ?? 40),
    }));

  let changed = false;
  const next = weeks.map((w) => {
    if (w.deload || w.phase === 'deload') return w;
    const session = w.sessions?.[sessionIndex];
    if (!session) return w;
    const existing = session.blocks?.length ?? 0;
    const room = Math.max(0, MAX_BLOCKS_PER_DAY - existing);
    if (room <= 0) return w;
    const wanted = Number.isFinite(maxExercisesPerWeek) ? Math.max(0, Math.floor(maxExercisesPerWeek)) : 0;
    const addCount = Math.min(wanted, recs.length, room);
    if (addCount <= 0) return w;
    changed = true;
    return {
      ...w,
      sessions: w.sessions.map((s, si) =>
        si === sessionIndex ? { ...s, blocks: [...(s.blocks ?? []), ...makeBlocks(addCount)] } : s,
      ),
    };
  });
  return changed ? next : weeks;
}

/**
 * Вычислить рабочий вес по проценту от 1ПМ.
 * Для подсобных упражнений (accessory) возвращает null — вес вводится вручную.
 */
export function calcW(
  pct: number,
  lift: 'squat' | 'bench' | 'dead' | 'accessory',
  workMax: Record<string, number>,
): number | null {
  if (lift === 'accessory') return null;
  const pm = workMax[lift];
  if (!pm || pm <= 0) return null;
  return Math.round((pm * pct) / 2.5) * 2.5;
}

/**
 * Проверить, что все блоки в массиве недель имеют уникальные id.
 */
export function allBlockIdsUnique(weeks: UserWeek[]): boolean {
  const ids = new Set<string>();
  for (const w of weeks) {
    for (const s of w.sessions) {
      for (const b of s.blocks) {
        if (ids.has(b.id)) return false;
        ids.add(b.id);
      }
    }
  }
  return true;
}

/** Глубокий клон подходов (объекты не разделяются с оригиналом). */
function cloneSets(sets: UserSet[] | undefined): UserSet[] {
  return (sets ?? []).map((set) => ({ ...set }));
}

/** Копия блоков с новыми id. `supersetWith` переназначается на новый id партнёра,
 *  если партнёр есть в этом же массиве; иначе ссылка и `supersetKind` снимаются.
 *
 *  Живёт здесь (а не в program-block-ops), чтобы `resizeProgramWeeks` мог
 *  перепривязать суперсеты без циклического импорта; program-block-ops реэкспортирует. */
export function cloneBlocksWithNewIds(blocks: UserBlock[]): UserBlock[] {
  const idMap = new Map<string, string>();
  for (const block of blocks) idMap.set(block.id, newId('blk'));
  return blocks.map((block) => {
    const copy: UserBlock = {
      ...block,
      id: idMap.get(block.id)!,
      sets: cloneSets(block.sets),
      // Массивы/объекты метаданных тоже не разделяем с оригиналом: иначе правка
      // копии (например, разминки) незаметно меняет исходный блок.
      ...(block.warmupSets ? { warmupSets: block.warmupSets.map((warmup) => ({ ...warmup })) } : {}),
      ...(block.repsRange ? { repsRange: [...block.repsRange] as [number, number] } : {}),
      ...(block.armMetadata ? { armMetadata: { ...block.armMetadata } } : {}),
    };
    const partnerId = block.supersetWith ? idMap.get(block.supersetWith) : undefined;
    if (partnerId) {
      copy.supersetWith = partnerId;
    } else {
      delete copy.supersetWith;
      delete copy.supersetKind;
    }
    return copy;
  });
}

/**
 * Свести phase/flag недели к одному источнику правды: `deload` ⇔ `phase === 'deload'`.
 * Явный патч флага главнее фазы (тумблер), смена фазы на deload включает флаг,
 * смена фазы с deload на другую — снимает.
 *
 * Патч, не трогающий phase/deload (заметка, настройки блока и т.п.), не сбрасывает
 * deload у легаси/импортированной недели (`phase:'accumulation', deload:true`) —
 * состояние нормализуется, а не теряется.
 */
export function withPhaseFlags(
  current: Pick<UserWeek, 'phase' | 'deload'>,
  patch: { phase?: Phase; deload?: boolean },
): { phase: Phase; deload: boolean } {
  const touchesFlags = patch.phase !== undefined || patch.deload !== undefined;
  if (!touchesFlags) return normalizeWeekPhaseFlags(current);
  let phase = (patch.phase ?? current.phase) as Phase;
  if (patch.deload === true) phase = 'deload';
  else if (patch.deload === false && phase === 'deload') phase = 'accumulation';
  return { phase, deload: phase === 'deload' };
}

/** Нормализация legacy-недели, где флаг и phase разошлись: флаг deload главнее. */
export function normalizeWeekPhaseFlags(week: Pick<UserWeek, 'phase' | 'deload'>): {
  phase: Phase;
  deload: boolean;
} {
  const deload = week.phase === 'deload' || week.deload === true;
  return { phase: deload ? 'deload' : week.phase, deload };
}

/** Допустимая текстовая схема повторов: AMRAP/AMRAP-2/AMRAP/нога, 12+AMRAP,
 *  диапазоны 8-10/8–10 и ступени 5/3/1+. Произвольный текст не сохраняем. */
const REPS_TEXT_PATTERN = /^(?:amrap(?:[-–—/].+)?|\d+\+\s*(?:amrap|max)|\d+(?:\s*[-–—/]\s*\d+)+\+?)$/i;

/**
 * Поле «повторы» из строки: пустое/невалидное → прежнее значение (не '' и не 0),
 * целое число → 1..100, AMRAP/диапазоны ('8-10', '5/3/1+') — строкой как есть.
 */
export function parseRepsInput(raw: string, previous: number | string = 1): number | string {
  const text = String(raw ?? '').trim();
  const fallback = previous === '' || previous == null ? 1 : previous;
  if (text === '') return fallback;
  if (/^\d+$/.test(text)) return Math.max(1, Math.min(100, Number(text)));
  return REPS_TEXT_PATTERN.test(text) ? text : fallback;
}

/** Полное валидное значение поля «повторы» (для коммита по мере ввода).
 *  `'8-'`, `'AMR'`, `'abc'` — ещё не значение: поле показывает черновик, модель не трогаем. */
export function isRepsInputComplete(raw: string): boolean {
  const text = String(raw ?? '').trim();
  return /^\d+$/.test(text) || REPS_TEXT_PATTERN.test(text);
}

/**
 * Множитель прогрессии веса к неделе N с потолком: 1 + min(N−1, 12) × 2.5%.
 * Без потолка длинная программа разгоняла бы вес до нереальных значений.
 * 2–10% — диапазон прогрессии ACSM 2009; Plotkin 2022: рост веса и рост
 * повторений дают сходный результат, поэтому +2.5%/нед — эвристика редактора.
 */
export const PROGRESSION_MAX_WEEKS = 12;
export function progressionFactorForWeek(weekNumber: number, perWeek = 0.025): number {
  const week = Number.isFinite(weekNumber) ? Math.max(1, Math.round(weekNumber)) : 1;
  return 1 + Math.min(week - 1, PROGRESSION_MAX_WEEKS) * perWeek;
}

/** Делод-протокол редактора: объём −30% (оставляем ~70% подходов), RIR +2,
 *  вес сохраняется. Совпадает с back-off протоколом `DELOAD_PROTOCOLS.backoff`
 *  (volumeReductionPct: 30, engines/deload-engine); эвристика (не РКИ) —
 *  см. подсказку в BBConstraintsPanel (Coleman 2024, Rogerson 2024). */
export const DELOAD_VOLUME_FACTOR = 0.7;
export const DELOAD_RIR_BONUS = 2;

export function applyDeloadProtocol(blocks: UserBlock[]): UserBlock[] {
  return blocks.map((block) => {
    const keep = Math.max(1, Math.round((block.sets?.length ?? 0) * DELOAD_VOLUME_FACTOR));
    const sets = (block.sets ?? []).slice(0, keep).map((set) => ({
      ...set,
      rir: Math.max(0, Math.min(5, Math.round((set.rir ?? 2) + DELOAD_RIR_BONUS))),
    }));
    return { ...block, sets };
  });
}

export function applyPlDeloadProtocol(exercises: PLExercise[]): PLExercise[] {
  return (exercises ?? []).map((exercise) => ({
    ...exercise,
    sets: (exercise.sets ?? []).map((set) => ({
      ...set,
      sets: Math.max(1, Math.round((Number.isFinite(set.sets) ? set.sets : 1) * DELOAD_VOLUME_FACTOR)),
      rir: Math.max(0, Math.min(5, Math.round((set.rir ?? 2) + DELOAD_RIR_BONUS))),
    })),
  }));
}

/** Плоское расписание custom-ПЛ из недель: сессия = день недели недельного шаблона.
 *  Fallback дня — тот же канон, что у DayOfWeekPicker (0,2,4,…), а не «индекс дня». */
export function buildPlSchedule(weeks: PLWeek[]): Array<{ sessionIdx: number; dayOfWeek: number }> {
  const schedule: Array<{ sessionIdx: number; dayOfWeek: number }> = [];
  for (const week of weeks) {
    for (const [dayIndex, day] of (week.days ?? []).entries()) {
      const dw = day.dayOfWeek;
      schedule.push({
        sessionIdx: schedule.length,
        dayOfWeek: Number.isInteger(dw) && dw! >= 0 && dw! <= 6 ? dw! : trainingDayForIndex(dayIndex),
      });
    }
  }
  return schedule;
}

/**
 * Обычный прогрессивный расчёт веса для клонирования недели.
 */
export function cloneWeekProgression(weight: number, factor = 1.025): number {
  if (weight <= 0) return weight;
  return Math.round((weight * factor) / 2.5) * 2.5;
}

export interface RirWaveOptions {
  /** RIR первой недели (0..5). */
  startRir: number;
  /** Целое изменение RIR за неделю: −1 — к отказу, +1 — разгрузочнее. */
  step: number;
  /** Не трогать недели с `deload: true`. */
  skipDeload?: boolean;
  /** Уровень: beginner/intermediate не опускаются до RIR 0 (0 — advanced и только последняя неделя). */
  level?: string;
}

/** RIR для недели `weekIndex` (0-based): старт + шаг × индекс, кламп `minRir`..5.
 *  Редактор подходов хранит RIR целым (`Math.round`), поэтому и волна целая. */
export function rirForWeekIndex(startRir: number, step: number, weekIndex: number, minRir = 0): number {
  const start = Number.isFinite(startRir) ? startRir : 3;
  const delta = Number.isFinite(step) ? step : 0;
  const value = Math.round(start + delta * Math.max(0, weekIndex));
  return Math.max(Math.max(0, Math.min(5, minRir)), Math.min(5, value));
}

/** Минимальный RIR волны по уровню: 0 только advanced/enhanced и только в последнюю неделю.
 *  Без уровня (старые вызовы/тесты) сохраняем прежний кламп 0..5. */
export function rirFloorForWeeks(level: string | undefined, weekIndex: number, totalWeeks: number): number {
  if (!level) return 0;
  const advanced = level === 'advanced' || level === 'enhanced';
  return advanced && totalWeeks > 0 && weekIndex === totalWeeks - 1 ? 0 : 1;
}

/**
 * Массовая волна RIR: всем рабочим подходам недели ставится её RIR
 * (`rirForWeekIndex`). Делод-недели можно пропустить. Меняется только `rir`:
 * reps/вес/темп/отдых/техники и id остаются как были; вход не мутируется.
 */
export function applyRirWave(weeks: UserWeek[], opts: RirWaveOptions): UserWeek[] {
  return weeks.map((week, index) => {
    if (opts.skipDeload && (week.deload || week.phase === 'deload')) return week;
    const floor = rirFloorForWeeks(opts.level, index, weeks.length);
    const rir = rirForWeekIndex(opts.startRir, opts.step, index, floor);
    return {
      ...week,
      sessions: week.sessions.map((session) => ({
        ...session,
        blocks: session.blocks.map((block) => {
          const sets = block.sets.map((set) => (set.rir === rir ? set : { ...set, rir }));
          return sets.some((set, i) => set !== block.sets[i]) ? { ...block, sets } : block;
        }),
      })),
    };
  });
}

/** Самое частое число сессий в неделе (мода 1..7); при равенстве — первое встретившееся. */
function mostCommonWeekWidth(widths: number[]): number | null {
  const counts = new Map<number, number>();
  for (const width of widths) {
    if (!Number.isInteger(width) || width < 1 || width > 7) continue;
    counts.set(width, (counts.get(width) ?? 0) + 1);
  }
  let mode: number | null = null;
  let best = 0;
  for (const [width, count] of counts) {
    if (count > best) {
      mode = width;
      best = count;
    }
  }
  return mode;
}

/** Привести meta.weeks / daysPerWeek в соответствие с фактическим телом программы.
 *  Недели — 1:1 (bb/arm/combat/pl.customWeeks/hybrid.bbWeeks). daysPerWeek не трогаем,
 *  если он уже валиден 1..7 и совпадает с шириной первой непустой недели — иначе выравниваем
 *  по большинству недель (мода), чтобы метрики и лимиты не расходились с содержимым.
 *  Hybrid: дни недели = ПЛ + ББ, поэтому валидный daysPerWeek не пересчитываем по одной ББ-части.
 *  Возвращает новый объект; если менять нечего — тот же объект (без лишних шагов undo).
 *  meta.updatedAt не меняем: это делает saveUserProgram. */
export function syncProgramMetaWithBody(program: UserProgram): UserProgram {
  const meta = program.meta;
  const dir = meta.direction;

  let weekWidths: number[] = [];
  let weekCount: number | null = null;
  let hybrid = false;
  let hybridWeeksLen: number | null = null;

  if (dir === 'bb' || dir === 'arm' || dir === 'combat') {
    const weeks = (dir === 'bb' ? program.bb : dir === 'arm' ? program.arm : program.combat)?.weeks ?? [];
    if (weeks.length > 0) weekCount = weeks.length;
    weekWidths = weeks.map((w) => w.sessions.length);
  } else if (dir === 'pl') {
    // Реальная LMS-ссылка (цикл найден) задаёт длину сам — customWeeks в этом режиме не
    // опора для meta.weeks. Протухший sourceCycleId → customWeeks-фолбэк.
    const hasCycle = !!program.pl?.sourceCycleId && !!getReferencedCycle(program);
    const customWeeks = program.pl && !hasCycle ? program.pl.customWeeks : undefined;
    if (customWeeks && customWeeks.length > 0) {
      weekCount = customWeeks.length;
      weekWidths = customWeeks.map((w) => w.days.length);
    }
  } else if (dir === 'hybrid') {
    hybrid = true;
    const bbWeeks = program.hybrid?.bbWeeks ?? [];
    if (bbWeeks.length > 0) {
      weekCount = bbWeeks.length;
      hybridWeeksLen = bbWeeks.length;
    }
  }

  const patch: Partial<ProgramMeta> = {};
  if (weekCount != null && weekCount !== meta.weeks) patch.weeks = weekCount;

  const daysValid = Number.isInteger(meta.daysPerWeek) && meta.daysPerWeek >= 1 && meta.daysPerWeek <= 7;
  const firstNonEmpty = weekWidths.find((w) => w > 0);
  const daysMatchBody = daysValid && firstNonEmpty != null && meta.daysPerWeek === firstNonEmpty;
  if (!daysMatchBody && !(hybrid && daysValid)) {
    const mode = mostCommonWeekWidth(weekWidths);
    if (mode != null && mode !== meta.daysPerWeek) patch.daysPerWeek = mode;
  }

  // Hybrid: `weeksOverride` — второй источник длины. Его пишут resize, макроцикл,
  // панель Hybrid и кнопка «ББ-часть создана»; если синхронизировать только в resize,
  // любая запись bbWeeks делает программу несохраняемой (HYBRID_WEEKS_MISMATCH).
  const needsHybridOverride =
    hybridWeeksLen != null && !!program.hybrid && program.hybrid.weeksOverride !== hybridWeeksLen;

  if (Object.keys(patch).length === 0 && !needsHybridOverride) return program;
  return {
    ...program,
    meta: { ...meta, ...patch },
    ...(needsHybridOverride ? { hybrid: { ...program.hybrid!, weeksOverride: hybridWeeksLen! } } : {}),
  };
}

/** Максимум недель — та же граница, что в validateProgram (`BAD_WEEKS`). */
export const MAX_PROGRAM_WEEKS = 52;

/** Тело программы для операций с неделями: направление, у которого недели
 *  задаются ссылкой на LMS-цикл, сюда не попадает (для него вернётся 'cycle'). */
function weeksBodyKind(program: UserProgram): 'bb' | 'arm' | 'combat' | 'pl' | 'hybrid' | 'cycle' {
  const dir = program.meta.direction;
  if (dir === 'pl') return program.pl?.sourceCycleId && getReferencedCycle(program) ? 'cycle' : 'pl';
  return dir;
}

/** Есть ли в неделях после `target` хоть одно названное упражнение (перед сокращением). */
export function weeksWithContentBeyond(program: UserProgram, target: number): number {
  const kind = weeksBodyKind(program);
  let count = 0;
  const hasContent = (blocks: Array<{ exerciseName?: string }>) =>
    blocks.some((b) => (b.exerciseName ?? '').trim().length > 0);
  if (kind === 'bb' || kind === 'arm' || kind === 'combat') {
    const weeks = (kind === 'bb' ? program.bb : kind === 'arm' ? program.arm : program.combat)?.weeks ?? [];
    count = weeks.slice(target).filter((w) => w.sessions.some((s) => hasContent(s.blocks))).length;
  } else if (kind === 'pl') {
    const weeks = program.pl?.customWeeks ?? [];
    count = weeks
      .slice(target)
      .filter((w) => w.days.some((d) => (d.exercises ?? []).some((e) => (e.name ?? '').trim().length > 0))).length;
  } else if (kind === 'hybrid') {
    const weeks = program.hybrid?.bbWeeks ?? [];
    count = weeks.slice(target).filter((w) => w.sessions.some((s) => hasContent(s.blocks))).length;
  }
  return count;
}

/**
 * Привести число недель программы к `target`: недостающие добавляются копией
 * первой недели (с прогрессией веса +2.5 %/нед для ББ-подобных направлений),
 * лишние отрезаются с конца. `meta.weeks` выставляется по факту.
 *
 * Нужен, потому что каскад «Недель» раньше работал только для `bb`: для
 * custom-ПЛ/arm/combat/hybrid ввод менял мету, а тело оставалось прежним, и
 * первый же патч тела возвращал старое число через syncProgramMetaWithBody.
 */
export function resizeProgramWeeks(program: UserProgram, target: number): UserProgram {
  const kind = weeksBodyKind(program);
  if (kind === 'cycle') return program; // длину задаёт LMS-цикл
  const n = Math.max(1, Math.min(MAX_PROGRAM_WEEKS, Math.round(target)));
  if (!Number.isFinite(n)) return program;

  if (kind === 'pl') {
    const src = program.pl;
    if (!src) return program;
    // Сводим legacy phase/flag и сохраняем плоское расписание в одном каноне с UI/runtime.
    const weeks = (src.customWeeks ?? []).map((week) => ({
      ...week,
      ...normalizeWeekPhaseFlags(week),
      days: week.days ?? [],
    }));
    // Шаблон фиксируем один раз до цикла: первая НЕ-делодная неделя. Если её нет,
    // остаётся делод-шаблон — его объём уже урезан, протокол второй раз не применяем.
    const templateWeek = weeks.find((w) => !w.deload && w.phase !== 'deload') ?? weeks[0];
    const templateIsDeload = !!templateWeek && (templateWeek.deload || templateWeek.phase === 'deload');
    while (weeks.length < n) {
      const weekNumber = weeks.length + 1;
      const deload = weekNumber % 4 === 0;
      const template = templateWeek?.days ?? [];
      const days: PLDay[] = template.map((d) => {
        const exercises = (d.exercises ?? []).map((e) => ({
          ...e,
          sets: (e.sets ?? []).map((s) => ({ ...s })),
        }));
        return {
          name: d.name,
          dayOfWeek: d.dayOfWeek,
          exercises: deload && !templateIsDeload ? applyPlDeloadProtocol(exercises) : exercises,
        };
      });
      weeks.push({
        week: weekNumber,
        phase: deload ? 'deload' : 'accumulation',
        deload,
        ...(deload ? { deloadApplied: true } : {}),
        days,
      });
    }
    while (weeks.length > n) weeks.pop();
    return {
      ...program,
      meta: { ...program.meta, weeks: weeks.length },
      pl: { ...src, customWeeks: weeks, schedule: buildPlSchedule(weeks) },
    };
  }

  /** Копия недели для resize: новые id сессии/блоков, `supersetWith` на новые id,
   *  веса — прогрессия недели (для делода 1.0), метаданные блоков не разделяются. */
  const cloneWeekForResize = (week: UserWeek, weekNumber: number, weightFactor: number): UserWeek => ({
    ...week,
    week: weekNumber,
    sessions: (week.sessions ?? []).map((session) => ({
      ...session,
      id: newId('ses'),
      blocks: cloneBlocksWithNewIds(session.blocks ?? []).map((block) => ({
        ...block,
        sets: (block.sets ?? []).map((set) => {
          if (weightFactor === 1 || typeof set.weight !== 'number' || set.weight <= 0) return set;
          const weight = Math.round((set.weight * weightFactor) / 2.5) * 2.5;
          return weight === set.weight ? set : { ...set, weight };
        }),
      })),
    })),
  });

  /** Недели ББ-подобных направлений: добавляем копией первой НЕ-делодной с прогрессией веса
   *  (с потолком), делод-неделя получает протокол один раз, лишние режем. */
  const resizeBbWeeks = (source: UserWeek[]): UserWeek[] => {
    const weeks = source.map((week) => ({ ...week, ...normalizeWeekPhaseFlags(week) }));
    // Шаблон фиксируем один раз до цикла: первая НЕ-делодная неделя. Если её нет,
    // остаётся делод-шаблон — его объём уже урезан, протокол второй раз не применяем.
    const template = weeks.find((week) => !week.deload && week.phase !== 'deload') ?? weeks[0];
    const templateIsDeload = !!template && (template.deload || template.phase === 'deload');
    while (weeks.length < n) {
      const weekNumber = weeks.length + 1;
      const deload = weekNumber % 4 === 0;
      if (!template) {
        weeks.push({ week: weekNumber, phase: deload ? 'deload' : 'accumulation', deload, sessions: [] });
        continue;
      }
      const cloned = cloneWeekForResize(template, weekNumber, deload ? 1 : progressionFactorForWeek(weekNumber));
      // Недельные note/делод/тапер-флаги и маркер авторегуляции относятся к конкретной
      // неделе шаблона и не должны тиражироваться на автоматически добавленные недели.
      const {
        note: _templateNote,
        deloadApplied: _templateDeloadApplied,
        taperApplied: _templateTaperApplied,
        autoregApplied: _templateAutoregApplied,
        ...weekBase
      } = cloned;
      weeks.push({
        ...weekBase,
        phase: deload ? 'deload' : 'accumulation',
        deload,
        // Делод-неделя уже несёт урезанный объём (применили сейчас или взяли делод-шаблон) —
        // повторное включение тумблера не должно резать второй раз.
        ...(deload ? { deloadApplied: true } : {}),
        sessions:
          deload && !templateIsDeload
            ? cloned.sessions.map((session) => ({ ...session, blocks: applyDeloadProtocol(session.blocks) }))
            : cloned.sessions,
      });
    }
    while (weeks.length > n) weeks.pop();
    return weeks;
  };

  const withMeta = (weeks: number, patch: Partial<UserProgram>): UserProgram => ({
    ...program,
    meta: { ...program.meta, weeks },
    ...patch,
  });

  if (kind === 'hybrid') {
    if (!program.hybrid) return program;
    const bbWeeks = resizeBbWeeks(program.hybrid.bbWeeks ?? []);
    // weeksOverride — источник истины длины гибрида: без синхронизации валидатор
    // отдаёт HYBRID_WEEKS_MISMATCH и блокирует сохранение.
    return withMeta(bbWeeks.length, {
      hybrid: { ...program.hybrid, bbWeeks, weeksOverride: bbWeeks.length },
    });
  }
  if (kind === 'arm') {
    if (!program.arm) return program;
    const weeks = resizeBbWeeks(program.arm.weeks ?? []);
    return withMeta(weeks.length, { arm: { ...program.arm, weeks } });
  }
  if (kind === 'combat') {
    if (!program.combat) return program;
    const weeks = resizeBbWeeks(program.combat.weeks ?? []);
    return withMeta(weeks.length, { combat: { ...program.combat, weeks } });
  }
  if (!program.bb) return program;
  const weeks = resizeBbWeeks(program.bb.weeks ?? []);
  return withMeta(weeks.length, { bb: { ...program.bb, weeks } });
}

export interface WeekExerciseHit {
  weekIdx: number;
  week: number;
  sessionIdx: number;
  sessionId: string;
  sessionName: string;
  blockIdx: number;
  blockId: string;
  exerciseName: string;
  muscle?: string;
}

const WEEK_EXERCISE_SEARCH_LIMIT = 12;
const normalizeSearchText = (value: string): string => value.toLowerCase().replace(/ё/g, 'е');

/**
 * Поиск упражнений по названию через все недели/дни/блоки (регистр и «ё/е» не важны).
 * Пустой запрос или короче 2 символов → пустой результат. `total` — все совпадения,
 * `hits` — первые `limit` (по умолчанию 12) в порядке недель → дней → блоков.
 */
export function searchExercisesAcrossWeeks(
  weeks: UserWeek[],
  query: string,
  opts?: { limit?: number },
): { hits: WeekExerciseHit[]; total: number } {
  const q = normalizeSearchText(String(query ?? '').trim());
  if (q.length < 2) return { hits: [], total: 0 };
  const limit =
    opts?.limit != null && Number.isFinite(opts.limit)
      ? Math.max(0, Math.floor(opts.limit))
      : WEEK_EXERCISE_SEARCH_LIMIT;
  const hits: WeekExerciseHit[] = [];
  let total = 0;
  for (let weekIdx = 0; weekIdx < (weeks ?? []).length; weekIdx += 1) {
    const week = weeks[weekIdx];
    const sessions = week?.sessions ?? [];
    for (let sessionIdx = 0; sessionIdx < sessions.length; sessionIdx += 1) {
      const session = sessions[sessionIdx];
      const blocks = session?.blocks ?? [];
      for (let blockIdx = 0; blockIdx < blocks.length; blockIdx += 1) {
        const block = blocks[blockIdx];
        const name = String(block?.exerciseName ?? '').trim();
        if (!name) continue;
        if (!normalizeSearchText(name).includes(q)) continue;
        total += 1;
        if (hits.length < limit) {
          hits.push({
            weekIdx,
            week: week.week,
            sessionIdx,
            sessionId: session.id,
            sessionName: session.name ?? '',
            blockIdx,
            blockId: block.id,
            exerciseName: name,
            ...(block.muscle ? { muscle: block.muscle } : {}),
          });
        }
      }
    }
  }
  return { hits, total };
}
