/**
 * plan-auto-advance.ts — авто-переход недель опубликованного ручного плана.
 *
 * ЗАЧЕМ. `he_pl_runtime` хранит ОДНУ неделю: `days` — слоты дней, `startDate` —
 * якорь. Плеер, календарь, виджет и агенда считают день от якоря, поэтому
 * вторая неделя плана сама не подставлялась: после седьмого дня пользователь
 * продолжал видеть упражнения отправленной вручную недели, пока не заходил в
 * редактор и не жал «Отправить» ещё раз.
 *
 * КАК. Sidecar `he_pl_runtime_src` помнит программу, ОПУБЛИКОВАННУЮ неделю и
 * дату её старта (поле редактора «старт» — это старт именно этой недели).
 * `syncPlanWeek` (монтирование экрана тренировок, `visibilitychange`, раз в час)
 * считает, сколько 7-дневных периодов прошло с этого старта, и пересобирает
 * payload наступившей недели, СДВИГАЯ якорь на её начало: иначе календарь
 * рисовал бы контент новой недели на датах первой. План на неделю 5, отправленный
 * сегодня, через 7 дней станет неделей 6 — а не «застрянет» на 5.
 *
 * ЧУЖОЙ ПЛАН. Если `he_pl_runtime` переписал другой продюсер (авто-конструктор,
 * PL-план), sidecar устарел. Каждая запись хранит отпечаток payload (`token`);
 * `syncPlanWeek` сверяет его с текущим runtime и при несовпадении забывает
 * sidecar, ничего не затирая.
 *
 * LMS-циклы: редактор пишет sidecar и для программ с `pl.sourceCycleId`;
 * `availableWeeks`/`buildManualRuntimePayload` умеют их собрать, поэтому
 * авто-переход работает и там.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { PL_RUNTIME_KEY, notifyPlRuntimeSaved } from '../../core/pl-runtime-events';
import { availableWeeks, buildManualRuntimePayload, type RuntimeBuild } from './program-runtime';
import type { UserProgram } from './user-program.types';
import { getUserProgram } from './program-store';

/** Ключ записи «какая программа и неделя сейчас опубликованы». */
export const PL_RUNTIME_SRC_KEY = 'he_pl_runtime_src';

/** Минимум localStorage, который нужен модулю (удобно подменять в тестах). */
export interface PlanRuntimeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PlanRuntimeSource {
  /** id программы из `he_user_programs`. */
  programId: string;
  /** Опубликованная неделя (1-based). */
  week: number;
  /** ISO-дата СТАРТА опубликованной недели (не первой недели программы). */
  startDate: string;
  /** `false` — авто-переход выключен пользователем/старой публикацией. */
  enabled: boolean;
  /** Отпечаток записанного payload; null — запись старого формата. */
  token: string | null;
}

export interface SyncPlanWeekResult {
  /** true — `he_pl_runtime` переписан на другую неделю. */
  advanced: boolean;
  /** Неделя, которая теперь опубликована (0 — источника нет). */
  week: number;
  /** Почему не переключили (для диагностики/тестов). */
  reason?: string;
}

function defaultStorage(): PlanRuntimeStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Сколько живёт «живая» сессия для гейта: как у виджетов (24 ч). */
const ACTIVE_SESSION_FRESH_MS = 24 * 60 * 60 * 1000;

/**
 * Идёт ли прямо сейчас живая тренировка (`he_workout_active_v1`).
 *
 * Полночь/возврат в приложение посреди сессии не должны подменять план под
 * плеером: `SessionPlayer` держит день, но карточки и fallback-данные успевают
 * смениться. Синхронизация откладывается до конца сессии (следующий вызов).
 *
 * «Живая» = как в `loadActiveSession` (есть подходы или явный старт без них) и
 * запись свежая. Брошенный неделю назад черновик не должен блокировать
 * авто-переход навсегда; битый JSON/пустой `exercises` — тоже не сессия.
 */
function hasLiveWorkout(store: PlanRuntimeStorage): boolean {
  try {
    const raw = store.getItem('he_workout_active_v1');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as {
      exercises?: Array<{ sets?: unknown }>;
      savedAt?: unknown;
      startedWithoutSets?: unknown;
    } | null;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.exercises)) return false;
    const hasSets = parsed.exercises.some((exercise) => Array.isArray(exercise?.sets) && exercise.sets.length > 0);
    if (!hasSets && parsed.startedWithoutSets !== true) return false;
    const savedAt = Number(parsed.savedAt);
    if (!Number.isFinite(savedAt) || savedAt <= 0) return false;
    return Date.now() - savedAt < ACTIVE_SESSION_FRESH_MS;
  } catch {
    return false;
  }
}

function wholeNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

/** Валидный ISO-день; всё остальное — null (битая запись не должна двигать план). */
function isoDay(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const day = value.slice(0, 10);
  return isIsoDate(day) ? day : null;
}

/** Отпечаток payload: djb2 + длина. Не криптография — только «это тот же план?». */
export function runtimeToken(payload: unknown): string {
  let text: string;
  try {
    text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  } catch {
    return '';
  }
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return `${hash.toString(36)}-${text.length}`;
}

/** Запись об источнике опубликованного плана (null — не ручная публикация). */
export function readPlanRuntimeSource(storage?: PlanRuntimeStorage | null): PlanRuntimeSource | null {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return null;
  try {
    const raw = store.getItem(PL_RUNTIME_SRC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlanRuntimeSource> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const programId = typeof parsed.programId === 'string' ? parsed.programId : '';
    const startDate = isoDay(parsed.startDate);
    const week = wholeNumber(parsed.week, 0);
    if (!programId || !startDate || week < 1) return null;
    return {
      programId,
      week,
      startDate,
      enabled: parsed.enabled !== false,
      token: typeof parsed.token === 'string' && parsed.token ? parsed.token : null,
    };
  } catch {
    return null;
  }
}

/** Сохранить источник публикации (после успешной записи `he_pl_runtime`). */
export function writePlanRuntimeSource(
  source: Omit<PlanRuntimeSource, 'token'> & { token?: string | null },
  storage?: PlanRuntimeStorage | null,
): void {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return;
  const startDate = isoDay(source.startDate);
  const week = wholeNumber(source.week, 0);
  if (!source.programId || !startDate || week < 1) return;
  try {
    store.setItem(
      PL_RUNTIME_SRC_KEY,
      JSON.stringify({
        programId: source.programId,
        week,
        startDate,
        enabled: source.enabled !== false,
        token: source.token ?? null,
      }),
    );
  } catch {
    /* QuotaExceeded: авто-переход — удобство, публикация уже состоялась */
  }
}

/** Забыть источник (например, план снят/удалён). */
export function clearPlanRuntimeSource(storage?: PlanRuntimeStorage | null): void {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return;
  try {
    store.removeItem(PL_RUNTIME_SRC_KEY);
  } catch {
    /* среда без записи — нечего чистить */
  }
}

/**
 * Сколько 7-дневных периодов прошло с `startDate` (день старта — 1).
 * До старта и на битой дате — 1.
 */
export function weekDueOn(startDate: string, today: string = localIsoDate()): number {
  const start = isoDay(startDate);
  const now = isoDay(today);
  if (!start || !now) return 1;
  // Календарные дни через Date.UTC: локальная разница через DST даёт 6.96 дня
  // на седьмой день и сдвигает переход недели на сутки.
  const startDay = Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, Number(start.slice(8, 10)));
  const nowDay = Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1, Number(now.slice(8, 10)));
  const days = Math.floor((nowDay - startDay) / 86_400_000);
  if (!Number.isFinite(days) || days <= 0) return 1;
  return Math.floor(days / 7) + 1;
}

/**
 * Подтянуть наступившую неделю в `he_pl_runtime`.
 *
 * `getProgram` подменяется в тестах; по умолчанию — `getUserProgram`.
 * Возвращает `{ advanced: false, week }`, если переключать нечего.
 */
export function syncPlanWeek(
  opts: {
    today?: string;
    storage?: PlanRuntimeStorage | null;
    getProgram?: (id: string) => UserProgram | null;
  } = {},
): SyncPlanWeekResult {
  const store = opts.storage === undefined ? defaultStorage() : opts.storage;
  if (!store) return { advanced: false, week: 0, reason: 'no-storage' };
  const source = readPlanRuntimeSource(store);
  if (!source) return { advanced: false, week: 0, reason: 'no-source' };
  if (!source.enabled) return { advanced: false, week: source.week, reason: 'disabled' };
  if (hasLiveWorkout(store)) return { advanced: false, week: source.week, reason: 'session-active' };

  // План переписал другой продюсер: sidecar устарел, ничего не трогаем.
  if (source.token) {
    let current: string | null = null;
    try {
      current = store.getItem(PL_RUNTIME_KEY);
    } catch {
      current = null;
    }
    if (!current || runtimeToken(current) !== source.token) {
      clearPlanRuntimeSource(store);
      return { advanced: false, week: 0, reason: 'replaced' };
    }
  }

  const getProgram = opts.getProgram ?? getUserProgram;
  const program = getProgram(source.programId);
  if (!program) return { advanced: false, week: source.week, reason: 'no-program' };
  const weeks = availableWeeks(program);
  if (weeks <= 0) return { advanced: false, week: source.week, reason: 'no-weeks' };
  const today = isoDay(opts.today ?? localIsoDate()) ?? localIsoDate();
  const elapsed = weekDueOn(source.startDate, today) - 1;
  // Программу могли сократить ниже уже опубликованной недели (было 8 из 12 — стало 6):
  // раньше `due <= source.week` возвращал «actual» и в he_pl_runtime навсегда оставался
  // старый payload недели 8. Клэмпим опубликованную неделю к актуальной последней и
  // пересобираем (якорь сдвигается на её дату, как при обычном авто-переходе).
  const clampedToShorter = source.week > weeks;
  const due = clampedToShorter ? weeks : Math.min(weeks, source.week + Math.max(0, elapsed));
  if (!clampedToShorter && due <= source.week) return { advanced: false, week: source.week, reason: 'actual' };

  // Якорь сдвигается вместе с неделей: календарь рисует контент новой недели
  // на её собственных датах, а не на датах первой.
  let startDate: string;
  if (due > source.week) {
    startDate = shiftIsoDate(source.startDate, 7 * (due - source.week));
  } else if (due < source.week) {
    // Программу сократили ниже опубликованной недели: сдвиг назад поставил бы
    // неделю 6 на даты раньше сегодня и дни выглядели бы пропущенными. Якорь —
    // source.startDate (или сегодня, если он уже в прошлом), без отрицательного сдвига.
    startDate = source.startDate < today ? today : source.startDate;
  } else {
    startDate = source.startDate;
  }
  let built: RuntimeBuild;
  try {
    built = buildManualRuntimePayload(program, { week: due, startDate });
  } catch {
    return { advanced: false, week: source.week, reason: 'build-failed' };
  }
  if (!built.ok) return { advanced: false, week: source.week, reason: built.reason };

  let serialized: string;
  try {
    serialized = JSON.stringify(built.payload);
  } catch {
    return { advanced: false, week: source.week, reason: 'build-failed' };
  }
  try {
    store.setItem(PL_RUNTIME_KEY, serialized);
  } catch {
    return { advanced: false, week: source.week, reason: 'storage-failed' };
  }
  writePlanRuntimeSource(
    {
      programId: source.programId,
      week: built.week,
      startDate: built.payload.startDate,
      enabled: true,
      token: runtimeToken(serialized),
    },
    store,
  );
  notifyPlRuntimeSaved();
  return { advanced: true, week: built.week };
}
