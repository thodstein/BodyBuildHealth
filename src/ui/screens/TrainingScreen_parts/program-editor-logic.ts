/**
 * program-editor-logic.ts — чистые функции бизнес-логики редактора программ.
 *
 * Выделено из ProgramEditorComponents.tsx для изолированного тестирования.
 * Все функции не зависят от React и DOM, работают с чистыми данными.
 */
import type {
  UserWeek,
  UserBlock,
  UserSession,
  UserSet,
  UserProgram,
  ProgramMeta,
  PLDay,
  PLWeek,
} from '../../../engines/user-program/user-program.types';
import type { TrainingProfile } from './training-profile';
import { newId } from '../../../engines/user-program/user-program.types';
import { muscleAwareSets, makeSetsFromTemplate, suggestExercisesForGroup } from '../../../engines/manual-constructor';

export const TRAINING_DAY_ORDER = [0, 2, 4, 1, 3, 5, 6] as const;

export function trainingDayForIndex(index: number): number {
  return TRAINING_DAY_ORDER[
    ((index % TRAINING_DAY_ORDER.length) + TRAINING_DAY_ORDER.length) % TRAINING_DAY_ORDER.length
  ];
}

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

/** Перенос сессии (по индексу) на день недели ВО ВСЕ недели (шаблон повторяется).
 *  Не мутирует исходные недели; несуществующий индекс — без изменений. */
export function moveWeekScheduleDay(weeks: UserWeek[], sessionIdx: number, dayOfWeek: number): UserWeek[] {
  const validIdx = Number.isInteger(sessionIdx) && sessionIdx >= 0;
  const normalized =
    Number.isInteger(dayOfWeek) && dayOfWeek >= 0 && dayOfWeek <= 6
      ? dayOfWeek
      : trainingDayForIndex(validIdx ? sessionIdx : 0);
  return weeks.map((w) => ({
    ...w,
    sessions: w.sessions.map((s, i) => (i === sessionIdx ? { ...s, dayOfWeek: normalized } : s)),
  }));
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
  const source = weeks[fromWeekIdx]?.days?.[dayIdx];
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
  return weeks.map((week, index) => (index === toWeekIdx ? { ...week, days: [...(week.days ?? []), copy] } : week));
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

  const makeBlocks = (): UserBlock[] =>
    recs.slice(0, maxExercisesPerWeek).map((r) => ({
      id: newId('blk'),
      type: 'accessory' as const,
      exerciseName: r.name,
      muscle,
      role: 'accessory' as const,
      sets: makeSetsFromTemplate(muscleAwareSets(muscle, level), (workMax as Record<string, number>)[muscle] ?? 40),
    }));

  return weeks.map((w) =>
    w.deload
      ? w
      : {
          ...w,
          sessions: w.sessions.map((s, si) =>
            si === sessionIndex ? { ...s, blocks: [...s.blocks, ...makeBlocks()] } : s,
          ),
        },
  );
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
}

/**
 * RIR для недели `weekIndex` (0-based): старт + шаг × индекс, кламп 0..5.
 * Редактор подходов хранит RIR целым (`Math.round`), поэтому и волна целая.
 */
export function rirForWeekIndex(startRir: number, step: number, weekIndex: number): number {
  const start = Number.isFinite(startRir) ? startRir : 3;
  const delta = Number.isFinite(step) ? step : 0;
  const value = Math.round(start + delta * Math.max(0, weekIndex));
  return Math.max(0, Math.min(5, value));
}

/**
 * Массовая волна RIR: всем рабочим подходам недели ставится её RIR
 * (`rirForWeekIndex`). Делод-недели можно пропустить. Меняется только `rir`:
 * reps/вес/темп/отдых/техники и id остаются как были; вход не мутируется.
 */
export function applyRirWave(weeks: UserWeek[], opts: RirWaveOptions): UserWeek[] {
  return weeks.map((week, index) => {
    if (opts.skipDeload && week.deload) return week;
    const rir = rirForWeekIndex(opts.startRir, opts.step, index);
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

  if (dir === 'bb' || dir === 'arm' || dir === 'combat') {
    const weeks = (dir === 'bb' ? program.bb : dir === 'arm' ? program.arm : program.combat)?.weeks ?? [];
    if (weeks.length > 0) weekCount = weeks.length;
    weekWidths = weeks.map((w) => w.sessions.length);
  } else if (dir === 'pl') {
    // LMS-цикл (sourceCycleId) задаёт длину сам — customWeeks в этом режиме не опора для meta.weeks.
    const customWeeks = program.pl && program.pl.sourceCycleId == null ? program.pl.customWeeks : undefined;
    if (customWeeks && customWeeks.length > 0) {
      weekCount = customWeeks.length;
      weekWidths = customWeeks.map((w) => w.days.length);
    }
  } else if (dir === 'hybrid') {
    hybrid = true;
    const bbWeeks = program.hybrid?.bbWeeks ?? [];
    if (bbWeeks.length > 0) weekCount = bbWeeks.length;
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

  if (Object.keys(patch).length === 0) return program;
  return { ...program, meta: { ...meta, ...patch } };
}

/** Максимум недель — та же граница, что в validateProgram (`BAD_WEEKS`). */
export const MAX_PROGRAM_WEEKS = 52;

/** Тело программы для операций с неделями: направление, у которого недели
 *  задаются ссылкой на LMS-цикл, сюда не попадает (для него вернётся 'cycle'). */
function weeksBodyKind(program: UserProgram): 'bb' | 'arm' | 'combat' | 'pl' | 'hybrid' | 'cycle' {
  const dir = program.meta.direction;
  if (dir === 'pl') return program.pl?.sourceCycleId ? 'cycle' : 'pl';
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
    const weeks = [...(src.customWeeks ?? [])];
    while (weeks.length < n) {
      const weekNumber = weeks.length + 1;
      const template = weeks[0]?.days ?? [];
      weeks.push({
        week: weekNumber,
        phase: 'accumulation',
        deload: weekNumber % 4 === 0,
        days: template.map((d) => ({
          name: d.name,
          dayOfWeek: d.dayOfWeek,
          exercises: d.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s })) })),
        })),
      });
    }
    while (weeks.length > n) weeks.pop();
    return { ...program, meta: { ...program.meta, weeks: weeks.length }, pl: { ...src, customWeeks: weeks } };
  }

  /** Недели ББ-подобных направлений: добавляем копией первой с прогрессией веса, лишние режем. */
  const resizeBbWeeks = (source: UserWeek[]): UserWeek[] => {
    const weeks = [...source];
    while (weeks.length < n) {
      const weekNumber = weeks.length + 1;
      const progression = 1 + (weekNumber - 1) * 0.025;
      const template = weeks[0]?.sessions ?? [];
      weeks.push({
        week: weekNumber,
        phase: 'accumulation',
        deload: weekNumber % 4 === 0,
        sessions: template.map((s) => ({
          ...s,
          id: newId('ses'),
          blocks: s.blocks.map((b) => ({
            ...b,
            id: newId('blk'),
            sets: b.sets.map((st) => ({
              ...st,
              weight: st.weight ? Math.round((st.weight * progression) / 2.5) * 2.5 : st.weight,
            })),
          })),
        })),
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
    return withMeta(bbWeeks.length, { hybrid: { ...program.hybrid, bbWeeks } });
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
