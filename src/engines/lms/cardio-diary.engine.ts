/**
 * cardio-diary.engine.ts — дневник выполнения кардио (he_cardio_sessions).
 * Запись выполненных сессий, adherence против CardioCycle, статистика 7/28 дней
 * и объяснимые рекомендации (снизить/сохранить/увеличить) на основе факта.
 *
 * P1-аудит: IndexedDB-зеркало дневника УДАЛЕНО. Причина — архитектурная, а не
 * косметическая: зеркало было write-only (читающего `loadCardioLogAsync` не
 * вызывал никто), расходилось с localStorage после любой обычной записи
 * (таймер/импорт писали только в localStorage) и тянуло `core/db` в граф
 * модулей дневника. Канон хранения один — localStorage; синк телефон↔ПК
 * и так делает `cloud-kv` (he_cardio_sessions не в EXCLUDED_KEYS).
 */
import type { CardioCycle, CardioEquipment, CardioSession, CardioType } from './cardio.engine';
import { cardioSessionsForDate, cardioWeekForDate, kcalForCardio } from './cardio.engine';
import { ruCount, RU_SESSIONS } from '../ru-plural';
import { todayLocalIso, addDaysIso, toLocalIso } from './cardio-date-utils.engine';
import { cardioEntryLoad } from './cardio-physiology.engine';

export const CARDIO_LOG_KEY = 'he_cardio_sessions';
export const CARDIO_LOG_ARCHIVE_KEY = 'he_cardio_sessions_archive';
export const CARDIO_LOG_CAP = 500;

/** Дисциплина сессии. Sprint 5.2: без неё TID/PI смешивал бег и вело —
 *  а калибровка пульса у них РАЗНАЯ (одни и те же 150 уд/мин = разная
 *  интенсивность), поэтому «фактический TID» был бы ложью. */
export type CardioSport = 'run' | 'bike' | 'row' | 'other';
export const CARDIO_SPORTS: readonly CardioSport[] = ['run', 'bike', 'row', 'other'];
export const CARDIO_SPORT_RU: Record<CardioSport, string> = {
  run: 'бег',
  bike: 'велосипед',
  row: 'гребля',
  other: 'другое',
};

/** Санация дисциплины: неизвестное/битое → 'other' (не выдумываем «бег»). */
export function sanitizeCardioSport(v: unknown): CardioSport {
  const raw = typeof v === 'string' ? v.trim().toLowerCase() : '';
  // Apple Health отдаёт enum-имена вида «HKWorkoutActivityTypeCycling» —
  // снимаем префикс, иначе дисциплина схлопывается в 'other'.
  const s = raw.replace(/^hkworkoutactivitytype/, '');
  if ((CARDIO_SPORTS as readonly string[]).includes(s)) return s as CardioSport;
  if (['running', 'run', 'бег', 'road', 'trail'].includes(s)) return 'run';
  if (['cycling', 'bike', 'biking', 'велосипед', 'вело'].includes(s)) return 'bike';
  if (['rowing', 'row', 'гребля'].includes(s)) return 'row';
  return 'other';
}

export interface CardioLogEntry {
  id: string;
  date: string; // ISO YYYY-MM-DD (локальная)
  type: CardioType;
  durationMin: number;
  distanceKm?: number;
  avgHr?: number;
  calories?: number;
  rpe?: number;
  completed: boolean;
  notes?: string;
  /** Дисциплина; legacy-записи без поля = 'other' (не угадываем). */
  sport?: CardioSport;
  /** Sprint 5.3 provenance: откуда запись и когда обновлена. */
  source?: 'manual' | 'import' | 'wearable' | 'derived';
  updatedAt?: string;
  /** PRO (аудит Oct 2026): Pa:HR decoupling из посекундных записей FIT.
   *  Пишется при импорте .fit; по накопленным точкам считается тренд
   *  durability (движок cardio-durability: durabilityTrend). */
  decouplingPct?: number;
  /** PRO: средняя мощность вело-сессии (Вт) — TSS по мощности (powerTss),
   *  точнее пульсовой оценки. */
  avgPowerWatts?: number;
  /** Интервальная сессия: план и факт по подходам (аудит 2026-11, ч.2).
   *  Раньше журнал знал только минуты — «сделал 6 из 8 отрезков» было негде
   *  записать, и проверка объёма интервалов врала в пользу атлета. */
  intervalsPlanned?: number;
  intervalsDone?: number;
  /** Длительность работы/отдыха в подходе (сек) — по структуре сессии. */
  workSec?: number;
  restSec?: number;
}

function isCardioLogEntryLike(e: unknown): e is CardioLogEntry {
  return (
    !!e &&
    typeof e === 'object' &&
    typeof (e as CardioLogEntry).date === 'string' &&
    typeof (e as CardioLogEntry).durationMin === 'number'
  );
}

function normalizeCardioLogEntry(e: CardioLogEntry): CardioLogEntry {
  return {
    ...e,
    sport: sanitizeCardioSport(e.sport),
    source: (['manual', 'import', 'wearable', 'derived'] as const).includes(e.source as any) ? e.source : 'manual',
    updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : undefined,
  };
}

function compareCardioNewestFirst(a: CardioLogEntry, b: CardioLogEntry): number {
  return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
}

/** Стабильная идентичность записи: id, иначе дата+тип+минуты+км+timestamp/updatedAt. */
function cardioEntryIdentity(entry: CardioLogEntry): string {
  const id = typeof entry.id === 'string' ? entry.id.trim() : '';
  if (id) return `id:${id}`;
  const rawTs = (entry as { timestamp?: unknown }).timestamp ?? entry.updatedAt;
  const ts = typeof rawTs === 'number' || typeof rawTs === 'string' ? String(rawTs) : '';
  return ['entry', entry.date, entry.type, entry.durationMin, entry.distanceKm ?? '', ts].join('|');
}

function parseCardioLiveRaw(raw: string | null): CardioLogEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter(isCardioLogEntryLike).map(normalizeCardioLogEntry).sort(compareCardioNewestFirst);
  } catch {
    return [];
  }
}

function dedupeCardioEntries(entries: CardioLogEntry[]): CardioLogEntry[] {
  const byIdentity = new Map<string, CardioLogEntry>();
  for (const entry of entries) {
    if (!isCardioLogEntryLike(entry)) continue;
    byIdentity.set(cardioEntryIdentity(entry), entry);
  }
  return [...byIdentity.values()].sort(compareCardioNewestFirst);
}

function parseCardioArchiveRaw(raw: string | null): CardioLogEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return dedupeCardioEntries(parsed.filter(isCardioLogEntryLike).map(normalizeCardioLogEntry));
  } catch {
    return [];
  }
}

/** Архив кардио-журнала (записи, вытесненные сверх лимита 500), DESC. */
export function getCardioLogArchived(): CardioLogEntry[] {
  try {
    return parseCardioArchiveRaw(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY));
  } catch {
    return [];
  }
}

export function loadCardioLog(): CardioLogEntry[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(CARDIO_LOG_KEY);
  } catch {
    return [];
  }
  const all = parseCardioLiveRaw(raw);
  // Старый writer/синк мог оставить в live >cap записей: нормализуем при чтении,
  // overflow уходит в архив, наружу отдаём только live-срез.
  if (all.length > CARDIO_LOG_CAP) {
    const persisted = persistCardioLogState(all);
    if (persisted.ok) return persisted.live;
    return all.slice(0, CARDIO_LOG_CAP);
  }
  return all;
}

export const CARDIO_LOG_EVENT = 'cardio-log-updated';

/** Сигнал «журнал изменился» для слоёв UI, которые живут вне формы
 *  (кардио-слот дня, панель дневника, аналитика). Без него слот показывал
 *  «факт» из первого рендера до перемонтирования. */
function notifyLogChanged(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CARDIO_LOG_EVENT));
  } catch {
    /* ignore */
  }
}

interface CardioLogPersistResult {
  ok: boolean;
  live: CardioLogEntry[];
  archive: CardioLogEntry[];
}

/**
 * Единая атомарная запись кардио-журнала: live хранит не больше CARDIO_LOG_CAP
 * самых свежих записей (DESC), старшие вытесняются в архив (merge без дублей).
 * Архив пишется первым, затем live, read-back обоих; при любом сбое оба ключа
 * откатываются к raw-снимку. clearAll=true удаляет и live, и архив.
 */
function persistCardioLogState(entries: CardioLogEntry[], opts: { clearAll?: boolean } = {}): CardioLogPersistResult {
  const clearAll = !!opts.clearAll;
  const safeEntries = (Array.isArray(entries) ? entries : []).filter(isCardioLogEntryLike);
  const ordered = [...safeEntries].sort(compareCardioNewestFirst);
  const live = clearAll ? [] : ordered.slice(0, CARDIO_LOG_CAP);
  const overflow = clearAll ? [] : ordered.slice(CARDIO_LOG_CAP);

  // Снимок обоих ключей до записи: архив и live должны меняться атомарно.
  let prevLiveRaw: string | null;
  let prevArchiveRaw: string | null;
  try {
    prevLiveRaw = localStorage.getItem(CARDIO_LOG_KEY);
    prevArchiveRaw = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);
  } catch {
    return { ok: false, live, archive: [] };
  }
  const restoreRaw = (key: string, raw: string | null) => {
    try {
      if (raw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, raw);
    } catch {
      /* rollback is best-effort */
    }
  };
  const rollback = () => {
    restoreRaw(CARDIO_LOG_KEY, prevLiveRaw);
    restoreRaw(CARDIO_LOG_ARCHIVE_KEY, prevArchiveRaw);
  };

  if (clearAll) {
    // Полная очистка: сначала архив, затем live, read-back обоих ключей.
    try {
      if (localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY) !== null) localStorage.removeItem(CARDIO_LOG_ARCHIVE_KEY);
    } catch {
      rollback();
      return { ok: false, live: [], archive: [] };
    }
    try {
      if (localStorage.getItem(CARDIO_LOG_KEY) !== null) localStorage.removeItem(CARDIO_LOG_KEY);
    } catch {
      rollback();
      return { ok: false, live: [], archive: [] };
    }
    let liveAfter: string | null;
    let archiveAfter: string | null;
    try {
      liveAfter = localStorage.getItem(CARDIO_LOG_KEY);
      archiveAfter = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);
    } catch {
      rollback();
      return { ok: false, live: [], archive: [] };
    }
    if (liveAfter !== null || archiveAfter !== null) {
      rollback();
      return { ok: false, live: [], archive: [] };
    }
    return { ok: true, live: [], archive: [] };
  }

  const liveIds = new Set(live.map(cardioEntryIdentity));
  const archiveSource = parseCardioArchiveRaw(prevArchiveRaw);
  // Запись, снова оказавшаяся в live, не должна дублироваться в архиве.
  const keptArchive = archiveSource.filter((e) => !liveIds.has(cardioEntryIdentity(e)));
  const archiveChanged = overflow.length > 0 || keptArchive.length !== archiveSource.length;
  let nextArchive = keptArchive;
  if (archiveChanged) {
    const byIdentity = new Map<string, CardioLogEntry>();
    for (const entry of [...keptArchive, ...overflow]) {
      byIdentity.set(cardioEntryIdentity(entry), entry);
    }
    nextArchive = [...byIdentity.values()].sort(compareCardioNewestFirst);
  }
  const nextArchiveRaw = archiveChanged ? JSON.stringify(nextArchive) : prevArchiveRaw;
  const nextLiveRaw = JSON.stringify(live);

  // Архив пишется первым: сбой на архиве не трогает live.
  if (archiveChanged) {
    try {
      localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, nextArchiveRaw as string);
    } catch {
      rollback();
      return { ok: false, live, archive: nextArchive };
    }
  }
  try {
    localStorage.setItem(CARDIO_LOG_KEY, nextLiveRaw);
  } catch {
    rollback();
    return { ok: false, live, archive: nextArchive };
  }

  // Read-back: оба ключа реально легли как задумано, а не были молча проигнорированы.
  let liveAfter: string | null;
  let archiveAfter: string | null;
  try {
    liveAfter = localStorage.getItem(CARDIO_LOG_KEY);
    archiveAfter = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);
  } catch {
    rollback();
    return { ok: false, live, archive: nextArchive };
  }
  if (liveAfter !== nextLiveRaw || archiveAfter !== nextArchiveRaw) {
    rollback();
    return { ok: false, live, archive: nextArchive };
  }
  return { ok: true, live, archive: nextArchive };
}

function buildSavedCardioLogEntry(entry: CardioLogEntry): CardioLogEntry[] {
  const all = loadCardioLog().filter((e) => e.id !== entry.id);
  all.unshift({ ...entry, updatedAt: toLocalIso(new Date()) });
  return all;
}

/** Честное сохранение записи: null при quota (старый журнал и архив целы). */
export function saveCardioLogEntryChecked(entry: CardioLogEntry): CardioLogEntry[] | null {
  const list = buildSavedCardioLogEntry(entry);
  const persisted = persistCardioLogState(list);
  if (!persisted.ok) return null;
  notifyLogChanged();
  return persisted.live;
}

export function saveCardioLogEntry(entry: CardioLogEntry): CardioLogEntry[] {
  const list = buildSavedCardioLogEntry(entry);
  const persisted = persistCardioLogState(list);
  notifyLogChanged();
  return persisted.ok ? persisted.live : list.slice(0, CARDIO_LOG_CAP);
}

/** Честное удаление: null при quota (старый журнал и архив целы). */
export function removeCardioLogEntryChecked(id: string): CardioLogEntry[] | null {
  const all = loadCardioLog().filter((e) => e.id !== id);
  const persisted = persistCardioLogState(all);
  if (!persisted.ok) return null;
  notifyLogChanged();
  return persisted.live;
}

export function removeCardioLogEntry(id: string): CardioLogEntry[] {
  const all = loadCardioLog().filter((e) => e.id !== id);
  const persisted = persistCardioLogState(all);
  notifyLogChanged();
  return persisted.ok ? persisted.live : all;
}

/** Честная очистка: false при ошибке (журнал и архив остаются). */
export function clearCardioLogChecked(): boolean {
  const persisted = persistCardioLogState([], { clearAll: true });
  if (!persisted.ok) return false;
  notifyLogChanged();
  return true;
}

export function clearCardioLog(): void {
  persistCardioLogState([], { clearAll: true });
  notifyLogChanged();
}

function normalizeCardioLogForReplace(entries: CardioLogEntry[]): CardioLogEntry[] {
  return (Array.isArray(entries) ? entries : []).filter(isCardioLogEntryLike);
}

/** Честная полная замена журнала (undo/снимок): null при quota (старый журнал и архив целы). */
export function replaceCardioLogChecked(entries: CardioLogEntry[]): CardioLogEntry[] | null {
  const list = normalizeCardioLogForReplace(entries);
  // Пустая замена = удалить всё: чистим и live, и архив атомарно.
  const persisted = persistCardioLogState(list, { clearAll: list.length === 0 });
  if (!persisted.ok) return null;
  notifyLogChanged();
  return persisted.live;
}

/** Полная замена журнала (для undo/восстановления снимка); overflow уходит в архив. */
export function replaceCardioLog(entries: CardioLogEntry[]): CardioLogEntry[] {
  const list = normalizeCardioLogForReplace(entries);
  const persisted = persistCardioLogState(list, { clearAll: list.length === 0 });
  notifyLogChanged();
  return persisted.ok ? persisted.live : list.slice(0, CARDIO_LOG_CAP);
}

/**
 * Валидация полей формы журнала. Возвращает список ошибок (пусто — всё корректно).
 * Числовые поля клампятся к разумным диапазонам, чтобы в журнал не попадали
 * «RPE 42», «ЧСС 400» или «км 999» (см. анализ конструктора кардио, A3).
 */
export interface CardioLogFieldWarnings {
  rpe?: string;
  hr?: string;
  km?: string;
  minutes?: string;
  power?: string;
}

export function validateCardioLogFields(fields: {
  rpe?: string | number;
  hr?: string | number;
  km?: string | number;
  minutes?: string | number;
  power?: string | number;
}): CardioLogFieldWarnings {
  const warnings: CardioLogFieldWarnings = {};
  const toNum = (v: string | number | undefined): number | null => {
    if (v == null) return null;
    const s = typeof v === 'number' ? String(v) : v.trim();
    if (s === '') return null;
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };
  const rpe = toNum(fields.rpe);
  if (rpe != null && (rpe < 1 || rpe > 10)) warnings.rpe = 'RPE вне диапазона 1–10';
  const hr = toNum(fields.hr);
  if (hr != null && hr < 20) warnings.hr = 'ЧСС слишком низкий (мин 20 уд/мин)';
  else if (hr != null && hr > 260) warnings.hr = 'ЧСС слишком высокий (макс 260 уд/мин)';
  const km = toNum(fields.km);
  if (km != null && km < 0) warnings.km = 'Дистанция не может быть отрицательной';
  else if (km != null && km > 200) warnings.km = 'Дистанция слишком большая (макс 200 км)';
  const min = toNum(fields.minutes);
  if (min != null && min < 1) warnings.minutes = 'Длительность минимум 1 мин';
  else if (min != null && min > 600) warnings.minutes = 'Длительность слишком большая (макс 600 мин)';
  // PRO (аудит Oct 2026): средняя мощность вело-сессии — для TSS по мощности
  // (движок cardio-pmc.powerTss); точнее пульсовой оценки на ровной работе.
  const power = toNum(fields.power);
  if (power != null && power < 0) warnings.power = 'Мощность не может быть отрицательной';
  else if (power != null && power > 1000) warnings.power = 'Мощность слишком большая (макс 1000 Вт)';
  return warnings;
}

/** Нормализация числового поля формы к диапазону (fallback, если пусто). */
export function clampCardioLogNumber(raw: string | number, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
}

export function dateDaysAgo(days: number, referenceIso?: string): string {
  // P1-аудит: `new Date(referenceIso)` парсил 10-символьную дату как UTC и
  // на отрицательных смещениях смещал якорь на сутки. Теперь канон.
  return referenceIso ? addDaysIso(referenceIso, -days) : addDaysIso(todayLocalIso(), -days);
}

/** Статистика журнала за последние N дней. */
export function cardioLogStats(
  log: CardioLogEntry[],
  days: number,
  referenceIso?: string,
): {
  sessions: number;
  minutes: number;
  avgRpe: number | null;
  avgHr: number | null;
  kcal: number;
  km: number;
  avgPace: string | null;
} {
  const from = dateDaysAgo(days, referenceIso);
  const rows = log.filter((e) => e.completed && e.date >= from);
  const minutes = rows.reduce((s, e) => s + e.durationMin, 0);
  const rpes = rows.filter((e) => typeof e.rpe === 'number' && e.rpe > 0);
  const hrs = rows.filter((e) => typeof e.avgHr === 'number' && e.avgHr > 0);
  return {
    sessions: rows.length,
    minutes,
    avgRpe: rpes.length > 0 ? Math.round((rpes.reduce((s, e) => s + (e.rpe ?? 0), 0) / rpes.length) * 10) / 10 : null,
    avgHr: hrs.length > 0 ? Math.round(hrs.reduce((s, e) => s + (e.avgHr ?? 0), 0) / hrs.length) : null,
    kcal: rows.reduce((s, e) => s + (e.calories ?? 0), 0),
    km: Math.round(rows.reduce((s, e) => s + (e.distanceKm ?? 0), 0) * 10) / 10,
    avgPace: cardioAvgPaceOrSpeed(rows),
  };
}

// ─── Интервалы: приверженность по подходам (аудит 2026-11, ч.3) ───
//
// Минуты не говорят, сделал ли атлет подходы: 40 минут «интервалов» с
// половиной брошенных отрезков и 40 минут полной работы — одинаковые минуты,
// но разная тренировка. Поэтому факт по подходам считается отдельно и влияет
// на рекомендацию (объём интервалов режется, если атлет их не добирает).

export interface CardioIntervalAdherence {
  /** Записей с интервальной структурой в окне. */
  sessions: number;
  /** Σ подходов по плану. */
  planned: number;
  /** Σ сделанных подходов (не больше плана в записи). */
  done: number;
  /** Выполнение по подходам, %. */
  pct: number;
  /** Сессий, где сделано меньше плана. */
  shortSessions: number;
}

export function cardioIntervalAdherence(
  log: CardioLogEntry[],
  days: number,
  referenceIso?: string,
): CardioIntervalAdherence {
  const from = dateDaysAgo(days, referenceIso);
  const rows = log.filter((e) => e.completed && e.date >= from && (e.intervalsPlanned ?? 0) > 0);
  const planned = rows.reduce((s, e) => s + (e.intervalsPlanned ?? 0), 0);
  // Клампим факт по каждой записи: вручную введённые 9 из 8 не должны
  // «компенсировать» брошенную сессию.
  const done = rows.reduce((s, e) => s + Math.min(e.intervalsPlanned ?? 0, Math.max(0, e.intervalsDone ?? 0)), 0);
  return {
    sessions: rows.length,
    planned,
    done,
    pct: planned > 0 ? Math.round((done / planned) * 100) : 0,
    shortSessions: rows.filter((e) => (e.intervalsDone ?? 0) < (e.intervalsPlanned ?? 0)).length,
  };
}

/** Сопоставить неделю цикла с датой (неделя 1 = reference). */ export function weekStartIso(
  week: number,
  referenceIso?: string,
): string {
  // P1-аудит: UTC-парс якоря → неделя уезжала на сутки при отрицательном смещении.
  return addDaysIso(referenceIso ?? todayLocalIso(), (week - 1) * 7);
}

export interface CardioAdherence {
  week: number;
  weekStart: string;
  plannedSessions: number;
  doneSessions: number;
  plannedMinutes: number;
  doneMinutes: number;
  pctSessions: number;
  pctMinutes: number;
}

/** Adherence конкретной недели цикла против журнала. */
export function cardioWeekAdherence(
  cycle: CardioCycle,
  week: number,
  log: CardioLogEntry[],
  referenceIso?: string,
): CardioAdherence {
  const cw = cycle.weeks.find((w) => w.week === week);
  const start = weekStartIso(week, referenceIso);
  const end = weekStartIso(week + 1, referenceIso);
  const plannedSessions = cw ? cw.sessions.reduce((s, x) => s + x.weeklyFrequency, 0) : 0;
  const plannedMinutes = cw?.totalMinutes ?? 0;
  const done = log.filter((e) => e.completed && e.date >= start && e.date < end);
  const doneSessions = done.length;
  const doneMinutes = done.reduce((s, e) => s + e.durationMin, 0);
  return {
    week,
    weekStart: start,
    plannedSessions,
    doneSessions,
    plannedMinutes,
    doneMinutes,
    pctSessions: plannedSessions > 0 ? Math.round((doneSessions / plannedSessions) * 100) : 0,
    pctMinutes: plannedMinutes > 0 ? Math.round((doneMinutes / plannedMinutes) * 100) : 0,
  };
}

/** Сводная adherence за N недель цикла. */
export function cardioAdherenceSummary(
  cycle: CardioCycle,
  log: CardioLogEntry[],
  weeks: number,
  referenceIso?: string,
): {
  weeks: CardioAdherence[];
  avgPctSessions: number;
  avgPctMinutes: number;
  totalPlanned: number;
  totalDone: number;
} {
  const weekList = cycle.weeks
    .filter((w) => w.week <= weeks)
    .map((w) => cardioWeekAdherence(cycle, w.week, log, referenceIso));
  const avg = (f: (a: CardioAdherence) => number) =>
    weekList.length > 0 ? Math.round(weekList.reduce((s, a) => s + f(a), 0) / weekList.length) : 0;
  return {
    weeks: weekList,
    avgPctSessions: avg((a) => a.pctSessions),
    avgPctMinutes: avg((a) => a.pctMinutes),
    totalPlanned: weekList.reduce((s, a) => s + a.plannedSessions, 0),
    totalDone: weekList.reduce((s, a) => s + a.doneSessions, 0),
  };
}

export type CardioAdviceAction = 'reduce' | 'keep' | 'increase';

export interface CardioAdvice {
  action: CardioAdviceAction;
  reason: string;
}

export interface CardioEntryKcalOpts {
  /** Оборудование факта (гребля/вело/бег) — MET различается на 10-25%. */
  equipment?: CardioEquipment;
  /**
   * Фактическая дисциплина записи. Приоритетнее `equipment` (который может
   * прийти из плана): атлет запланировал бег, но поехал на вело — MET должен
   * считаться по вело. Импорт FIT/TCX/CSV без этого поля оценивал велосипед
   * как бег (+11% ккал).
   */
  sport?: CardioSport;
  sex?: 'male' | 'female';
  /** Тощая масса: точнее веса тела (жир почти не тратит). */
  ffmKg?: number;
}

/** Дисциплина журнала → оборудование двигателя (для MET). `other` — не знаем. */
export function cardioSportEquipment(sport?: CardioSport | null): CardioEquipment | undefined {
  switch (sport) {
    case 'run':
      return 'running';
    case 'bike':
      return 'cycling';
    case 'row':
      return 'rowing';
    default:
      return undefined;
  }
}

/**
 * Оценка ккал сессии журнала по MET-модели движка (вес по умолчанию 80 кг).
 * Раньше факт считался «по весу и типу», игнорируя оборудование: 45 мин
 * гребли оценивались как 45 мин бега. Теперь — те же поправки, что у плана.
 * С аудита 2026-11 (девятый проход) поправка берётся и из дисциплины записи.
 */
export function estimateCardioEntryKcal(
  type: CardioType,
  durationMin: number,
  weightKg?: number,
  opts: CardioEntryKcalOpts = {},
): number {
  return kcalForCardio(
    type,
    durationMin,
    weightKg && weightKg > 0 ? weightKg : 80,
    cardioSportEquipment(opts.sport) ?? opts.equipment,
    opts.sex,
    opts.ffmKg,
  );
}

/** Темп сессии: мин/км в формате «м:сс/км» или null (нет дистанции/времени). */
export function cardioPaceMinPerKm(distanceKm?: number, minutes?: number): string | null {
  if (!distanceKm || distanceKm <= 0 || !minutes || minutes <= 0) return null;
  const sec = Math.round((minutes * 60) / distanceKm);
  if (sec <= 0) return null;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}/км`;
}

/** Средний темп по набору записей (взвешенно по дистанции): м:сс/км или null. */
export function cardioAvgPaceMinPerKm(entries: { distanceKm?: number; durationMin: number }[]): string | null {
  const totalKm = entries.reduce((s, e) => s + (e.distanceKm ?? 0), 0);
  const totalMin = entries.reduce((s, e) => s + e.durationMin, 0);
  if (totalKm <= 0 || totalMin <= 0) return null;
  return cardioPaceMinPerKm(totalKm, totalMin);
}

/** Скорость сессии: «24.5 км/ч» или null (нет дистанции/времени). */
export function cardioSpeedKmh(distanceKm?: number, minutes?: number): string | null {
  if (!distanceKm || distanceKm <= 0 || !minutes || minutes <= 0) return null;
  const kmh = (distanceKm * 60) / minutes;
  if (!Number.isFinite(kmh) || kmh <= 0) return null;
  return `${Math.round(kmh * 10) / 10} км/ч`;
}

/**
 * В какой величине мерить интенсивность записи. У бегуна — темп (мин/км),
 * у велосипедиста и гребца — скорость (км/ч): «2:30/км» на вело формально
 * верно, но райдер думает в км/ч, а не в минутах на километр.
 * Аудит 2026-11 (восьмой проход).
 */
export function cardioPaceOrSpeed(
  sport: CardioSport | undefined | null,
  distanceKm?: number,
  minutes?: number,
): string | null {
  const s = sport ?? 'other';
  if (s === 'bike' || s === 'row') return cardioSpeedKmh(distanceKm, minutes);
  return cardioPaceMinPerKm(distanceKm, minutes);
}

/**
 * Средняя интенсивность набора записей с учётом дисциплины: беговые записи
 * складываются в средний темп, а если в окне только вело/гребля — в среднюю
 * скорость. Смешивать 5 км бега и 24 км вело в один «темп» нельзя: цифра
 * выходит правдоподобной и бессмысленной.
 */
export function cardioAvgPaceOrSpeed(
  entries: { sport?: CardioSport; distanceKm?: number; durationMin: number }[],
): string | null {
  // Только записи с реальной дистанцией: сессия на дорожке без км не должна
  // разбавлять темп своими минутами.
  const withKm = entries.filter((e) => (e.distanceKm ?? 0) > 0);
  const paceable = withKm.filter((e) => {
    const s = e.sport ?? 'other';
    return s !== 'bike' && s !== 'row';
  });
  const paceKm = paceable.reduce((s, e) => s + (e.distanceKm ?? 0), 0);
  const paceMin = paceable.reduce((s, e) => s + e.durationMin, 0);
  if (paceKm > 0 && paceMin > 0) return cardioPaceMinPerKm(paceKm, paceMin);
  const speedKm = withKm.reduce((s, e) => s + (e.distanceKm ?? 0), 0);
  const speedMin = withKm.reduce((s, e) => s + e.durationMin, 0);
  return cardioSpeedKmh(speedKm, speedMin);
}

/** Типичная скорость по типу сессии (км/ч) — ориентир для бега/ходьбы. */
const CARDIO_TYPICAL_SPEED_KMH: Record<CardioType, number> = {
  zone2: 9,
  miss: 10,
  hiit: 8,
  recovery: 5,
};

/**
 * Скорости для дисциплин, где беговые км/ч — враньё: вело на станке/улице
 * идёт ~22-26 км/ч, гребля — ~8-12. Аудит 2026-11 (седьмой проход): подсказка
 * дистанции была беговой для всех, и атлет на вело читал «Zone 2 (лёгкий бег),
 * ~6.8 км при 9 км/ч».
 */
const CARDIO_SPORT_SPEED_KMH: Partial<Record<CardioSport, Record<CardioType, number>>> = {
  bike: { zone2: 24, miss: 26, hiit: 22, recovery: 13 },
  row: { zone2: 11, miss: 12, hiit: 10, recovery: 8 },
};

const CARDIO_SPORT_HINT_RU: Record<CardioSport, string> = {
  run: 'бег',
  bike: 'вело',
  row: 'гребля',
  other: 'если бег/ходьба',
};

const CARDIO_TYPE_HINT_LABEL: Record<CardioType, string> = {
  zone2: 'Zone 2',
  miss: 'MISS',
  hiit: 'HIIT (с учётом отдыха)',
  recovery: 'Recovery',
};

/**
 * Ожидаемая дистанция сессии по типу, длительности и дисциплине:
 * «~N км при N км/ч (тип, дисциплина, N±15%)». Для неизвестной дисциплины
 * (`other`) подсказка условная — «если бег/ходьба», а не выдуманный вид.
 * Возвращает null для некорректной длительности.
 */
export function cardioExpectedDistanceHint(
  type: CardioType,
  durationMin: number,
  sport: CardioSport = 'other',
): string | null {
  const speeds = CARDIO_SPORT_SPEED_KMH[sport] ?? CARDIO_TYPICAL_SPEED_KMH;
  const kmh = speeds[type];
  if (!kmh || !durationMin || durationMin <= 0) return null;
  const km = Math.round(((kmh * durationMin) / 60) * 10) / 10;
  const lo = Math.round(km * 0.85 * 10) / 10;
  const hi = Math.round(km * 1.15 * 10) / 10;
  if (sport === 'other') return `~${km} км, если бег/ходьба (${kmh} км/ч) — ${lo}–${hi}`;
  return `~${km} км при ${kmh} км/ч (${CARDIO_TYPE_HINT_LABEL[type]}, ${CARDIO_SPORT_HINT_RU[sport]}, ${lo}–${hi})`;
}

/**
 * Объяснимая рекомендация: факт vs план (7 дней), RPE/ЧСС, ACWR-контекст.
 * Возвращает действие и причину; кардио не пересобирается молча.
 */
export function computeCardioAdvice(
  cycle: CardioCycle | null,
  log: CardioLogEntry[],
  opts: { acwr?: number | null; recoveryLow?: boolean; referenceIso?: string } = {},
): CardioAdvice {
  if (!cycle || cycle.weeks.length === 0) {
    return { action: 'keep', reason: 'Активный кардио-цикл не выбран — записывайте сессии, план вернётся.' };
  }
  const stats = cardioLogStats(log, 7, opts.referenceIso);
  // База рекомендации — РАБОЧИЕ недели (base/build/maintenance/contest_prep):
  // taper/peak/transition специально снижены по объёму и искажали бы план вниз,
  // делая его "легче достижимым" и занижая реальную нагрузку.
  const workWeeks = cycle.weeks.filter(
    (w) => w.phase === 'base' || w.phase === 'build' || w.phase === 'maintenance' || w.phase === 'contest_prep',
  );
  const plannedWeekly =
    workWeeks.length > 0 ? Math.round(workWeeks.reduce((s, w) => s + w.totalMinutes, 0) / workWeeks.length) : 0;
  if (opts.acwr != null && opts.acwr >= 1.5) {
    return {
      action: 'reduce',
      reason: `ACWR ${opts.acwr.toFixed(2)} — опасная зона: кардио-объём снизить, HIIT исключить.`,
    };
  }
  if (opts.recoveryLow) {
    return { action: 'reduce', reason: 'Низкое восстановление: убрать HIIT, оставить лёгкое кардио.' };
  }
  if (stats.sessions === 0) {
    const from = dateDaysAgo(7, opts.referenceIso);
    const skipped = log.filter((e) => !e.completed && e.date >= from).length;
    if (skipped > 0) {
      return {
        action: 'keep',
        reason: `За 7 дней пропущено ${ruCount(skipped, RU_SESSIONS)} — начните со следующей по плану.`,
      };
    }
    return { action: 'keep', reason: 'За 7 дней кардио не записано — начните с плана недели.' };
  }
  const ratio = plannedWeekly > 0 ? stats.minutes / plannedWeekly : 1;
  if (stats.avgRpe != null && stats.avgRpe >= 8) {
    return {
      action: 'reduce',
      reason: `Средний RPE ${stats.avgRpe} — кардио перегружает: снизить интенсивность/минуты.`,
    };
  }
  // Интервалы проверяем ДО процента плана: недобранные подходы сами уменьшают
  // минуты, и «добавьте Zone 2» было бы советом добавлять объём атлету, который
  // не закрывает уже запланированные отрезки. Причина известна — режем объём.
  const intervals = cardioIntervalAdherence(log, 14, opts.referenceIso);
  if (intervals.sessions >= 2 && intervals.pct < 80) {
    return {
      action: 'reduce',
      reason: `Интервалы: ${intervals.done} из ${intervals.planned} подходов (${intervals.pct}%) за 14 дней — сократить число подходов, качество важнее объёма.`,
    };
  }
  if (ratio < 0.6) {
    return {
      action: 'increase',
      reason: `Выполнено ${Math.round(ratio * 100)}% плана — добавьте недостающие сессии Zone 2.`,
    };
  }
  return { action: 'keep', reason: 'Нагрузка соответствует плану — продолжайте.' };
}

// ─── План vs факт по неделям (график/сводка) ───

export interface CardioWeekFact extends CardioAdherence {
  /** Фактически сожжённые ккал (поле calories журнала) за неделю. */
  factKcal: number;
  /** Фактическая дистанция (поле distanceKm журнала) за неделю. */
  factKm: number;
}

/** Факт недели цикла: план/выполнено/минуты/ккал/км (0 если не записывались). */
export function cardioWeekFact(
  cycle: CardioCycle,
  week: number,
  log: CardioLogEntry[],
  referenceIso?: string,
): CardioWeekFact {
  const a = cardioWeekAdherence(cycle, week, log, referenceIso);
  const start = weekStartIso(week, referenceIso);
  const end = weekStartIso(week + 1, referenceIso);
  const done = log.filter((e) => e.completed && e.date >= start && e.date < end);
  const factKcal = done.reduce((s, e) => s + (e.calories ?? 0), 0);
  const factKm = Math.round(done.reduce((s, e) => s + (e.distanceKm ?? 0), 0) * 10) / 10;
  return { ...a, factKcal, factKm };
}

export interface CardioCycleCompliance {
  weeks: CardioWeekFact[];
  /** Выполнение по минутам за переданный диапазон недель (0-100). */
  overallPctMinutes: number;
  totalDoneSessions: number;
  totalPlannedSessions: number;
}

/** Сводная compliance по неделям цикла (диапазон задаёт вызывающий код). */
export function cardioCycleCompliance(
  cycle: CardioCycle,
  log: CardioLogEntry[],
  weekFilter?: (w: number) => boolean,
  referenceIso?: string,
): CardioCycleCompliance {
  const weeks = cycle.weeks
    .filter((w) => !weekFilter || weekFilter(w.week))
    .map((w) => cardioWeekFact(cycle, w.week, log, referenceIso));
  const plannedMinutes = weeks.reduce((s, w) => s + w.plannedMinutes, 0);
  const doneMinutes = weeks.reduce((s, w) => s + w.doneMinutes, 0);
  const plannedSessions = weeks.reduce((s, w) => s + w.plannedSessions, 0);
  const doneSessions = weeks.reduce((s, w) => s + w.doneSessions, 0);
  return {
    weeks,
    overallPctMinutes: plannedMinutes > 0 ? Math.round((doneMinutes / plannedMinutes) * 100) : 0,
    totalDoneSessions: doneSessions,
    totalPlannedSessions: plannedSessions,
  };
}

// ─── День: план, факт и суммарная нагрузка (сила + кардио) ───

export interface CardioDayFact {
  done: CardioLogEntry[];
  minutes: number;
  kcal: number;
  km: number;
  avgRpe: number | null;
}

/** Факт дня из кардио-журнала (выполненные сессии за дату). */
export function cardioDayFact(log: CardioLogEntry[], dateIso: string): CardioDayFact {
  const done = log.filter((e) => e.completed && e.date === dateIso);
  const minutes = done.reduce((s, e) => s + e.durationMin, 0);
  const kcal = done.reduce((s, e) => s + (e.calories ?? 0), 0);
  const km = Math.round(done.reduce((s, e) => s + (e.distanceKm ?? 0), 0) * 10) / 10;
  const rpes = done.filter((e) => typeof e.rpe === 'number' && e.rpe > 0);
  return {
    done,
    minutes,
    kcal,
    km,
    avgRpe: rpes.length > 0 ? Math.round((rpes.reduce((s, e) => s + (e.rpe ?? 0), 0) / rpes.length) * 10) / 10 : null,
  };
}

export interface CardioDayLoad {
  planned: CardioSession[];
  done: CardioLogEntry[];
  cardioMinutes: number;
  /** Нагрузка кардио: минуты × RPE/10 (RPE по умолчанию 5). */
  cardioLoad: number;
  strengthSessions: number;
  /** Нагрузка силы: Σ sRPE × минуты (как в training-load). */
  strengthLoad: number;
  totalLoad: number;
}

/**
 * Суммарная нагрузка дня: план кардио (из цикла), факт (журнал кардио)
 * и силовая нагрузка (sRPE-сессии). Единая строка «сила + кардио».
 */
export function cardioDayLoad(
  cycle: CardioCycle | null,
  log: CardioLogEntry[],
  srpe: { date: string; sRPE: number; durationMin: number }[],
  dateIso: string,
  referenceIso?: string,
): CardioDayLoad {
  const planned = cycle ? (cardioSessionsForDate(cycle, dateIso, referenceIso ?? cycle.startDate)?.sessions ?? []) : [];
  const fact = cardioDayFact(log, dateIso);
  // Единая шкала нагрузки канона физиологии (минуты × RPE/10, дефолт 6) —
  // та же, что в ACWR и монотонности: «Нагрузка дня» больше не вдвое
  // расходится с ACWR из-за дефолта 5 и другой формулы.
  const cardioLoad = fact.done.reduce((s, e) => s + cardioEntryLoad(e.durationMin, e.rpe), 0);
  const strength = srpe.filter((s) => s.date === dateIso);
  const strengthLoad = strength.reduce((s, x) => s + x.sRPE * x.durationMin, 0);
  return {
    planned,
    done: fact.done,
    cardioMinutes: fact.minutes,
    cardioLoad: Math.round(cardioLoad),
    strengthSessions: strength.length,
    strengthLoad: Math.round(strengthLoad),
    totalLoad: Math.round(cardioLoad + strengthLoad),
  };
}

// ─── Пульс по факту: факт-ЧСС vs целевые зоны плана (C2) ───

export interface CardioHrCheck {
  date: string;
  type: CardioType;
  avgHr: number;
  targetMin?: number;
  targetMax?: number;
  inZone: boolean;
  above: boolean;
  below: boolean;
}

export interface CardioHrComplianceResult {
  checks: CardioHrCheck[];
  /** % сессий с avgHr внутри целевой зоны (null — нет данных с ЧСС). */
  inZonePct: number | null;
  /** Среднее отклонение факт-ЧСС от середины зоны (уд; null — нет данных). */
  avgDelta: number | null;
  advice: string | null;
}

/**
 * Анализ фактического пульса против целевых зон плана за окно дней.
 * Сессия журнала (avgHr) сопоставляется с целевой зоной сессии цикла
 * того же типа в неделе даты. Возвращает точность попадания и совет.
 */
export function cardioHrCompliance(
  cycle: CardioCycle,
  log: CardioLogEntry[],
  opts: { days?: number; referenceIso?: string } = {},
): CardioHrComplianceResult {
  const days = Math.max(1, Math.round(opts.days ?? 28));
  const from = dateDaysAgo(days, opts.referenceIso);
  const rows = log.filter((e) => e.completed && typeof e.avgHr === 'number' && e.avgHr > 0 && e.date >= from);
  const checks: CardioHrCheck[] = [];
  for (const e of rows) {
    const week = cardioWeekForDate(cycle, e.date, cycle.startDate);
    if (!week) continue;
    const plan = week.sessions.find((s) => s.type === e.type) ?? week.sessions[0];
    const t = plan?.targetHr;
    if (!t || t.min == null || t.max == null) continue;
    const hr = e.avgHr as number;
    checks.push({
      date: e.date,
      type: e.type,
      avgHr: hr,
      targetMin: t.min,
      targetMax: t.max,
      inZone: hr >= t.min && hr <= t.max,
      above: hr > t.max,
      below: hr < t.min,
    });
  }
  if (checks.length === 0) return { checks, inZonePct: null, avgDelta: null, advice: null };
  const inZone = checks.filter((c) => c.inZone).length;
  const inZonePct = Math.round((inZone / checks.length) * 100);
  const avgDelta = Math.round(
    checks.reduce((s, c) => s + (c.avgHr - ((c.targetMin ?? 0) + (c.targetMax ?? 0)) / 2), 0) / checks.length,
  );
  let advice: string;
  if (inZonePct >= 70) {
    advice = `Попадание в пульс-зону ${inZonePct}% (${ruCount(checks.length, RU_SESSIONS)}) — точность хорошая, среднее отклонение ${avgDelta > 0 ? '+' : ''}${avgDelta} уд.`;
  } else if (avgDelta > 5) {
    advice = `ЧСС выше целевой зоны в среднем на ${avgDelta} уд — снизьте темп, держитесь в зоне сессии (Z2/Z3).`;
  } else if (avgDelta < -5) {
    advice = `ЧСС ниже целевой зоны в среднем на ${-avgDelta} уд — сессии проходят слишком легко, добавьте темп.`;
  } else {
    advice = `Попадание в зону ${inZonePct}% — пульс плавает; чаще сверяйтесь с зоной по ходу сессии.`;
  }
  return { checks, inZonePct, avgDelta, advice };
}

// ─── Wellness (POMS кратко) + транзакционный импорт ───

export interface CardioWellness {
  date: string; // YYYY-MM-DD
  sleep: number; // 1-5
  stress: number; // 1-5 (1=мин stress)
  soreness: number; // 1-5
  mood: number; // 1-5
  readiness: number; // 1-10 вычисляется
}

export function wellnessReadiness(w: Pick<CardioWellness, 'sleep' | 'stress' | 'soreness' | 'mood'>): number {
  // Единая шкала: сон/настроение — 5 = отлично; стресс/боль — 5 = максимум (хуже),
  // поэтому они инвертируются.
  const stressInv = 6 - w.stress;
  const sum = w.sleep + stressInv + (6 - w.soreness) + w.mood; // 4-20
  // 4..20 → 1..10. Раньше (sum/20)*10 давало 2 в худшем случае: нижняя
  // половина шкалы готовности была недостижима, а автотюн сравнивал с 2-3.
  return Math.max(1, Math.min(10, Math.round(1 + ((sum - 4) / 16) * 9)));
}

export function saveCardioWellness(entry: CardioWellness): void {
  const key = 'he_cardio_wellness';
  try {
    const arr = JSON.parse(localStorage.getItem(key) ?? '[]');
    const list: CardioWellness[] = Array.isArray(arr) ? arr : [];
    const next = [entry, ...list.filter((x) => x.date !== entry.date)].slice(0, 90);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export function loadCardioWellness(): CardioWellness[] {
  try {
    const v = JSON.parse(localStorage.getItem('he_cardio_wellness') ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Транзакционный импорт: все записи за один localStorage write (атомарно).
 *  P2-аудит: это ЕДИНСТВЕННАЯ граница импорта — provenance проставляется здесь,
 *  чтобы ни один будущий вызов не мог забыть `source`/`sport`/`updatedAt`
 *  (парсеры уже дают sport, но UI-панель собирала запись руками и теряла его,
 *  а `saveCardioLogEntry` source не ставит → чипы «Импорт»/дисциплина были мертвы).
 */
function buildImportedCardioEntries(entries: CardioLogEntry[]): CardioLogEntry[] {
  const existing = loadCardioLog();
  const archived = getCardioLogArchived();
  const seen = new Set(
    [...existing, ...archived].map((e) => `${e.date}|${e.type}|${e.durationMin}|${e.distanceKm ?? ''}`),
  );
  const stamp = toLocalIso(new Date());
  const toAdd: CardioLogEntry[] = [];
  for (const raw of Array.isArray(entries) ? entries : []) {
    if (!raw || typeof raw !== 'object') continue;
    // Уже проставленное происхождение НЕ затираем: 'wearable'/'derived' точнее
    // общего 'import'. Ставим 'import' только когда источник неизвестен.
    const src = (['manual', 'import', 'wearable', 'derived'] as const).includes(raw.source as any)
      ? (raw.source as CardioLogEntry['source'])
      : 'import';
    const e: CardioLogEntry = {
      ...raw,
      sport: sanitizeCardioSport(raw.sport),
      source: src,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : stamp,
    };
    const k = `${e.date}|${e.type}|${e.durationMin}|${e.distanceKm ?? ''}`;
    if (!seen.has(k)) {
      seen.add(k);
      toAdd.push(e);
    }
  }
  return [...toAdd, ...existing];
}

/** Честный импорт: null при quota (старый журнал и архив целы). */
export function importCardioEntriesChecked(entries: CardioLogEntry[]): CardioLogEntry[] | null {
  const merged = buildImportedCardioEntries(entries);
  const persisted = persistCardioLogState(merged);
  if (!persisted.ok) return null;
  notifyLogChanged();
  return persisted.live;
}

export function importCardioEntries(entries: CardioLogEntry[]): CardioLogEntry[] {
  const merged = buildImportedCardioEntries(entries);
  const persisted = persistCardioLogState(merged);
  notifyLogChanged();
  return persisted.ok ? persisted.live : merged.slice(0, CARDIO_LOG_CAP);
}

/** Cutoff today: статистика только до сегодня включительно (будущие записи игнор).
 *  P1-аудит: было `new Date().toISOString().slice(0,10)` — UTC-сдвиг давал
 *  «вчера» при UTC+X после 20:00 (и «завтра» при UTC−X вечером).
 *  Канон проекта — todayLocalIso из cardio-date-utils. */
export function cardioLogStatsCutoff(
  log: CardioLogEntry[],
  days: number,
  referenceIso?: string,
): ReturnType<typeof cardioLogStats> {
  const ref = referenceIso ?? todayLocalIso();
  const filtered = log.filter((e) => e.date <= ref);
  return cardioLogStats(filtered, days, referenceIso);
}
