/**
 * health-hub-model.ts — чистые показания хаба «Здоровье» (волна UI-W1).
 *
 * Модуль без React и без тяжёлых движков: только чтение localStorage с
 * try/catch на каждый ключ, чтобы битый JSON не ронял оболочку. Ничего не
 * пишет в хранилище и не подставляет выдуманные нули: нет данных — честное
 * пустое состояние.
 *
 * Канонические ключи (сверено с кодом экранов):
 * - Анализы: `he_lab_diary` — зеркало дневника анализов, массив
 *   `{ date, markers, totalMarkers, abnormalCount }`
 *   (src/engines/lab-diary.engine.ts:19-25, 91, 98).
 * - Риски: `risk_history` — история нетто-риска по дням
 *   `{ date, overallRaw, overallNet }`
 *   (src/ui/screens/RiskScreen_parts/risk-history.ts:16-44; пишет
 *   src/ui/screens/RiskScreen.tsx:496); фолбэк — `he_risk_report_current`
 *   (RiskScreen.tsx:586) — отчёт `{ date, overallNet, ... }`.
 * - Фарма: `he_profile_v2` → `settings.pharma.currentSubstances` — зеркало
 *   course_log (IndexedDB) после синхронизации
 *   (src/core/data-link.ts:109-132, 202); плоский `pharma.currentSubstances`
 *   принимается как legacy-формат
 *   (src/ui/screens/strength-sport/strength-sport-constructor-helpers.ts:180).
 * - БАДы: `he_support_plan_result` — стек/план калькулятора поддержки
 *   (src/ui/screens/SupportScreen.tsx:1259), фолбэк `he_general_plan`
 *   (SupportScreen.tsx:1278); `he_drug_warnings.highCount` — счётчик
 *   взаимодействий высокого риска (src/ui/native/nav-badges.ts:33-43).
 */
import { pick, type Locale } from '../data/interactions-labels';

export type HealthReadingTone = 'ok' | 'warn' | 'danger' | 'info' | 'accent';

export interface HealthReading {
  value: string;
  hint: string;
  empty: boolean;
  tone?: HealthReadingTone;
}

export interface HealthHubReadings {
  labs: HealthReading;
  risks: HealthReading;
  pharma: HealthReading;
  support: HealthReading;
  labsBadge: string;
  supportBadge: string;
}

/** Ключи localStorage, которые читает модель (только чтение). */
export const HEALTH_HUB_KEYS = {
  labs: 'he_lab_diary',
  riskHistory: 'risk_history',
  riskReport: 'he_risk_report_current',
  profile: 'he_profile_v2',
  supportPlan: 'he_support_plan_result',
  supportGeneral: 'he_general_plan',
  drugWarnings: 'he_drug_warnings',
} as const;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function readJson(key: string): unknown {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Неотрицательное целое из JSON-числа; строки/NaN/отрицательные не считаем данными. */
function toCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

/** ISO-дата `YYYY-MM-DD` → `DD.MM.YYYY` (без Intl и локали браузера). */
function formatIsoDate(iso: string): string {
  const m = ISO_DATE_RE.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function ruPlural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function enPlural(n: number, one: string, many: string): string {
  return Math.abs(n) === 1 ? one : many;
}

/** Бейдж-число: 0 → пусто, >99 → «99+» (как в nav-badges.ts:45-48). */
function formatBadge(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n > 99 ? '99+' : String(Math.floor(n));
}

/* ── Анализы: he_lab_diary ──────────────────────────────────────────────── */

interface LabSummary {
  total: number;
  abnormal: number;
  date: string;
}

function readLatestLabSummary(): LabSummary | null {
  const parsed = readJson(HEALTH_HUB_KEYS.labs);
  if (!Array.isArray(parsed)) return null;
  let latest: LabSummary | null = null;
  for (const item of parsed) {
    const entry = asRecord(item);
    if (!entry) continue;
    const date = typeof entry.date === 'string' ? entry.date.trim() : '';
    if (!ISO_DATE_RE.test(date)) continue;
    const markers = Array.isArray(entry.markers) ? entry.markers : [];
    // totalMarkers — авторитет движка, но запись с markers не может «весить 0».
    const total = Math.max(toCount(entry.totalMarkers) ?? 0, markers.length);
    if (total <= 0) continue;
    const abnormalField = toCount(entry.abnormalCount);
    const abnormalFromMarkers = markers.filter((m) => asRecord(m)?.inRange === false).length;
    const abnormal = Math.min(abnormalField ?? abnormalFromMarkers, total);
    if (!latest || date >= latest.date) latest = { total, abnormal, date };
  }
  return latest;
}

function buildLabsReading(locale: Locale): { reading: HealthReading; badge: string } {
  const summary = readLatestLabSummary();
  const hint = pick(locale, 'Панели, тренды, скоры', 'Panels, trends, scores');
  if (!summary) {
    return {
      reading: {
        value: pick(locale, 'Пока нет записей', 'No entries yet'),
        hint: pick(locale, 'Импортируйте бланк или внесите вручную', 'Import a lab report or add results manually'),
        empty: true,
      },
      badge: '',
    };
  }
  return {
    reading: {
      value: pick(
        locale,
        `${summary.total} ${ruPlural(summary.total, 'маркер', 'маркера', 'маркеров')} · ${summary.abnormal} вне нормы · ${formatIsoDate(summary.date)}`,
        `${summary.total} ${enPlural(summary.total, 'marker', 'markers')} · ${summary.abnormal} out of range · ${formatIsoDate(summary.date)}`,
      ),
      hint,
      empty: false,
      tone: summary.abnormal > 0 ? 'warn' : 'ok',
    },
    badge: summary.abnormal > 0 ? formatBadge(summary.abnormal) : '',
  };
}

/* ── Риски: risk_history → фолбэк he_risk_report_current ─────────────────── */

interface RiskSummary {
  date: string;
  net: number;
}

function readLatestRiskSummary(): RiskSummary | null {
  const history = readJson(HEALTH_HUB_KEYS.riskHistory);
  let latest: RiskSummary | null = null;
  if (Array.isArray(history)) {
    for (const item of history) {
      const entry = asRecord(item);
      if (!entry) continue;
      if (typeof entry.date !== 'string' || !ISO_DATE_RE.test(entry.date)) continue;
      // Полнота точки — как isEntry в risk-history.ts:30-35.
      if (typeof entry.overallRaw !== 'number' || !Number.isFinite(entry.overallRaw)) continue;
      if (typeof entry.overallNet !== 'number' || !Number.isFinite(entry.overallNet)) continue;
      const point: RiskSummary = { date: entry.date, net: entry.overallNet };
      if (!latest || point.date >= latest.date) latest = point;
    }
  }
  if (latest) return latest;
  const report = asRecord(readJson(HEALTH_HUB_KEYS.riskReport));
  if (report) {
    const date = typeof report.date === 'string' ? report.date : '';
    const net = report.overallNet;
    if (ISO_DATE_RE.test(date) && typeof net === 'number' && Number.isFinite(net)) {
      return { date, net };
    }
  }
  return null;
}

function buildRisksReading(locale: Locale): HealthReading {
  const hint = 'PREVENT · SCORE2 · FIB-4';
  const summary = readLatestRiskSummary();
  if (!summary) {
    return { value: pick(locale, 'Оценка не рассчитана', 'Not calculated yet'), hint, empty: true };
  }
  const net = Math.max(0, Math.min(100, Math.round(summary.net)));
  return {
    value: pick(
      locale,
      `Общий риск ${net}% · ${formatIsoDate(summary.date)}`,
      `Overall risk ${net}% · ${formatIsoDate(summary.date)}`,
    ),
    hint,
    empty: false,
    // Тон — по единой шкале риска (core/utils/risk-colors: low <25, moderate <50,
    // high <75, very_high ≥75): ≥75 — опасность, 25–74 — внимание.
    tone: net >= 75 ? 'danger' : net >= 25 ? 'warn' : 'ok',
  };
}

/* ── Фарма: he_profile_v2 → settings.pharma.currentSubstances ────────────── */

function readCourseCount(): number {
  const profile = asRecord(readJson(HEALTH_HUB_KEYS.profile));
  if (!profile) return 0;
  const settings = asRecord(profile.settings);
  const nestedPharma = settings ? asRecord(settings.pharma) : null;
  const nestedList =
    nestedPharma && Array.isArray(nestedPharma.currentSubstances) ? nestedPharma.currentSubstances : null;
  const flatPharma = asRecord(profile.pharma);
  const flatList = flatPharma && Array.isArray(flatPharma.currentSubstances) ? flatPharma.currentSubstances : null;
  const list = nestedList ?? flatList;
  if (!list) return 0;
  let count = 0;
  for (const item of list) {
    if (typeof item === 'string') {
      if (item.trim().length > 0) count += 1;
      continue;
    }
    const entry = asRecord(item);
    if (!entry) continue;
    const hasIdentity = [entry.id, entry.substanceId, entry.name].some(
      (v) => typeof v === 'string' && v.trim().length > 0,
    );
    if (hasIdentity) count += 1;
  }
  return count;
}

function buildPharmaReading(locale: Locale): HealthReading {
  const hint = pick(locale, 'Каталог, PK/PD, дозировки', 'Catalog, PK/PD, dosages');
  const count = readCourseCount();
  if (count <= 0) {
    return { value: pick(locale, 'Курс не заведён', 'No course yet'), hint, empty: true };
  }
  return {
    value: pick(
      locale,
      `${count} ${ruPlural(count, 'вещество', 'вещества', 'веществ')} в курсе`,
      `${count} ${enPlural(count, 'substance', 'substances')} in course`,
    ),
    hint,
    empty: false,
    tone: 'info',
  };
}

/* ── БАДы: he_support_plan_result / he_general_plan + he_drug_warnings ───── */

function readSupportStackCount(): number {
  for (const key of [HEALTH_HUB_KEYS.supportPlan, HEALTH_HUB_KEYS.supportGeneral]) {
    const parsed = readJson(key);
    if (!Array.isArray(parsed)) continue;
    const ids = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim().length > 0) ids.add(item.trim());
    }
    if (ids.size > 0) return ids.size;
  }
  return 0;
}

function readDrugHighCount(): number {
  const record = asRecord(readJson(HEALTH_HUB_KEYS.drugWarnings));
  if (!record) return 0;
  const value = record.highCount;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

function buildSupportReading(locale: Locale): { reading: HealthReading; badge: string } {
  const hint = pick(locale, 'Стек, синергии, расчёты', 'Stack, synergy, tools');
  const stackCount = readSupportStackCount();
  const highCount = readDrugHighCount();
  const badge = formatBadge(highCount);
  if (stackCount <= 0 && highCount <= 0) {
    return {
      reading: { value: pick(locale, 'Стек не собран', 'No stack yet'), hint, empty: true },
      badge,
    };
  }
  const parts: string[] = [];
  if (stackCount > 0) {
    parts.push(
      pick(
        locale,
        `${stackCount} ${ruPlural(stackCount, 'позиция', 'позиции', 'позиций')} в стеке`,
        `${stackCount} ${enPlural(stackCount, 'item', 'items')} in stack`,
      ),
    );
  }
  if (highCount > 0) {
    parts.push(
      pick(
        locale,
        `${highCount} ${ruPlural(highCount, 'взаимодействие', 'взаимодействия', 'взаимодействий')} высокого риска`,
        `${highCount} high-risk ${enPlural(highCount, 'interaction', 'interactions')}`,
      ),
    );
  }
  return {
    reading: {
      value: parts.join(' · '),
      hint,
      empty: false,
      tone: highCount > 0 ? 'danger' : 'info',
    },
    badge,
  };
}

export function readHealthHubReadings(locale: 'ru' | 'en'): HealthHubReadings {
  const labs = buildLabsReading(locale);
  const support = buildSupportReading(locale);
  return {
    labs: labs.reading,
    risks: buildRisksReading(locale),
    pharma: buildPharmaReading(locale),
    support: support.reading,
    labsBadge: labs.badge,
    supportBadge: support.badge,
  };
}
