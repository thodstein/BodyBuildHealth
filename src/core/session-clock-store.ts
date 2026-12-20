/**
 * session-clock-store.ts — часы живой тренировки между перезапусками.
 *
 * Зачем: пауза и время сессии жили только в React-state. Android убивал WebView
 * во время паузы — при «Продолжить» база пересчитывалась от `startTime` до
 * `Date.now()`, и время паузы попадало в длительность/sRPE. Здесь храним
 * `baseSec` + абсолютный `runningSince` + `paused`: пауза переживает перезапуск,
 * а длительность не раздувается.
 *
 * Ключ сессионный: `sessionId` должен совпасть, иначе запись игнорируется.
 */
import { isIsoDate, localIsoDate } from './local-date';

export const SESSION_CLOCK_KEY = 'he_workout_clock_v1';

export interface PersistedSessionClock {
  sessionId: string;
  /** Накопленные секунды до текущего отрезка. */
  baseSec: number;
  /** Момент старта текущего отрезка (ms); null — часы стоят/пауза. */
  runningSince: number | null;
  /** Явная пауза тренировки. */
  paused: boolean;
  /** Дата сессии (локальная), для диагностики/валидации. */
  date: string;
  savedAt: number;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function readSessionClock(sessionId?: string | null): PersistedSessionClock | null {
  if (!sessionId) return null;
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(SESSION_CLOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSessionClock> | null;
    if (!parsed || parsed.sessionId !== sessionId) return null;
    const baseSec = Number(parsed.baseSec);
    if (!Number.isFinite(baseSec) || baseSec < 0) return null;
    const runningSinceRaw = Number(parsed.runningSince);
    const runningSince =
      parsed.runningSince != null && Number.isFinite(runningSinceRaw) && runningSinceRaw > 0 ? runningSinceRaw : null;
    return {
      sessionId: String(parsed.sessionId),
      baseSec: Math.max(0, Math.round(baseSec * 10) / 10),
      runningSince,
      paused: parsed.paused === true,
      // Битая/отсутствующая дата — не «сегодня»: иначе старый битый документ
      // выглядел бы как сегодняшние часы. Пустая строка честно означает «неизвестно».
      date: isIsoDate(parsed.date) ? String(parsed.date) : '',
      savedAt: Number.isFinite(Number(parsed.savedAt)) ? Number(parsed.savedAt) : 0,
    };
  } catch {
    return null;
  }
}

export function writeSessionClock(input: {
  sessionId: string;
  baseSec: number;
  runningSince: number | null;
  paused: boolean;
  date?: string;
  now?: number;
}): boolean {
  if (!input?.sessionId) return false;
  const store = storage();
  if (!store) return false;
  try {
    const payload: PersistedSessionClock = {
      sessionId: String(input.sessionId),
      baseSec: Math.max(0, Math.round(Number(input.baseSec || 0) * 10) / 10),
      runningSince:
        input.runningSince != null && Number.isFinite(Number(input.runningSince)) && Number(input.runningSince) > 0
          ? Number(input.runningSince)
          : null,
      paused: input.paused === true,
      // Не подставляем «сегодня»: дата — это дата СЕССИИ, и подмена скрыла бы
      // чужую/битую запись от проверок на принадлежность.
      date: isIsoDate(input.date) ? String(input.date) : '',
      savedAt: Number(input.now) || Date.now(),
    };
    store.setItem(SESSION_CLOCK_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** Снять часы, только если они принадлежат этой сессии. */
export function clearSessionClock(sessionId?: string | null): void {
  const store = storage();
  if (!store) return;
  try {
    if (sessionId) {
      const current = readSessionClock(sessionId);
      if (!current) return;
    }
    store.removeItem(SESSION_CLOCK_KEY);
  } catch {
    /* ignore */
  }
}

/** Прожитые секунды по сохранённым часам (paused — без времени после паузы). */
export function elapsedFromSessionClock(clock: PersistedSessionClock | null, now = Date.now()): number {
  if (!clock) return 0;
  const base = Math.max(0, clock.baseSec);
  if (clock.paused || clock.runningSince == null) return Math.floor(base);
  // Отрезок добавляем, только если он начался сегодня: у вчерашней сессии
  // runningSince остался с прошлого дня, и `now - runningSince` — это ночь, а не
  // тренировка. Плюс не начисляем простой после последнего heartbeat: игрок
  // пишет часы раз в минуту, поэтому 12 часов без веба не станут тренировкой.
  if (localIsoDate(new Date(clock.runningSince)) !== localIsoDate(new Date(now))) return Math.floor(base);
  const heartbeat = clock.savedAt > 0 ? clock.savedAt + 90_000 : 0;
  const end = heartbeat > 0 && heartbeat < now ? heartbeat : now;
  return Math.floor(base + Math.max(0, (end - clock.runningSince) / 1000));
}

/* ------------------------------------------------------------------ */
/* Таймер отдыха: резервная копия рядом с часами сессии                */
/* ------------------------------------------------------------------ */

/**
 * Зачем второй ключ: `he_workout_rest_timer_v1` — старый формат, его могли
 * потерять (очистка storage, миграция). Тогда после kill отдых начинался заново,
 * хотя тренировка шла. Здесь тот же остаток, привязанный к sessionId: основной
 * ключ важнее, этот — fallback при восстановлении.
 */
export const REST_CLOCK_KEY = 'he_workout_rest_clock_v1';

export interface PersistedRestClock {
  sessionId: string;
  /** Абсолютный конец отдыха (ms); 0 — таймер стоит/пауза. */
  endAt: number;
  /** Полная длительность отдыха, сек. */
  totalSec: number;
  /** Остаток на паузе, сек. */
  pausedSec: number;
  /** Индекс упражнения, к которому относится отдых. */
  timerExIdx: number;
  /** Надбавка «+15» за сессию, сек. */
  restAddSec: number;
  running: boolean;
  savedAt: number;
  date: string;
  /** Источник длительности отдыха для UI/виджета: план/пресет/свой/упражнение. */
  sourceKind?: 'plan' | 'preset' | 'custom' | 'exercise';
  /** Готовая подпись источника («План · 120 с»). */
  sourceLabel?: string;
  /** Режим отображения отдыха. */
  timerMode?: 'timer' | 'stopwatch';
  /** Момент старта секундомера (ms epoch); только для timerMode='stopwatch'. */
  countUpStartedAt?: number;
}

function cleanSec(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(86400, Math.round(n)) : 0;
}

export function readRestClock(sessionId?: string | null): PersistedRestClock | null {
  if (!sessionId) return null;
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(REST_CLOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedRestClock> | null;
    if (!parsed || parsed.sessionId !== sessionId) return null;
    const endAt = Number(parsed.endAt);
    const savedAt = Number(parsed.savedAt);
    const countUpStartedAt = Number(parsed.countUpStartedAt);
    return {
      sessionId: String(parsed.sessionId),
      endAt: Number.isFinite(endAt) && endAt > 0 ? endAt : 0,
      totalSec: cleanSec(parsed.totalSec),
      pausedSec: cleanSec(parsed.pausedSec),
      timerExIdx: Number.isFinite(Number(parsed.timerExIdx)) ? Math.trunc(Number(parsed.timerExIdx)) : -1,
      restAddSec: cleanSec(parsed.restAddSec),
      running: parsed.running === true,
      savedAt: Number.isFinite(savedAt) && savedAt > 0 ? savedAt : 0,
      date: isIsoDate(parsed.date) ? String(parsed.date) : '',
      sourceKind:
        parsed.sourceKind === 'plan' ||
        parsed.sourceKind === 'preset' ||
        parsed.sourceKind === 'custom' ||
        parsed.sourceKind === 'exercise'
          ? parsed.sourceKind
          : undefined,
      sourceLabel: typeof parsed.sourceLabel === 'string' ? parsed.sourceLabel.slice(0, 60) : undefined,
      timerMode: parsed.timerMode === 'stopwatch' ? 'stopwatch' : parsed.timerMode === 'timer' ? 'timer' : undefined,
      countUpStartedAt: Number.isFinite(countUpStartedAt) && countUpStartedAt > 0 ? countUpStartedAt : undefined,
    };
  } catch {
    return null;
  }
}

export function writeRestClock(input: {
  sessionId: string;
  endAt?: number;
  totalSec?: number;
  pausedSec?: number;
  timerExIdx?: number;
  restAddSec?: number;
  running?: boolean;
  date?: string;
  now?: number;
  sourceKind?: 'plan' | 'preset' | 'custom' | 'exercise';
  sourceLabel?: string;
  timerMode?: 'timer' | 'stopwatch';
  countUpStartedAt?: number;
}): boolean {
  if (!input?.sessionId) return false;
  const store = storage();
  if (!store) return false;
  try {
    const endAt = Number(input.endAt);
    const countUpStartedAt = Number(input.countUpStartedAt);
    const payload: PersistedRestClock = {
      sessionId: String(input.sessionId),
      endAt: Number.isFinite(endAt) && endAt > 0 ? Math.round(endAt) : 0,
      totalSec: cleanSec(input.totalSec),
      pausedSec: cleanSec(input.pausedSec),
      timerExIdx: Number.isFinite(Number(input.timerExIdx)) ? Math.trunc(Number(input.timerExIdx)) : -1,
      restAddSec: cleanSec(input.restAddSec),
      running: input.running === true,
      savedAt: Number(input.now) || Date.now(),
      date: isIsoDate(input.date) ? String(input.date) : '',
      sourceKind: input.sourceKind,
      sourceLabel: typeof input.sourceLabel === 'string' ? input.sourceLabel.slice(0, 60) : undefined,
      timerMode: input.timerMode === 'stopwatch' ? 'stopwatch' : input.timerMode === 'timer' ? 'timer' : undefined,
      countUpStartedAt:
        Number.isFinite(countUpStartedAt) && countUpStartedAt > 0 ? Math.round(countUpStartedAt) : undefined,
    };
    store.setItem(REST_CLOCK_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** Снять резервный отдых, только если он принадлежит этой сессии. */
export function clearRestClock(sessionId?: string | null): void {
  const store = storage();
  if (!store) return;
  try {
    if (sessionId) {
      const current = readRestClock(sessionId);
      if (!current) return;
    }
    store.removeItem(REST_CLOCK_KEY);
  } catch {
    /* ignore */
  }
}

/** Остаток отдыха из резервной копии: running → endAt - now, пауза → pausedSec. */
export function restRemainingFromClock(clock: PersistedRestClock | null, now = Date.now()): number {
  if (!clock) return 0;
  if (clock.running && clock.endAt > 0) return Math.max(0, Math.ceil((clock.endAt - now) / 1000));
  return Math.max(0, Math.round(clock.pausedSec));
}
