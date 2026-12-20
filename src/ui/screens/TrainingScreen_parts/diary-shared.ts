/**
 * diary-shared.ts — общие хелперы форм записи дневника тренировок.
 * Единый источник для поиска прошлых данных упражнения и PR
 * (устраняет дублирование между QuickEntry и DiaryRecordingForm).
 */
import { epley1RM } from '../../../engines/e1rm';
import { exerciseMatchScore, getAliasesForExercise } from '../../../engines/exercise-aliases';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { LEVEL_VOLUMES } from '../../../engines/training.engine';
import { measuredSetRir } from '../../../core/rir-honesty';
import { GRP_RU } from './diary-tokens';
import type { StrengthLogEntry, WorkoutLog } from '../../../core/types';

export interface PrevWorkoutData {
  weight: number;
  reps: number;
  /** RIR выбранного подхода последней сессии; `null` — оценку не вводили (не выдумываем 2/0). */
  rir: number | null;
  date?: string;
}

/** Подход последней сессии упражнения (пономерно) — для колонки «прошлый раз». */
export interface PrevSessionSet {
  weight: number;
  reps: number;
  rir: number | null;
  date?: string;
}

interface PrevSessionLookup {
  date: string;
  index: number;
  sets: PrevSessionSet[];
}

/**
 * Подходы ПОСЛЕДНЕЙ сессии с упражнением (самая свежая по дате, при равной
 * дате — поздняя в массиве). Раньше «прошлый раз» брался как лучший e1RM за всю
 * историю — подсказка обманывала ожидания. Возвращает подходы выбранной сессии
 * пономерно, с честным RIR (`null`, если оценку не вводили).
 */
function lastSessionSets(historyWorkouts: WorkoutLog[], exerciseName: string): PrevSessionSet[] {
  const list = Array.isArray(historyWorkouts) ? historyWorkouts : [];
  const query = String(exerciseName ?? '').trim();
  if (!query) return [];

  let chosen: PrevSessionLookup | null = null;
  for (let index = 0; index < list.length; index++) {
    const wl = list[index] as WorkoutLog | null | undefined;
    if (!wl || typeof wl !== 'object') continue;
    // legacy-записи могут не иметь exercises или иметь не-массив (например, {}) — не роняем форму
    const wlExercises = Array.isArray(wl.exercises) ? wl.exercises : [];
    const rawDate = typeof wl.date === 'string' ? wl.date : '';
    let bestScore = 0;
    let bestSets: PrevSessionSet[] = [];

    for (const ex of wlExercises) {
      if (!ex || typeof ex !== 'object') continue;
      const exName = typeof ex.exerciseName === 'string' ? ex.exerciseName : '';
      if (!exName.trim()) continue;
      const score = exerciseMatchScore(exName, query);
      if (score < 0.5) continue;
      const rawSets = Array.isArray((ex as { sets?: unknown }).sets) ? (ex as { sets: unknown[] }).sets : [];
      const sets: PrevSessionSet[] = [];
      for (const rawSet of rawSets) {
        if (!rawSet || typeof rawSet !== 'object') continue;
        const s = rawSet as { weight?: unknown; reps?: unknown };
        const weight = Number(s.weight);
        const reps = Number(s.reps);
        if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight < 0 || reps <= 0) continue;
        sets.push({
          weight,
          reps,
          rir: measuredSetRir(rawSet as Parameters<typeof measuredSetRir>[0]),
          date: rawDate || undefined,
        });
      }
      if (sets.length === 0) continue;
      // Если упражнение встречается в одной тренировке несколько раз — берём самое точное совпадение.
      if (score > bestScore) {
        bestScore = score;
        bestSets = sets;
      }
    }

    if (bestSets.length === 0) continue;
    if (!chosen || rawDate > chosen.date || (rawDate === chosen.date && index > chosen.index)) {
      chosen = { date: rawDate, index, sets: bestSets };
    }
  }
  return chosen ? chosen.sets : [];
}

/** Подходы последней сессии с упражнением пономерно (weight, reps, rir, date). */
export function getPreviousSessionSets(historyWorkouts: WorkoutLog[], exerciseName: string): PrevSessionSet[] {
  return lastSessionSets(historyWorkouts, exerciseName);
}

/**
 * Данные ПОСЛЕДНЕЙ сессии с упражнением: лучший подход внутри неё по e1RM
 * (не лучший за всю историю). RIR — только реально записанный, иначе `null`.
 */
export function getPreviousWorkoutData(historyWorkouts: WorkoutLog[], exerciseName: string): PrevWorkoutData | null {
  const sets = lastSessionSets(historyWorkouts, exerciseName);
  let best: { weight: number; reps: number; rir: number | null; date?: string; e1rm: number } | null = null;
  for (const set of sets) {
    const e1rm = epley1RM(set.weight, set.reps);
    if (!best || e1rm > best.e1rm) {
      best = { weight: set.weight, reps: set.reps, rir: set.rir, date: set.date, e1rm };
    }
  }
  return best ? { weight: best.weight, reps: best.reps, rir: best.rir, date: best.date } : null;
}

/** Самая свежая тренировка истории по дате (при равной дате — поздняя в массиве). */
export function getLatestHistoryWorkout(historyWorkouts: WorkoutLog[]): WorkoutLog | null {
  const list = Array.isArray(historyWorkouts) ? historyWorkouts : [];
  let chosen: { date: string; index: number; wl: WorkoutLog } | null = null;
  for (let index = 0; index < list.length; index++) {
    const wl = list[index] as WorkoutLog | null | undefined;
    if (!wl || typeof wl !== 'object') continue;
    const date = typeof wl.date === 'string' ? wl.date : '';
    if (!chosen || date > chosen.date || (date === chosen.date && index > chosen.index)) {
      chosen = { date, index, wl };
    }
  }
  return chosen ? chosen.wl : null;
}

/**
 * Сериализация подхода формы в формат StrengthLogEntry.
 * `rir` пишется ТОЛЬКО если реально введён/назначен: пусто (`null`) → поля `rir`
 * нет + `rirMissing: true` (читатели через `measuredSetRir` увидят `null`, а не
 * выдуманный «до отказа» ноль). Явный `0` — «до отказа»: сохраняется как `0`,
 * а RPE нормализуется в 10 (`RIR = 10 − RPE`), иначе старые эвристики прочтут
 * пару `rir:0 + rpe:7` как RIR 3.
 */
export function toStrengthLogSet(
  base: { weight: number; reps: number; rpe?: number } & Record<string, unknown>,
  rir: number | null,
): StrengthLogEntry['sets'][number] {
  const withRpe = rir === 0 ? { ...base, rpe: 10 } : base;
  const saved = rir == null ? { ...withRpe, rirMissing: true } : { ...withRpe, rir };
  return saved as unknown as StrengthLogEntry['sets'][number];
}

export interface PersonalRecord {
  weight: number;
  reps: number;
  e1rm: number;
}

/** Личный рекорд (лучший e1RM) по упражнению из истории. */
export function getPersonalRecord(historyWorkouts: WorkoutLog[], exerciseName: string): PersonalRecord | null {
  let best: { weight: number; reps: number; e1rm: number } | null = null;
  const list = Array.isArray(historyWorkouts) ? historyWorkouts : [];
  for (const wl of list) {
    if (!wl || typeof wl !== 'object') continue;
    for (const ex of Array.isArray(wl.exercises) ? wl.exercises : []) {
      if (!ex || typeof ex !== 'object') continue;
      const score = exerciseMatchScore(String(ex.exerciseName ?? ''), String(exerciseName ?? ''));
      if (score >= 0.5) {
        for (const set of Array.isArray(ex.sets) ? ex.sets : []) {
          if (!set || typeof set !== 'object') continue;
          const weight = Number(set.weight);
          const reps = Number(set.reps);
          if (!Number.isFinite(weight) || !Number.isFinite(reps)) continue;
          const e1rm = epley1RM(weight, reps);
          if (!best || e1rm > best.e1rm) {
            best = { weight, reps, e1rm };
          }
        }
      }
    }
  }
  return best;
}

/* ─── Единый поиск каталога + сиды нового упражнения ───
 * Общий источник для QuickEntry и DiaryRecordingForm (было два расходящихся
 * фильтра; групповой фильтр «Грудь/Спина/…» в подробной форме гас, т.к. эффект
 * поиска перезатирал вручную подставленный список пустым совпадением по имени). */

type CatalogEntry = (typeof EXERCISE_CATALOG)[number];

/** RU-метка группы → id группы каталога (плюс сам id: 'chest', 'quads'…). */
function groupIdForQuery(q: string): string | null {
  const direct = GROUP_ALIASES[q];
  if (direct) return direct;
  for (const [id, label] of Object.entries(GRP_RU)) {
    if (q === label.toLowerCase() || q === id.toLowerCase()) return GROUP_ALIASES[id] || id;
  }
  return null;
}

/** Семейство «ноги»: в каталоге разбито на quads/hamstrings/glutes/calves/legs. */
const LEG_FAMILY = ['legs', 'quads', 'hamstrings', 'glutes', 'calves'];

/**
 * Гранулярные группы специализации → грубые группы каталога
 * (в каталоге нет 'biceps'/'quads' — только 'arms'/'legs', иначе фильтр пуст).
 */
const GROUP_ALIASES: Record<string, string> = {
  biceps: 'arms',
  triceps: 'arms',
  quads: 'legs',
  hamstrings: 'legs',
  glutes: 'legs',
};

function catalogNameHit(ex: CatalogEntry, q: string): boolean {
  const name = ((ex as { name?: string }).name || '').toLowerCase();
  const id = ((ex as { id?: string }).id || '').toLowerCase();
  if (name.includes(q) || (id && id.includes(q))) return true;
  try {
    return getAliasesForExercise((ex as { id: string }).id).some((a) => a.toLowerCase().includes(q));
  } catch {
    return false;
  }
}

/**
 * Единый поиск упражнений по каталогу: имя/id/алиасы + метки групп («грудь» →
 * вся группа груди первой). Запрос-группа возвращает до 30 записей, обычный —
 * до `limit`. Пустой запрос → [].
 */
export function searchExerciseCatalog(query: string, limit = 8): CatalogEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  // «Ноги» — семейство групп каталога, а не одна группа.
  if (q === 'ноги' || q === 'legs') {
    return EXERCISE_CATALOG.filter((e) => LEG_FAMILY.includes((e as { group?: string }).group || '')).slice(0, 30);
  }
  const groupId = groupIdForQuery(q);
  if (groupId) {
    const inGroup = EXERCISE_CATALOG.filter((e) => (e as { group?: string }).group === groupId);
    const rest = EXERCISE_CATALOG.filter((e) => (e as { group?: string }).group !== groupId && catalogNameHit(e, q));
    return [...inGroup, ...rest].slice(0, 30);
  }
  return EXERCISE_CATALOG.filter((e) => catalogNameHit(e, q)).slice(0, limit);
}

export interface NewExerciseSeed {
  weight: number;
  reps: number;
  /** RIR последней сессии; `null` — оценки не было, не подставляем 2. */
  rir: number | null;
}

/**
 * Стартовые вес/повторы/RIR для ДОБАВЛЯЕМОГО упражнения — из ЕГО истории
 * (не из текущего выбранного: иначе второе упражнение наследовало вес первого).
 * RIR — только реально записанный в последней сессии, иначе `null`.
 */
export function seedForNewExercise(
  historyWorkouts: WorkoutLog[],
  exerciseName: string,
  isBodyweight: boolean,
): NewExerciseSeed {
  const prev = getPreviousWorkoutData(historyWorkouts, exerciseName);
  return {
    weight: isBodyweight ? 0 : prev?.weight || 0,
    reps: prev?.reps || 10,
    rir: prev?.rir ?? null,
  };
}

/**
 * Базовый MRV-порог (сеты/нед на группу) для алерта перетренированности.
 * enhanced едет на базе advanced (фарма-надбавка идёт множителем onCourse),
 * неизвестный уровень — 20. onCourse ×1.2. Гард от пустого профиля.
 */
export function mrvBaseForLevel(level: string, onCourse: boolean): number {
  const key = level === 'enhanced' ? 'advanced' : level;
  const base = (LEVEL_VOLUMES as Record<string, { mrv: number } | undefined>)[key]?.mrv ?? 20;
  return base * (onCourse ? 1.2 : 1);
}

/**
 * Локальная дата YYYY-MM-DD (без UTC-сдвига: toISOString даёт вчерашний день
 * для UTC+3…+12 около полуночи — «сегодня» и ключи дневников уезжали).
 * Реализация — общий канон проекта `src/core/local-date.ts`; здесь реэкспорт,
 * чтобы существующие импорты дневников продолжали работать.
 */
import { localIsoDate as localIsoDateCanon, parseLocalIsoDate } from '../../../core/local-date';
export function localIsoDate(d: Date = new Date()): string {
  return localIsoDateCanon(d);
}

/**
 * Лучший e1RM по тренировкам недели (хронология) — для спарклайна шапки
 * week-карточки. Раньше все карточки показывали одну глобальную серию.
 */
export function bestE1rmSeriesForWeek(workouts: WorkoutLog[]): number[] {
  const sorted = [...workouts].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const series: number[] = [];
  for (const w of sorted) {
    let best = 0;
    for (const ex of (Array.isArray(w.exercises) ? w.exercises : []) as { estimated1RM?: number }[]) {
      if ((ex.estimated1RM || 0) > best) best = ex.estimated1RM || 0;
    }
    series.push(Math.round(best));
  }
  return series;
}

/**
 * Ячейка CSV без формульной инъекции: значения с =,+,-,@ в начале
 * Excel/Sheets выполняют как формулы — гасим префиксом-апострофом.
 */
export function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

/**
 * День недели даты YYYY-MM-DD, Пн=0…Вс=6 — строго по ЛОКАЛЬНОМУ календарю.
 * `new Date('2026-09-08').getDay()` парсит полночь UTC и врёт в UTC− зонах.
 */
export function weekdayMon0(dateStr: string): number {
  const d = new Date(`${dateStr}T12:00:00`);
  return (d.getDay() + 6) % 7;
}

/**
 * Понедельник недели, в которую попадает `iso` (YYYY-MM-DD) — единый ключ
 * недели для дневника и аналитики. Раньше «недели» резались по номеру дня
 * месяца (день 7 мешался с 8–14) и начинались с воскресенья, поэтому сб/вс
 * попадали не в тот бакет, что показывает дневник. Дату разбираем по
 * ЛОКАЛЬНЫМ компонентам: `new Date('YYYY-MM-DD')` берёт полночь UTC и к
 * западу от UTC отдаёт предыдущий день.
 */
export function weekStartIsoMon(iso: string): string {
  const iso10 = String(iso ?? '').slice(0, 10);
  const day = parseLocalIsoDate(iso10);
  if (!day) return iso;
  day.setDate(day.getDate() - weekdayMon0(iso10));
  return localIsoDate(day);
}

const WEEKDAY_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

/**
 * Индекс «сегодняшнего» дня ВНУТРИ переданного списка тренировочных дней, -1 —
 * сегодня отдых. Сравниваем метку дня микроцикла (`Пн`…`Вс`, её ставит
 * `generateWeekDays`) с днём недели даты.
 *
 * Почему не номер дня из плана: `he_pl_runtime` и микроцикл — разные источники.
 * Индекс плана (4 дня), зажатый в длину микроцикла (3 дня), открывал в
 * ExecutionZone чужой день, а подсветка «Сегодня» врала о выбранном дне.
 * Заодно модуль перестал тянуть `widget-sync` (нативные снапшоты, БД продуктов)
 * в каждый потребитель дневника.
 */
export function todayTrainingDayIndex(
  dayLabels: Array<string | undefined | null>,
  iso: string = localIsoDate(),
): number {
  const want = WEEKDAY_RU[weekdayMon0(iso)];
  return dayLabels.findIndex(
    (label) =>
      String(label ?? '')
        .trim()
        .slice(0, 2) === want,
  );
}
