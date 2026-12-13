/**
 * program-runtime.ts — чистый конвертер ручной программы (`he_user_programs`) в payload
 * выполнения (`he_pl_runtime`).
 *
 * Плеер, календарь и виджет читают только `he_pl_runtime`; ручной планировщик хранит
 * программу в `UserProgram`. Модуль закрывает разрыв: никакого localStorage, DOM и
 * UI-импортов, поэтому его можно звать из редактора, тестов и экспортных сценариев.
 *
 * Контракт потребителей (ExecutionZone.tsx, ui/native/widget-sync.ts,
 * runtimeDaysToBridgeSessions в TrainingCalendarTab.tsx):
 *   { days, focus, week, track, startDate }
 * `weekNumber` в каждом дне — номер публикуемой недели (подпись плеера/виджета).
 * `dayOfWeek` (0=Пн…6=Вс) и `date` (локальный ISO `YYYY-MM-DD`) — расписание программы:
 * календарь ставит явную дату дня выше `startDate`-якоря профиля, поэтому дни
 * не разъезжаются по чужому графику.
 *
 * НЕ ВЫДУМЫВАЕТ данные:
 *  - строковые повторы без числа → `reps: 0` + исходный текст в `notes`;
 *  - `pctOf1RM` без веса → `weight: 0` + `%1RM N` в `notes`;
 *  - ПЛ accessory / отсутствующий рабочий максимум → `weight: 0` + `%1RM N` в `notes`;
 *  - `holdSeconds` уходит текстом `Холд Nс`.
 */
import type { ProgramDirection } from './user-program.types';
import type {
  PLExercise,
  PLProgramBody,
  PLWeek,
  UserBlock,
  UserProgram,
  UserSet,
  UserWeek,
} from './user-program.types';
import { getProgramBlockingIssue } from './program-store';
import { expandCycleWeeks, lmsCycleToSchedule } from '../lms/lms-to-pl';
import { getCycleById } from '../../data/lms-cycles/lms-cycle-index';
import { isIsoDate, localIsoDate } from '../../core/local-date';

/* ───────────────────────── Контракт payload'а ───────────────────────── */

export interface RuntimeTargetSet {
  weight: number;
  reps: number;
  rir: number;
  technique?: string;
  tempo?: string;
  restSeconds?: number;
}

export interface RuntimeExercise {
  name: string;
  muscle: string;
  muscleGroup: string;
  notes: string;
  targetSets: RuntimeTargetSet[];
  restSec: number;
  isBodyweight?: boolean;
  /** Разминка плана (из `UserBlock.warmupSets`) — не рабочие подходы, плеер их не логирует. */
  warmupSets?: { load: number; reps: number }[];
  supersetGroup?: number;
  supersetSlot?: 0 | 1;
}

export interface RuntimeDay {
  label: string;
  weekNumber: number;
  /** День недели: 0 = Пн … 6 = Вс. Есть только когда источник его знает
   *  (`UserSession.dayOfWeek` / `PLDay.dayOfWeek` / расписание LMS); иначе не выдумываем. */
  dayOfWeek?: number;
  /** Локальная ISO-дата дня публикуемой недели (`YYYY-MM-DD`). Календарь отдаёт
   *  ей приоритет над `startDate`-якорем, поэтому график профиля её не перебивает. */
  date?: string;
  exercises: RuntimeExercise[];
  durationMin?: number;
}

export interface RuntimePayload {
  days: RuntimeDay[];
  focus: string;
  week: number;
  track: 'bb' | 'arm' | 'combat' | 'pl';
  startDate: string;
}

export type RuntimeBuild =
  { ok: true; payload: RuntimePayload; week: number; weeks: number } | { ok: false; reason: string };

const NO_WEEKS_REASON = 'В программе нет недель — добавьте тренировки';
const EMPTY_WEEK_REASON = 'В выбранной неделе нет тренировок';
const NO_SETS_REASON = 'В выбранной неделе нет упражнений с подходами';

/* ───────────────────────── Мышцы ───────────────────────── */

/** Человекочитаемые группы. Локальная карта: UI-слой (`TrainingScreen_parts/program-types`) сюда не тянем. */
const MUSCLE_GROUP_RU: Record<string, string> = {
  chest: 'Грудь',
  chest_upper: 'Грудь (верх)',
  chest_lower: 'Грудь (низ)',
  back: 'Спина',
  back_width: 'Спина (ширина)',
  back_thickness: 'Спина (толщина)',
  lower_back: 'Поясница',
  legs: 'Ноги',
  quads: 'Квадрицепсы',
  hamstrings: 'Бицепс бедра',
  glutes: 'Ягодицы',
  calves: 'Икры',
  shoulders: 'Плечи',
  delt_front: 'Передняя дельта',
  delt_mid: 'Средняя дельта',
  delt_rear: 'Задняя дельта',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  forearms: 'Предплечья',
  traps: 'Трапеции',
  abs: 'Пресс',
  core: 'Кор',
  arms: 'Руки',
  other: 'Общее',
};

/** Группа для показа: известный ключ → русское имя, иначе исходная строка. */
function humanGroup(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  return MUSCLE_GROUP_RU[value.toLowerCase()] ?? value;
}

/* ───────────────────────── Общие хелперы ───────────────────────── */

type NoteSink = (note: unknown) => void;

/** Копилка заметок без дублей (один и тот же текст не должен повторяться на упражнении). */
function makeNoteSink(notes: string[]): NoteSink {
  return (note) => {
    const text = String(note ?? '').trim();
    if (text && !notes.includes(text)) notes.push(text);
  };
}

/** RIR — целое 0..5, по умолчанию 2 (как в остальном движке). */
function clampRir(value: unknown, fallback = 2): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(5, Math.round(n)));
}

/** Повторы: число или первое целое из строки. Диапазон («8-10») и нечисловой текст
 *  не теряются — исходник уходит в заметку; «60 сек» — это холд, а не повторения. */
function parseReps(reps: unknown): { reps: number; note?: string } {
  if (typeof reps === 'number' && Number.isFinite(reps)) {
    return { reps: Math.max(0, Math.round(reps)) };
  }
  const raw = String(reps ?? '').trim();
  if (!raw) return { reps: 0 };
  // «60 сек» / «2 мин» — время под нагрузкой, а не количество повторений.
  if (/\d+\s*(сек|мин|s\b|min\b)/i.test(raw)) return { reps: 0, note: `Повторы: ${raw}` };
  const match = /\d+/.exec(raw);
  if (!match) return { reps: 0, note: `Повторы: ${raw}` };
  const note = raw === match[0] ? undefined : `Повторы: ${raw}`;
  return { reps: Number(match[0]), note };
}

const BODYWEIGHT_NAME_RE =
  /подтяг|отжим|брус|планк|пресс|скруч|подъ[её]м ног|pull.?up|chin.?up|dip|push.?up|plank|crunch/i;

/** Свой вес: все подходы без отягощения и название — тело-упражнение. */
function looksBodyweight(name: string, sets: RuntimeTargetSet[]): boolean {
  if (sets.length === 0) return false;
  if (!sets.every((set) => set.weight === 0)) return false;
  return BODYWEIGHT_NAME_RE.test(name);
}

/** `Нед W · Имя` (имя ≤28 символов), без имени — `Нед W · День N`. */
function dayLabel(weekNumber: number, name: unknown, index: number): string {
  const clean = String(name ?? '')
    .trim()
    .slice(0, 28);
  return `Нед ${weekNumber} · ${clean || `День ${index + 1}`}`;
}

/** День недели 0..6 или null: отсутствующее/битое значение не достраиваем.
 *  `''`/`null`/`'2'` — не расписание (Number('') === 0 давал ложный понедельник). */
function validDayOfWeek(value: unknown): number | null {
  if (typeof value !== 'number') return null;
  return Number.isInteger(value) && value >= 0 && value <= 6 ? value : null;
}

/**
 * Проставить дням даты опубликованной недели.
 *
 * День с известным `dayOfWeek` получает `понедельник + dayOfWeek` — это расписание
 * программы, а не график профиля. Старт мог прийтись на середину недели: тогда
 * понедельник оказался бы раньше `startDate`, и календарь сгруппировал бы дни не
 * по порядку. Поэтому в таком случае сдвигаем ВСЮ неделю на +7 дней. Дни без
 * `dayOfWeek` идут от `startDate + index`. Даты строго локальные (см. local-date),
 * без `toISOString()`, чтобы не уехать на сутки.
 */
/**
 * Даты дней НЕ эмитим: календарь читает `day.date` первым, а плеер, виджет и
 * агенда считают «N-й тренировочный день от `startDate` по графику профиля»
 * (`pickPlanDayIndex`). Пока это два разных правила, `date` заставил бы их
 * расходиться — на дефолтной 4-дневной программе при 3-дневном профиле плеер
 * повторял бы уже сделанные дни. `dayOfWeek` остаётся метаданными недели.
 * Переход на единое правило («дата → индекс дня») — отдельная задача в
 * `training-day.engine` с миграцией всех потребителей.
 */
function assignDayDates(days: RuntimeDay[], _startDate: string): void {
  for (const day of days) delete day.date;
}

function firstRestSec(sets: UserSet[]): number {
  for (const set of sets) {
    const value = Number(set?.restSec);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return 0;
}

/* ───────────────────────── ББ/АРМ/COMBAT/HYBRID ───────────────────────── */

function userSetToTargetSet(set: UserSet, pushNote: NoteSink): RuntimeTargetSet {
  const rawWeight = Number(set.weight);
  const weight = Number.isFinite(rawWeight) ? Math.max(0, rawWeight) : 0;
  const parsedReps = parseReps(set.reps);
  if (parsedReps.note) pushNote(parsedReps.note);

  const target: RuntimeTargetSet = { weight, reps: parsedReps.reps, rir: clampRir(set.rir) };
  if (set.technique && set.technique !== 'none') target.technique = set.technique;
  if (typeof set.tempo === 'string' && set.tempo.trim()) target.tempo = set.tempo;
  const restSeconds = Number(set.restSec);
  if (Number.isFinite(restSeconds) && restSeconds > 0) target.restSeconds = restSeconds;

  pushNote(set.note);
  const holdSeconds = Number(set.holdSeconds);
  if (Number.isFinite(holdSeconds) && holdSeconds > 0) pushNote(`Холд ${holdSeconds}с`);
  // %1RM без кг: вес не выдумываем, но помечаем, откуда он взялся бы.
  const pct = Number(set.pctOf1RM);
  if (weight <= 0 && Number.isFinite(pct) && pct > 0) pushNote(`%1RM ${Math.round(pct * 100)}`);

  return target;
}

function runtimeExerciseFromBlock(block: UserBlock): RuntimeExercise {
  const name = String(block?.exerciseName ?? '').trim();

  const notes: string[] = [];
  const pushNote = makeNoteSink(notes);
  pushNote(block.note);
  // Тренерский комментарий/обоснование из BB-builder не должны теряться в плеере.
  pushNote(block.comment);
  pushNote(block.rationale);

  const sets = Array.isArray(block.sets) ? block.sets : [];
  const targetSets = sets.map((set) => {
    const target = userSetToTargetSet(set, pushNote);
    // Темп может жить только на блоке (`tempoSpec`) — переносим в подход.
    if (!target.tempo && typeof block.tempoSpec === 'string' && block.tempoSpec.trim()) {
      target.tempo = block.tempoSpec;
    }
    return target;
  });

  const exercise: RuntimeExercise = {
    name,
    muscle: String(block.muscle ?? ''),
    muscleGroup: humanGroup(block.muscle),
    notes: notes.join('; '),
    targetSets,
    restSec: firstRestSec(sets),
  };
  // Явный флаг плана сильнее угадывания по имени: «Мёртвый жук», «Лодочка», «Щипок
  // блинов», изометрии шеи не подходили под регулярку, и плеер отказывался писать
  // подход с весом 0. Явный `false` не форсим — оставляем прежнюю эвристику.
  if (block.isBodyweight === true) exercise.isBodyweight = true;
  else if (looksBodyweight(name, targetSets)) exercise.isBodyweight = true;
  const warmupSets = (Array.isArray(block.warmupSets) ? block.warmupSets : [])
    .map((set) => ({ load: Number(set?.load), reps: Number(set?.reps) }))
    .filter((set) => Number.isFinite(set.load) && set.load >= 0 && Number.isFinite(set.reps) && set.reps > 0);
  if (warmupSets.length > 0) exercise.warmupSets = warmupSets;
  return exercise;
}

/**
 * Суперсеты: неориентированный граф по `supersetWith`, каждая связная компонента —
 * одна группа. Игрок группирует по `supersetGroup`, слот (0/1) — лишь подпись A/B,
 * поэтому giant-сет из 3+ участников не теряет третьего: все получают общий номер.
 */
function assignSupersets(blocks: UserBlock[], slots: RuntimeExercise[]): void {
  const indexById = new Map<string, number>();
  blocks.forEach((block, index) => {
    if (block?.id && !indexById.has(block.id)) indexById.set(block.id, index);
  });

  const adjacency = new Map<number, number[]>();
  blocks.forEach((_block, index) => adjacency.set(index, []));
  blocks.forEach((block, index) => {
    const partner = block?.supersetWith;
    if (!partner || partner === block.id) return;
    const partnerIndex = indexById.get(partner);
    if (partnerIndex == null || partnerIndex === index) return;
    adjacency.get(index)?.push(partnerIndex);
    adjacency.get(partnerIndex)?.push(index);
  });

  const seen = new Set<number>();
  let group = 0;
  for (let start = 0; start < blocks.length; start += 1) {
    if (seen.has(start)) continue;
    const component: number[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length > 0) {
      const current = stack.pop()!;
      component.push(current);
      for (const next of adjacency.get(current) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    component.sort((a, b) => a - b);
    if (component.length < 2) continue;
    // Вся компонента — ОДНА группа: игрок группирует по `supersetGroup`, а слот
    // (0/1) в контракте — только подпись A/B. Резать giant-сет на пары нельзя:
    // третий и далее участники молча выпадали из связки, хотя пользователь их связал.
    group += 1;
    component.forEach((blockIndex, position) => {
      const exercise = slots[blockIndex];
      if (!exercise) return;
      exercise.supersetGroup = group;
      exercise.supersetSlot = position % 2 === 0 ? 0 : 1;
    });
  }
}

function runtimeExercisesFromBlocks(blocks: UserBlock[]): RuntimeExercise[] {
  // Пустые блоки-заготовки (resizeTrainingSessions/авто-черновик) не публикуем:
  // иначе в плеер уходило упражнение без имени. Осмысленный безымянный блок
  // (вес/%1RM/скорость/техника — legacy/ПЛ) сохраняем: данные не теряются.
  const safeBlocks = (Array.isArray(blocks) ? blocks : []).filter((block) => {
    if (String(block?.exerciseName ?? '').trim()) return true;
    return (Array.isArray(block?.sets) ? block.sets : []).some(
      (set) =>
        (typeof set?.weight === 'number' && set.weight > 0) ||
        set?.pctOf1RM != null ||
        set?.velocityMs != null ||
        !!set?.technique ||
        !!set?.techniques?.length,
    );
  });
  const exercises = safeBlocks.map((block) => runtimeExerciseFromBlock(block));
  assignSupersets(safeBlocks, exercises);
  return exercises;
}

function runtimeDaysFromUserWeek(week: UserWeek, weekNumber: number): RuntimeDay[] {
  return (week.sessions ?? []).map((session, index) => {
    const day: RuntimeDay = {
      label: dayLabel(weekNumber, session?.name, index),
      weekNumber,
      exercises: runtimeExercisesFromBlocks(session?.blocks ?? []),
    };
    const dow = validDayOfWeek(session?.dayOfWeek);
    if (dow != null) day.dayOfWeek = dow;
    const estimated = Number(session?.estimatedMin);
    if (Number.isFinite(estimated) && estimated >= 1 && estimated <= 480) day.durationMin = estimated;
    return day;
  });
}

/* ───────────────────────── ПЛ (custom) ───────────────────────── */

/** Вес из %1RM: округление до 2.5 кг; accessory и отсутствующий максимум дают 0. */
function plSetWeight(lift: PLExercise['lift'], pct: number, workMax: PLProgramBody['workMax'] | undefined): number {
  if (lift === 'accessory') return 0;
  const base = Number(workMax?.[lift]);
  if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(pct) || pct <= 0) return 0;
  return Math.round((base * pct) / 2.5) * 2.5;
}

function runtimeExerciseFromPl(
  dayExercise: PLExercise,
  workMax: PLProgramBody['workMax'] | undefined,
): RuntimeExercise {
  const name = String(dayExercise?.name ?? '').trim();

  const notes: string[] = [];
  const pushNote = makeNoteSink(notes);
  pushNote(dayExercise.note);

  const targetSets: RuntimeTargetSet[] = [];
  for (const set of dayExercise.sets ?? []) {
    const pct = Number(set.pct);
    const weight = plSetWeight(dayExercise.lift, pct, workMax);
    const count = Math.max(1, Math.trunc(Number(set.sets)) || 1);
    const parsedReps = parseReps(set.reps);
    if (parsedReps.note) pushNote(parsedReps.note);
    for (let i = 0; i < count; i += 1) {
      targetSets.push({ weight, reps: parsedReps.reps, rir: clampRir(set.rir) });
    }
    if (weight <= 0 && Number.isFinite(pct) && pct > 0) pushNote(`%1RM ${Math.round(pct * 100)}`);
  }

  const muscle = String(dayExercise.muscle || dayExercise.lift || '');
  const exercise: RuntimeExercise = {
    name,
    muscle,
    muscleGroup: humanGroup(muscle),
    notes: notes.join('; '),
    targetSets,
    restSec: 0,
  };
  if (looksBodyweight(name, targetSets)) exercise.isBodyweight = true;
  return exercise;
}

function runtimeDaysFromPlWeek(
  week: PLWeek,
  weekNumber: number,
  workMax: PLProgramBody['workMax'] | undefined,
): RuntimeDay[] {
  return (week.days ?? []).map((day, index) => {
    const runtimeDay: RuntimeDay = {
      label: dayLabel(weekNumber, day?.name, index),
      weekNumber,
      exercises: (day?.exercises ?? []).map((exercise) => runtimeExerciseFromPl(exercise, workMax)),
    };
    const dow = validDayOfWeek(day?.dayOfWeek);
    if (dow != null) runtimeDay.dayOfWeek = dow;
    return runtimeDay;
  });
}

/* ───────────────────────── ПЛ (LMS-цикл) ───────────────────────── */

function runtimeDaysFromLmsCycle(program: UserProgram, weekNumber: number): RuntimeDay[] {
  const pl = program.pl;
  if (!pl?.sourceCycleId) return [];

  const dayOfWeekBySession: Record<number, number> = {};
  for (const entry of pl.schedule ?? []) {
    if (Number.isInteger(entry?.sessionIdx) && Number.isInteger(entry?.dayOfWeek)) {
      dayOfWeekBySession[entry.sessionIdx] = entry.dayOfWeek;
    }
  }

  const scheduled = lmsCycleToSchedule(pl.sourceCycleId, pl.workMax ?? {}, dayOfWeekBySession, weekNumber);
  return scheduled.map((day, index) => {
    // `lmsCycleToSchedule` считает dow как `map[idx] ?? idx` — повторяем ту же логику,
    // иначе дата дня разойдётся с подписью/расписанием цикла.
    const dow = validDayOfWeek(dayOfWeekBySession[index] ?? index);
    const runtimeDay: RuntimeDay = {
      label: dayLabel(weekNumber, day.label, index),
      weekNumber,
      exercises: (day.exercises ?? []).map((entry) => {
        const name = String(entry.name ?? '').trim();

        const notes: string[] = [];
        const pushNote = makeNoteSink(notes);
        const targetSets: RuntimeTargetSet[] = [];
        for (const set of entry.sets ?? []) {
          const count = Math.max(1, Math.trunc(Number(set.sets)) || 1);
          const weightNumber = Number(set.weight);
          const weight = Number.isFinite(weightNumber) ? Math.max(0, weightNumber) : 0;
          const reps = Math.max(0, Math.round(Number(set.reps) || 0));
          const rir = clampRir(set.rir);
          for (let i = 0; i < count; i += 1) targetSets.push({ weight, reps, rir });
          const pct = Number(set.pct);
          if (weight <= 0 && Number.isFinite(pct) && pct > 0) pushNote(`%1RM ${Math.round(pct * 100)}`);
        }

        const muscle = String(entry.muscleGroup ?? '');
        const exercise: RuntimeExercise = {
          name,
          muscle,
          muscleGroup: humanGroup(muscle),
          notes: notes.join('; '),
          targetSets,
          restSec: 0,
        };
        if (looksBodyweight(name, targetSets)) exercise.isBodyweight = true;
        return exercise;
      }),
    };
    if (dow != null) runtimeDay.dayOfWeek = dow;
    return runtimeDay;
  });
}

/* ───────────────────────── Источник недель ───────────────────────── */

function userWeeksOf(program: UserProgram): UserWeek[] {
  const direction = program.meta?.direction;
  if (direction === 'arm') return program.arm?.weeks ?? [];
  if (direction === 'combat') return program.combat?.weeks ?? [];
  if (direction === 'hybrid') return program.hybrid?.bbWeeks ?? [];
  if (direction === 'pl') return [];
  return program.bb?.weeks ?? [];
}

function lmsWeeksCount(cycleId: string): number {
  const cycle = getCycleById(cycleId);
  if (!cycle) return 0;
  const declared = Math.trunc(Number(cycle.meta?.weeks));
  const available = expandCycleWeeks(cycle).length;
  // Доверяем meta.weeks только если контент реально покрывает объявленную длину:
  // `lmsCycleToSchedule` клампит индекс к последней определённой неделе, и подпись
  // «Нед 12» могла бы показывать содержимое недели 4.
  const weeks = Number.isFinite(declared) && declared > 0 ? declared : available;
  return Math.max(0, Math.min(52, available > 0 ? Math.min(weeks, available) : weeks));
}

function trackOf(direction: ProgramDirection | undefined): RuntimePayload['track'] {
  if (direction === 'arm') return 'arm';
  if (direction === 'combat') return 'combat';
  if (direction === 'pl') return 'pl';
  // hybrid публикует ББ-недели, поэтому едет как ББ-план.
  return 'bb';
}

function resolveStartDate(opts: { startDate?: string; today?: string }): string {
  for (const candidate of [opts.startDate, opts.today]) {
    if (typeof candidate === 'string' && isIsoDate(candidate)) return candidate;
  }
  return localIsoDate();
}

/* ───────────────────────── Публичное API ───────────────────────── */

/** Сколько недель доступно для публикации (0 — публиковать нечего). */
export function availableWeeks(program: UserProgram): number {
  const direction = program.meta?.direction;
  if (direction === 'pl') {
    const pl = program.pl;
    if (!pl) return 0;
    if (pl.sourceCycleId) return lmsWeeksCount(pl.sourceCycleId);
    return pl.customWeeks?.length ?? 0;
  }
  return userWeeksOf(program).length;
}

/**
 * Собрать payload выбранной недели.
 * `opts.today` — для детерминированных тестов (по умолчанию `localIsoDate()`).
 */
export function buildManualRuntimePayload(
  program: UserProgram,
  opts: { week?: number; startDate?: string; today?: string } = {},
): RuntimeBuild {
  // 1. Гейт валидации: блокирующую ошибку не публикуем, отдаём текст как есть.
  const blocking = getProgramBlockingIssue(program);
  if (blocking) return { ok: false, reason: blocking.message };

  // 2. Недели и направление.
  const weeks = availableWeeks(program);
  if (weeks <= 0) return { ok: false, reason: NO_WEEKS_REASON };

  const requested = Number.isFinite(Number(opts.week))
    ? Math.trunc(Number(opts.week))
    : Math.trunc(Number(program.pl?.activeWeek)) || 1;
  const week = Math.max(1, Math.min(weeks, requested || 1));

  const direction = program.meta?.direction;
  let days: RuntimeDay[] = [];
  if (direction === 'pl') {
    const pl = program.pl;
    if (!pl) return { ok: false, reason: NO_WEEKS_REASON };
    if (pl.sourceCycleId) {
      // Неделя цикла — ровно выбранная, а не `activeWeek`: иначе кнопка «неделя N» врёт.
      days = runtimeDaysFromLmsCycle(program, week);
    } else {
      const customWeek = pl.customWeeks?.[week - 1];
      days = customWeek ? runtimeDaysFromPlWeek(customWeek, week, pl.workMax) : [];
    }
  } else {
    const bodyWeek = userWeeksOf(program)[week - 1];
    days = bodyWeek ? runtimeDaysFromUserWeek(bodyWeek, week) : [];
  }
  if (days.length === 0) return { ok: false, reason: EMPTY_WEEK_REASON };
  // Неделя без единого подхода (пустой стартер) не должна затирать рабочий план
  // в he_pl_runtime: календарь и плеер получат «пустую тренировку», а прежний
  // план не восстановить (undo для runtime нет).
  const hasWork = days.some((day) => day.exercises.some((exercise) => exercise.targetSets.length > 0));
  if (!hasWork) return { ok: false, reason: NO_SETS_REASON };

  const requestedStart = resolveStartDate(opts);
  // Пока даты не эмитятся (см. assignDayDates): якорь — выбранная пользователем дата,
  // единый для календаря, плеера и виджета.
  assignDayDates(days, requestedStart);
  const startDate = requestedStart;

  return {
    ok: true,
    week,
    weeks,
    payload: {
      days,
      focus: program.meta?.title ?? '',
      week,
      track: trackOf(direction),
      startDate,
    },
  };
}
