/**
 * joint-symptom-log.engine.ts — J-01: расширенный дневник симптомов суставов.
 *
 * Чистый детерминированный движок (без React/UI):
 *  - валидация записи (боль 0–10 целая обязательна, остальные шкалы 0–10 и ROM 0–180 опциональны);
 *  - хранение в localStorage под `he_joint_symptom_log_v1` (upsert по date+joint, сортировка по дате);
 *  - read-only миграция старого формата `he_joint_pain_log_v1`
 *    (`Record<joint, { date: 'YYYY-MM-DD'; pain: number }[]>` из JointMasterCard):
 *    старый ключ НЕ удаляется и НЕ изменяется, чтобы JointMasterCard продолжал работать;
 *  - тренд по суставу (latestPain / delta7 / avg7 / improving|worsening|stable|no_data);
 *  - красные флаги (боль ≥8, отёк ≥7, настораживающие заметки).
 *
 * Дневник — не диагноз и не медицинская рекомендация.
 *
 * @module joint-symptom-log-engine
 */

import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';

export type JointIdLike = 'shoulder' | 'elbow' | 'wrist' | 'spine' | 'hip' | 'knee' | 'ankle' | 'neck' | string;

export interface JointSymptomEntry {
  date: string;
  joint: JointIdLike;
  pain: number;
  swelling?: number;
  stiffness?: number;
  romLeft?: number;
  romRight?: number;
  morningPain?: number;
  note?: string;
  createdAt?: string;
}

export interface JointSymptomValidation {
  ok: boolean;
  errors: string[];
  entry?: JointSymptomEntry;
}

export interface JointRedFlag {
  id: string;
  text: string;
  urgent: boolean;
}

export type JointSymptomTrendDirection = 'improving' | 'worsening' | 'stable' | 'no_data';

export interface JointSymptomTrendResult {
  entries: JointSymptomEntry[];
  latestPain: number | null;
  delta7: number | null;
  avg7: number | null;
  trend: JointSymptomTrendDirection;
}

export const JOINT_SYMPTOM_LOG_KEY = 'he_joint_symptom_log_v1';
export const JOINT_PAIN_LEGACY_KEY = 'he_joint_pain_log_v1';
export const JOINT_SYMPTOM_NOTE_MAX = 500;
export const JOINT_SYMPTOM_DISCLAIMER_RU =
  'Дневник симптомов суставов — не диагноз и не медицинская рекомендация; при острой боли, отёке, онемении или слабости остановите нагрузку и обратитесь к врачу.';

export const JOINT_LABELS_RU: Record<string, string> = {
  shoulder: 'Плечо',
  elbow: 'Локоть',
  wrist: 'Запястье',
  spine: 'Поясница / позвоночник',
  hip: 'Тазобедренный сустав',
  knee: 'Колено',
  ankle: 'Голеностоп',
  neck: 'Шея',
};

// ═══════════════════════════════════════════════════════════════════════════
// Storage helpers (guarded localStorage)
// ═══════════════════════════════════════════════════════════════════════════

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* quota / приватный режим / SSR — молча */
  }
}

function readRawArray(key: string): unknown[] {
  const raw = storageGet(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Validation
// ═══════════════════════════════════════════════════════════════════════════

function isFiniteInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

export function validateSymptomEntry(raw: Partial<JointSymptomEntry>): JointSymptomValidation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Запись симптома должна быть объектом'] };
  }
  const errors: string[] = [];

  const date = typeof raw.date === 'string' ? raw.date.trim() : '';
  if (!isIsoDate(date)) errors.push('Дата должна быть в формате YYYY-MM-DD');

  const joint = typeof raw.joint === 'string' ? raw.joint.trim() : '';
  if (!joint) errors.push('Не указан сустав');

  const pain = raw.pain;
  if (typeof pain !== 'number' || !Number.isFinite(pain) || !Number.isInteger(pain) || pain < 0 || pain > 10) {
    errors.push('Боль должна быть целым числом от 0 до 10');
  }

  const readOptionalScore = (field: 'swelling' | 'stiffness' | 'morningPain', label: string): number | undefined => {
    const value = raw[field];
    if (value === undefined || value === null) return undefined;
    if (!isFiniteInRange(value, 0, 10)) {
      errors.push(`${label} должна быть числом от 0 до 10`);
      return undefined;
    }
    return value;
  };

  const readOptionalRom = (field: 'romLeft' | 'romRight', label: string): number | undefined => {
    const value = raw[field];
    if (value === undefined || value === null) return undefined;
    if (!isFiniteInRange(value, 0, 180)) {
      errors.push(`${label} должен быть числом от 0 до 180`);
      return undefined;
    }
    return value;
  };

  const swelling = readOptionalScore('swelling', 'Отёк');
  const stiffness = readOptionalScore('stiffness', 'Скованность');
  const morningPain = readOptionalScore('morningPain', 'Утренняя боль');
  const romLeft = readOptionalRom('romLeft', 'ROM слева');
  const romRight = readOptionalRom('romRight', 'ROM справа');

  let note: string | undefined;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== 'string') {
      errors.push('Заметка должна быть строкой');
    } else {
      const trimmed = raw.note.trim();
      if (trimmed.length > JOINT_SYMPTOM_NOTE_MAX) {
        errors.push(`Заметка не должна превышать ${JOINT_SYMPTOM_NOTE_MAX} символов`);
      } else if (trimmed.length > 0) {
        note = trimmed;
      }
    }
  }

  let createdAt: string | undefined;
  if (typeof raw.createdAt === 'string' && raw.createdAt.trim().length > 0) {
    createdAt = raw.createdAt.trim();
  }

  if (errors.length > 0) return { ok: false, errors };

  const entry: JointSymptomEntry = { date, joint, pain: pain as number };
  if (swelling !== undefined) entry.swelling = swelling;
  if (stiffness !== undefined) entry.stiffness = stiffness;
  if (romLeft !== undefined) entry.romLeft = romLeft;
  if (romRight !== undefined) entry.romRight = romRight;
  if (morningPain !== undefined) entry.morningPain = morningPain;
  if (note !== undefined) entry.note = note;
  if (createdAt !== undefined) entry.createdAt = createdAt;
  return { ok: true, errors: [], entry };
}

// ═══════════════════════════════════════════════════════════════════════════
// Log storage
// ═══════════════════════════════════════════════════════════════════════════

function sortSymptoms(list: JointSymptomEntry[]): JointSymptomEntry[] {
  return [...list].sort((a, b) => a.date.localeCompare(b.date) || a.joint.localeCompare(b.joint));
}

export function loadJointSymptomLog(): JointSymptomEntry[] {
  const byKey = new Map<string, JointSymptomEntry>();
  for (const raw of readRawArray(JOINT_SYMPTOM_LOG_KEY)) {
    if (!raw || typeof raw !== 'object') continue;
    const res = validateSymptomEntry(raw as Partial<JointSymptomEntry>);
    if (!res.ok || !res.entry) continue;
    byKey.set(`${res.entry.date}|${res.entry.joint}`, res.entry);
  }
  return sortSymptoms([...byKey.values()]);
}

/** Upsert записи по date+joint (замена существующей), сортировка по дате. */
export function saveJointSymptomEntry(entry: JointSymptomEntry): JointSymptomEntry[] {
  const current = loadJointSymptomLog();
  const res = validateSymptomEntry(entry);
  if (!res.ok || !res.entry) return current;
  const clean = res.entry;
  const idx = current.findIndex((e) => e.date === clean.date && e.joint === clean.joint);
  const prevCreatedAt = idx >= 0 ? current[idx].createdAt : undefined;
  const next: JointSymptomEntry = {
    ...clean,
    createdAt: clean.createdAt ?? prevCreatedAt ?? new Date().toISOString(),
  };
  if (idx >= 0) current[idx] = next;
  else current.push(next);
  const sorted = sortSymptoms(current);
  storageSet(JOINT_SYMPTOM_LOG_KEY, JSON.stringify(sorted));
  return sorted;
}

/**
 * Миграция старого ключа `he_joint_pain_log_v1` (`Record<joint, { date, pain }[]>`).
 *
 * Выполняется ТОЛЬКО если новый лог пуст. Старый ключ не удаляется и не изменяется
 * (read-only миграция) — JointMasterCard продолжает читать и писать его как раньше.
 * Некорректные элементы legacy-фикстуры пропускаются.
 */
export function migrateLegacyJointPainLog(): { migrated: number; entries: JointSymptomEntry[] } {
  const existing = loadJointSymptomLog();
  if (existing.length > 0) return { migrated: 0, entries: existing };

  const legacyRaw = storageGet(JOINT_PAIN_LEGACY_KEY);
  if (!legacyRaw) return { migrated: 0, entries: [] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(legacyRaw);
  } catch {
    return { migrated: 0, entries: [] };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { migrated: 0, entries: [] };

  const merged = new Map<string, JointSymptomEntry>();
  for (const [jointKey, list] of Object.entries(parsed as Record<string, unknown>)) {
    const joint = jointKey.trim();
    if (!joint || !Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as { date?: unknown; pain?: unknown };
      const res = validateSymptomEntry({
        date: rec.date as string,
        joint,
        pain: rec.pain as number,
      });
      if (!res.ok || !res.entry) continue;
      merged.set(`${res.entry.date}|${res.entry.joint}`, res.entry);
    }
  }

  const migrated = sortSymptoms([...merged.values()]);
  if (migrated.length > 0) storageSet(JOINT_SYMPTOM_LOG_KEY, JSON.stringify(migrated));
  return { migrated: migrated.length, entries: migrated };
}

// ═══════════════════════════════════════════════════════════════════════════
// Trend
// ═══════════════════════════════════════════════════════════════════════════

function isoDayNumber(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return NaN;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

const EMPTY_TREND: JointSymptomTrendResult = {
  entries: [],
  latestPain: null,
  delta7: null,
  avg7: null,
  trend: 'no_data',
};

/**
 * Чистый расчёт тренда по переданным записям (без чтения storage).
 * Окно — последние `days` календарных дней (по умолчанию 14) по `now` включительно.
 */
export function jointSymptomTrendFromEntries(
  source: JointSymptomEntry[],
  joint: string,
  days = 14,
  now?: string,
): JointSymptomTrendResult {
  const jointKey = typeof joint === 'string' ? joint.trim() : '';
  if (!jointKey) return EMPTY_TREND;

  const safeNow = typeof now === 'string' && isIsoDate(now) ? now : localIsoDate();
  const rawDays = typeof days === 'number' && Number.isFinite(days) ? Math.floor(days) : 14;
  const windowDays = Math.max(1, Math.min(366, rawDays));
  const start = shiftIsoDate(safeNow, -(windowDays - 1));

  const byDate = new Map<string, JointSymptomEntry>();
  for (const item of Array.isArray(source) ? source : []) {
    if (!item || typeof item !== 'object') continue;
    const res = validateSymptomEntry(item);
    if (!res.ok || !res.entry) continue;
    const entry = res.entry;
    if (entry.joint !== jointKey) continue;
    if (entry.date < start || entry.date > safeNow) continue;
    byDate.set(entry.date, entry);
  }
  const entries = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (entries.length === 0) return EMPTY_TREND;

  const latest = entries[entries.length - 1];
  const latestPain = latest.pain;

  // Средняя боль за последние 7 календарных дней (по now включительно).
  const weekStart = shiftIsoDate(safeNow, -6);
  const lastWeek = entries.filter((e) => e.date >= weekStart);
  const avg7 =
    lastWeek.length > 0 ? Math.round((lastWeek.reduce((sum, e) => sum + e.pain, 0) / lastWeek.length) * 10) / 10 : null;

  // Дельта к записи, ближайшей к «7 дней назад» от последней записи (или к самой ранней, если история <7 дней).
  let delta7: number | null = null;
  if (entries.length >= 2) {
    const previous = entries.slice(0, -1);
    const targetDay = isoDayNumber(latest.date) - 7;
    let best = previous[0];
    let bestDiff = Math.abs(isoDayNumber(best.date) - targetDay);
    for (const e of previous.slice(1)) {
      const diff = Math.abs(isoDayNumber(e.date) - targetDay);
      if (diff < bestDiff) {
        best = e;
        bestDiff = diff;
      }
    }
    delta7 = latest.pain - best.pain;
  }

  let trend: JointSymptomTrendDirection;
  if (delta7 === null) trend = 'stable';
  else if (delta7 <= -1) trend = 'improving';
  else if (delta7 >= 1) trend = 'worsening';
  else trend = 'stable';

  return { entries, latestPain, delta7, avg7, trend };
}

export function jointSymptomTrend(joint: string, days = 14, now?: string): JointSymptomTrendResult {
  return jointSymptomTrendFromEntries(loadJointSymptomLog(), joint, days, now);
}

// ═══════════════════════════════════════════════════════════════════════════
// Red flags
// ═══════════════════════════════════════════════════════════════════════════

const NOTE_NEURO_RE = /онем|покалыв|слабост/i;
const NOTE_INFLAM_RE = /температур|покрасн|от[ёе]к/i;
const NOTE_CLICK_PAIN_RE = /щелчок.*боль/i;

/**
 * Красные флаги записи симптома.
 * Возвращает только сработавшие флаги (пустой массив — флагов нет);
 * общий дисклеймер «не диагноз» живёт в `JOINT_SYMPTOM_DISCLAIMER_RU` и в отчёте.
 */
export function detectJointRedFlags(entry: Pick<JointSymptomEntry, 'pain' | 'swelling' | 'note'>): JointRedFlag[] {
  const flags: JointRedFlag[] = [];
  if (!entry || typeof entry !== 'object') return flags;

  const pain = entry.pain;
  if (typeof pain === 'number' && Number.isFinite(pain) && pain >= 8) {
    flags.push({
      id: 'pain_high',
      text: 'Боль 8–10/10 — прекратите нагрузку и обратитесь к врачу',
      urgent: true,
    });
  }

  const swelling = entry.swelling;
  if (typeof swelling === 'number' && Number.isFinite(swelling) && swelling >= 7) {
    flags.push({
      id: 'swelling_high',
      text: 'Выраженный отёк 7–10/10 — прекратите нагрузку и обратитесь к врачу',
      urgent: true,
    });
  }

  const note = typeof entry.note === 'string' ? entry.note : '';
  if (note.length > 0) {
    if (NOTE_NEURO_RE.test(note)) {
      flags.push({
        id: 'note_neuro',
        text: 'Онемение, покалывание или слабость — прекратите нагрузку и обратитесь к врачу',
        urgent: true,
      });
    }
    if (NOTE_INFLAM_RE.test(note)) {
      flags.push({
        id: 'note_inflammation',
        text: 'Покраснение, отёк или повышенная температура — признак воспаления; обратитесь к врачу',
        urgent: true,
      });
    }
    if (NOTE_CLICK_PAIN_RE.test(note)) {
      flags.push({
        id: 'note_click_pain',
        text: 'Щелчок с болью — не нагружайте сустав и обратитесь к врачу для осмотра',
        urgent: false,
      });
    }
  }

  return flags;
}

// ═══════════════════════════════════════════════════════════════════════════
// Legacy-compatible map
// ═══════════════════════════════════════════════════════════════════════════

/** Обратная проекция в формат `he_joint_pain_log_v1`: joint → [{ date, pain }] по возрастанию даты. */
export function buildPainLogMapFromSymptoms(
  entries: JointSymptomEntry[],
): Record<string, { date: string; pain: number }[]> {
  const byJoint = new Map<string, Map<string, number>>();
  for (const item of Array.isArray(entries) ? entries : []) {
    if (!item || typeof item !== 'object') continue;
    const res = validateSymptomEntry(item);
    if (!res.ok || !res.entry) continue;
    const { date, joint, pain } = res.entry;
    let dates = byJoint.get(joint);
    if (!dates) {
      dates = new Map<string, number>();
      byJoint.set(joint, dates);
    }
    dates.set(date, pain);
  }
  const out: Record<string, { date: string; pain: number }[]> = {};
  for (const joint of [...byJoint.keys()].sort((a, b) => a.localeCompare(b))) {
    const dates = byJoint.get(joint);
    if (!dates) continue;
    out[joint] = [...dates.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, pain]) => ({ date, pain }));
  }
  return out;
}
