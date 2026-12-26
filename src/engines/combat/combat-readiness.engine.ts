/**
 * combat-readiness.engine.ts — G3: ежедневная готовность → авторегуляция
 * силовой части единоборств.
 *
 * ЧТО ЗДЕСЬ РЕШАЕТСЯ (и чего здесь намеренно НЕТ):
 *  • чек-ин меняет ТОЛЬКО работу в зале и ТОЛЬКО ближайшую/текущую неделю
 *    (номер считается от `inputSnapshot.startDate` + `today`): число рабочих
 *    подходов, RIR и (в красной зоне) вес. Структура недели/плана не
 *    переписывается, остальной мезоцикл остаётся байт-в-байт;
 *  • сон/боль/стресс считает существующий канон `evaluatePLReadiness`
 *    (`src/engines/lms/pl-readiness-adjust.engine.ts`), HRV не выдумываем —
 *    передаём `hrvRatio: 1`, поэтому HRV-штрафа в оценке нет;
 *  • энергия — ОТДЕЛЬНАЯ продуктовая эвристика этого модуля (не медицинский
 *    порог): energy010 ≤ 3 поднимает зону минимум до красной, 4–5 — минимум до
 *    жёлтой; причина всегда попадает в `reasons`;
 *  • чек-ин НИКОГДА не увеличивает нагрузку: множители объёма/веса ≤ 1, RIR
 *    только растёт. Веса растут по прогрессии плана, а не по хорошему сну;
 *  • вчерашний чек-ин сегодня не действует: дата проверяется и при чтении, и
 *    при применении; вердикт без даты не применяется;
 *  • делод/тапер не трогаем — там снижение объёма уже запланировано;
 *  • тестовая неделя (синглы RIR1) не корректируется — это замер, а не работа;
 *  • повторная финализация идемпотентна: `plan.readinessApplied` не даёт срезать
 *    план второй раз.
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../core/local-date';
import { evaluatePLReadiness, type PLReadinessLevel } from '../lms/pl-readiness-adjust.engine';
import type { CombatPlan, CombatWeek } from './combat.types';

/** Ключ localStorage с последним чек-ином (аддитивный, читается только на «сегодня»). */
export const COMBAT_READINESS_KEY = 'he_combat_readiness_v1';

/** Ключ localStorage с историей чек-инов (журнал прошлых дней: дата · балл · зона). */
export const COMBAT_READINESS_HISTORY_KEY = 'he_combat_readiness_history_v1';

/** Предел истории чек-инов: храним последние 60 календарных записей. */
export const COMBAT_READINESS_HISTORY_CAP = 60;

/** Утренний чек-ин. Шкалы 0–10 (0 = нет боли/стресса, 10 = максимум). */
export interface CombatReadinessCheckin {
  /** Локальная календарная дата YYYY-MM-DD, на которую действует чек-ин. */
  date: string;
  /** Часов сна (0..14). */
  sleepHours: number;
  /** Мышечная боль 0..10 (0 = нет). */
  soreness010: number;
  /** Субъективная энергия 0..10 (10 = полон сил). */
  energy010: number;
  /** Стресс 0..10 (0 = нет). */
  stress010: number;
}

export type CombatReadinessLevel = PLReadinessLevel;

/** Запись истории чек-инов: одна календарная дата → балл 0..100 и зона готовности. */
export interface CombatReadinessHistoryEntry {
  date: string;
  score: number;
  level: CombatReadinessLevel;
}

export interface CombatReadinessVerdict {
  /** Дата, на которую выдан вердикт (YYYY-MM-DD). Вердикт без даты не применяется. */
  date?: string;
  /** 0..100 — «сколько ресурса», не «сколько можно поднять». */
  score: number;
  level: CombatReadinessLevel;
  /** Множитель ЧИСЛА рабочих подходов (≤ 1). */
  volumeMultiplier: number;
  /** Сдвиг RIR вверх (+1 = на повтор больше в запасе). */
  rirShift: number;
  /** Множитель веса (≤ 1). */
  loadMultiplier: number;
  /** Тренировка без отказа: RIR всех подходов ≥ 1. */
  noFailure: boolean;
  /** Построчные причины штрафа/эскалации — чтобы решение было объяснимым. */
  reasons: string[];
  /** Что чек-ин НЕ делает (честность для UI). */
  notes: string[];
  summary: string;
  /** 1-based номер недели плана, к которой реально применена коррекция.
   *  Нет поля — коррекция не применялась (зелёная зона или делод/тапер). */
  appliedWeek?: number;
}

const clamp = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

/**
 * Оценка готовности на сегодня. Сон/боль/стресс — канон PL-движка
 * (`hrvRatio: 1` = HRV не учитывается). Энергия — продуктовая эскалация:
 * ≤3 → минимум красная зона (score ≤ 54), 4–5 → минимум жёлтая (score ≤ 79).
 */
export function evaluateCombatReadiness(checkin: CombatReadinessCheckin): CombatReadinessVerdict {
  const base = evaluatePLReadiness({
    sleepHours: checkin.sleepHours,
    hrvRatio: 1,
    doms: checkin.soreness010,
    stress: checkin.stress010,
  });

  // Нет валидной энергии — не наказываем: считаем шкалу нейтральной.
  const energy = Number.isFinite(checkin.energy010) ? clamp(checkin.energy010, 0, 10) : 10;
  const reasons = [...base.reasons];
  let score = base.score;
  let level = base.level;

  if (energy <= 3) {
    // Явная продуктовая эвристика, не медицинский порог: при почти нулевой
    // энергии даже идеальный сон не даёт зелёную/жёлтую тренировку.
    reasons.push(`Энергия ${energy}/10 ≤ 3 — красная зона (эскалация)`);
    if (level !== 'red') {
      level = 'red';
      score = Math.min(score, 54);
    }
  } else if (energy <= 5) {
    reasons.push(`Энергия ${energy}/10 ≤ 5 — жёлтая зона (эскалация)`);
    if (level === 'green') {
      level = 'yellow';
      score = Math.min(score, 79);
    }
  }

  const volumeMultiplier = level === 'green' ? 1 : level === 'yellow' ? 0.85 : 0.6;
  const rirShift = level === 'green' ? 0 : level === 'yellow' ? 1 : 2;
  const loadMultiplier = level === 'green' ? 1 : level === 'yellow' ? 1 : 0.95;
  const noFailure = level === 'red';

  const notes = [...base.notes];
  notes.push(
    'Энергия 0–10 — субъективная шкала; порог её эскалации — продуктовая эвристика приложения, а не медицинская оценка.',
  );

  const summary =
    level === 'green'
      ? `Готовность ${score}/100 — зелёная зона: тренировка по плану без изменений.`
      : level === 'yellow'
        ? `Готовность ${score}/100 — жёлтая зона: объём ×0.85, RIR +1 (на повтор легче).`
        : `Готовность ${score}/100 — красная зона: объём ×0.60, вес ×0.95, RIR +2, без отказа.`;

  return {
    date: checkin.date,
    score,
    level,
    volumeMultiplier,
    rirShift,
    loadMultiplier,
    noFailure,
    reasons,
    notes,
    summary,
  };
}

export type CombatReadinessStorage = {
  getItem: (k: string) => string | null;
  setItem?: (k: string, v: string) => void;
  removeItem?: (k: string) => void;
};

function defaultStorage(): CombatReadinessStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Кламп шкал чек-ина: невозможные значения не попадают ни в хранилище, ни в UI. */
function clampCheckin(checkin: CombatReadinessCheckin, date: string): CombatReadinessCheckin {
  return {
    date,
    sleepHours: clamp(checkin.sleepHours, 0, 14),
    soreness010: clamp(checkin.soreness010, 0, 10),
    energy010: clamp(checkin.energy010, 0, 10),
    stress010: clamp(checkin.stress010, 0, 10),
  };
}

function isVerdict(v: CombatReadinessCheckin | CombatReadinessVerdict): v is CombatReadinessVerdict {
  const x = v as CombatReadinessVerdict;
  return typeof x?.level === 'string' && isFiniteNumber(x?.volumeMultiplier) && isFiniteNumber(x?.rirShift);
}

/** Прочитать чек-ин, если он за СЕГОДНЯ. Иначе null (вчерашний не действует). */
export function readCombatReadiness(
  storage: CombatReadinessStorage | null = defaultStorage(),
  today: string = localIsoDate(),
): CombatReadinessCheckin | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(COMBAT_READINESS_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CombatReadinessCheckin>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.date !== today) return null;
    if (
      !isFiniteNumber(parsed.sleepHours) ||
      !isFiniteNumber(parsed.soreness010) ||
      !isFiniteNumber(parsed.energy010) ||
      !isFiniteNumber(parsed.stress010)
    )
      return null;
    // Вердикт не храним: пересчитываем из чек-ина (пороги могли обновиться).
    // Диапазоны клампим: битое/правленое вручную значение не должно доехать до UI как есть.
    return clampCheckin(
      {
        date: today,
        sleepHours: parsed.sleepHours,
        soreness010: parsed.soreness010,
        energy010: parsed.energy010,
        stress010: parsed.stress010,
      },
      today,
    );
  } catch {
    return null;
  }
}

const READINESS_LEVELS: ReadonlySet<string> = new Set(['green', 'yellow', 'red']);

/**
 * Нормализовать сырой список истории чек-инов (чистая функция, без storage):
 * валидная ISO-дата, конечный балл клампится 0..100, зона green/yellow/red;
 * дубли дат схлопываются (последняя запись побеждает), порядок по возрастанию
 * даты, хвост ≤ CAP. Битый вход (не массив) → [].
 */
export function normalizeCombatReadinessHistory(entries: unknown): CombatReadinessHistoryEntry[] {
  const byDate = new Map<string, CombatReadinessHistoryEntry>();
  for (const item of Array.isArray(entries) ? entries : []) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<CombatReadinessHistoryEntry>;
    if (typeof e.date !== 'string' || !isIsoDate(e.date)) continue;
    if (!isFiniteNumber(e.score)) continue;
    if (typeof e.level !== 'string' || !READINESS_LEVELS.has(e.level)) continue;
    byDate.set(e.date, {
      date: e.date,
      score: clamp(e.score, 0, 100),
      level: e.level as CombatReadinessLevel,
    });
  }
  return [...byDate.values()]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(-COMBAT_READINESS_HISTORY_CAP);
}

/**
 * История чек-инов из storage (журнал прошлых дней, не «действует сегодня»).
 * Чистое чтение без часов/RNG: битый JSON → [], невалидные записи
 * отбрасываются, балл клампится 0..100, дубли дат схлопываются (последняя
 * запись побеждает), порядок по возрастанию даты, хвост ≤ CAP. Не бросает.
 */
export function loadCombatReadinessHistory(
  storage: CombatReadinessStorage | null = defaultStorage(),
): CombatReadinessHistoryEntry[] {
  if (!storage) return [];
  let raw: string | null = null;
  try {
    raw = storage.getItem(COMBAT_READINESS_HISTORY_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  return normalizeCombatReadinessHistory(parsed);
}

/**
 * Дописать/обновить запись истории по дате (та же дата заменяется), порядок
 * по возрастанию, хвост ≤ CAP. Использует ТОЛЬКО переданный storage и
 * best-effort: сбой истории не должен ломать основное сохранение чек-ина.
 */
function appendCombatReadinessHistory(storage: CombatReadinessStorage, record: CombatReadinessCheckin): void {
  try {
    if (typeof storage.setItem !== 'function') return;
    const verdict = evaluateCombatReadiness(record);
    const entry: CombatReadinessHistoryEntry = {
      date: record.date,
      score: verdict.score,
      level: verdict.level,
    };
    const byDate = new Map<string, CombatReadinessHistoryEntry>();
    for (const e of loadCombatReadinessHistory(storage)) byDate.set(e.date, e);
    byDate.set(entry.date, entry);
    const next = [...byDate.values()]
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .slice(-COMBAT_READINESS_HISTORY_CAP);
    storage.setItem(COMBAT_READINESS_HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* история — best-effort: основной чек-ин уже сохранён */
  }
}

/** Сохранить чек-ин на дату (по умолчанию — сегодня). Возвращает запись или null. */
export function saveCombatReadiness(
  checkin: CombatReadinessCheckin,
  storage: CombatReadinessStorage | null = defaultStorage(),
  today: string = localIsoDate(),
): CombatReadinessCheckin | null {
  if (!storage || typeof storage.setItem !== 'function' || !checkin) return null;
  if (
    !isFiniteNumber(checkin.sleepHours) ||
    !isFiniteNumber(checkin.soreness010) ||
    !isFiniteNumber(checkin.energy010) ||
    !isFiniteNumber(checkin.stress010)
  )
    return null;
  // Храним и возвращаем клампнутую запись: источник истины — допустимый диапазон,
  // а не то, что ввели/оставили в localStorage.
  const record: CombatReadinessCheckin = clampCheckin(checkin, today);
  try {
    storage.setItem(COMBAT_READINESS_KEY, JSON.stringify(record));
  } catch {
    return null;
  }
  appendCombatReadinessHistory(storage, record);
  return record;
}

/** Убрать чек-ин (план снова собирается без коррекции). */
export function clearCombatReadiness(storage: CombatReadinessStorage | null = defaultStorage()): void {
  if (!storage || typeof storage.removeItem !== 'function') return;
  // История — журнал прошлых дней, очистка сегодняшнего чек-ина её не стирает.
  try {
    storage.removeItem(COMBAT_READINESS_KEY);
  } catch {
    /* ignore */
  }
}

const roundCombatLoad = (weight: number): number => {
  const step = weight < 20 ? 0.5 : 2.5;
  return Math.round(weight / step) * step;
};

/** Вес только вниз и только плавно: множитель 1 не переокругляет исходный вес. */
function scaleLoad(weight: number, multiplier: number): number {
  if (!(weight > 0) || multiplier >= 1) return weight;
  return Math.min(weight, Math.max(0, roundCombatLoad(weight * multiplier)));
}

function shiftRir(rir: unknown, shift: number): number {
  const base = isFiniteNumber(rir) ? rir : 2;
  return Math.min(4, Math.max(0, base + shift));
}

/** Календарная разница дат в днях: локальные полуночи, округление гасит DST-час. */
function daysBetweenIso(fromIso: string, toIso: string): number | null {
  if (!isIsoDate(fromIso) || !isIsoDate(toIso)) return null;
  const from = parseLocalIsoDate(fromIso);
  const to = parseLocalIsoDate(toIso);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/**
 * 1-based неделя плана, которую тренирует атлет сегодня:
 * `floor(daysBetween(startDate, today) / 7) + 1`, клампится в 1..weeksData.length.
 * Нет валидного startDate — неделя 1; план ещё не начат — тоже неделя 1.
 */
function targetWeekIndex(plan: CombatPlan, today: string): number {
  const total = plan.weeksData.length;
  const startDate = plan.inputSnapshot?.startDate;
  const days = typeof startDate === 'string' && startDate ? daysBetweenIso(startDate, today) : null;
  if (days === null) return 1;
  return clamp(Math.floor(days / 7) + 1, 1, total);
}

/** Делод/тапер: снижение объёма уже запланировано, чек-ин туда не вмешивается. */
const isDeloadOrTaper = (wk: CombatWeek | undefined): boolean =>
  !!wk && (wk.deload === true || wk.taper === true || wk.phase === 'deload' || wk.phase === 'taper');

/**
 * Применить чек-ин/вердикт к плану (in-place). Возвращает вердикт, если
 * коррекция была применена, иначе null:
 *  • план уже скорректирован (`readinessApplied`) → null, повторной резки нет;
 *  • чек-ин/вердикт не на сегодняшнюю дату → null и план не меняется;
 *  • меняется ТОЛЬКО ближайшая/текущая неделя (`appliedWeek`), остальные —
 *    байт-в-байт; делод/тапер этой недели → план не меняется, причина в `notes`;
 *  • зелёная зона → identity (вердикт возвращается, изменений нет);
 *  • тестовая неделя (`provenanceSource: 'combat-test-week'`) не трогается:
 *    сингл RIR1 — замер 1ПМ, а не рабочая нагрузка.
 *
 * Инварианты: вес не растёт, подходов не становится больше, RIR не падает и не
 * превышает 4; `ex.sets === ex.workSets.length`; разминка не меняется.
 */
export function applyCombatReadiness(
  plan: CombatPlan,
  checkinOrVerdict: CombatReadinessCheckin | CombatReadinessVerdict,
  today: string = localIsoDate(),
): CombatReadinessVerdict | null {
  if (!plan?.weeksData?.length || !checkinOrVerdict) return null;
  // Идемпотентность: чек-ин уже применён к этому плану — второй раз не режем.
  if (plan.readinessApplied === true) return null;

  let verdict: CombatReadinessVerdict;
  if (isVerdict(checkinOrVerdict)) {
    // Вердикт действует только на свою дату; без даты не применяется вовсе.
    // Иначе yesterday-«красная» зона тянула бы сегодняшнюю тренировку.
    if (checkinOrVerdict.date !== today) return null;
    verdict = checkinOrVerdict;
  } else {
    if (checkinOrVerdict.date !== today) return null;
    verdict = evaluateCombatReadiness(checkinOrVerdict);
  }
  if (verdict.level === 'green') return verdict;

  const appliedWeek = targetWeekIndex(plan, today);
  const week = plan.weeksData[appliedWeek - 1];
  if (!week) return null;
  if (isDeloadOrTaper(week)) {
    // План не трогаем, но причина видна вызывающему: это не «чек-ин не нужен»,
    // а «на этой неделе снижение объёма уже запланировано».
    return {
      ...verdict,
      notes: [
        ...verdict.notes,
        `Неделя ${appliedWeek}: делод/тапер — снижение объёма уже запланировано, чек-ин не применён.`,
      ],
    };
  }

  let applied = false;
  for (const sess of week.sessions || []) {
    for (const ex of sess.exercises || []) {
      // G2-тест: сингл RIR1 — замер 1ПМ, чек-ин его не режет и RIR не двигает.
      if (ex.provenanceSource === 'combat-test-week') continue;
      applied = true;
      const workSets = Array.isArray(ex.workSets) ? ex.workSets : [];
      if (workSets.length === 0) {
        ex.rir = shiftRir(ex.rir, verdict.rirShift);
        if (ex.weight > 0) ex.weight = scaleLoad(ex.weight, verdict.loadMultiplier);
        continue;
      }
      // Убираем С КОНЦА: первые подходы (топ-сет/база) важнее, последние —
      // добивочные. Пол — 1 подход даже в красной зоне.
      const keep = Math.max(1, Math.round(workSets.length * verdict.volumeMultiplier));
      const kept = workSets.slice(0, keep).map((s) => ({
        ...s,
        rir: shiftRir(s.rir, verdict.rirShift),
        weight: scaleLoad(s.weight, verdict.loadMultiplier),
      }));
      ex.workSets = kept;
      ex.sets = kept.length;
      ex.rir = shiftRir(ex.rir, verdict.rirShift);
      if (ex.weight > 0) ex.weight = scaleLoad(ex.weight, verdict.loadMultiplier);
    }
  }
  if (!applied) return null;
  // Флаг ставится только при реальной коррекции — второй finalize увидит его
  // и не срежет план ещё раз.
  plan.readinessApplied = true;
  return { ...verdict, appliedWeek };
}
