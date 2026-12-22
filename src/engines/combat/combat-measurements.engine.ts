/**
 * combat-measurements.engine.ts — замеры, журналы и скрининги (E8).
 *
 * Правило проекта: числовая научная константа либо имеет проверяемый источник,
 * либо её нет в коде. Каждый порог ниже подписан PMID; уровень проверки указан
 * явно, потому что у части источников abstract не перечисляет числа.
 *
 * Проверено через PubMed E-utilities (esummary + efetch abstracts), 2026-09.
 */

import type { SparringLoad } from './combat-sparring.engine';
import { loadCardioLog, estimateCardioEntryKcal, type CardioLogEntry } from '../lms/cardio-diary.engine';
import { localIsoDate } from '../../core/local-date';
import { ruCount } from '../ru-plural';
import { getCombatStyleVariant, variantTestIds } from './combat-discipline-variants';

// ─── 8.1 Журнал веса ───────────────────────────────────────────────────────

export const COMBAT_WIGHINS_KEY = 'he_combat_weighins_v1';
/** 180 записей ≈ 6 месяцев ежедневного веса. */
export const COMBAT_WIGHINS_CAP = 180;

export interface WeighIn {
  /** YYYY-MM-DD */
  date: string;
  weightKg: number;
  note?: string;
}

const isIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const num = (v: unknown): number | null => (typeof v === 'number' && isFinite(v) ? v : null);

function readStore<T>(key: string): T[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const p = JSON.parse(raw);
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

/** Объектный раннер: журналы выше массивы, а переопределения входов — объект. */
function readJsonObject(key: string): Record<string, unknown> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const p = JSON.parse(raw);
    return p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeJsonObject(key: string, obj: Record<string, unknown>): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(obj));
    return true;
  } catch {
    return false;
  }
}

function writeStore(key: string, rows: unknown[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

function validWeighIn(r: any): WeighIn | null {
  if (!r || !isIso(r.date)) return null;
  const w = num(r.weightKg);
  if (w === null || w < 20 || w > 400) return null;
  return { date: r.date, weightKg: w, note: typeof r.note === 'string' ? r.note.slice(0, 200) : undefined };
}

/** Чистка формы + кап. Одна запись на дату: более поздняя перезаписывает. */
export function normalizeWeighIns(rows: any[]): WeighIn[] {
  const byDate = new Map<string, WeighIn>();
  for (const r of rows) {
    const v = validWeighIn(r);
    if (v) byDate.set(v.date, v);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-COMBAT_WIGHINS_CAP);
}

export function loadWeighIns(): WeighIn[] {
  return normalizeWeighIns(readStore<any>(COMBAT_WIGHINS_KEY));
}

/** true — запись реально дошла до хранилища. */
export function addWeighIn(date: string, weightKg: number, note?: string): boolean {
  const v = validWeighIn({ date, weightKg, note });
  if (!v) return false;
  return writeStore(COMBAT_WIGHINS_KEY, normalizeWeighIns([...readStore<any>(COMBAT_WIGHINS_KEY), v]));
}

export function removeWeighIn(date: string): boolean {
  if (!isIso(date)) return false;
  return writeStore(
    COMBAT_WIGHINS_KEY,
    readStore<any>(COMBAT_WIGHINS_KEY).filter((r: any) => r?.date !== date),
  );
}

export interface WeighTrajectory {
  first: number;
  last: number;
  /** кг за неделю, положительное = идёт на сгон. */
  perWeek: number;
  days: number;
  level: 'cutting' | 'holding' | 'gaining';
  source: string;
}

/**
 * Траектория по журналу веса. Скорость считается по первым и последним
 * точкам, а не по двум соседним: соседние замеры шумны (вода, еда, сон).
 */
export function weighTrajectory(rows: WeighIn[]): WeighTrajectory | null {
  if (rows.length < 2) return null;
  const first = rows[0].weightKg;
  const last = rows[rows.length - 1].weightKg;
  const days = Math.max(1, Math.round((Date.parse(rows[rows.length - 1].date) - Date.parse(rows[0].date)) / 86400000));
  const perWeek = ((first - last) / days) * 7;
  // допуск на погрешность float: 0.3 кг/нед может посчитаться как 0.2999999
  const EPS = 1e-6;
  const level: WeighTrajectory['level'] =
    perWeek >= 0.3 - EPS ? 'cutting' : perWeek <= -0.3 + EPS ? 'gaining' : 'holding';
  return { first, last, perWeek, days, level, source: 'журнал веса' };
}

export interface CutDeviation {
  /** Фактический вес, кг. */
  actualKg: number | null;
  /** Целевой вес на сегодня по линейной траектории от старта к цели. */
  plannedKg: number | null;
  /** Факт минус план, кг (положительное = отстаём от графика). */
  deltaKg: number | null;
  level: 'ahead' | 'on_track' | 'behind' | 'unknown';
  note: string;
}

/** Отклонение от плана сгона: сравниваем факт с линией «старт → цель». */
export function cutDeviation(
  rows: WeighIn[],
  opts: { startKg?: number | null; targetKg?: number | null; weeks?: number | null; today?: string },
): CutDeviation {
  const latest = rows.length ? rows[rows.length - 1] : null;
  const actual = latest ? latest.weightKg : null;
  const { startKg, targetKg, weeks, today } = opts;
  if (actual === null || typeof startKg !== 'number' || typeof targetKg !== 'number' || !(startKg > targetKg)) {
    return {
      actualKg: actual,
      plannedKg: null,
      deltaKg: null,
      level: 'unknown',
      note: 'Для сравнения с планом нужны вес на старте и вес категории.',
    };
  }
  if (typeof weeks !== 'number' || weeks <= 0) {
    return {
      actualKg: actual,
      plannedKg: null,
      deltaKg: null,
      level: 'unknown',
      note: 'Не задан срок сгона — график не построить.',
    };
  }
  const totalWeeks = Math.max(1, Math.round(weeks));
  // clampDays возвращает ДНИ, поэтому и плановую точку считаем в днях.
  // Раньше делили дни на недели — график получался в 7 раз быстрее и любое
  // отставание помечалось как «опережение».
  const totalDays = totalWeeks * 7;
  const elapsed = clampDays(rows, today, totalWeeks);
  const planned = startKg + (targetKg - startKg) * (elapsed / totalDays);
  const delta = actual - planned;
  const level: CutDeviation['level'] = delta <= -0.5 ? 'ahead' : delta >= 0.5 ? 'behind' : 'on_track';
  return {
    actualKg: actual,
    plannedKg: planned,
    deltaKg: delta,
    level,
    note:
      level === 'ahead'
        ? 'Впереди графика — не ускоряйте сгон, это уходит в мышцы.'
        : level === 'behind'
          ? 'Отстаёте от графика сгона.'
          : 'Идёте по графику.',
  };
}

export interface CutWeightAdvice {
  status: 'no_data' | 'on_track' | 'too_fast' | 'too_slow';
  avg7d: number | null;
  prev7d: number | null;
  /** % массы за неделю (положительное = идёт сгон). */
  weeklyChangePct: number | null;
  targetRatePctPerWeek: number;
  advice: string;
  /** Одна переменная за раз (прецедент BB prepWeightAdvice). */
  action: { kind: 'calories' | 'cardio' | 'none'; delta?: number };
}

/**
 * P1-28: совет по темпу сгона из журнала веса — средние за 7 дней против
 * предыдущих 7 (шум воды сглажен), одна переменная за раз. В тапере/файт-вике
 * коррекции запрещены (вес уже управляется протоколом).
 */
export function cutWeightAdvice(
  rows: WeighIn[],
  opts?: {
    today?: string;
    sex?: 'male' | 'female';
    goalRatePctPerWeek?: number;
    phase?: 'prep' | 'taper' | 'fight_week' | null;
  },
): CutWeightAdvice {
  const target =
    typeof opts?.goalRatePctPerWeek === 'number' && Number.isFinite(opts.goalRatePctPerWeek)
      ? opts.goalRatePctPerWeek
      : opts?.sex === 'female'
        ? 0.4
        : 0.5;
  const base: CutWeightAdvice = {
    status: 'no_data',
    avg7d: null,
    prev7d: null,
    weeklyChangePct: null,
    targetRatePctPerWeek: target,
    advice: '',
    action: { kind: 'none' },
  };
  if (!Array.isArray(rows) || rows.length < 4) {
    return { ...base, advice: 'Для авто-совета по темпу нужно ≥4 записей веса (ведите журнал).' };
  }
  if (opts?.phase === 'taper' || opts?.phase === 'fight_week') {
    return {
      ...base,
      status: 'on_track',
      advice: 'Тапер/файт-вик: вес управляется протоколом — калории и кардио не корректируем.',
    };
  }
  const t = opts?.today && isIso(opts.today) ? Date.parse(opts.today) : Date.now();
  const day = 86400000;
  const mean = (arr: WeighIn[]) => arr.reduce((a, r) => a + r.weightKg, 0) / Math.max(1, arr.length);
  const recent = rows.filter((r) => {
    const d = Date.parse(r.date);
    return isFinite(d) && d <= t && d >= t - 7 * day;
  });
  const prev = rows.filter((r) => {
    const d = Date.parse(r.date);
    return isFinite(d) && d < t - 7 * day && d >= t - 14 * day;
  });
  if (recent.length < 2 || prev.length < 2) {
    return {
      ...base,
      advice: 'Недостаточно данных за 14 дней (нужно ≥2 записи в каждой неделе) — продолжайте журнал.',
    };
  }
  const avg7d = Math.round(mean(recent) * 10) / 10;
  const prev7d = Math.round(mean(prev) * 10) / 10;
  const weeklyChangePct = prev7d > 0 ? Math.round(((prev7d - avg7d) / prev7d) * 100 * 10) / 10 : null;
  if (weeklyChangePct == null) return { ...base, advice: 'Недостаточно данных для расчёта темпа.' };
  const diff = weeklyChangePct - target;
  if (diff > 0.25) {
    return {
      status: 'too_fast',
      avg7d,
      prev7d,
      weeklyChangePct,
      targetRatePctPerWeek: target,
      advice: `Темп ${weeklyChangePct}%/нед выше цели ${target}% — риск потери мышц: +150 ккал ИЛИ −20 мин кардио (одна переменная).`,
      action: { kind: 'calories', delta: 150 },
    };
  }
  if (diff < -0.25) {
    return {
      status: 'too_slow',
      avg7d,
      prev7d,
      weeklyChangePct,
      targetRatePctPerWeek: target,
      advice: `Темп ${weeklyChangePct}%/нед ниже цели ${target}% — −150 ккал ИЛИ +20 мин кардио (одна переменная).`,
      action: { kind: 'calories', delta: -150 },
    };
  }
  return {
    status: 'on_track',
    avg7d,
    prev7d,
    weeklyChangePct,
    targetRatePctPerWeek: target,
    advice: `Темп ${weeklyChangePct}%/нед — по цели ${target}%, ничего не меняем.`,
    action: { kind: 'none' },
  };
}

function clampDays(rows: WeighIn[], today: string | undefined, totalWeeks: number): number {
  const start = rows.length ? Date.parse(rows[0].date) : NaN;
  if (!isFinite(start)) return 0;
  const end = isIso(today) ? Date.parse(today) : Date.now();
  const days = (end - start) / 86400000;
  return Math.max(0, Math.min(totalWeeks * 7, days));
}

// ─── 8.2 Журнал спарринга ─────────────────────────────────────────────────

export const COMBAT_SPARRING_KEY = 'he_combat_sparring_v1';
export const COMBAT_SPARRING_CAP = 200;

export type SparType = 'hard' | 'tech' | 'wrestling' | 'conditioning';

export interface SparringEntry {
  date: string;
  type: SparType;
  rounds: number;
  /** Длительность раунда, мин. */
  roundMinutes: number;
  /** RPE сессии, 1-10 (спарринг, не общий тренировочный). */
  rpe?: number;
  note?: string;
}

function validSpar(r: any): SparringEntry | null {
  if (!r || !isIso(r.date)) return null;
  const type = r.type;
  if (type !== 'hard' && type !== 'tech' && type !== 'wrestling' && type !== 'conditioning') return null;
  const rounds = num(r.rounds);
  if (rounds === null || rounds < 1 || rounds > 15) return null;
  const rm = num(r.roundMinutes);
  if (rm === null || rm < 1 || rm > 15) return null;
  const rpe = num(r.rpe);
  return {
    date: r.date,
    type,
    rounds,
    roundMinutes: rm,
    rpe: rpe !== null && rpe >= 1 && rpe <= 10 ? rpe : undefined,
    note: typeof r.note === 'string' ? r.note.slice(0, 200) : undefined,
  };
}

export function normalizeSparring(rows: any[]): SparringEntry[] {
  const seen = new Set<string>();
  const out: SparringEntry[] = [];
  for (const r of rows || []) {
    const v = validSpar(r);
    if (!v) continue;
    // одна сессия на дату+тип: повторная правка заменяет запись
    const k = `${v.date}|${v.type}`;
    if (seen.has(k)) {
      const i = out.findIndex((x) => `${x.date}|${x.type}` === k);
      if (i >= 0) out[i] = v;
      continue;
    }
    seen.add(k);
    out.push(v);
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out.slice(-COMBAT_SPARRING_CAP);
}

export function loadSparring(): SparringEntry[] {
  return normalizeSparring(readStore<any>(COMBAT_SPARRING_KEY));
}

export function addSparring(
  date: string,
  type: SparType,
  rounds: number,
  roundMinutes: number,
  rpe?: number,
  note?: string,
): boolean {
  const v = validSpar({ date, type, rounds, roundMinutes, rpe, note });
  if (!v) return false;
  return writeStore(COMBAT_SPARRING_KEY, normalizeSparring([...readStore<any>(COMBAT_SPARRING_KEY), v]));
}

export function removeSparring(date: string, type: SparType): boolean {
  if (!isIso(date)) return false;
  return writeStore(
    COMBAT_SPARRING_KEY,
    readStore<any>(COMBAT_SPARRING_KEY).filter((r: any) => !(r?.date === date && r?.type === type)),
  );
}

/**
 * Кумулятивная нагрузка спарринга = RPE × минуты (session-RPE, PMID 28933715:
 * корреляция session-RPE с HR-методами r=0.52-0.86; PMID 24570606: RPE,
 * снятый через 10 минут, не отличается от 30-минутного).
 *
 * Если RPE не внесён, нагрузка НЕ считается — нулевая нагрузка была бы
 * выдумкой («спарринг прошёл, но ничего не нагрузил»).
 */
export function sparringSessionLoad(e: SparringEntry): number | null {
  if (typeof e.rpe !== 'number') return null;
  return Math.round(e.rpe * e.rounds * e.roundMinutes);
}

export interface SparringSummary {
  sessions: number;
  /** Суммарная нагрузка, где RPE известен. */
  load: number;
  /** Сессии без RPE — их нагрузку мы НЕ знаем. */
  missingRpe: number;
  hardSessions: number;
  notes: string[];
  source: string;
}

export function sparringSummary(rows: SparringEntry[]): SparringSummary {
  let load = 0,
    missingRpe = 0,
    hard = 0;
  for (const e of rows) {
    const l = sparringSessionLoad(e);
    if (l === null) missingRpe++;
    else load += l;
    if (e.type === 'hard') hard++;
  }
  const notes: string[] = [];
  if (missingRpe)
    notes.push(
      `RPE не внесён в ${missingRpe} сессиях — их нагрузка не посчитана (снимите RPE через 10 мин после сессии).`,
    );
  if (hard >= 2) notes.push('Интенсивных спаррингов 2+ за окно — риск перетренированности, следите за общим объёмом.');
  return { sessions: rows.length, load, missingRpe, hardSessions: hard, notes, source: 'PMID 28933715 (session-RPE)' };
}

/**
 * Журнал → агрегат для sparringToOutsideLoad. Окно — последние 7 дней от
 * `today`. Спарринг попадает в «внешнюю» нагрузку ОТДЕЛЬНО от зала, чтобы
 * спарринг нельзя было случайно посчитать дважды.
 */
export function sparringJournalToLoad(rows: SparringEntry[], today: string | null | undefined): SparringLoad | null {
  const ref = isIso(today) ? Date.parse(today) : Date.now();
  const inWeek = rows.filter((r) => {
    const d = Date.parse(r.date);
    return isFinite(d) && d <= ref && d >= ref - 6 * 86400000;
  });
  if (!inWeek.length) return null;
  const hard = inWeek.filter((r) => r.type === 'hard');
  const hardDays = hard.map((r) => weekdayMon0(r.date));
  // P1-18: средняя фактическая длительность (rounds×roundMinutes) вместо фабричных 90/60/75/40
  const durs = inWeek
    .map((r) => (Number(r.rounds) > 0 && Number(r.roundMinutes) > 0 ? Number(r.rounds) * Number(r.roundMinutes) : null))
    .filter((x): x is number => x != null && x > 0);
  const avgDurationMin = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : undefined;
  return {
    hardSparSessions: hard.length,
    techSparSessions: inWeek.filter((r) => r.type === 'tech').length,
    wrestlingSessions: inWeek.filter((r) => r.type === 'wrestling').length,
    conditioningSessions: inWeek.filter((r) => r.type === 'conditioning').length,
    hardDays: hardDays.length ? [...new Set(hardDays)] : undefined,
    ...(avgDurationMin ? { avgDurationMin } : {}),
  } as SparringLoad;
}

function weekdayMon0(iso: string): number {
  const d = new Date(iso + 'T00:00:00Z');
  if (!isFinite(d.getTime())) return 0;
  return (d.getUTCDay() + 6) % 7; // Пн=0
}

// ─── 8.3 Журнал силы хвата (кистевой динамометр) ────────────────────────────
//
// ЧЕСТНО ПРО ИСТОЧНИК. Собственных нормативов силы хвата для
// единоборств найти не удалось: websearch в этой сессии отдавал 403. Поэтому
// ВЕРДИКТ здесь строится только от собственного пика спортсмена — чужой
// норматив не подставляется.
//
// ОРИЕНТИР (не норма) при этом есть: опубликованные значения P50 для
// общей популяции, PMID 34330493 (n=3803, 6–64 лет, динамометр с
// регулируемым хватом): мужчины ~43.0 кг на пике 26–33 лет, женщины
// ~26.0 кг на пике 25–33. Это ориентир для контекста, а не гейт: выборка
// колумбийская, не спортсмены, и авторы прямо пишут, что HGS следует
// интерпретировать по региону и этносе.

export const GRIP_P50_REF_MALE = 43.0;
export const GRIP_P50_REF_FEMALE = 26.0;

/**
 * Возраст пика — РАЗНЫЙ у полов, и это прямо в абстракте источника:
 * «In men, HGS peaked at 26-33 years (~43.0 kg in P50) … in females, where
 * this value peaked at ages 25-33 (~26.0 kg in P50)» (PMID 34330493).
 * Раньше здесь была одна строка «пик 26–33 года», из-за чего женщинам
 * показывался мужской пик.
 */
export const GRIP_P50_AGE_MALE = 'пик 26–33 года';
export const GRIP_P50_AGE_FEMALE = 'пик 25–33 года';

/** @deprecated Держит ТОЛЬКО мужской пик — брать по полу, через `gripP50Ref().age`. */
export const GRIP_P50_AGE = GRIP_P50_AGE_MALE;

export const GRIP_P50_SOURCE =
  'P50 общей популяции (Колумбия), n=3803, 6–64 года: мужчины ~43.0 кг (пик 26–33 года), женщины ~26.0 кг (пик 25–33 года) — PMID 34330493. Ориентир, не норма для единоборств';

/** Ориентир P50 по полу. `null` — пол не внесён, сравнивать не с чем. */
export function gripP50Ref(sex: string | null | undefined): { kg: number; age: string; source: string } | null {
  if (sex === 'female' || sex === 'ж')
    return { kg: GRIP_P50_REF_FEMALE, age: GRIP_P50_AGE_FEMALE, source: GRIP_P50_SOURCE };
  if (sex === 'male' || sex === 'м') return { kg: GRIP_P50_REF_MALE, age: GRIP_P50_AGE_MALE, source: GRIP_P50_SOURCE };
  return null;
}

export const COMBAT_GRIP_KEY = 'he_combat_grip_kg_v1';
/** 240 записей ≈ 4 месяца замеров обеих рук через день. */
export const COMBAT_GRIP_CAP = 240;

/**
 * Асимметрия L/R, при которой стоит присмотреться. ИНЖЕНЕРНЫЙ порог
 * приложения, а не валидированный клинический cut-off: он показывает
 * «руки заметно разошлись, проверьте хват и цепь слабой руки», но диагноза
 * не ставит.
 */
export const GRIP_ASYMMETRY_NOTICE_PCT = 10;

export type GripHand = 'L' | 'R';

export interface GripEntry {
  date: string;
  hand: GripHand;
  gripKg: number;
  note?: string;
}

export const GRIP_SOURCE =
  'Собственный пик спортсмена, без популяционной нормы: нормативы силы хвата для единоборств не подтверждены (websearch 403, 2026-09)';

function validGrip(r: any): GripEntry | null {
  if (!r || !isIso(r.date)) return null;
  const hand: GripHand | null = r.hand === 'R' ? 'R' : r.hand === 'L' ? 'L' : null;
  if (!hand) return null;
  const kg = num(r.gripKg);
  // нижняя граница отсекает мусор и нули, верхняя — шире человеческой руки
  if (kg === null || kg < 10 || kg > 120) return null;
  return { date: r.date, hand, gripKg: kg, note: typeof r.note === 'string' ? r.note.slice(0, 200) : undefined };
}

export function normalizeGrip(rows: any[]): GripEntry[] {
  const byKey = new Map<string, GripEntry>();
  for (const r of rows || []) {
    const v = validGrip(r);
    if (v) byKey.set(`${v.date}|${v.hand}`, v);
  }
  return [...byKey.values()]
    .sort((a, b) => (a.date === b.date ? a.hand.localeCompare(b.hand) : a.date.localeCompare(b.date)))
    .slice(-COMBAT_GRIP_CAP);
}

export function loadGrip(): GripEntry[] {
  return normalizeGrip(readStore<any>(COMBAT_GRIP_KEY));
}

export function addGrip(date: string, hand: GripHand, gripKg: number, note?: string): boolean {
  const v = validGrip({ date, hand, gripKg, note });
  if (!v) return false;
  return writeStore(COMBAT_GRIP_KEY, normalizeGrip([...readStore<any>(COMBAT_GRIP_KEY), v]));
}

export function removeGrip(date: string, hand: GripHand): boolean {
  if (!isIso(date)) return false;
  return writeStore(
    COMBAT_GRIP_KEY,
    readStore<any>(COMBAT_GRIP_KEY).filter((r: any) => !(r?.date === date && r?.hand === hand)),
  );
}

export type GripLevel = 'no_data' | 'one_hand' | 'ok' | 'asym' | 'dropped';

export interface GripSummary {
  bestL: number | null;
  bestR: number | null;
  latestL: number | null;
  latestR: number | null;
  /** асимметрия пиков, % от большей руки. */
  asymmetryPct: number | null;
  /** сколько % от своего пика теряет самая слабая рука на последнем замере. */
  dropFromPeakPct: number | null;
  level: GripLevel;
  /** человеческая строка, без диагнозов. */
  note: string;
  source: string;
}

/**
 * Сводка по хвату от СОБСТВЕННОГО пика, а не от чужой нормы.
 * Одна рука — уровень не оцениваем: асимметрию без второй руки не считаем.
 */
export function gripSummary(rows: GripEntry[]): GripSummary {
  const left = rows.filter((r) => r.hand === 'L');
  const right = rows.filter((r) => r.hand === 'R');
  const bestL = left.length ? Math.max(...left.map((r) => r.gripKg)) : null;
  const bestR = right.length ? Math.max(...right.map((r) => r.gripKg)) : null;
  const latestL = left.length ? left[left.length - 1].gripKg : null;
  const latestR = right.length ? right[right.length - 1].gripKg : null;

  const base: GripSummary = {
    bestL,
    bestR,
    latestL,
    latestR,
    asymmetryPct: null,
    dropFromPeakPct: null,
    level: 'no_data',
    note: 'Нет замеров хвата.',
    source: GRIP_SOURCE,
  };
  if (bestL === null && bestR === null) return base;
  if (bestL === null || bestR === null) {
    return { ...base, level: 'one_hand', note: 'Замер только одной руки — асимметрию не считаем.' };
  }

  const maxPeak = Math.max(bestL, bestR);
  const asymmetryPct = maxPeak > 0 ? Math.round((Math.abs(bestL - bestR) / maxPeak) * 1000) / 10 : null;
  // PRO-3: «ниже СВОЕГО пика» — значит делитель обязан быть пик ИМЕННО той руки,
  // которая сейчас слабее. Раньше знаменателем был max(bestL,bestR) — пик
  // СИЛЬНОЙ руки, и план честно печатал «−24%» при реальных −5% от своего пика.
  const worstIsLeft = (latestL as number) <= (latestR as number);
  const worstPeak = worstIsLeft ? bestL : bestR;
  const worstLatest = Math.min(latestL as number, latestR as number);
  const dropFromPeakPct = worstPeak > 0 ? Math.round(((worstPeak - worstLatest) / worstPeak) * 1000) / 10 : null;

  let level: GripLevel = 'ok';
  let note = 'Хват держится у своего пика.';
  if (asymmetryPct !== null && asymmetryPct >= GRIP_ASYMMETRY_NOTICE_PCT) {
    level = 'asym';
    note = `Пики рук разошлись на ${asymmetryPct}% — проверьте хват и цепь слабой руки.`;
  } else if (dropFromPeakPct !== null && dropFromPeakPct >= 15) {
    level = 'dropped';
    note = `${worstIsLeft ? 'Левая' : 'Правая'} рука на ${dropFromPeakPct}% ниже своего пика (${worstLatest} vs ${worstPeak}кг) — похоже на уход формы.`;
  }
  return { bestL, bestR, latestL, latestR, asymmetryPct, dropFromPeakPct, level, note, source: GRIP_SOURCE };
}

// ─── 8.6 Градуированный RTP после сотрясения ────────────────────────────────
//
// ЧТО ПОДТВЕРЖДЕНО ИСТОЧНИКАМИ (все PMID проверены через PubMed efetch):
//
//   • Единоборства — ДОКУМЕНТИРОВАННЫЙ ПРОБЕЛ: «в отличие от большинства
//     профессиональных контактных видов спорта, для единоборств НЕТ
//     одобренных градуированных протоколов возврата» — PMID 28152320
//     (Phys Sportsmed 2017, Nalepa). То есть сами ступени для единоборств
//     не опубликованы.
//   • Ранняя постепенная аэробная активность в пределах 24–72 ч после
//     травмы ускоряет восстановление против покоя — PMID 42379672
//     (Neurol Clin 2026).
//   • У взрослых восстановление чаще всего ~14 сут; исходная тяжесть
//     симптомов — самый сильный предиктор длительности — PMID 42379672.
//   • Длительность протоколов RTP в контактных видах спорта 5–21 сутки,
//     типичная — 7 суток; самый частый режим ограничения — «не в тот же
//     день» — PMID 41557117 (систематический обзор, 19 исследований).
//
// ЧЕСТНО ПРО СТУПЕНИ. Числа выше — источник. Последовательность ступеней
// ниже — СТРУКТУРА ПРИЛОЖЕНИЯ, а не цитата: для единоборств опубликованных
// ступеней нет (см. PMID 28152320). Поэтому она помечена как инженерная и
// не выдаётся за протокол. Гейты (не в тот же день, одна ступень в сутки,
// симптомы держат ступень) — следствия перечисленных выше данных.

/** Ранняя аэробная активность: 24–72 ч после травмы (PMID 42379672). */
export const RTP_EARLY_AEROBIC_FROM_H = 24;
export const RTP_EARLY_AEROBIC_TO_H = 72;
/** Типичное восстановление взрослых, сут (PMID 42379672). */
export const RTP_TYPICAL_RECOVERY_D = 14;
/** Длительность протоколов RTP, сутки: 5–21, типичная 7 (PMID 41557117). */
export const RTP_DURATION_MIN_D = 5;
export const RTP_DURATION_TYPICAL_D = 7;
export const RTP_DURATION_MAX_D = 21;

export const RTP_SOURCE =
  'PMID 28152320 (единоборства: одобренных градуированных протоколов нет — документированный пробел); PMID 42379672 (24–72 ч ранняя аэробная, ~14 сут восстановление, тяжесть симптомов = предиктор); PMID 41557117 (5–21 сут, типичная 7, «не в тот же день»)';

/** Короткая ссылка на источники — чтобы не печатать числа второй раз на карточке. */
export const RTP_SOURCE_IDS = 'PMID 28152320 · 42379672 · 41557117';

export type RtpStageId = 'rest_light' | 'aerobic' | 'strength' | 'tech' | 'light_contact' | 'full';

export interface RtpStage {
  id: RtpStageId;
  label: string;
  /** минимум суток на ступени — инженерное правило, чтобы не проскочить ступень */
  minDays: number;
}

export const RTP_STAGES: RtpStage[] = [
  { id: 'rest_light', label: 'Покой и лёгкая активность', minDays: 1 },
  { id: 'aerobic', label: 'Аэробная по нагрузке', minDays: 1 },
  { id: 'strength', label: 'Силовая лёгкая, без ударов', minDays: 1 },
  { id: 'tech', label: 'Техника без контакта', minDays: 1 },
  { id: 'light_contact', label: 'Лёгкий контакт', minDays: 1 },
  { id: 'full', label: 'Полный контакт', minDays: 1 },
];

export const RTP_STAGE_BY_ID: Record<RtpStageId, RtpStage> = RTP_STAGES.reduce(
  (a, s) => {
    a[s.id] = s;
    return a;
  },
  {} as Record<RtpStageId, RtpStage>,
);

export const COMBAT_RTP_KEY = 'he_combat_rtp_v1';
/** 60 записей — длинный сдвиг по ступеням с повторами. */
export const COMBAT_RTP_CAP = 60;

export interface RtpLog {
  date: string;
  stage: RtpStageId;
  /** симптомы на этой ступени: есть → ступень не засчитывается */
  symptomsFree: boolean;
  note?: string;
}

function validRtp(r: any): RtpLog | null {
  if (!r || !isIso(r.date)) return null;
  const st = (r.stage as string) in RTP_STAGE_BY_ID ? (r.stage as RtpStageId) : null;
  if (!st) return null;
  return {
    date: r.date,
    stage: st,
    symptomsFree: r.symptomsFree === true,
    note: typeof r.note === 'string' ? r.note.slice(0, 200) : undefined,
  };
}

export function normalizeRtp(rows: any[]): RtpLog[] {
  const byKey = new Map<string, RtpLog>();
  for (const r of rows || []) {
    const v = validRtp(r);
    if (v) byKey.set(`${v.date}|${v.stage}`, v);
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-COMBAT_RTP_CAP);
}

export function loadRtp(): RtpLog[] {
  return normalizeRtp(readStore<any>(COMBAT_RTP_KEY));
}

export function addRtp(date: string, stage: RtpStageId, symptomsFree: boolean, note?: string): boolean {
  const v = validRtp({ date, stage, symptomsFree, note });
  if (!v) return false;
  return writeStore(COMBAT_RTP_KEY, normalizeRtp([...readStore<any>(COMBAT_RTP_KEY), v]));
}

export function removeRtp(date: string, stage: RtpStageId): boolean {
  if (!isIso(date)) return false;
  return writeStore(
    COMBAT_RTP_KEY,
    readStore<any>(COMBAT_RTP_KEY).filter((r: any) => !(r?.date === date && r?.stage === stage)),
  );
}

export type RtpStatus = 'no_log' | 'symptoms' | 'stage' | 'complete' | 'no_same_day';

export interface RtpSummary {
  /** последняя ступень, которую прошли без симптомов */
  passedStage: RtpStage | null;
  /** ступень, на которой спортсмен сейчас (следующая) */
  currentStage: RtpStage | null;
  status: RtpStatus;
  /** можно ли сегодня закрыть currentStage */
  canPass: boolean;
  /** почему нельзя — человеческая строка */
  blocked: string | null;
  /** суток с последней записи */
  daysSinceLast: number | null;
  /** ожидаемое окно протокола для справки */
  windowNote: string;
  source: string;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

/**
 * Сводка по градуированному RTP. Гейты следуют источникам:
 * нельзя закрыть ступень в тот же день, что и предыдущую («не в тот же
 * день», PMID 41557117), нельзя перескочить ступень, и симптомы держат
 * текущую ступень (тяжесть симптомов = предиктор длительности, PMID 42379672).
 */
export function rtpSummary(rows: RtpLog[], today: string | null | undefined): RtpSummary {
  const logs = rows.filter((r) => r.symptomsFree);
  const withSymptoms = rows.filter((r) => !r.symptomsFree);
  const lastSymptoms = withSymptoms.length ? withSymptoms[withSymptoms.length - 1] : null;
  const passed = logs.length ? logs[logs.length - 1] : null;
  const lastAny = rows.length ? rows[rows.length - 1] : null;
  const daysSinceLast = lastAny && today ? Math.max(0, daysBetween(lastAny.date, today)) : null;

  const order = RTP_STAGES.map((s) => s.id);
  const nextIdx = passed ? order.indexOf(passed.stage) + 1 : 0;
  const current = nextIdx < order.length ? RTP_STAGE_BY_ID[order[nextIdx]] : null;

  const windowNote = `Окно протокола ${RTP_DURATION_MIN_D}–${RTP_DURATION_MAX_D} сут, типичное ${RTP_DURATION_TYPICAL_D}; восстановление взрослых чаще ~${RTP_TYPICAL_RECOVERY_D} сут.`;
  const base: RtpSummary = {
    passedStage: passed ? RTP_STAGE_BY_ID[passed.stage] : null,
    currentStage: current,
    status: 'no_log',
    canPass: false,
    blocked: null,
    daysSinceLast,
    windowNote,
    source: RTP_SOURCE,
  };
  if (!rows.length) {
    return { ...base, status: 'no_log', blocked: 'Нет записей RTP. Начните с покоя и лёгкой активности.' };
  }
  // симптомы на последней записи — держим ступень
  if (lastSymptoms && (!lastAny || lastSymptoms.date >= lastAny.date)) {
    return {
      ...base,
      status: 'symptoms',
      blocked: 'Симптомы на последней ступени — держим текущий уровень, разговор с врачом.',
    };
  }
  if (!current) {
    return { ...base, status: 'complete', canPass: false, blocked: 'Полный контакт пройден.' };
  }
  // «не в тот же день»
  if (daysSinceLast !== null && daysSinceLast < 1) {
    return { ...base, status: 'no_same_day', blocked: 'Нельзя закрывать следующую ступень в тот же день.' };
  }
  if (daysSinceLast !== null && daysSinceLast < (passed ? RTP_STAGE_BY_ID[passed.stage].minDays : 1)) {
    const need = passed ? RTP_STAGE_BY_ID[passed.stage].minDays : 1;
    return { ...base, status: 'stage', blocked: `Слишком рано: ступень держится минимум ${need} сут.` };
  }
  return { ...base, status: 'stage', canPass: true, blocked: null };
}

/**
 * P1-27: RTP не завершён (начат, но не все ступени пройдены) — гейт для сборки:
 * hard spar запрещён, интенсивность ограничена. Без лога RTP — false (нет контекста).
 */
export function rtpIncomplete(rows: RtpLog[], today?: string | null): boolean {
  if (!Array.isArray(rows) || rows.length === 0) return false;
  const t =
    today ||
    (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();
  try {
    const s = rtpSummary(rows, t);
    return s.currentStage != null; // все ступени пройдены → currentStage null
  } catch {
    return false;
  }
}

export const RTP_EARLY_AEROBIC_NOTE = `Первые 24–72 ч: постепенная аэробная активность ускоряет восстановление, а не покой (PMID 42379672).`;

// ─── 8.5 Журнал тестов (своя динамика, без норм) ────────────────────────────
//
// ЧЕСТНО, ЗАЧЕМ ЭТО. Норм для батареи единоборств не существует, и — важнее —
// источник прямо говорит, что такие тесты НЕ предсказывают распределение
// интенсивности схватки: PMID 41214825 (BMC Sports Sci Med Rehabil 2025, n=16,
// 2988 действий) — специальные тесты коррелируют между собой (анаэробная ↔
// аэробная, ρ 0.73–0.76), но с time-motion профилем боя значимой связи нет
// (ρ −0.46…0.40, p > 0.05). Авторы: ритм схватки задаётся технико-тактической
// динамикой, а не физпоказателями.
//
// ПОЭТОМУ здесь нет ни одной нормы и никакого «прогноза по результату».
// Это дневник собственной формы: спортсмен видит, растёт ли он сам относительно
// себя. Планировать по нему бой нельзя — и это написано прямо на карточке.

export const COMBAT_TESTS_KEY = 'he_combat_tests_v1';
/** 200 записей ≈ длинный цикл наблюдения. */
export const COMBAT_TESTS_CAP = 200;

export type CombatTestId =
  | 'pushup'
  | 'pullup'
  | 'squat_bw'
  | 'standing_long_jump'
  | 'med_ball_throw'
  | 'plank'
  | 'shuttle_4x10'
  | 'field_sjft'
  | 'field_tkd_kick';

export interface CombatTestDef {
  id: CombatTestId;
  label: string;
  unit: string;
  /** 'up' — больше значит лучше, 'down' — меньше (время). */
  direction: 'up' | 'down';
  /** отбраковка мусора: [минимум, максимум] правдоподобного значения. */
  plausible: [number, number];
  /** C-P1-5: честная оговорка дисциплина-специфичного теста (не норматив). */
  caveat?: string;
}

export const COMBAT_TEST_BATTERY: CombatTestDef[] = [
  { id: 'pushup', label: 'Отжимания', unit: 'раз', direction: 'up', plausible: [0, 300] },
  { id: 'pullup', label: 'Подтягивания', unit: 'раз', direction: 'up', plausible: [0, 80] },
  { id: 'squat_bw', label: 'Присед с весом тела', unit: 'раз', direction: 'up', plausible: [0, 200] },
  { id: 'standing_long_jump', label: 'Прыжок в длину', unit: 'см', direction: 'up', plausible: [30, 400] },
  { id: 'med_ball_throw', label: 'Бросок медицинского мяча', unit: 'м', direction: 'up', plausible: [0.5, 30] },
  { id: 'plank', label: 'Планка', unit: 'с', direction: 'up', plausible: [5, 900] },
  { id: 'shuttle_4x10', label: 'Челночный 4×10 м', unit: 'с', direction: 'down', plausible: [10, 90] },
];

/**
 * C-P1-5: дисциплина-специфичные полевые тесты. Они НЕ входят в базовую
 * `COMBAT_TEST_BATTERY` (7 тестов) и подключаются планом только при выбранном
 * `styleVariant`; оговорки источников — часть определения, а не украшение.
 */
export const COMBAT_VARIANT_TEST_BATTERY: CombatTestDef[] = [
  {
    id: 'field_sjft',
    label: 'SJFT (полевой тест борьбы/дзюдо)',
    unit: 'раз',
    direction: 'up',
    plausible: [0, 200],
    caveat: 'Нормативы SJFT опубликованы для дзюдо (мужчины, S57); для других дисциплин — ориентир, не норма.',
  },
  {
    id: 'field_tkd_kick',
    label: 'TKD-кик-тест (10с/30с)',
    unit: 'раз',
    direction: 'up',
    plausible: [0, 200],
    caveat: 'Тест описан для тхэквондо (S58); для кикбоксинга/муай-тай — ориентир, данных мало.',
  },
];

/** Источник для полевой батареи: план, снимок плана или явный вариант/дисциплина. */
export interface CombatFieldBatterySource {
  discipline?: string | null;
  styleVariant?: string | null;
  inputSnapshot?: { discipline?: string | null; styleVariant?: string | null } | null;
}

function appendVariantTestDefs(testIds: readonly string[]): CombatTestDef[] {
  const out = [...COMBAT_TEST_BATTERY];
  const wanted = new Set(testIds);
  for (const def of COMBAT_VARIANT_TEST_BATTERY) {
    if (wanted.has(def.id) && !out.some((t) => t.id === def.id)) out.push(def);
  }
  return out;
}

/**
 * Полевая батарея плана: 7 базовых тестов + дисциплина-специфичные тесты
 * только если `styleVariant` относится к дисциплине плана (`parent === discipline`).
 * Строка-вариант без плана допустима как явный id варианта (`planOrVariant`).
 */
export function combatFieldBatteryFor(
  planOrVariant?: CombatFieldBatterySource | string | null,
  disciplineOverride?: string | null,
): CombatTestDef[] {
  if (typeof planOrVariant === 'string') {
    const info = getCombatStyleVariant(planOrVariant);
    if (!info) return [...COMBAT_TEST_BATTERY];
    if (disciplineOverride && info.parent !== disciplineOverride) return [...COMBAT_TEST_BATTERY];
    return appendVariantTestDefs(info.testIds);
  }
  const src = planOrVariant && typeof planOrVariant === 'object' ? planOrVariant : null;
  if (!src) return [...COMBAT_TEST_BATTERY];
  const snap = src.inputSnapshot && typeof src.inputSnapshot === 'object' ? src.inputSnapshot : null;
  const styleVariant = snap?.styleVariant ?? src.styleVariant ?? null;
  const discipline = src.discipline ?? snap?.discipline ?? disciplineOverride ?? null;
  const info = getCombatStyleVariant(styleVariant);
  if (!info || !discipline || info.parent !== discipline) return [...COMBAT_TEST_BATTERY];
  return appendVariantTestDefs(info.testIds);
}

export const COMBAT_TEST_BY_ID: Record<CombatTestId, CombatTestDef> = [
  ...COMBAT_TEST_BATTERY,
  ...COMBAT_VARIANT_TEST_BATTERY,
].reduce(
  (a, t) => {
    a[t.id] = t;
    return a;
  },
  {} as Record<CombatTestId, CombatTestDef>,
);

/** Оговорки дисциплина-специфичных тестов для styleVariant (пусто — варианта нет). */
export function variantTestCaveat(styleVariant?: string | null): string {
  const out: string[] = [];
  for (const id of variantTestIds(styleVariant)) {
    const caveat = COMBAT_TEST_BY_ID[id as CombatTestId]?.caveat;
    if (caveat && !out.includes(caveat)) out.push(caveat);
  }
  return out.join(' ');
}

/** Оговорка, которая печатается на карточке. Не украшение, а смысл блока. */
export const TEST_BATTERY_CAVEAT =
  'Это ваша собственная динамика, а не норма. По PMID 41214825 специальные тесты не предсказывают распределение интенсивности схватки (p > 0.05) — планировать бой по этим цифрам нельзя.';

export interface TestEntry {
  date: string;
  testId: CombatTestId;
  value: number;
  note?: string;
}

function validTest(r: any): TestEntry | null {
  if (!r || !isIso(r.date)) return null;
  const id = (r.testId as string) in COMBAT_TEST_BY_ID ? (r.testId as CombatTestId) : null;
  if (!id) return null;
  const v = num(r.value);
  if (v === null) return null;
  const [lo, hi] = COMBAT_TEST_BY_ID[id].plausible;
  if (v < lo || v > hi) return null;
  return { date: r.date, testId: id, value: v, note: typeof r.note === 'string' ? r.note.slice(0, 200) : undefined };
}

export function normalizeTests(rows: any[]): TestEntry[] {
  const byKey = new Map<string, TestEntry>();
  for (const r of rows || []) {
    const v = validTest(r);
    if (v) byKey.set(`${v.date}|${v.testId}`, v);
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-COMBAT_TESTS_CAP);
}

export function loadTests(): TestEntry[] {
  return normalizeTests(readStore<any>(COMBAT_TESTS_KEY));
}

export function addTest(date: string, testId: CombatTestId, value: number, note?: string): boolean {
  const v = validTest({ date, testId, value, note });
  if (!v) return false;
  return writeStore(COMBAT_TESTS_KEY, normalizeTests([...readStore<any>(COMBAT_TESTS_KEY), v]));
}

export function removeTest(date: string, testId: CombatTestId): boolean {
  if (!isIso(date)) return false;
  return writeStore(
    COMBAT_TESTS_KEY,
    readStore<any>(COMBAT_TESTS_KEY).filter((r: any) => !(r?.date === date && r?.testId === testId)),
  );
}

export type TestTrend = 'no_data' | 'up' | 'down' | 'flat';

export interface TestLine {
  testId: CombatTestId;
  label: string;
  unit: string;
  latest: number | null;
  best: number | null;
  /** изменение последнего замера относительно собственного лучшего, % */
  vsBestPct: number | null;
  trend: TestTrend;
  count: number;
}

export type TestDirection = 'up' | 'down' | 'mixed' | 'no_data';

export interface TestBattery {
  lines: TestLine[];
  /** сводное направление формы по всем тестам, у которых есть динамика */
  direction: TestDirection;
  testsWithData: number;
  note: string;
  caveat: string;
}

/** Линия по одному тесту: последний, лучший и отклонение от своего пика. */
export function testLine(rows: TestEntry[], testId: CombatTestId): TestLine {
  const def = COMBAT_TEST_BY_ID[testId];
  const mine = rows.filter((r) => r.testId === testId);
  if (!mine.length) {
    return {
      testId,
      label: def.label,
      unit: def.unit,
      latest: null,
      best: null,
      vsBestPct: null,
      trend: 'no_data',
      count: 0,
    };
  }
  const latest = mine[mine.length - 1].value;
  const best = def.direction === 'down' ? Math.min(...mine.map((r) => r.value)) : Math.max(...mine.map((r) => r.value));
  const vsBestPct = best > 0 ? Math.round(((latest - best) / best) * 1000) / 10 : null;
  let trend: TestTrend = 'flat';
  if (mine.length >= 2) {
    const prev = mine[mine.length - 2].value;
    const better = def.direction === 'down' ? latest < prev : latest > prev;
    const worse = def.direction === 'down' ? latest > prev : latest < prev;
    if (better) trend = 'up';
    else if (worse) trend = 'down';
  }
  return { testId, label: def.label, unit: def.unit, latest, best, vsBestPct, trend, count: mine.length };
}

export function testBattery(
  rows: TestEntry[],
  planOrVariant?: CombatFieldBatterySource | string | null,
  discipline?: string | null,
): TestBattery {
  const defs =
    typeof planOrVariant === 'string'
      ? combatFieldBatteryFor(planOrVariant, discipline ?? null)
      : planOrVariant && typeof planOrVariant === 'object' && discipline && !planOrVariant.discipline
        ? combatFieldBatteryFor({ ...planOrVariant, discipline }, discipline)
        : combatFieldBatteryFor(planOrVariant);
  const lines = defs.map((t) => testLine(rows, t.id));
  const withTrend = lines.filter((l) => l.trend === 'up' || l.trend === 'down');
  const ups = withTrend.filter((l) => l.trend === 'up').length;
  const downs = withTrend.filter((l) => l.trend === 'down').length;
  const testsWithData = lines.filter((l) => l.count > 0).length;
  let direction: TestDirection = 'no_data';
  if (ups > downs) direction = 'up';
  else if (downs > ups) direction = 'down';
  else if (ups > 0) direction = 'mixed';
  const note = !testsWithData
    ? 'Замеров нет.'
    : direction === 'up'
      ? 'Форма растёт относительно ваших прошлых замеров.'
      : direction === 'down'
        ? 'Последние замеры ниже ваших лучших.'
        : direction === 'mixed'
          ? 'Динамика смешанная — часть тестов выше, часть ниже.'
          : 'Данных пока мало для тренда — нужно минимум два замера на тест.';
  return { lines, direction, testsWithData, note, caveat: TEST_BATTERY_CAVEAT };
}

// ─── 8.4a Чек-лист RED-S: домены IOC вместо «числа из головы» ──────────────
//
// Раньше число «признаков CAT2» вводилось вручную — спортсмен складывал его
// сам. Теперь это самоотчёт по восьми доменам IOC RED-S: пункты не имеют
// порогов, чек-лист только считает отмеченные и отдаёт число в LEA.
// Это НЕ диагностический балл CAT2: стратификацию (green/yellow/orange/red)
// делает врач, поэтому громкая подпись «CAT2» здесь неуместна.

export const REDS_CHECK_ITEMS: { id: string; label: string; domain: string; sex?: 'female' }[] = [
  { id: 'fatigue_persistent', label: 'Постоянная усталость, не проходящая после отдыха', domain: 'fatigue' },
  { id: 'bone_stress_injury', label: 'Повторяющиеся стресс-переломы или боли в костях', domain: 'bone' },
  {
    id: 'menstrual_cycle',
    label: 'Нарушение менструального цикла / аменорея',
    domain: 'menstrual',
    // домен RED-S «менструальная дисфункция» существует только у женщин:
    // мужчине этот пункт не задаём и в счётчик не берём
    sex: 'female',
  },
  { id: 'libido_low', label: 'Снижение либидо', domain: 'endocrine' },
  { id: 'immune_frequent', label: 'Частые простуды/инфекции', domain: 'immune' },
  { id: 'gi_training', label: 'Проблемы ЖКТ на тренировках (вздутие, диарея, запор)', domain: 'gi' },
  {
    id: 'psych_food_weight',
    label: 'Тревога/подавленность или навязчивые мысли о еде и весе',
    domain: 'psychological',
  },
  { id: 'performance_drop', label: 'Незапланированное падение результата/силы', domain: 'performance' },
];

export const REDS_CHECK_KEY = 'he_combat_reds_check_v1';

export const REDS_CHECK_SOURCE = 'IOC RED-S 2018 (PMID 29773536) · IOC REDs CAT2 2023 (PMID 37752002)';

export const REDS_CHECK_CAVEAT =
  'Это скрининг по доменам, а не диагностический балл CAT2: стратификацию риска (green/yellow/orange/red) делает врач.';

/**
 * Пункты, применимые к полу профиля: при `'male'` пункт про менструальный
 * цикл скрыт (7 пунктов), иначе — весь список из 8. `null`/`undefined`
 * (пол не указан) трактуем как «показываем всё», чтобы ничего не терять.
 */
export function redsCheckItemsFor(sex?: 'male' | 'female' | null): typeof REDS_CHECK_ITEMS {
  if (sex === 'male') return REDS_CHECK_ITEMS.filter((item) => item.sex !== 'female');
  return REDS_CHECK_ITEMS;
}

/** Только известные id и только boolean: мусор из хранилища не считается симптомом. */
export function loadRedsCheck(): Record<string, boolean> {
  const raw = readJsonObject(REDS_CHECK_KEY);
  const out: Record<string, boolean> = {};
  for (const item of REDS_CHECK_ITEMS) {
    if (typeof raw[item.id] === 'boolean') out[item.id] = raw[item.id] as boolean;
  }
  return out;
}

/** true — чек-лист реально дошёл до хранилища (иначе UI не должен делать вид, что сохранил). */
export function saveRedsCheck(next: Record<string, boolean>): boolean {
  try {
    const clean: Record<string, boolean> = {};
    for (const item of REDS_CHECK_ITEMS) {
      const value = next?.[item.id];
      if (typeof value === 'boolean') clean[item.id] = value;
    }
    return writeJsonObject(REDS_CHECK_KEY, clean);
  } catch {
    return false;
  }
}

/** Отмеченные пункты, применимые к полу: у мужчины аменорея не считается. */
export function redsCheckCount(check: Record<string, boolean>, sex?: 'male' | 'female' | null): number {
  let count = 0;
  for (const item of redsCheckItemsFor(sex)) if (check?.[item.id] === true) count++;
  return count;
}

// ─── 8.4/8.8 входы скринингов: автоподтягивание + ручная правка ───────────
//
// ДО ЛЮБОГО расчёта LEA нужны числа, а они живут в трёх разных местах:
// потребление — считается из плана (combatToNutritionPayload), Безжировая
// масса — в профиле, а тренировочный расход и число тепловых сессий НЕ ВЫВОДЯТСЯ
// ни из чего: считать их из sRPE значило бы выдумать коэффициент.
//
// Поэтому: авто — где источник канонический, ручной ввод — где это
// субъективная величина по определению. Каждое число помечено источником,
// чтобы пользователь видел, что он измеряет, а что ввёл сам.

export const COMBAT_SCREEN_KEY = 'he_combat_screen_v1';

export type ScreenField = 'kcal' | 'trainingKcal' | 'ffmKg' | 'cat2Flags' | 'heatSessions';

/** Что можно переопределить руками. Отсутствие ключа = «взято авто / нет данных». */
export type ScreenManual = Partial<Record<ScreenField, number>>;

export type ScreenSource = 'auto' | 'manual' | 'checklist' | 'none';

export interface ScreenResolved {
  kcal: number | null;
  trainingKcal: number | null;
  ffmKg: number | null;
  cat2Flags: number | null;
  heatSessions: number | null;
  /** откуда взято каждое число — чтобы UI не выдавал авто за измеренное */
  source: Record<ScreenField, ScreenSource>;
}

/** Правдоподобные границы. Вне них число — мусор, а не данные. */
const SCREEN_RANGES: Record<ScreenField, [number, number]> = {
  // ограничение снизу — не даём «0 ккал» посчитать EA как «всё отлично»
  kcal: [800, 12000],
  trainingKcal: [0, 4000],
  ffmKg: [20, 200],
  cat2Flags: [0, 30],
  heatSessions: [0, 60],
};

function plausibleScreen(field: ScreenField, v: unknown): number | null {
  if (typeof v !== 'number' || !isFinite(v)) return null;
  const [lo, hi] = SCREEN_RANGES[field];
  return v >= lo && v <= hi ? Math.round(v * 10) / 10 : null;
}

/**
 * Безжировая масса из профиля. ВАЖНО: если %жира нет или он мусорный —
 * возвращаем null, а НЕ подставляем «15% жира = 85% БМ». Выдуманный
 * знаменатель дал бы правдоподобный, но ничем не подкреплённый EA.
 */
export function ffmFromProfile(
  weightKg: number | null | undefined,
  bodyFatPct: number | null | undefined,
): number | null {
  if (typeof weightKg !== 'number' || !isFinite(weightKg) || weightKg <= 20) return null;
  if (typeof bodyFatPct !== 'number' || !isFinite(bodyFatPct)) return null;
  // границы 3–70% — тот же санитарный коридор, что в cardio-движке
  if (bodyFatPct < 3 || bodyFatPct > 70) return null;
  return plausibleScreen('ffmKg', weightKg * (1 - bodyFatPct / 100));
}

export function readScreenManual(): ScreenManual {
  const raw = readJsonObject(COMBAT_SCREEN_KEY);
  const out: ScreenManual = {};
  for (const f of ['kcal', 'trainingKcal', 'ffmKg', 'cat2Flags', 'heatSessions'] as ScreenField[]) {
    const v = plausibleScreen(f, raw[f]);
    if (v !== null) out[f] = v;
  }
  return out;
}

export function writeScreenManual(patch: ScreenManual): ScreenManual {
  const merged = { ...readScreenManual() };
  for (const f of Object.keys(patch) as ScreenField[]) {
    const v = (patch as any)[f];
    if (v === null || v === undefined || v === '') delete merged[f];
    else {
      const ok = plausibleScreen(f, Number(v));
      if (ok === null) delete merged[f];
      else merged[f] = ok;
    }
  }
  writeJsonObject(COMBAT_SCREEN_KEY, merged as Record<string, unknown>);
  return merged;
}

export function clearScreenField(f: ScreenField): ScreenManual {
  const merged = { ...readScreenManual() };
  delete merged[f];
  writeJsonObject(COMBAT_SCREEN_KEY, merged as Record<string, unknown>);
  return merged;
}

/**
 * Итог: ручное значение выигрывает у авто, авто — у «нет данных».
 * `autoKcal` приходит из плана (combatToNutritionPayload), `autoFfm` — из профиля.
 * `opts.sex` сужает чек-лист RED-S: мужчине пункт про менструальный цикл не задаётся.
 */
export function resolveScreenInputs(
  auto: Partial<Record<ScreenField, number | null>>,
  manual: ScreenManual,
  opts?: { sex?: 'male' | 'female' | null },
): ScreenResolved {
  const pick = (f: ScreenField) => {
    if (typeof manual[f] === 'number') return { v: manual[f], s: 'manual' as ScreenSource };
    const a = plausibleScreen(f, auto[f] ?? null);
    if (a !== null) return { v: a, s: 'auto' as ScreenSource };
    return { v: null, s: 'none' as ScreenSource };
  };
  const k = pick('kcal');
  const t = pick('trainingKcal');
  const f = pick('ffmKg');
  // cat2Flags — не свободное число: по умолчанию это счётчик чек-листа RED-S.
  // Ручное число (старый путь) остаётся override-ом и важнее чек-листа; при
  // пустом чек-листе авто-значение (если родитель его передал) не теряется.
  // M2: если ключа REDS_CHECK_KEY ещё нет, а ручное число уже сохранено —
  // данные не удаляем и оставляем manual; UI по source обязан показать, что
  // чек-лист перекрыт (см. data-cb="reds-manual-hint").
  const c = (() => {
    if (typeof manual.cat2Flags === 'number') return { v: manual.cat2Flags, s: 'manual' as ScreenSource };
    const checked = redsCheckCount(loadRedsCheck(), opts?.sex);
    if (checked > 0) return { v: checked, s: 'checklist' as ScreenSource };
    const a = plausibleScreen('cat2Flags', auto.cat2Flags ?? null);
    if (a !== null) return { v: a, s: 'auto' as ScreenSource };
    return { v: 0, s: 'checklist' as ScreenSource };
  })();
  const h = pick('heatSessions');
  return {
    kcal: k.v,
    trainingKcal: t.v,
    ffmKg: f.v,
    cat2Flags: c.v,
    heatSessions: h.v,
    source: { kcal: k.s, trainingKcal: t.s, ffmKg: f.s, cat2Flags: c.s, heatSessions: h.s },
  };
}

// ─── Э5.7: авто-источник тренировочного расхода для LEA ────────────────────
//
// Честность важнее полноты. Единственный подписанный источник в проекте —
// MET-модель кардио-движка (`estimateCardioEntryKcal` — реальные оценки
// записей кардио-дневника). Перевести силовые sRPE-сессии в ккал нечем:
// подписанной формулы sRPE→ккал/мин в коде НЕТ, а «придумать множитель» —
// тот самый класс ошибок, который запрещён правилом проекта. Поэтому силовая
// часть здесь всегда честный null со строкой «введите вручную», а итог
// (`partial:true`) — только кардио-часть: пользователь видит, что это не весь
// расход, и может вписать силовую часть сам (ручной ввод приоритетнее авто).

export interface DiaryTrainingKcal {
  /** Авто-оценка тренировочного расхода, ккал/сут. null — данных нет. */
  kcal: number | null;
  /** Кардио-часть: сумма MET-оценок за окно / дни. */
  cardioKcalPerDay: number | null;
  /** Силовая часть: null — нет подписанной формулы перевода sRPE→ккал. */
  strengthKcalPerDay: number | null;
  /** Сколько кардио-записей попало в окно. */
  cardioEntries: number;
  /** Сколько sRPE-сессий попало в окно (в ккал не переводим). */
  srpeSessions: number;
  /** Итог покрывает только кардио-часть — силовой вклад пользователь вводит сам. */
  partial: boolean;
  /** Окно агрегации, дней. */
  windowDays: number;
  /** Честная строка для UI. */
  note: string;
}

/** Локальная ISO-дата (без UTC-сдвига). Проход 172: своя формула больше не
 *  нужна — это ровно `localIsoDate`, и одна копия канона здесь ни к чему. */
function todayIsoLocal(): string {
  return localIsoDate();
}

/** Сдвиг ISO-даты в UTC-арифметике (date-only строки — безопасно). */
function isoShiftDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Авто-тренировочный расход из дневника для скрининга LEA.
 * - кардио-дневник: ккал записи, а при их отсутствии `estimateCardioEntryKcal`
 *   (с дисциплиной: вело/гребля дешевле бега) по фактическим записям в окне;
 * - sRPE-сессии: только считаются (в ккал не переводятся — формулы нет).
 *
 * Сохранённые ккал — источник правды: их поставил импорт из устройства
 * (FIT/TCX отдают реальный расход) или сам атлет в журнале. Раньше функция
 * молча пересчитывала всё по типу сессии, игнорируя и значение, и дисциплину.
 *
 * @param srpeSessions sRPE-сессии (`he_srpe_sessions`); нужны лишь для честной строки.
 * @param opts.cardioEntries явный журнал (тесты/повторное использование); иначе `loadCardioLog()`.
 */
export function estimateTrainingKcalFromDiary(
  srpeSessions?: unknown[] | null,
  opts?: { cardioEntries?: CardioLogEntry[] | null; days?: number; todayIso?: string; weightKg?: number | null },
): DiaryTrainingKcal {
  const days = Math.max(1, Math.min(28, Math.round(opts?.days ?? 7)));
  const today =
    typeof opts?.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(opts.todayIso) ? opts.todayIso : todayIsoLocal();
  const from = isoShiftDays(today, -(days - 1));
  const inWindow = (d: unknown): boolean =>
    typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= from && d <= today;

  let entries: CardioLogEntry[];
  if (Array.isArray(opts?.cardioEntries)) entries = opts!.cardioEntries!;
  else {
    try {
      entries = loadCardioLog();
    } catch {
      entries = [];
    }
  }

  let cardioEntries = 0;
  let cardioSum = 0;
  for (const e of entries) {
    if (!e || e.completed === false) continue;
    if (!inWindow(e.date)) continue;
    const dur = Number(e.durationMin);
    if (!Number.isFinite(dur) || dur <= 0) continue;
    cardioEntries++;
    const stored = Number(e.calories);
    cardioSum +=
      Number.isFinite(stored) && stored > 0
        ? stored
        : estimateCardioEntryKcal(e.type, dur, opts?.weightKg ?? undefined, { sport: e.sport });
  }
  const cardioKcalPerDay = cardioEntries > 0 ? Math.round(cardioSum / days) : null;
  const srpeCount = Array.isArray(srpeSessions) ? srpeSessions.filter((s: any) => inWindow(s?.date)).length : 0;
  const note =
    cardioKcalPerDay === null
      ? 'Кардио-дневник за окно пуст — тренировочный расход введите вручную.'
      : srpeCount > 0
        ? 'Взята только кардио-часть (ккал записей дневника): подписанной формулы sRPE→ккал нет — силовой вклад введите вручную.'
        : 'Кардио-часть из дневника (ккал записей; без ккал — MET-оценка по дисциплине); силовой вклад не входит — при необходимости введите вручную.';
  return {
    kcal: cardioKcalPerDay,
    cardioKcalPerDay,
    strengthKcalPerDay: null,
    cardioEntries,
    srpeSessions: srpeCount,
    partial: cardioKcalPerDay !== null,
    windowDays: days,
    note,
  };
}

// ─── 8.4 Скрининг LEA / RED-S ─────────────────────────────────────────────

/**
 * Пороги доступности энергии, ккал/кг FFM.
 *
 * ИСТОЧНИК: IOC consensus statement on RED-S, 2018 update (PMID 29773536).
 * УРОВЕНЬ ПРОВЕРКИ: источник идентифицирован по названию/PMID, но abstract в
 * PubMed отсутствует и числа там не перечислены — пороги общепринятые и
 * приводятся с явной пометкой об этом, а не как «прочитанное в статье».
 * Практическая поддержка порогов в единоборствах: PMID 40254934 (84 спортсменки,
 * 45.2% повышенный риск LEA; к неделе соревнований LEA у всех 11).
 */
export const LEA_PELLET = 45;
export const LEA_RED = 30;
export const LEA_SOURCE = 'IOC RED-S 2018 (PMID 29773536); практика в единоборствах — PMID 40254934';

export interface LeaInput {
  /** Потребление, ккал/сут. */
  kcal?: number | null;
  /** Тренировочный расход, ккал/сут. */
  trainingKcal?: number | null;
  /** Безжировая масса, кг. */
  ffmKg?: number | null;
  /** Отмеченные пункты скрининга RED-S (не диагностический балл CAT2). */
  cat2Flags?: number | null;
  sex?: 'male' | 'female';
}

export type LeaLevel = 'no_data' | 'ok' | 'optimal' | 'caution' | 'reds' | 'cat2';

export interface LeaScreen {
  level: LeaLevel;
  /** ккал/кг FFM. null — когда данных нет. */
  ea: number | null;
  reason: string;
  advice: string;
  source: string;
}

/**
 * Скрининг, а не диагноз. Без полного набора данных возвращается no_data с
 * честным объяснением — «посчитать нельзя» вместо выдуманного вердикта.
 */
export function leaScreen(input: LeaInput): LeaScreen {
  const { kcal, trainingKcal, ffmKg, cat2Flags, sex } = input;
  const missing: string[] = [];
  if (typeof kcal !== 'number' || !isFinite(kcal)) missing.push('потребление');
  if (typeof trainingKcal !== 'number' || !isFinite(trainingKcal)) missing.push('тренировочный расход');
  if (typeof ffmKg !== 'number' || !(ffmKg > 0)) missing.push('безжировая масса');
  if (missing.length) {
    return {
      level: 'no_data',
      ea: null,
      reason: `Не хватает данных: ${missing.join(', ')}.`,
      advice: 'Внесите потребление, тренировочный расход и БМ — без них вердикт был бы догадкой.',
      source: LEA_SOURCE,
    };
  }
  const ea = (kcal! - trainingKcal!) / ffmKg!;
  if (typeof cat2Flags === 'number' && cat2Flags > 0) {
    return {
      level: 'cat2',
      ea,
      reason: `Отмечено ${cat2Flags} пунктов скрининга RED-S (не балл CAT2 — стратификацию делает врач).`,
      advice:
        sex === 'female'
          ? 'Симптомы REDs у спортсменок требуют врача, а не подгонки рациона.'
          : 'Симптомы REDs требуют врача, а не подгонки рациона.',
      source: LEA_SOURCE,
    };
  }
  if (ea < LEA_RED) {
    return {
      level: 'reds',
      ea,
      reason: `${ea.toFixed(0)} ккал/кг БМ — ниже порога 30. Зона REDs.`,
      advice:
        'Снижайте тренировочный расход или повышайте потребление. Сгон поверх этого — путь к REDs (PMID 40254934: к соревнованиям LEA выявлялась у всех).',
      source: LEA_SOURCE,
    };
  }
  if (ea < LEA_PELLET) {
    return {
      level: 'caution',
      ea,
      reason: `${ea.toFixed(0)} ккал/кг БМ — ниже оптимума 45, но выше порога 30.`,
      advice: 'Жёлтая зона: недоступная энергия уже влияет на здоровье и результат.',
      source: LEA_SOURCE,
    };
  }
  return {
    level: 'optimal',
    ea,
    reason: `${ea.toFixed(0)} ккал/кг БМ — в оптимуме (≥${LEA_PELLET}).`,
    advice: 'Энергетическая доступность в норме.',
    source: LEA_SOURCE,
  };
}

// ─── 8.7 Когнитивный слой: сон ─────────────────────────────────────────────

/**
 * PMID 41824810 (Medicine 2026, рандомизированный перекрёстный дизайн,
 * 14 карэтестов-ударников): условия — 8 ч сна против 4 ч. Ограничение сна
 * ухудшало Струп, простую реакцию, время реакции с выбором (после нагрузки),
 * прыжок с приседа, T-тест и аэробный тест; авторы рекомендуют 7-9 ч сна и
 * НЕ СТАВИТЬ интенсивные тренировки после ночи с плохим сном.
 */
export const SLEEP_TARGET_H = 8;
export const SLEEP_MIN_H = 7;
export const SLEEP_SOURCE =
  'PMID 41824810 (8 ч против 4 ч; рекомендация 7-9 ч, не ставить интенсивное после плохой ночи)';

export interface SleepVerdict {
  hours: number | null;
  level: 'ok' | 'short' | 'critical' | 'unknown';
  /** true — сегодня интенсивная тренировка противопоказана. */
  blockHardSession: boolean;
  reason: string;
  advice: string;
  source: string;
}

export function sleepVerdict(hours: number | null | undefined): SleepVerdict {
  if (typeof hours !== 'number' || !isFinite(hours) || hours <= 0) {
    return {
      hours: null,
      level: 'unknown',
      blockHardSession: false,
      reason: 'Сон за ночь не внесён.',
      advice: 'Внесите часы сна — без этого предупреждение о плохой ночи не сработает.',
      source: SLEEP_SOURCE,
    };
  }
  const h = Math.round(hours * 10) / 10;
  if (h < 5) {
    return {
      hours: h,
      level: 'critical',
      blockHardSession: true,
      reason: `${h} ч — критично мало.`,
      advice:
        'Интенсивную работу сегодня перенесите. После 4 ч сна в исследовании падали и реакция, и прыжок, и аэробный результат.',
      source: SLEEP_SOURCE,
    };
  }
  if (h < SLEEP_MIN_H) {
    return {
      hours: h,
      level: 'short',
      blockHardSession: true,
      reason: `${h} ч — меньше ${SLEEP_MIN_H} ч.`,
      advice: 'Сегодня — лёгкая техника или отдых. Авторы прямо советуют не планировать интенсивное после плохой ночи.',
      source: SLEEP_SOURCE,
    };
  }
  return {
    hours: h,
    level: 'ok',
    blockHardSession: false,
    reason: `${h} ч — в норме.`,
    advice:
      h < SLEEP_TARGET_H ? `Цель — ${SLEEP_TARGET_H} ч; сейчас ${h}.` : `Сон достаточный (цель ${SLEEP_TARGET_H} ч).`,
    source: SLEEP_SOURCE,
  };
}

// ─── 8.8 Тепловой протокол ────────────────────────────────────────────────

/**
 * PMID 35510889 (J Strength Cond Res 2022, 7 элитных боксёров): 5-дневная
 * акклиматизация, сессии 60 мин при 32 °C и 70% ВВ, до и после — тест
 * повторного спринта в комнатных условиях. Результат: 13±7 → 19±7 повторов
 * (d=0.92, p=0.03) — то есть протокол рабочий. Гидратация до сессии
 * статистически не изменилась (p=0.07).
 *
 * ЧЕСТНАЯ ГРАНИЦА: исследование проверило 5-дневный вариант. План предлагал
 * лестницу «5 → 10 → 12 сессий»; 10 и 12 не подтверждены этим источником,
 * поэтому ступени выше 5 помечены как консервативная экстраполяция, а не
 * проверенная схема.
 */
export const HEAT_STEPS = [
  { sessions: 5, label: '5 сессий — проверенный протокол', verified: true },
  { sessions: 10, label: '10 сессий — экстраполяция, не проверена этим источником', verified: false },
  { sessions: 12, label: '12 сессий — экстраполяция, не проверена этим источником', verified: false },
] as const;

export const HEAT_SESSION_MIN = 60;
export const HEAT_TEMP_C = 32;
export const HEAT_HUMIDITY_PCT = 70;
export const HEAT_SOURCE = 'PMID 35510889 (5 дней, 60 мин, 32 °C, 70% ВВ; спринт 13→19, p=0.03)';
export const HEAT_EVIDENCE =
  'PMID 31094260 (акклиматизация + гипогидратация после сгона ухудшают результат — связка с гидратацией)';

export interface HeatGate {
  blocked: boolean;
  reasons: string[];
  note: string;
}

export interface HeatProtocol {
  sessionsDone: number;
  step: number;
  label: string;
  verified: boolean;
  sessionMin: number;
  tempC: number;
  humidityPct: number;
  /** Текст по гидратации: акклиматизация сама по себе не заменяет питьё. */
  hydration: string;
  gate: HeatGate;
  source: string;
}

export function heatProtocol(input: {
  sessionsDone?: number | null;
  inWeightCut?: boolean | null;
  fightWeek?: boolean | null;
}): HeatProtocol {
  const done = Math.max(0, Math.floor(num(input.sessionsDone) ?? 0));
  let step: (typeof HEAT_STEPS)[number] = HEAT_STEPS[0];
  for (const s of HEAT_STEPS) if (done >= s.sessions) step = s;
  const reasons: string[] = [];
  if (input.inWeightCut)
    reasons.push('Сгон: акклиматация поверх дефицита — лишний стресс, в исследовании это отдельно ухудшало результат.');
  if (input.fightWeek) reasons.push('Неделя боя: протокол стартует за 3-4 недели, а не в соревновательную неделю.');
  return {
    sessionsDone: done,
    step: step.sessions,
    label: step.label,
    verified: step.verified,
    sessionMin: HEAT_SESSION_MIN,
    tempC: HEAT_TEMP_C,
    humidityPct: HEAT_HUMIDITY_PCT,
    hydration:
      'Пейте по плану: в исследовании гидратация до сессии сама по себе не изменилась (p=0.07) — акклиматизация не отменяет питьё.',
    gate: {
      blocked: reasons.length > 0,
      reasons,
      note: reasons.length ? 'Протокол отложен.' : 'Протокол можно начинать.',
    },
    source: HEAT_SOURCE,
  };
}

// ─── Э5.5: журналы RMR и максимальной мощности (сигналы «весовых качелей») ───
// Кейс PMID 40443978: за 5-недельный лагерь RMR −253 ккал/день, мощность −27%
// при потере FFM всего 0.6 кг — просадка RMR/мощности сама по себе тревожна.
// Журналы позволяют применить weightCycleVerdict к собственным данным.

export const COMBAT_RMR_KEY = 'he_combat_rmr_v1';
export const COMBAT_RMR_CAP = 120;
export const COMBAT_POWER_KEY = 'he_combat_power_v1';
export const COMBAT_POWER_CAP = 120;

export interface RmrEntry {
  date: string;
  kcalPerDay: number;
  note?: string;
}
export interface PowerEntry {
  date: string;
  watts: number;
  note?: string;
}

function validRmr(r: any): RmrEntry | null {
  if (!r || !isIso(r.date)) return null;
  const v = num(r.kcalPerDay);
  if (v === null || v < 600 || v > 5000) return null; // человеческий RMR, мусор отсекаем
  return {
    date: r.date,
    kcalPerDay: Math.round(v),
    note: typeof r.note === 'string' ? r.note.slice(0, 200) : undefined,
  };
}
function validPower(r: any): PowerEntry | null {
  if (!r || !isIso(r.date)) return null;
  const v = num(r.watts);
  if (v === null || v < 30 || v > 2000) return null;
  return { date: r.date, watts: Math.round(v), note: typeof r.note === 'string' ? r.note.slice(0, 200) : undefined };
}

export function normalizeRmr(rows: any[]): RmrEntry[] {
  const seen = new Set<string>();
  const out: RmrEntry[] = [];
  for (const r of rows || []) {
    const v = validRmr(r);
    if (!v || seen.has(v.date)) continue;
    seen.add(v.date);
    out.push(v);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(-COMBAT_RMR_CAP);
}
export function normalizePower(rows: any[]): PowerEntry[] {
  const seen = new Set<string>();
  const out: PowerEntry[] = [];
  for (const r of rows || []) {
    const v = validPower(r);
    if (!v || seen.has(v.date)) continue;
    seen.add(v.date);
    out.push(v);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(-COMBAT_POWER_CAP);
}

export function loadRmr(): RmrEntry[] {
  return normalizeRmr(readStore<any>(COMBAT_RMR_KEY));
}
export function loadPower(): PowerEntry[] {
  return normalizePower(readStore<any>(COMBAT_POWER_KEY));
}

export function addRmr(date: string, kcalPerDay: number, note?: string): boolean {
  const v = validRmr({ date, kcalPerDay, note });
  if (!v) return false;
  return writeStore(COMBAT_RMR_KEY, normalizeRmr([...readStore<any>(COMBAT_RMR_KEY), v]));
}
export function addPower(date: string, watts: number, note?: string): boolean {
  const v = validPower({ date, watts, note });
  if (!v) return false;
  return writeStore(COMBAT_POWER_KEY, normalizePower([...readStore<any>(COMBAT_POWER_KEY), v]));
}
export function removeRmr(date: string): boolean {
  if (!isIso(date)) return false;
  return writeStore(
    COMBAT_RMR_KEY,
    readStore<any>(COMBAT_RMR_KEY).filter((r: any) => r?.date !== date),
  );
}
export function removePower(date: string): boolean {
  if (!isIso(date)) return false;
  return writeStore(
    COMBAT_POWER_KEY,
    readStore<any>(COMBAT_POWER_KEY).filter((r: any) => r?.date !== date),
  );
}

/** Дельта RMR (последний − первый, ккал/день) и дельта мощности (%); null при <2 записях. */
export function rmrDeltaFromJournal(rows: RmrEntry[]): number | null {
  if (!Array.isArray(rows) || rows.length < 2) return null;
  return Math.round(rows[rows.length - 1].kcalPerDay - rows[0].kcalPerDay);
}
export function powerDeltaPctFromJournal(rows: PowerEntry[]): number | null {
  if (!Array.isArray(rows) || rows.length < 2) return null;
  const first = rows[0].watts;
  if (!(first > 0)) return null;
  return Math.round(((rows[rows.length - 1].watts - first) / first) * 100 * 10) / 10;
}

// ─── Журнал повторных сгонок (RED-S) ───────────────────────────────────────
//
// Считаем только ФАКТ: сколько сгонок за 12 мес и когда последняя. Порога
// «≥3 сгонок = блок» здесь нет: повторные циклы связаны с RED-S, но
// валидированного cut-off, по которому можно запрещать сгонку, источник не даёт.
// Источник: Bulínová 2025, doi:10.3389/fspor.2025.1599131 (weight cycling +
// RED-S у элитной тайской спортсменки).

export const COMBAT_CUTS_KEY = 'he_combat_cuts_v1';
/** 40 записей — многолетняя история сгонок; новые первыми. */
export const COMBAT_CUTS_CAP = 40;

export interface CombatCutEntry {
  date: string;
  lossKg: number;
  bodyweightKg: number | null;
}

function validCut(r: any): CombatCutEntry | null {
  if (!r || !isIso(r.date)) return null;
  const loss = num(r.lossKg);
  if (loss === null || !(loss > 0)) return null;
  const bw = num(r.bodyweightKg);
  // та же санитарная граница веса, что у журнала взвешиваний (20–400 кг)
  return { date: r.date, lossKg: loss, bodyweightKg: bw !== null && bw >= 20 && bw <= 400 ? bw : null };
}

/** Валидация + кап; новые записи первыми (журнал читается сверху). */
function normalizeCombatCuts(rows: any[]): CombatCutEntry[] {
  const out: CombatCutEntry[] = [];
  const seen = new Set<string>();
  for (const r of rows || []) {
    const v = validCut(r);
    if (!v) continue;
    const k = `${v.date}|${v.lossKg}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, COMBAT_CUTS_CAP);
}

export function loadCombatCuts(): CombatCutEntry[] {
  return normalizeCombatCuts(readStore<any>(COMBAT_CUTS_KEY));
}

/** Запись сгонки из протокола. Дубль по дате+loss не пишется. */
export function recordCombatCut(
  protocol: { targetLossKg?: number; startWeightKg?: number } | null,
  date?: string,
): boolean {
  try {
    if (!protocol) return false;
    const loss = num(protocol.targetLossKg);
    if (loss === null || !(loss > 0)) return false;
    const d = date === undefined ? localIsoDate() : isIso(date) ? date : '';
    if (!d) return false;
    const rows = readStore<any>(COMBAT_CUTS_KEY);
    if (rows.some((r: any) => r?.date === d && num(r?.lossKg) === loss)) return false;
    const bw = num(protocol.startWeightKg);
    const entry: CombatCutEntry = {
      date: d,
      lossKg: loss,
      bodyweightKg: bw !== null && bw >= 20 && bw <= 400 ? bw : null,
    };
    return writeStore(COMBAT_CUTS_KEY, normalizeCombatCuts([...rows, entry]));
  } catch {
    return false;
  }
}

/** 12 мес — календарное окно счётчика (365 дней). */
const CUT_WINDOW_DAYS = 365;

/** Только факт по окну: сколько сгонок за 12 мес и дата последней. */
export function cutHistorySummary(
  rows: CombatCutEntry[],
  today?: string,
): { total12mo: number; lastDate: string | null } {
  const ref = Date.parse(typeof today === 'string' && isIso(today) ? today : localIsoDate());
  const from = ref - CUT_WINDOW_DAYS * 86400000;
  let total12mo = 0;
  let lastDate: string | null = null;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || !isIso(r.date)) continue;
    const t = Date.parse(r.date);
    if (!isFinite(t) || t > ref || t < from) continue;
    total12mo++;
    if (lastDate === null || r.date > lastDate) lastDate = r.date;
  }
  return { total12mo, lastDate };
}

/** Факт + ссылка; при нуле — null (не пугаем выдуманным порогом). */
export function cutHistoryNote(summary: { total12mo: number; lastDate: string | null }): string | null {
  if (!summary || !(summary.total12mo > 0)) return null;
  const last = summary.lastDate ? ` (последняя ${summary.lastDate})` : '';
  return `За 12 мес: ${ruCount(summary.total12mo, ['сгонка', 'сгонки', 'сгонок'])}${last}. Повторные циклы сгонки связаны с риском RED-S — проверьте энергетическую доступность (LEA-скрин). Источник: Bulínová 2025, doi:10.3389/fspor.2025.1599131`;
}
