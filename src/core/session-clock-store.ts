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
  // тренировка. Для сессии, реально перешедшей полночь, следующая запись часов
  // (на любом переходе) обновит runningSince и вернёт честный отсчёт.
  if (localIsoDate(new Date(clock.runningSince)) !== localIsoDate(new Date(now))) return Math.floor(base);
  return Math.floor(base + Math.max(0, (now - clock.runningSince) / 1000));
}
