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
 *  - `holdSeconds` уходит текстом `Холд Nс` и структурным `holdSec` (1..600);
 *  - `pctOf1RM` уходит целым `pct` (% от 1RM) при значении > 0;
 *  - `velocityMs` уходит `targetVelocity` (0..5 м/с, 2 знака) — целевая скорость, не факт;
 *  - `UserBlock.technique` — свободный текст техники (G6), `note` остаётся заметкой;
 *  - `UserBlock.pauseSeconds` / `stretchPhase` (PROF modifyROM) пробрасываются в `RuntimeExercise`
 *    как опциональные структурные поля (пауза в растянутой фазе) — без выдумывания значений.
 */
import type { ProgramDirection } from './user-program.types';
import type {
  HybridProgramBody,
  PLExercise,
  PLProgramBody,
  PLWeek,
  UserBlock,
  UserProgram,
  UserSet,
  UserWeek,
} from './user-program.types';
import { getProgramBlockingIssue, getReferencedCycle, isCatalogBodyweightExerciseName } from './program-store';
import { isBodyweightExercise } from '../movement-pattern';
import { expandCycleWeeks, lmsCycleToSchedule, lmsDefaultDayOfWeek } from '../lms/lms-to-pl';
import { getCycleById } from '../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import { hybridPlDowBySession, hybridPlEmbeddedInBbWeeks } from '../manual-constructor/hybrid-export.shared';
import { isIsoDate, localIsoDate } from '../../core/local-date';

/* ───────────────────────── Контракт payload'а ───────────────────────── */

export interface RuntimeTargetSet {
  weight: number;
  reps: number;
  rir: number;
  technique?: string;
  /** Эффективный список техник сета (union `techniques` и `technique`, без дублей). */
  techniques?: string[];
  /** Тип подхода (AMRAP/EMOM/кластер/дроп-сет) — не теряем при публикации. */
  setKind?: UserSet['setKind'];
  tempo?: string;
  restSeconds?: number;
  /** Изометрия: секунды удержания (1..600) из `UserSet.holdSeconds` (G9). */
  holdSec?: number;
  /** Целевая скорость штанги (VBT), м/с: 0 < v ≤ 5, 2 знака (G15). */
  targetVelocity?: number;
  /** Интенсивность в % от 1RM (целое 1..150) из `UserSet.pctOf1RM` при pct > 0 (G2). */
  pct?: number;
  /** AMRAP-цель: reps — нижняя граница/0, фактическое число повторений вводит пользователь. */
  amrap?: boolean;
}

export interface RuntimeExercise {
  name: string;
  muscle: string;
  muscleGroup: string;
  notes: string;
  /** Техника упражнения свободным текстом (`UserBlock.technique`, G6) — отдельно от заметки. */
  technique?: string;
  /** ROM (PROF modifyROM): пауза в растянутой фазе, сек (`UserBlock.pauseSeconds`). */
  pauseSeconds?: number;
  /** ROM (PROF modifyROM): растянутая фаза с паузой (`UserBlock.stretchPhase`). */
  stretchPhase?: boolean;
  targetSets: RuntimeTargetSet[];
  /** Явный отдых упражнения из `UserSet.restSec` (0 — «без отдыха»); не задан — плеер берёт 90. */
  restSec?: number;
  isBodyweight?: boolean;
  /** Разминка плана (из `UserBlock.warmupSets`) — не рабочие подходы, плеер их не логирует. */
  warmupSets?: { load: number; reps: number }[];
  /** Разминочный активатор (`UserBlock.warmupActivator`) — не рабочий подход/объём. */
  warmupActivator?: boolean;
  /** Опциональные подходы «при наличии сил» (`UserBlock.optional`). */
  optional?: boolean;
  /** Унилатеральная работа слабой стороны первой. */
  side?: 'left' | 'right';
  unilateral?: boolean;
  /** D-1: правило прогрессии из плана. */
  progressionRule?: string;
  supersetGroup?: number;
  supersetSlot?: 0 | 1;
}

/** G14: формат боя недели (строка канона раундов/EMOM) — подпись дня в плеере. */
export interface RuntimeDayFightSim {
  line: string;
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
  /** Разминка сессии (G5) из `UserSession.warmup` — готовая строка, не подходы. */
  warmup?: string;
  /** Заметка к тренировке (`UserSession.note`). */
  note?: string;
  /** G14: строка формата боя из `combatMeta.fightSimByWeek` (кондиция недели). */
  fightSim?: RuntimeDayFightSim;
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

/** Свой вес: все подходы без отягощения и название — тело-упражнение. */
function looksBodyweight(name: string, sets: RuntimeTargetSet[]): boolean {
  if (sets.length === 0) return false;
  if (!sets.every((set) => set.weight === 0)) return false;
  return isBodyweightExercise({ name });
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

/** Явный отдых сета: конечное неотрицательное число (в т.ч. 0 — «без отдыха»). */
function validRestSec(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * Первый явно заданный отдых подходов упражнения.
 * `undefined` — отдых не задан (плеер применит свой дефолт 90 с); явный 0 сохраняется.
 */
function firstRestSec(sets: UserSet[]): number | undefined {
  for (const set of sets) {
    const value = validRestSec(set?.restSec);
    if (value !== undefined) return value;
  }
  return undefined;
}

/**
 * Эффективный список интенсив-техник сета: `techniques[]` (редактор) + `technique`
 * (singular/legacy), без пустых значений, 'none' и дублей. Первая — `target.technique`.
 */
function techniquesOfSet(set: UserSet): string[] {
  const out: string[] = [];
  const push = (value: unknown): void => {
    if (typeof value !== 'string') return;
    const tech = value.trim();
    if (!tech || tech === 'none' || out.includes(tech)) return;
    out.push(tech);
  };
  if (Array.isArray(set?.techniques)) {
    for (const tech of set.techniques) push(tech);
  }
  push(set?.technique);
  return out;
}

/* ───────────────────────── Нормализация полей подхода (G9/G15/G2) ───────────────────────── */

/** Холд 1..600 с: 0/мусор — «холда нет», а не выдуманные секунды. */
export const RUNTIME_HOLD_SEC_MIN = 1;
export const RUNTIME_HOLD_SEC_MAX = 600;
/** Верхняя граница целевой скорости VBT: выше — опечатка/не тот снаряд. */
export const RUNTIME_TARGET_VELOCITY_MAX = 5;

function holdSecOf(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n < RUNTIME_HOLD_SEC_MIN) return undefined;
  return Math.round(Math.min(RUNTIME_HOLD_SEC_MAX, n));
}

function targetVelocityOf(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > RUNTIME_TARGET_VELOCITY_MAX) return undefined;
  return Math.round(n * 100) / 100;
}

/** Доля 1RM (0.75) → целые проценты (75). 0/мусор — цели нет. */
function pctPercentOf(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const pct = Math.round(n * 100);
  return pct >= 1 && pct <= 150 ? pct : undefined;
}

/* ───────────────────────── ББ/АРМ/COMBAT/HYBRID ───────────────────────── */

function userSetToTargetSet(set: UserSet, pushNote: NoteSink): RuntimeTargetSet {
  const rawWeight = Number(set.weight);
  const weight = Number.isFinite(rawWeight) ? Math.max(0, rawWeight) : 0;
  const parsedReps = parseReps(set.reps);
  if (parsedReps.note) pushNote(parsedReps.note);

  const target: RuntimeTargetSet = { weight, reps: parsedReps.reps, rir: clampRir(set.rir) };
  const techniques = techniquesOfSet(set);
  if (techniques.length > 0) {
    target.technique = techniques[0];
    target.techniques = techniques;
  }
  if (typeof set.setKind === 'string' && set.setKind) target.setKind = set.setKind;
  const amrap = set.setKind === 'amrap' || (typeof set.reps === 'string' && /amrap|max/i.test(set.reps));
  if (amrap) {
    target.amrap = true;
    if (!target.setKind) target.setKind = 'amrap';
  }
  if (typeof set.tempo === 'string' && set.tempo.trim()) target.tempo = set.tempo;
  const restSeconds = validRestSec(set.restSec);
  if (restSeconds !== undefined) target.restSeconds = restSeconds;

  pushNote(set.note);
  const holdSeconds = Number(set.holdSeconds);
  const holdSec = holdSecOf(holdSeconds);
  if (holdSec != null) {
    target.holdSec = holdSec;
    // Совместимость: прежние потребители читают холд из текста заметки (значение плана как есть).
    pushNote(`Холд ${holdSeconds}с`);
  }
  const targetVelocity = targetVelocityOf(set.velocityMs);
  if (targetVelocity != null) target.targetVelocity = targetVelocity;
  const pct = pctPercentOf(set.pctOf1RM);
  if (pct != null) target.pct = pct;
  // %1RM без кг: вес не выдумываем, но помечаем, откуда он взялся бы.
  if (weight <= 0 && pct != null) pushNote(`%1RM ${pct}`);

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

  const sets = (Array.isArray(block.sets) ? block.sets : []).filter(
    (set): set is UserSet => !!set && typeof set === 'object' && !Array.isArray(set),
  );
  const targetSets = sets.map((set) => {
    const target = userSetToTargetSet(set, pushNote);
    // Темп может жить только на блоке (`tempoSpec`) — переносим в подход.
    if (!target.tempo && typeof block.tempoSpec === 'string' && block.tempoSpec.trim()) {
      target.tempo = block.tempoSpec;
    }
    return target;
  });

  const restSec = firstRestSec(sets);
  const exercise: RuntimeExercise = {
    name,
    muscle: String(block.muscle ?? ''),
    muscleGroup: humanGroup(block.muscle),
    notes: notes.join('; '),
    targetSets,
    ...(restSec !== undefined ? { restSec } : {}),
  };
  // G6: техника — отдельное поле, а не часть заметки: плеер показывает её своей строкой.
  const technique = typeof block.technique === 'string' ? block.technique.trim() : '';
  if (technique) exercise.technique = technique;
  // ROM (PROF modifyROM): структурные флаги паузы в растянутой фазе — пробрасываем как есть,
  // только валидные значения (не выдумываем паузу/растяжение при отсутствии полей).
  if (typeof block.pauseSeconds === 'number' && Number.isFinite(block.pauseSeconds) && block.pauseSeconds > 0) {
    exercise.pauseSeconds = block.pauseSeconds;
  }
  if (block.stretchPhase === true) exercise.stretchPhase = true;
  // Явный флаг плана сильнее угадывания по имени: «Мёртвый жук», «Лодочка», «Щипок
  // блинов», изометрии шеи не подходили под регулярку, и плеер отказывался писать
  // подход с весом 0. Явный `false` не форсим — оставляем прежнюю эвристику.
  const catalogBodyweight = isCatalogBodyweightExerciseName(name);
  if (block.isBodyweight === true || catalogBodyweight) exercise.isBodyweight = true;
  else if (looksBodyweight(name, targetSets)) exercise.isBodyweight = true;
  const warmupSets = (Array.isArray(block.warmupSets) ? block.warmupSets : [])
    .map((set) => ({ load: Number(set?.load), reps: Number(set?.reps) }))
    .filter((set) => Number.isFinite(set.load) && set.load >= 0 && Number.isFinite(set.reps) && set.reps > 0);
  if (warmupSets.length > 0) exercise.warmupSets = warmupSets;
  // Разминочный активатор не должен логироваться/считаться рабочим подходом.
  if (block.warmupActivator === true) exercise.warmupActivator = true;
  if (block.optional === true) exercise.optional = true;
  if (block.side === 'left' || block.side === 'right') exercise.side = block.side;
  if (block.unilateral === true) exercise.unilateral = true;
  if (typeof block.progressionRule === 'string' && block.progressionRule.trim()) {
    exercise.progressionRule = block.progressionRule;
  }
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

function setHasWork(set: UserSet | undefined): boolean {
  if (!set || typeof set !== 'object') return false;
  if (typeof set.weight === 'number' && set.weight > 0) return true;
  if (set.pctOf1RM != null || set.velocityMs != null || set.holdSeconds != null) return true;
  if (techniquesOfSet(set).length > 0) return true;
  return typeof set.setKind === 'string' && set.setKind !== 'normal';
}

function runtimeExercisesFromBlocks(blocks: UserBlock[]): RuntimeExercise[] {
  // Пустые блоки-заготовки (resizeTrainingSessions/авто-черновик) не публикуем:
  // иначе в плеер уходило упражнение без имени. Осмысленный безымянный блок
  // (вес/%1RM/скорость/техника/setKind — legacy/ПЛ) сохраняем: данные не теряются.
  const safeBlocks = (Array.isArray(blocks) ? blocks : []).filter((block) => {
    if (String(block?.exerciseName ?? '').trim()) return true;
    return (Array.isArray(block?.sets) ? block.sets : []).some((set) => setHasWork(set));
  });
  const exercises = safeBlocks.map((block) => runtimeExerciseFromBlock(block));
  assignSupersets(safeBlocks, exercises);
  return exercises;
}

function runtimeDaysFromUserWeek(
  week: UserWeek,
  weekNumber: number,
  opts: { fightSimLine?: string; fightSimDays?: number[] } = {},
): RuntimeDay[] {
  return (week.sessions ?? []).map((session, index) => {
    const day: RuntimeDay = {
      label: dayLabel(weekNumber, session?.name, index),
      weekNumber,
      exercises: runtimeExercisesFromBlocks(session?.blocks ?? []),
    };
    const dow = validDayOfWeek(session?.dayOfWeek);
    if (dow != null) day.dayOfWeek = dow;
    // G5: разминка сессии — готовая строка плана (не подходы), плеер показывает её до старта.
    const warmup = typeof session?.warmup === 'string' ? session.warmup.trim() : '';
    if (warmup) day.warmup = warmup;
    const note = typeof session?.note === 'string' ? session.note.trim() : '';
    if (note) day.note = note;
    // G14: формат боя недели из combatMeta (переживает перепубликацию программы).
    const fightSimLine = typeof opts.fightSimLine === 'string' ? opts.fightSimLine.trim() : '';
    const fightDays = Array.isArray(opts.fightSimDays) ? opts.fightSimDays : [];
    // G14: если известны дни кондиции — формат боя показываем только в эти дни,
    // а не на каждом силовом дне недели.
    const fightDayOk = fightDays.length === 0 || (dow != null && fightDays.includes(dow));
    if (fightSimLine && fightDayOk) day.fightSim = { line: fightSimLine };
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

function runtimeDaysFromCycleSchedule(
  cycleId: string,
  workMax: { squat?: number; bench?: number; dead?: number },
  dayOfWeekBySession: Record<number, number>,
  weekNumber: number,
  cycleWeek: number,
): RuntimeDay[] {
  const scheduled = lmsCycleToSchedule(cycleId, workMax, dayOfWeekBySession, cycleWeek);
  return scheduled.map((day, index) => {
    // `lmsCycleToSchedule` для сессий без своего дня берёт канон тренировочных дней
    // (Пн·Ср·Пт…), а не индекс подряд — повторяем ту же логику, чтобы дата дня
    // не разошлась с подписью/расписанием цикла.
    const dow = validDayOfWeek(dayOfWeekBySession[index]) ?? lmsDefaultDayOfWeek(index);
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
        };
        if (looksBodyweight(name, targetSets)) exercise.isBodyweight = true;
        return exercise;
      }),
    };
    if (dow != null) runtimeDay.dayOfWeek = dow;
    return runtimeDay;
  });
}

function runtimeDaysFromLmsCycle(program: UserProgram, weekNumber: number): RuntimeDay[] {
  const pl = program.pl;
  if (!pl?.sourceCycleId || !getReferencedCycle(program)) return [];

  const dayOfWeekBySession: Record<number, number> = {};
  for (const entry of pl.schedule ?? []) {
    if (Number.isInteger(entry?.sessionIdx) && Number.isInteger(entry?.dayOfWeek)) {
      dayOfWeekBySession[entry.sessionIdx] = entry.dayOfWeek;
    }
  }

  return runtimeDaysFromCycleSchedule(pl.sourceCycleId, pl.workMax ?? {}, dayOfWeekBySession, weekNumber, weekNumber);
}

/**
 * Hybrid форма (2): дни ПЛ-части из LMS-цикла `plRef.sourceCycleId`
 * (недели сверх раскладки повторяют цикл по кругу, как ICS/CSV/PDF/HTML).
 */
function runtimeDaysFromHybridCycle(
  program: UserProgram,
  hybrid: HybridProgramBody,
  cycle: SRCycleTemplate,
  weekNumber: number,
): RuntimeDay[] {
  const cycleId = hybrid.plRef?.sourceCycleId;
  if (!cycleId) return [];
  const cycleWeeks = Math.max(1, expandCycleWeeks(cycle).length || cycle.meta.weeks || 1);
  const cycleWeek = ((weekNumber - 1) % cycleWeeks) + 1;
  const wm = hybrid.workMax;
  const dowBySession = hybridPlDowBySession(
    hybrid,
    cycle.meta.sessionsPerWeek ?? program.meta.daysPerWeek ?? 3,
    weekNumber,
  );
  // hybrid.workMax называет становую «deadlift», lmsCycleToSchedule ждёт «dead».
  return runtimeDaysFromCycleSchedule(
    cycleId,
    { squat: wm?.squat, bench: wm?.bench, dead: wm?.deadlift },
    dowBySession,
    weekNumber,
    cycleWeek,
  );
}

/**
 * Hybrid форма (2): ББ-дни недели + ПЛ-дни цикла. Порядок — по `dayOfWeek`
 * (без валидного дня недели — в конец); при равенстве ББ раньше ПЛ (стабильно).
 */
function mergeHybridWeekDays(bbDays: RuntimeDay[], plDays: RuntimeDay[]): RuntimeDay[] {
  return [...bbDays, ...plDays]
    .map((day, index) => ({ day, index }))
    .sort((a, b) => {
      const da = validDayOfWeek(a.day.dayOfWeek) ?? 7;
      const db = validDayOfWeek(b.day.dayOfWeek) ?? 7;
      return da === db ? a.index - b.index : da - db;
    })
    .map((entry) => entry.day);
}

/* ───────────────────────── Источник недель ───────────────────────── */

function userWeeksOf(program: UserProgram): UserWeek[] {
  const direction = program.meta?.direction;
  if (direction === 'arm') return Array.isArray(program.arm?.weeks) ? program.arm.weeks : [];
  if (direction === 'combat') return Array.isArray(program.combat?.weeks) ? program.combat.weeks : [];
  if (direction === 'hybrid') return Array.isArray(program.hybrid?.bbWeeks) ? program.hybrid.bbWeeks : [];
  if (direction === 'pl') return [];
  return Array.isArray(program.bb?.weeks) ? program.bb.weeks : [];
}

/** Неделя по номеру `week`, с фолбэком на позицию `weeks[week - 1]` (legacy без поля). */
function pickWeek<T extends { week?: number }>(weeks: T[], week: number): T | undefined {
  const found = weeks.find((item) => Number(item?.week) === week);
  return found ?? weeks[week - 1];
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

/**
 * Hybrid форма (2): явный `weeksOverride` главнее, fallback — available-канон
 * LMS-цикла (meta.weeks в пределах раскладки), как в program-counts/экспорте.
 */
function hybridCycleWeeksCount(hybrid: HybridProgramBody, program: UserProgram, cycle: SRCycleTemplate): number {
  const available = expandCycleWeeks(cycle).length;
  const declared = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
  const fallback = available > 0 ? Math.min(declared, available) : declared;
  const override = hybrid.weeksOverride;
  return typeof override === 'number' && Number.isFinite(override) && override > 0
    ? Math.max(1, Math.min(52, Math.round(override)))
    : Math.max(1, Math.min(52, fallback));
}

/**
 * Hybrid форма (2): `bbWeeks` несут только ББ-дни, ПЛ-часть живёт в LMS-цикле
 * `plRef.sourceCycleId`. Форма 1 (embedded) и программы без цикла — undefined.
 */
function hybridForm2Cycle(program: UserProgram): SRCycleTemplate | undefined {
  const hybrid = program.hybrid;
  if (!hybrid) return undefined;
  if (hybridPlEmbeddedInBbWeeks(hybrid)) return undefined;
  const cycleId = hybrid.plRef?.sourceCycleId;
  if (!cycleId) return undefined;
  return getCycleById(cycleId);
}

/**
 * Hybrid форма (2) с пустыми bbWeeks: публикуется из цикла только при выбранных
 * ПЛ-сессиях (`sessionIndices`), иначе пустой стартер `createBlank('hybrid')`
 * отдал бы «программу» из цикла-заглушки.
 */
function hybridEmptyBbCycle(program: UserProgram): SRCycleTemplate | undefined {
  const hybrid = program.hybrid;
  if (!hybrid) return undefined;
  const bbWeeks = Array.isArray(hybrid.bbWeeks) ? hybrid.bbWeeks : [];
  if (bbWeeks.length > 0) return undefined;
  if ((hybrid.plRef?.sessionIndices?.length ?? 0) <= 0) return undefined;
  return hybridForm2Cycle(program);
}

function trackOf(direction: ProgramDirection | undefined): RuntimePayload['track'] {
  if (direction === 'arm') return 'arm';
  if (direction === 'combat') return 'combat';
  if (direction === 'pl') return 'pl';
  // hybrid публикует ББ-недели, поэтому едет как ББ-план.
  return 'bb';
}

/**
 * G14: строка формата боя недели из `combatMeta.fightSimByWeek`.
 * Блок кондиции живёт в плане недели, а программа хранит уже готовую строку — поэтому
 * перепубликация (программа → runtime) не теряет «Раунды/EMOM».
 */
function fightSimLineForWeek(program: UserProgram, week: number): string | undefined {
  const byWeek = program.combat?.combatMeta?.fightSimByWeek;
  if (!byWeek || typeof byWeek !== 'object') return undefined;
  const line = (byWeek as Record<number, unknown>)[week];
  return typeof line === 'string' && line.trim() ? line.trim() : undefined;
}

function fightSimDaysForWeek(program: UserProgram, week: number): number[] | undefined {
  const byWeek = program.combat?.combatMeta?.fightSimDaysByWeek;
  if (!byWeek || typeof byWeek !== 'object') return undefined;
  const days = (byWeek as Record<number, unknown>)[week];
  return Array.isArray(days) ? days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : undefined;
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
    if (pl.sourceCycleId && getReferencedCycle(program)) return lmsWeeksCount(pl.sourceCycleId);
    return pl.customWeeks?.length ?? 0;
  }
  if (direction === 'hybrid') {
    const hybrid = program.hybrid;
    const bbWeeks = Array.isArray(hybrid?.bbWeeks) ? hybrid.bbWeeks : [];
    if (bbWeeks.length > 0) {
      // Форма (2) с непустыми bbWeeks: недель = max(ББ-недели, недели цикла),
      // как считают program-counts и экспорт (ПЛ-дни не теряются).
      const cycle = hybridForm2Cycle(program);
      if (hybrid && cycle) return Math.max(bbWeeks.length, hybridCycleWeeksCount(hybrid, program, cycle));
      return bbWeeks.length;
    }
    // Форма (2) с пустыми bbWeeks: недель столько же, сколько считает
    // program-counts/экспорт, иначе «К выполнению» отказывал NO_WEEKS_REASON.
    const cycle = hybridEmptyBbCycle(program);
    if (hybrid && cycle) return hybridCycleWeeksCount(hybrid, program, cycle);
    return 0;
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
    if (pl.sourceCycleId && getReferencedCycle(program)) {
      // Неделя цикла — ровно выбранная, а не `activeWeek`: иначе кнопка «неделя N» врёт.
      days = runtimeDaysFromLmsCycle(program, week);
    } else {
      const customWeek = pickWeek(Array.isArray(pl.customWeeks) ? pl.customWeeks : [], week);
      days = customWeek ? runtimeDaysFromPlWeek(customWeek, week, pl.workMax) : [];
    }
  } else {
    const hybrid = direction === 'hybrid' ? program.hybrid : undefined;
    const form2Cycle = hybrid ? hybridForm2Cycle(program) : undefined;
    if (hybrid && form2Cycle) {
      // Форма (2): ББ-дни недели + ПЛ-дни цикла (недели сверх раскладки цикла
      // повторяют его по кругу — это делает runtimeDaysFromHybridCycle).
      const bodyWeek = pickWeek(userWeeksOf(program), week);
      const bbDays = bodyWeek ? runtimeDaysFromUserWeek(bodyWeek, week) : [];
      const plDays = runtimeDaysFromHybridCycle(program, hybrid, form2Cycle, week);
      days = mergeHybridWeekDays(bbDays, plDays);
    } else {
      const bodyWeek = pickWeek(userWeeksOf(program), week);
      // Формат боя — метаданные боевого направления: в ББ/АРМ/ПЛ поля нет.
      const fightSimLine = direction === 'combat' ? fightSimLineForWeek(program, week) : undefined;
      const fightSimDays = direction === 'combat' ? fightSimDaysForWeek(program, week) : undefined;
      days = bodyWeek ? runtimeDaysFromUserWeek(bodyWeek, week, { fightSimLine, fightSimDays }) : [];
    }
  }
  if (days.length === 0) return { ok: false, reason: EMPTY_WEEK_REASON };
  // Неделя без единого рабочего подхода (пустой стартер/один разминочный активатор)
  // не должна затирать рабочий план в he_pl_runtime: календарь и плеер получат
  // «пустую тренировку», а прежний план не восстановить (undo для runtime нет).
  const hasWork = days.some((day) =>
    day.exercises.some((exercise) => !exercise.warmupActivator && exercise.targetSets.length > 0),
  );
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
