/**
 * arm-protocol-import.engine.ts — ARM-R26: импорт протоколов соревнований.
 *
 * Поддерживает:
 *  - JSON `{ date, implement, attempts:[{weightKg,success}] }` и CSV/TSV-протоколы (через arm-result-import);
 *  - свободный текст/таблицы протокола (попытка/вес/результат, «взял/не взял», «зачёт/неудача»);
 *  - изображения/PDF — через существующий OCR/PDF пайплайн (`recognizeImageTextOffline` / `parseLabFile`)
 *    с явной пометкой, что распознанный текст — черновик и требует проверки пользователем.
 * Ничего не сохраняет сам: возвращает разобранный результат + warnings/errors.
 */
import {
  parseArmResultCsv,
  parseArmResultJson,
  normalizeArmImplement,
  type ArmResultImportResult,
} from './arm-result-import.engine';
import { loadPlatformLog, savePlatformLogEntryResult, type PlatformLogEntry } from './arm-platform.engine';
import { isIsoDate, localIsoDate } from '../../core/local-date';

export interface ArmProtocolImportPreview {
  result: ArmResultImportResult;
  source: 'json' | 'csv' | 'text' | 'ocr';
  rawTextPreview: string;
  textLength: number;
  needsReview: boolean;
  notes: string[];
}

const SUCCESS_WORDS =
  /(успех|успеш|зач[её]т|выполнен|взял|взят|взято|(?<![а-яё])есть(?![а-яё])|(?<![а-яё])да(?![а-яё])|yes|ok|good|true|✓|✔)/i;
const FAIL_WORDS =
  /(неудач|не\s*удал|не\s*взял|не\s*зач|не\s*выполн|провал|мимо|промах|сорван|(?<![а-яё])нет(?![а-яё])|no|fail|bad|false|✗|✘|x\b)/i;
const HEADER_LINE =
  /^(попытка|attempt|вес|weight|результат|result|итог|место|place|имя|name|дата|date|снаряд|implement|соревнован)/i;
const DATE_RE = /(\d{4}-\d{2}-\d{2})|(\d{2})[./](\d{2})[./](\d{4})/;
const WEIGHT_RE = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:кг|kg|lb|фунт)?/i;

/** Вес в кг: lb/фунт конвертируются в кг (×0.45359237), иначе число как есть. */
function weightKgString(numRaw: string, unit?: string): string {
  const val = Number(String(numRaw).replace(',', '.'));
  if (!Number.isFinite(val)) return String(numRaw).replace(',', '.');
  const isLb = !!unit && /lb|фунт/i.test(unit);
  const kg = isLb ? Math.round(val * 0.45359237 * 100) / 100 : val;
  return String(kg);
}

function cleanText(raw: string): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}

function extractDate(text: string, fallback: string): string {
  const m = text.match(DATE_RE);
  if (!m) return fallback;
  if (m[1]) return isIsoDate(m[1]) ? m[1] : fallback;
  const dd = m[2];
  const mm = m[3];
  const yyyy = m[4];
  if (dd && mm && yyyy) {
    const candidate = `${yyyy}-${String(Math.max(1, Math.min(12, Number(mm)))).padStart(2, '0')}-${String(
      Math.max(1, Math.min(31, Number(dd))),
    ).padStart(2, '0')}`;
    return isIsoDate(candidate) ? candidate : fallback;
  }
  return fallback;
}

function detectImplementInLine(line: string): string | null {
  const low = line.toLowerCase();
  // Прямые алиасы/фразы (порядок: длинные раньше коротких).
  for (const token of [
    'ironmind block',
    'ironmind_block',
    'rolling thunder',
    'rolling_thunder',
    'apollon',
    'axle',
    'saxon',
    'country crush',
    'country_crush',
    'grandfather',
    'silver bullet',
    'pinch',
    'hub',
    'coc',
    'anvil',
    'excalibur',
    'block',
  ]) {
    if (low.includes(token)) {
      const norm = normalizeArmImplement(token);
      if (norm) return norm;
    }
  }
  for (const part of line.split(/[;|\t]/)) {
    const norm = normalizeArmImplement(part.trim());
    if (norm) return norm;
  }
  return null;
}

/**
 * Разбор свободного текста/таблицы протокола. Возвращает нормализованный CSV для
 * существующего парсера или ошибки, если не удалось выделить ни одной попытки.
 */
export function protocolTextToCsv(
  raw: string,
  opts: { implement?: string; dateIso?: string } = {},
): {
  csv: string;
  errors: string[];
  warnings: string[];
  detectedImplement?: string;
  detectedDate?: string;
} {
  const text = cleanText(raw);
  const errors: string[] = [];
  const warnings: string[] = [];
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) {
    errors.push('Текст протокола пуст.');
    return { csv: '', errors, warnings };
  }
  const fallbackDate = opts.dateIso || localIsoDate();
  const date = opts.dateIso || extractDate(text, fallbackDate);
  let implement = opts.implement ? normalizeArmImplement(opts.implement) || '' : '';
  let detectedImplement = implement || undefined;
  const outRows: string[] = [];

  for (const line of lines) {
    const impl = detectImplementInLine(line);
    if (impl) {
      if (!implement) {
        implement = impl;
        detectedImplement = impl;
      }
      // Если строка только заголовок снаряда — пропускаем.
      if (!/\d/.test(line.replace(/[\d.]+\s*(кг|kg|lb)/i, '')) && line.length < 60 && !/(попыт|attempt)/i.test(line))
        continue;
    } else if (HEADER_LINE.test(line) && !/\d/.test(line)) {
      continue;
    }
    if (DATE_RE.test(line) && !/\d{1,3}(?:[.,]\d{1,2})?\s*(кг|kg)/i.test(line)) continue;
    // Разделитель: `;`/tab/`|` всегда; запятая — только если их нет и в строке ≥2 запятых
    // (обычный CSV `1,60,взял`; десятичная запятая `60,5 кг` одна и остаётся в ячейке).
    const hasHardDelim = /[;\t|]/.test(line);
    const commaCount = (line.match(/,/g) || []).length;
    const delim = !hasHardDelim && commaCount >= 2 ? /,/ : /[;\t|]/;
    let cells = line
      .split(delim)
      .map((c) => c.trim())
      .filter(Boolean);
    // Если строка одна (текст), пробуем выделить вес/результат регулярками.
    if (cells.length < 2) {
      const attemptM = line.match(/^\s*(\d{1,2})[.)]\s*/);
      const body = attemptM ? line.slice(attemptM[0].length).trim() : line;
      const weightWithUnit = body.match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(кг|kg|lb|фунт)/i);
      const weightM = weightWithUnit || body.match(WEIGHT_RE);
      const fail = FAIL_WORDS.test(body);
      const ok = !fail && SUCCESS_WORDS.test(body);
      if (weightM && (ok || fail)) {
        const attempt = attemptM ? Number(attemptM[1]) : outRows.length + 1;
        const weight = weightKgString(weightM[1], weightWithUnit ? weightWithUnit[2] : undefined);
        outRows.push(`${attempt};${weight};${ok ? '1' : '0'}`);
        continue;
      }
      warnings.push(`Строка пропущена (не распознаны вес/результат): «${line.slice(0, 80)}».`);
      continue;
    }
    // Табличный формат: ищем пару вес + результат, отбрасывая лишние колонки.
    let attempt: number | null = null;
    let weight: string | null = null;
    let result: '1' | '0' | null = null;
    let usedImplementCol = false;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (normalizeArmImplement(c)) {
        if (!implement) {
          implement = normalizeArmImplement(c)!;
          detectedImplement = implement;
        }
        usedImplementCol = true;
        continue;
      }
      if (attempt == null && /^\d{1,2}$/.test(c) && Number(c) >= 1 && Number(c) <= 12 && weight == null) {
        attempt = Number(c);
        continue;
      }
      if (weight == null && /\d/.test(c) && /^[\d\s.,]+(кг|kg|lb|фунт)?$/i.test(c)) {
        const m = c.match(/^([\d\s.,]+?)\s*(кг|kg|lb|фунт)?$/i);
        if (m) {
          const numStr = m[1].replace(/\s+/g, '');
          const val = Number(numStr.replace(',', '.'));
          if (Number.isFinite(val) && val > 0 && val <= 500) {
            weight = weightKgString(numStr, m[2]);
            continue;
          }
        }
      }
      if (result == null) {
        if (FAIL_WORDS.test(c)) result = '0';
        else if (SUCCESS_WORDS.test(c)) result = '1';
        else if (/^(?:1|0)(?:[.,]0)?$/.test(c.trim())) result = c.trim().startsWith('1') ? '1' : '0';
      }
    }
    void usedImplementCol;
    if (weight != null && result != null) {
      outRows.push(`${attempt ?? outRows.length + 1};${weight};${result}`);
    } else {
      warnings.push(`Строка пропущена (не найдены вес/результат): «${line.slice(0, 100)}».`);
    }
  }
  if (!outRows.length) errors.push('Не удалось выделить ни одной попытки из протокола.');
  if (!implement) warnings.push('Снаряд не распознан — выберите его вручную перед импортом.');
  // Формат совместим с parseArmResultCsv: голая дата YYYY-MM-DD + строки `попытка;вес;результат`.
  const csv = [date, ...outRows].join('\n');
  return { csv, errors, warnings, detectedImplement, detectedDate: date };
}

/** Полный разбор текста (JSON / CSV / свободный текст). */
export function parseArmProtocolText(
  raw: string,
  opts: { sex?: string; implement?: string; dateIso?: string } = {},
): ArmProtocolImportPreview {
  const text = cleanText(raw);
  const notes: string[] = [];
  const sex = opts.sex || 'male';
  const preview = text.slice(0, 160).replace(/\s+/g, ' ');
  if (!text) {
    return {
      result: {
        entries: [],
        implement: '',
        dateIso: opts.dateIso || localIsoDate(),
        bestKg: 0,
        wrPct: 0,
        totalKg: 0,
        warnings: [],
        errors: ['Текст протокола пуст.'],
      },
      source: 'text',
      rawTextPreview: '',
      textLength: 0,
      needsReview: true,
      notes,
    };
  }
  if (text.startsWith('{') || text.startsWith('[')) {
    // Fallback-поля из формы (снаряд/дата), если в JSON их нет, применяем до разбора.
    let jsonText = text;
    try {
      const rawObj = JSON.parse(text);
      const rec = Array.isArray(rawObj) ? rawObj[0] : rawObj;
      if (rec && typeof rec === 'object') {
        if (!rec.implement && !rec.sport && opts.implement) rec.implement = opts.implement;
        if (!rec.date && !rec.dateIso && !rec.date_competition && opts.dateIso) rec.date = opts.dateIso;
        if (Array.isArray(rawObj)) rawObj[0] = rec;
        jsonText = JSON.stringify(rawObj);
      }
    } catch {
      /* parseArmResultJson вернёт честную ошибку */
    }
    const result = parseArmResultJson(jsonText, sex);
    return {
      result,
      source: 'json',
      rawTextPreview: preview,
      textLength: text.length,
      needsReview: true,
      notes: ['JSON-протокол распознан; проверьте дату/снаряд/попытки.'],
    };
  }
  // Явный CSV с заголовком/форматом smoke? Сначала пробуем свободный парсер; он же формирует CSV.
  const conv = protocolTextToCsv(text, { implement: opts.implement, dateIso: opts.dateIso });
  let result: ArmResultImportResult | null = null;
  if (!conv.errors.length) {
    result = parseArmResultCsv(conv.csv, conv.detectedImplement || opts.implement || '', sex);
  }
  if (!result || (result.errors.length && result.entries.length === 0)) {
    // Fallback: исходный CSV-парсер (на случай уже готового CSV с заголовками).
    const fallback = parseArmResultCsv(text, opts.implement || '', sex);
    if (fallback.entries.length > 0) {
      result = fallback;
      notes.push('Использован прямой CSV-разбор.');
    } else {
      result = {
        entries: [],
        implement: conv.detectedImplement || normalizeArmImplement(opts.implement || '') || '',
        dateIso: conv.detectedDate || opts.dateIso || localIsoDate(),
        bestKg: 0,
        wrPct: 0,
        totalKg: 0,
        warnings: [...conv.warnings, ...fallback.warnings],
        errors: [...conv.errors, ...fallback.errors].slice(0, 8),
      };
    }
  }
  if (conv.warnings.length) {
    for (const w of conv.warnings.slice(0, 4)) if (!notes.includes(w)) notes.push(w);
  }
  return {
    result,
    source: 'text',
    rawTextPreview: preview,
    textLength: text.length,
    needsReview: true,
    notes: [...notes, 'Протокол распознан как черновик — проверьте попытки перед сохранением.'],
  };
}

export interface ArmProtocolPlatformImportResult {
  ok: boolean;
  savedCount: number;
  added: number;
  log: PlatformLogEntry[];
  error?: string;
}

/**
 * Сохранение протокола в журнал платформы с честным результатом по каждой попытке:
 * учитывает квоту/сбой Storage, лимит 52 (вытеснение старых) и дубликаты.
 */
export function importArmProtocolToPlatformDetailed(
  preview: ArmProtocolImportPreview,
  sex = 'male',
): ArmProtocolPlatformImportResult {
  const log0 = loadPlatformLog();
  if (!preview || preview.result.errors.length > 0 || preview.result.entries.length === 0) {
    return { ok: false, savedCount: 0, added: 0, log: log0, error: 'Нет валидных попыток для сохранения.' };
  }
  if (!preview.result.implement) {
    return { ok: false, savedCount: 0, added: 0, log: log0, error: 'Не указан снаряд.' };
  }
  let log = log0;
  let savedCount = 0;
  let added = 0;
  for (const entry of preview.result.entries) {
    const res = savePlatformLogEntryResult({
      implement: preview.result.implement,
      sex,
      weightKg: entry.weightKg,
      success: entry.success,
      dateIso: preview.result.dateIso,
    });
    if (res.saved) {
      savedCount++;
      added += Math.max(0, res.log.length - log.length);
    }
    log = res.log;
  }
  const ok = savedCount === preview.result.entries.length;
  return {
    ok,
    savedCount,
    added,
    log,
    ...(ok
      ? {}
      : { error: savedCount === 0 ? 'Журнал не обновлён (Storage/согласие).' : 'Сохранено частично (сбой Storage).' }),
  };
}

/** Сохранение разобранного протокола в платформенный журнал (пользователь подтвердил). */
export function importArmProtocolToPlatform(preview: ArmProtocolImportPreview, sex = 'male'): PlatformLogEntry[] {
  if (!preview || preview.result.errors.length > 0 || preview.result.entries.length === 0) {
    return [];
  }
  return importArmProtocolToPlatformDetailed(preview, sex).log;
}

/**
 * OCR‑обёртка: принимает уже распознанный текст (из OCR/PDF пайплайна) и парсит его.
 * Само распознавание файлов выполняется в UI через существующий ocr-engine/pdf-parser,
 * чтобы не дублировать Tesseract/PDF-пайплайн и не тянуть тяжёлые зависимости в движок.
 */
export function parseArmProtocolOcrText(
  ocrText: string,
  opts: { sex?: string; implement?: string; dateIso?: string } = {},
): ArmProtocolImportPreview {
  const p = parseArmProtocolText(ocrText, opts);
  return {
    ...p,
    source: 'ocr',
    notes: [...p.notes, 'Текст получен через OCR/PDF — обязательно сверьте цифры с оригиналом.'],
  };
}

export function armProtocolPreviewLines(preview: ArmProtocolImportPreview | null | undefined): string[] {
  if (!preview) return [];
  const r = preview.result;
  const lines: string[] = [];
  const sourceRu =
    preview.source === 'json'
      ? 'JSON'
      : preview.source === 'csv'
        ? 'CSV'
        : preview.source === 'ocr'
          ? 'OCR/PDF'
          : 'текст';
  lines.push(`Источник: ${sourceRu}; снаряд: ${r.implement || '—'}; дата: ${r.dateIso || '—'}.`);
  if (r.entries.length) {
    lines.push(
      `Попытки: ${r.entries.map((e) => `${e.attempt}) ${e.weightKg} кг ${e.success ? '✓' : '✗'}`).join(', ')}.`,
    );
    lines.push(`Лучший результат: ${r.bestKg} кг; сумма: ${r.totalKg} кг${r.wrPct ? `; ${r.wrPct}% WR` : ''}.`);
  }
  for (const w of [...(r.warnings || []), ...(r.errors || [])].slice(0, 6)) lines.push(w);
  for (const n of preview.notes.slice(0, 4)) lines.push(n);
  return lines;
}
