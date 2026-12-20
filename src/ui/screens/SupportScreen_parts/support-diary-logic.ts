/**
 * support-diary-logic.ts — чистые функции дневника поддержки БАД (SupportDiaryView).
 *
 * Вынесены из 1700-строчного экрана, чтобы их можно было покрыть тестами без DOM:
 * нормализация/валидация импорта JSON и CSV (round-trip), прогресс дня/недели
 * (включая многовещественные слоты доз F-03), streak, CSV, печатный HTML,
 * честный анализ слабых дней недели, аналитика 30 дней и недельная цель,
 * вычисление напоминаний.
 *
 * Контракт данных he_support_diary сохраняется обратно совместимым:
 * DiaryEntry[] с датой YYYY-MM-DD и словарём substances.
 */
import { ruCount, RU_DAYS } from '../../../engines/ru-plural';
import {
  entryTakenUnits,
  intakeDoseUnits,
  normalizeDoseSlots,
  type SupportDoseSlotState,
} from '../../../core/support-diary-units';
import {
  buildReportShellHtml,
  escapeReportHtml,
  SUPPORT_REPORT_DISCLAIMER,
  type ReportLocale,
} from './support-report-html';

export type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'night';
export type MoodLevel = 1 | 2 | 3 | 4 | 5;
export type { SupportDoseSlotState };

export const TIME_SLOT_IDS: readonly TimeSlot[] = ['morning', 'afternoon', 'evening', 'night'];

export interface SubstanceIntake {
  taken: boolean;
  dose?: string;
  timeSlot?: TimeSlot;
  sideEffects?: string[];
  /** Слоты доз (F-03): если заданы, единицы приёма считаются по ним. */
  doses?: SupportDoseSlotState[];
}

export interface DiaryEntry {
  date: string;
  substances: Record<string, SubstanceIntake>;
  notes?: string;
  complianceNotes?: string;
  mood?: MoodLevel;
  /** Приём тренировочных миксов/пресетов: mixId → фаза ('pre'|'intra'|'post') → принято */
  mixIntake?: Record<string, Record<string, boolean>>;
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Локальная дата YYYY-MM-DD (без UTC-сдвига). */
export function dateKeyLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Строгая проверка ISO-даты: формат + реальный календарный день (2026-02-30 — нет). */
export function isValidIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function isValidIsoDateBool(v: unknown): boolean {
  return isValidIsoDate(v);
}

/** Нормализация записи дневника из localStorage/импорта. Мусор → null. */
export function normalizeDiaryEntry(raw: unknown): DiaryEntry | null {
  if (!isPlainObject(raw)) return null;
  if (!isValidIsoDate(raw.date)) return null;
  if (!isPlainObject(raw.substances)) return null;

  const substances: Record<string, SubstanceIntake> = {};
  for (const [rawId, rawVal] of Object.entries(raw.substances)) {
    const id = rawId.trim();
    if (!id || !isPlainObject(rawVal)) continue;
    const slots = normalizeDoseSlots(rawVal.doses);
    const intake: SubstanceIntake = {
      taken:
        slots.length > 0
          ? slots.some((s) => s.taken)
          : rawVal.taken === true || (rawVal.taken !== false && Boolean(rawVal.taken)),
    };
    if (typeof rawVal.dose === 'string') intake.dose = rawVal.dose;
    if (typeof rawVal.timeSlot === 'string' && (TIME_SLOT_IDS as readonly string[]).includes(rawVal.timeSlot)) {
      intake.timeSlot = rawVal.timeSlot as TimeSlot;
    }
    if (Array.isArray(rawVal.sideEffects)) {
      intake.sideEffects = rawVal.sideEffects.filter((x): x is string => typeof x === 'string');
    }
    if (slots.length > 0) intake.doses = slots;
    substances[id] = intake;
  }

  const out: DiaryEntry = { date: raw.date, substances };
  if (typeof raw.notes === 'string') out.notes = raw.notes;
  if (typeof raw.complianceNotes === 'string') out.complianceNotes = raw.complianceNotes;
  if (typeof raw.mood === 'number' && Number.isInteger(raw.mood) && raw.mood >= 1 && raw.mood <= 5) {
    out.mood = raw.mood as MoodLevel;
  }
  if (isPlainObject(raw.mixIntake)) {
    const mixes: Record<string, Record<string, boolean>> = {};
    for (const [mixId, rawPhases] of Object.entries(raw.mixIntake)) {
      if (!isPlainObject(rawPhases)) continue;
      const phases: Record<string, boolean> = {};
      for (const [phase, val] of Object.entries(rawPhases)) {
        if (typeof val === 'boolean') phases[phase] = val;
      }
      if (Object.keys(phases).length > 0) mixes[mixId] = phases;
    }
    if (Object.keys(mixes).length > 0) out.mixIntake = mixes;
  }
  return out;
}

function mergeDuplicateEntries(list: DiaryEntry[]): DiaryEntry[] {
  const map = new Map<string, DiaryEntry>();
  for (const e of list) {
    const prev = map.get(e.date);
    if (!prev) {
      map.set(e.date, e);
      continue;
    }
    const merged = normalizeDiaryEntry({
      ...prev,
      ...e,
      substances: { ...prev.substances, ...e.substances },
      notes: prev.notes || e.notes || '',
      complianceNotes: prev.complianceNotes || e.complianceNotes || '',
      mixIntake: { ...(prev.mixIntake || {}), ...(e.mixIntake || {}) },
    });
    if (merged) map.set(e.date, merged);
  }
  return Array.from(map.values());
}

/** Прочитать дневник из строки localStorage: битые/устаревшие данные не роняют экран. */
export function loadDiaryEntries(rawText: string | null): DiaryEntry[] {
  if (!rawText) return [];
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!Array.isArray(parsed)) return [];
    const valid: DiaryEntry[] = [];
    for (const item of parsed) {
      const normalized = normalizeDiaryEntry(item);
      if (normalized) valid.push(normalized);
    }
    return mergeDuplicateEntries(valid);
  } catch {
    return [];
  }
}

/** Валидация импорта дневника: массив или {entries}, только корректные записи. */
export function validateDiaryImport(parsed: unknown): DiaryEntry[] {
  const list: unknown = Array.isArray(parsed) ? parsed : isPlainObject(parsed) ? parsed.entries : undefined;
  if (!Array.isArray(list)) return [];
  const map = new Map<string, DiaryEntry>();
  for (const item of list) {
    const normalized = normalizeDiaryEntry(item);
    if (!normalized) continue;
    map.set(normalized.date, normalized); // дубликат даты в файле — последняя запись
  }
  return Array.from(map.values());
}

function unitsOrOne(intake: SubstanceIntake | undefined): { total: number; taken: number } {
  if (!intake) return { total: 1, taken: 0 };
  // intakeDoseUnits нормализует слоты и даёт 1 единицу для обычной записи;
  // для существующего объекта без doses результат совпадает с Boolean(taken).
  return intakeDoseUnits(intake);
}

/** Прогресс дня: план + вещества, реально записанные за этот день (ручные/вне плана), в единицах доз. */
export function computeDayProgress(
  entry: DiaryEntry | null | undefined,
  planSubs: string[],
): { taken: number; total: number; pct: number } {
  const keys = new Set<string>(planSubs);
  const subs = entry?.substances || {};
  for (const id of Object.keys(subs)) keys.add(id);
  let total = 0;
  let taken = 0;
  for (const id of keys) {
    const u = unitsOrOne(subs[id]);
    total += u.total;
    taken += u.taken;
  }
  const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((taken / total) * 100))) : 0;
  return { taken, total, pct };
}

/** Последние N дней локальными датами, по возрастанию (старые → сегодня). */
export function lastNDays(n: number, now: Date = new Date()): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() - i);
    days.push(dateKeyLocal(d));
  }
  return days;
}

function countTaken(entry: DiaryEntry | undefined): number {
  if (!entry) return 0;
  return entryTakenUnits(entry);
}

/**
 * Серия дней подряд с хотя бы одним принятым приёмом (обычным или слотом).
 * Если сегодня ещё не отмечено (записи нет или только заметки) — серия не
 * обнуляется до конца дня и считается со вчера. Явный сброс приёма сегодня — 0.
 */
export function calcStreak(entries: DiaryEntry[], today: string): number {
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const cursor = new Date(`${today}T00:00:00`);
  if (Number.isNaN(cursor.getTime())) return 0;

  const todayEntry = byDate.get(today);
  const todayTaken = countTaken(todayEntry);
  if (todayTaken === 0) {
    const todayHasSubstances = !!todayEntry && Object.keys(todayEntry.substances).length > 0;
    if (todayHasSubstances) return 0;
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  for (let i = 0; i < 3700; i++) {
    const key = dateKeyLocal(cursor);
    if (countTaken(byDate.get(key)) === 0) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Комплаенс за 7 дней в единицах доз: доля принятого от назначенного; день без записи при плане = пропуск. */
export function calcWeekCompliance(entries: DiaryEntry[], planSubs: string[], now: Date = new Date()): number {
  const byDate = new Map(entries.map((e) => [e.date, e]));
  let total = 0;
  let taken = 0;
  for (const dateStr of lastNDays(7, now)) {
    const p = computeDayProgress(byDate.get(dateStr), planSubs);
    total += p.total;
    taken += p.taken;
  }
  if (total === 0) return 0;
  return Math.round((taken / total) * 100);
}

/** Ячейка CSV по RFC 4180: запятые/кавычки/переносы в заметках не рвут структуру. */
export function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Защита от CSV-инъекций формул Excel: текстовые ячейки, начинающиеся с = + - @,
 * получают ведущий апостроф; parseDiaryCsv снимает его обратно (round-trip).
 */
function csvTextCell(v: unknown): string {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return csvCell(safe);
}

function stripCsvFormulaPrefix(s: string): string {
  return /^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s;
}

export const DIARY_CSV_HEADER = [
  'Date',
  'Substance',
  'Taken',
  'Dose',
  'TimeSlot',
  'SideEffects',
  'Doses',
  'Mood',
  'Notes',
  'ComplianceNotes',
] as const;

/**
 * CSV всего дневника (без BOM — его добавляет вызывающий код для Excel).
 * Дни только с заметками/настроением не теряются: для них пишется строка с пустым веществом.
 */
export function buildDiaryCsv(entries: DiaryEntry[]): string {
  const rows: string[] = [DIARY_CSV_HEADER.join(',')];
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  for (const e of sorted) {
    const ids = Object.keys(e.substances || {});
    const tail = [e.mood != null ? String(e.mood) : '', e.notes || '', e.complianceNotes || ''];
    if (ids.length === 0) {
      rows.push(
        [e.date, '', '', '', '', '', '', csvTextCell(tail[0]), csvTextCell(tail[1]), csvTextCell(tail[2])].join(','),
      );
      continue;
    }
    for (const id of ids) {
      const v = e.substances[id] || { taken: false };
      const dosesJson = v.doses && v.doses.length > 0 ? JSON.stringify(v.doses) : '';
      rows.push(
        [e.date, id, v.taken, v.dose || '', v.timeSlot || '', (v.sideEffects || []).join(';'), dosesJson, ...tail]
          .map(csvTextCell)
          .join(','),
      );
    }
  }
  return rows.join('\n');
}

/** RFC 4180 парсер CSV (кавычки, удвоенные кавычки, переносы внутри ячеек, CRLF/LF). */
export function parseCsvRows(text: string): string[][] {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim().length > 0));
}

function headerKey(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function parseBoolCell(v: string): boolean {
  const s = String(v ?? '')
    .trim()
    .toLowerCase();
  return s === '1' || s === 'true' || s === 'yes' || s === 'y' || s === 'да' || s === '✓' || s === 'принято';
}

/**
 * Импорт CSV-экспорта дневника (F-05, round-trip с buildDiaryCsv).
 * Возвращает нормализованные записи и человекочитаемые ошибки строк.
 */
export function parseDiaryCsv(text: string): { entries: DiaryEntry[]; errors: string[] } {
  const errors: string[] = [];
  const rows = parseCsvRows(text);
  if (rows.length === 0) return { entries: [], errors: ['Файл пуст'] };
  const header = rows[0].map(headerKey);
  const col = (name: string) => header.indexOf(name);
  const iDate = col('date');
  if (iDate < 0) {
    return { entries: [], errors: ['Не найдена колонка Date в заголовке CSV'] };
  }
  const iSub = col('substance');
  const iTaken = col('taken');
  const iDose = col('dose');
  const iSlot = col('timeslot');
  const iSe = col('sideeffects');
  const iDoses = col('doses');
  const iMood = col('mood');
  const iNotes = col('notes');
  const iCompliance = col('compliancenotes');

  const cellAt = (r: string[], idx: number): string => (idx >= 0 ? String(r[idx] ?? '') : '');
  const byDate = new Map<
    string,
    { substances: Record<string, unknown>; notes?: string; complianceNotes?: string; mood?: number }
  >();
  let order: string[] = [];

  for (let ri = 1; ri < rows.length; ri++) {
    const r = rows[ri];
    const rawDate = cellAt(r, iDate).trim();
    const lineNo = ri + 1;
    if (!isValidIsoDateBool(rawDate)) {
      errors.push(`Строка ${lineNo}: некорректная дата «${rawDate.slice(0, 20)}»`);
      continue;
    }
    let rec = byDate.get(rawDate);
    if (!rec) {
      rec = { substances: {} };
      byDate.set(rawDate, rec);
      order.push(rawDate);
    }
    const moodRaw = cellAt(r, iMood).trim();
    if (moodRaw) {
      const m = Number(moodRaw);
      if (Number.isInteger(m) && m >= 1 && m <= 5) rec.mood = m;
    }
    const notes = stripCsvFormulaPrefix(cellAt(r, iNotes));
    if (notes) rec.notes = notes;
    const compliance = stripCsvFormulaPrefix(cellAt(r, iCompliance));
    if (compliance) rec.complianceNotes = compliance;

    const subId = cellAt(r, iSub).trim();
    if (!subId) continue;
    const intake: Record<string, unknown> = { taken: parseBoolCell(cellAt(r, iTaken)) };
    const dose = cellAt(r, iDose);
    if (dose) intake.dose = dose;
    const slotRaw = cellAt(r, iSlot).trim();
    if ((TIME_SLOT_IDS as readonly string[]).includes(slotRaw)) intake.timeSlot = slotRaw;
    const seRaw = cellAt(r, iSe);
    if (seRaw) {
      const effects = seRaw
        .split(';')
        .map((x) => x.trim())
        .filter(Boolean);
      if (effects.length > 0) intake.sideEffects = effects;
    }
    const dosesRaw = cellAt(r, iDoses).trim();
    if (dosesRaw) {
      try {
        const parsedDoses = JSON.parse(stripCsvFormulaPrefix(dosesRaw));
        const slots = normalizeDoseSlots(parsedDoses);
        if (slots.length > 0) {
          intake.doses = slots;
          intake.taken = slots.some((s) => s.taken);
        }
      } catch {
        errors.push(`Строка ${lineNo}: не удалось прочитать слоты доз`);
      }
    }
    rec.substances[subId] = intake;
  }

  const entries: DiaryEntry[] = [];
  for (const date of order) {
    const rec = byDate.get(date)!;
    const norm = normalizeDiaryEntry({ date, ...rec });
    if (norm) entries.push(norm);
  }
  return { entries, errors: errors.slice(0, 12) };
}

/** Слияние импорта с текущим дневником (merge по датам или полная замена). */
export function mergeDiaryImports(
  existing: DiaryEntry[],
  incoming: DiaryEntry[],
  replace = false,
): { entries: DiaryEntry[]; added: number; updated: number } {
  const valid = incoming.map((en) => normalizeDiaryEntry(en)).filter((en): en is DiaryEntry => !!en);
  if (replace) {
    const result = valid.slice().sort((a, b) => b.date.localeCompare(a.date));
    return { entries: result, added: result.length, updated: 0 };
  }
  const merged = new Map<string, DiaryEntry>();
  for (const en of existing) merged.set(en.date, en);
  let added = 0;
  let updated = 0;
  for (const en of valid) {
    if (merged.has(en.date)) updated++;
    else added++;
    merged.set(en.date, { ...merged.get(en.date), ...en, date: en.date });
  }
  const entries = Array.from(merged.values()).sort((a, b) => b.date.localeCompare(a.date));
  return { entries, added, updated };
}

/**
 * Ручное название негативного опыта → канонический id (F-07).
 * Каталожное имя (nameRu/name, без учёта регистра/ё) сопоставляется с id, чтобы
 * блокировка в подборе поддержки работала; иначе — `custom_<название>`.
 */
export function resolveNegativeId(raw: string, catalog: Record<string, { nameRu?: string; name?: string }>): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (text.startsWith('custom_')) return text;
  if (catalog[text]) return text;
  const norm = (s: string) => s.trim().toLowerCase().replace(/ё/g, 'е');
  const target = norm(text);
  for (const [id, entry] of Object.entries(catalog || {})) {
    const nameRu = typeof entry?.nameRu === 'string' ? entry.nameRu : '';
    const name = typeof entry?.name === 'string' ? entry.name : '';
    if (norm(nameRu) === target || norm(name) === target || norm(id) === target) return id;
  }
  return `custom_${text}`;
}

export function escapeHtml(s: string): string {
  return escapeReportHtml(s);
}

const PRINT_MOOD_ICONS: Record<number, string> = { 1: '😫', 2: '😔', 3: '😐', 4: '🙂', 5: '😊' };
const PRINT_SLOT_ICONS: Record<string, string> = { morning: '🌅', afternoon: '☀️', evening: '🌆', night: '🌙' };
const SLOT_LABELS: Record<ReportLocale, Record<string, string>> = {
  ru: { morning: 'Утро', afternoon: 'День', evening: 'Вечер', night: 'Ночь' },
  en: { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' },
};

export interface DiaryNegativeJournalLike {
  substanceId: string;
  symptom: string;
  comment?: string;
  date?: string;
}

export interface DiaryPrintInput {
  entries: DiaryEntry[];
  getName: (id: string) => string;
  streak: number;
  weekCompliance: number;
  periodLabel?: string;
  planSubs?: string[];
  negativeJournal?: DiaryNegativeJournalLike[];
  locale?: ReportLocale;
}

/** Печатный HTML-отчёт (PDF/печать) — чистая функция, экранирует все пользовательские поля. */
export function buildDiaryPrintHtml(input: DiaryPrintInput): string {
  const { entries, getName, streak, weekCompliance } = input;
  const locale: ReportLocale = input.locale === 'en' ? 'en' : 'ru';
  const ru = locale === 'ru';
  const allEntries = [...entries].sort((a, b) => a.date.localeCompare(b.date));

  const moodIconOf = (e: DiaryEntry) => (e.mood ? PRINT_MOOD_ICONS[e.mood] || '' : '');

  // Сводка по веществам за период (только подсчёты по самоотчёту, без диагнозов)
  const summaryIds = Array.from(
    new Set([...(input.planSubs || []), ...allEntries.flatMap((e) => Object.keys(e.substances))]),
  );
  const summaryRows = summaryIds
    .map((id) => {
      let takenUnits = 0;
      let totalUnits = 0;
      let takenDays = 0;
      for (const e of allEntries) {
        const u = intakeDoseUnits(e.substances[id]);
        const has = !!e.substances[id];
        if (input.planSubs && input.planSubs.includes(id)) {
          totalUnits += u.total;
          takenUnits += u.taken;
          if (u.taken > 0) takenDays++;
        } else if (has) {
          totalUnits += u.total;
          takenUnits += u.taken;
          if (u.taken > 0) takenDays++;
        }
      }
      if (totalUnits === 0) return '';
      const pct = Math.round((takenUnits / totalUnits) * 100);
      return `<tr><td>${escapeReportHtml(getName(id))}</td><td>${takenDays}</td><td>${takenUnits}/${totalUnits}</td><td>${pct}%</td></tr>`;
    })
    .join('');

  const effectCounts = new Map<string, number>();
  for (const e of allEntries) {
    for (const v of Object.values(e.substances)) {
      if (v.sideEffects) v.sideEffects.forEach((x) => effectCounts.set(x, (effectCounts.get(x) || 0) + 1));
    }
  }
  const effectsLine =
    effectCounts.size > 0
      ? Array.from(effectCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([x, n]) => `${escapeReportHtml(x)} ×${n}`)
          .join(' · ')
      : ru
        ? 'не отмечены'
        : 'none recorded';

  const summaryHtml = `
    <h2>${ru ? 'Сводка за период' : 'Period summary'}</h2>
    <p class="meta">${ru ? 'Записей дней' : 'Diary days'}: ${allEntries.length} · ${ru ? 'Серия' : 'Streak'}: ${escapeReportHtml(ru ? ruCount(streak, RU_DAYS) : `${streak} ${streak === 1 ? 'day' : 'days'}`)} · ${ru ? 'Комплаентность 7д' : '7d compliance'}: ${weekCompliance}%</p>
    <p class="meta"><strong>${ru ? 'Побочные эффекты (упоминания)' : 'Side effects (mentions)'}:</strong> ${effectsLine}</p>
    ${
      summaryRows
        ? `<table><tr><th>${ru ? 'Вещество' : 'Substance'}</th><th>${ru ? 'Дней с приёмом' : 'Days taken'}</th><th>${ru ? 'Принято' : 'Taken'}</th><th>%</th></tr>${summaryRows}</table>`
        : ''
    }`;

  const neg = input.negativeJournal || [];
  const negativeHtml =
    neg.length > 0
      ? `<h2>${ru ? 'Журнал негативного опыта' : 'Negative experience journal'}</h2>
         <table><tr><th>${ru ? 'Дата' : 'Date'}</th><th>${ru ? 'Вещество' : 'Substance'}</th><th>${ru ? 'Симптом' : 'Symptom'}</th><th>${ru ? 'Комментарий' : 'Comment'}</th></tr>
         ${neg
           .map(
             (n) =>
               `<tr><td>${escapeReportHtml(n.date || '—')}</td><td>${escapeReportHtml(getName(n.substanceId))}</td><td>${escapeReportHtml(n.symptom || '')}</td><td>${escapeReportHtml(n.comment || '')}</td></tr>`,
           )
           .join('')}</table>`
      : '';

  const slotLabel = (slot: string) => SLOT_LABELS[locale][slot] || slot;

  const body = allEntries
    .slice()
    .reverse()
    .map((e) => {
      const effs = new Set<string>();
      for (const v of Object.values(e.substances)) {
        if (v.sideEffects) v.sideEffects.forEach((x) => effs.add(x));
      }
      const rows = Object.entries(e.substances)
        .map(([id, v]) => {
          const name =
            escapeReportHtml(getName(id)) +
            (id.startsWith('custom_') ? ` <span class="custom-badge">${ru ? 'кастом' : 'custom'}</span>` : '');
          const units = intakeDoseUnits(v);
          const ts = v.timeSlot ? PRINT_SLOT_ICONS[v.timeSlot] || '' : '';
          const slotText =
            v.doses && v.doses.length > 0
              ? v.doses
                  .map(
                    (d) =>
                      `${PRINT_SLOT_ICONS[d.slot] || ''} ${escapeReportHtml(slotLabel(d.slot))} ${d.taken ? '✓' : '○'}`,
                  )
                  .join(' · ')
              : ts;
          const safeDose = v.dose ? escapeReportHtml(v.dose) : '—';
          const statusText =
            v.doses && v.doses.length > 0
              ? `${units.taken}/${units.total} ${ru ? 'принято' : 'taken'}`
              : v.taken
                ? ru
                  ? '✓ принято'
                  : '✓ taken'
                : '—';
          return `<tr><td>${name}</td><td class="${units.taken >= units.total && units.taken > 0 ? 'taken' : 'missed'}">${statusText}</td><td>${slotText}</td><td>${safeDose}</td></tr>`;
        })
        .join('');
      return `<h2>${escapeReportHtml(e.date)} ${moodIconOf(e)}</h2>
      <table><tr><th>${ru ? 'Вещество' : 'Substance'}</th><th>${ru ? 'Статус' : 'Status'}</th><th>${ru ? 'Время' : 'Time'}</th><th>${ru ? 'Доза' : 'Dose'}</th></tr>
      ${rows}
      </table>
      ${e.complianceNotes ? `<p><strong>${ru ? 'Комплаенс' : 'Compliance'}:</strong> ${escapeReportHtml(e.complianceNotes)}</p>` : ''}
      ${e.notes ? `<p><em>${escapeReportHtml(e.notes)}</em></p>` : ''}
      ${
        effs.size > 0
          ? `<p>${Array.from(effs)
              .map((x) => `<span class="effect">⚠ ${escapeReportHtml(x)}</span>`)
              .join(' ')}</p>`
          : ''
      }`;
    })
    .join('');

  const period = escapeReportHtml(
    input.periodLabel ?? `${allEntries[0]?.date || '—'} — ${allEntries[allEntries.length - 1]?.date || '—'}`,
  );
  const metaHtml = `<p class="meta">${ru ? 'Период' : 'Period'}: ${period} · ${ru ? 'Всего записей' : 'Total entries'}: ${allEntries.length} · Streak: ${escapeReportHtml(ru ? ruCount(streak, RU_DAYS) : `${streak} ${streak === 1 ? 'day' : 'days'}`)} · ${ru ? 'Комплаентность 7д' : '7d compliance'}: ${weekCompliance}%</p>`;

  return buildReportShellHtml({
    title: ru ? 'Дневник приёма БАД' : 'Supplement intake diary',
    heading: ru ? '📋 Дневник приёма БАД' : '📋 Supplement intake diary',
    metaHtml,
    bodyHtml: `${summaryHtml}${negativeHtml}${body}`,
    footer: ru ? 'Сгенерировано BodyBuildHealth · he_support_diary' : 'Generated by BodyBuildHealth · he_support_diary',
    disclaimer: SUPPORT_REPORT_DISCLAIMER[locale],
  });
}

const WEEKDAY_SHORT_RU = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const WEEKDAY_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface WeekdayMiss {
  weekday: number;
  label: string;
  missed: number;
  total: number;
  missRate: number;
}

/**
 * Честный «умный» анализ: дни недели с наибольшей долей пропусков за период.
 * Даты дневника — без времени, поэтому час пропуска неизвестен (старый код брал
 * полночь из date и всегда советовал 00:00 — удалено).
 */
export function analyzeWeekdayMisses(
  entries: DiaryEntry[],
  planSubs: string[],
  now: Date = new Date(),
  days = 14,
  locale: ReportLocale = 'ru',
): WeekdayMiss[] {
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const agg = new Map<number, { missed: number; total: number }>();
  for (const dateStr of lastNDays(days, now)) {
    const p = computeDayProgress(byDate.get(dateStr), planSubs);
    if (p.total === 0) continue;
    const weekday = new Date(`${dateStr}T00:00:00`).getDay();
    const cur = agg.get(weekday) || { missed: 0, total: 0 };
    cur.total += p.total;
    cur.missed += p.total - p.taken;
    agg.set(weekday, cur);
  }
  const labels = locale === 'en' ? WEEKDAY_SHORT_EN : WEEKDAY_SHORT_RU;
  return Array.from(agg.entries())
    .map(([weekday, v]) => ({
      weekday,
      label: labels[weekday],
      missed: v.missed,
      total: v.total,
      missRate: v.total > 0 ? v.missed / v.total : 0,
    }))
    .filter((x) => x.missed > 0)
    .sort((a, b) => b.missRate - a.missRate || b.missed - a.missed || a.weekday - b.weekday)
    .slice(0, 2);
}

export interface DiaryWeekInsight {
  startDate: string;
  endDate: string;
  taken: number;
  total: number;
  adherencePct: number;
  sideEffects: number;
  avgMood: number | null;
  moodCount: number;
}

export interface DiaryInsights {
  periodDays: number;
  trackingStart: string | null;
  adherencePct: number;
  daysWithIntake: number;
  trackedDays: number;
  topMisses: { id: string; missed: number; total: number; missRate: number }[];
  weeks: DiaryWeekInsight[];
}

/**
 * Аналитика дневника за период (F-09): недельная динамика комплаенса, побочек и
 * настроения + вещества с наибольшими пропусками. Только описательные подсчёты
 * по самоотчёту, без диагнозов и причинных выводов.
 */
export function analyzeDiaryInsights(
  entries: DiaryEntry[],
  planSubs: string[],
  now: Date = new Date(),
  days = 30,
): DiaryInsights {
  const span = Math.max(1, Math.trunc(days) || 30);
  const dates = lastNDays(span, now);
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const plan = Array.from(new Set((planSubs || []).filter((x): x is string => typeof x === 'string' && x.length > 0)));
  const hasPlan = plan.length > 0;

  let trackingStart: string | null = null;
  for (const date of dates) {
    const e = byDate.get(date);
    if (!e) continue;
    const keys = Object.keys(e.substances || {});
    const relevant = hasPlan ? keys.some((k) => plan.includes(k)) : keys.length > 0;
    if (relevant) {
      trackingStart = date;
      break;
    }
  }
  if (!trackingStart) {
    return {
      periodDays: span,
      trackingStart: null,
      adherencePct: 0,
      daysWithIntake: 0,
      trackedDays: 0,
      topMisses: [],
      weeks: [],
    };
  }

  const perSub = new Map<string, { missed: number; total: number }>();
  let totalUnits = 0;
  let takenUnits = 0;
  let trackedDays = 0;
  let daysWithIntake = 0;
  const dayStats = new Map<string, { taken: number; total: number }>();

  for (const date of dates) {
    const e = byDate.get(date);
    let dayTaken = 0;
    let dayTotal = 0;
    if (date >= trackingStart) {
      if (hasPlan) {
        for (const id of plan) {
          const u = unitsOrOne(e?.substances[id]);
          dayTotal += u.total;
          dayTaken += u.taken;
          const cur = perSub.get(id) || { missed: 0, total: 0 };
          cur.total += u.total;
          cur.missed += u.total - u.taken;
          perSub.set(id, cur);
        }
      } else if (e) {
        for (const [id, intake] of Object.entries(e.substances)) {
          const u = unitsOrOne(intake);
          dayTotal += u.total;
          dayTaken += u.taken;
          const cur = perSub.get(id) || { missed: 0, total: 0 };
          cur.total += u.total;
          cur.missed += u.total - u.taken;
          perSub.set(id, cur);
        }
      }
    }
    if (dayTotal > 0) trackedDays++;
    if (dayTaken > 0) daysWithIntake++;
    totalUnits += dayTotal;
    takenUnits += dayTaken;
    dayStats.set(date, { taken: dayTaken, total: dayTotal });
  }

  const topMisses = Array.from(perSub.entries())
    .map(([id, v]) => ({
      id,
      missed: v.missed,
      total: v.total,
      missRate: v.total > 0 ? v.missed / v.total : 0,
    }))
    .filter((x) => x.missed > 0)
    .sort((a, b) => b.missed - a.missed || b.missRate - a.missRate)
    .slice(0, 10);

  const weeks: DiaryWeekInsight[] = [];
  for (let i = 0; i < dates.length; i += 7) {
    const chunk = dates.slice(i, i + 7);
    if (chunk.length === 0) continue;
    let wTaken = 0;
    let wTotal = 0;
    let sideEffects = 0;
    let moodSum = 0;
    let moodCount = 0;
    for (const date of chunk) {
      const st = dayStats.get(date);
      if (st) {
        wTotal += st.total;
        wTaken += st.taken;
      }
      const e = byDate.get(date);
      if (!e) continue;
      for (const intake of Object.values(e.substances)) {
        if (intake.sideEffects) sideEffects += intake.sideEffects.length;
      }
      if (typeof e.mood === 'number' && e.mood >= 1 && e.mood <= 5) {
        moodSum += e.mood;
        moodCount++;
      }
    }
    if (wTotal > 0 || sideEffects > 0 || moodCount > 0) {
      weeks.push({
        startDate: chunk[0],
        endDate: chunk[chunk.length - 1],
        taken: wTaken,
        total: wTotal,
        adherencePct: wTotal > 0 ? Math.round((wTaken / wTotal) * 100) : 0,
        sideEffects,
        avgMood: moodCount > 0 ? Math.round((moodSum / moodCount) * 10) / 10 : null,
        moodCount,
      });
    }
  }

  return {
    periodDays: span,
    trackingStart,
    adherencePct: totalUnits > 0 ? Math.round((takenUnits / totalUnits) * 100) : 0,
    daysWithIntake,
    trackedDays,
    topMisses,
    weeks,
  };
}

export interface WeeklyGoalSummary {
  targetPct: number;
  adherencePct: number;
  strongDays: number;
  trackedDays: number;
  achieved: boolean;
}

/**
 * Недельная цель (F-18): ориентир 80% — тот же порог, что уже используется для
 * серии/достижений в supplement-compliance.engine.ts (новый медицинский порог
 * не вводится, это продуктовая цель UI).
 */
export function weeklyGoal(
  entries: DiaryEntry[],
  planSubs: string[],
  now: Date = new Date(),
  targetPct = 80,
): WeeklyGoalSummary {
  const byDate = new Map(entries.map((e) => [e.date, e]));
  let total = 0;
  let taken = 0;
  let strongDays = 0;
  let trackedDays = 0;
  for (const date of lastNDays(7, now)) {
    const p = computeDayProgress(byDate.get(date), planSubs);
    total += p.total;
    taken += p.taken;
    if (p.total > 0) {
      trackedDays++;
      if (p.pct >= targetPct) strongDays++;
    }
  }
  const adherencePct = total > 0 ? Math.round((taken / total) * 100) : 0;
  return {
    targetPct,
    adherencePct,
    strongDays,
    trackedDays,
    achieved: trackedDays > 0 && adherencePct >= targetPct,
  };
}

/** Ближайшая дата срабатывания для времени ЧЧ:ММ от момента now (сегодня, иначе завтра). */
export function nextSupReminderDate(time: string, now: Date = new Date()): Date | null {
  const m = /^(\d{2}):(\d{2})$/.exec(time || '');
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return null;
  const d = new Date(now);
  d.setHours(hh, mm, 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d;
}

/** Человеческий остаток до даты срабатывания (RU по умолчанию, EN при locale='en'). */
export function supReminderCountdown(target: Date, now: Date = new Date(), locale: 'ru' | 'en' = 'ru'): string {
  const mins = Math.max(0, Math.round((target.getTime() - now.getTime()) / 60000));
  const sameDay =
    target.getDate() === now.getDate() &&
    target.getMonth() === now.getMonth() &&
    target.getFullYear() === now.getFullYear();
  const hh = String(target.getHours()).padStart(2, '0');
  const mnt = String(target.getMinutes()).padStart(2, '0');
  if (locale === 'en') {
    if (mins < 1) return 'in less than a minute';
    if (mins < 60) return `in ${mins} min`;
    const h = Math.floor(mins / 60);
    const mm = mins % 60;
    return `in ${h} h${mm > 0 ? ` ${mm} min` : ''} (${sameDay ? 'today' : 'tomorrow'} at ${hh}:${mnt})`;
  }
  if (mins < 1) return 'меньше чем через минуту';
  if (mins < 60) return `через ${mins} мин`;
  const h = Math.floor(mins / 60);
  const mm = mins % 60;
  return `через ${h} ч${mm > 0 ? ` ${mm} мин` : ''} (${sameDay ? 'сегодня' : 'завтра'} в ${hh}:${mnt})`;
}
