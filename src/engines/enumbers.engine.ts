/**
 * enumbers.engine.ts — расшифровка пищевых добавок с кодами E из маркировки
 * (например, additives_tags Open Food Facts).
 *
 * Чистый модуль без React и сети. Справочник — `src/data/enumbers.ts`.
 * Неизвестный код остаётся кодом (`known: false`) без выдуманного названия;
 * мусорные теги игнорируются. Это справочная расшифровка, не оценка безопасности.
 */
import { ENUMBERS, type EnumberCategory } from '../data/enumbers';

export interface EnumberInfo {
  code: string;
  name?: string;
  category?: EnumberCategory;
  known: boolean;
}

export interface AdditivesSummary {
  total: number;
  known: number;
  unknown: number;
  unknownCodes: string[];
  /** Готовая строка для UI: сколько распознано и какие коды без расшифровки. */
  text: string;
}

/** Текстовая запись кода E (3 цифры или 4 цифры серий 14xx/15xx) с опциональным буквенным суффиксом. */
const ENUMBER_SCAN_RE = /(?:^|[^a-z0-9])e\s*-?\s*(\d{3}|1[45]\d{2})([a-z]{0,3})(?![a-z0-9])/gi;
const ENUMBER_TAG_RE = /^(\d{3}|1[45]\d{2})([a-z]{0,3})$/i;

/**
 * Нормализовать тег/код добавки к каноническому виду `E330`, `E160a`, `E150d`.
 * Принимает `en:e330`, `e330`, `E 330`, `e-160a`, `330`. Нераспознанное → null.
 */
export function normalizeEnumberTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  s = s.replace(/^[a-z]{2,3}:/i, '').trim();
  s = s.replace(/^e\s*[-_.]?\s*/i, '');
  const m = ENUMBER_TAG_RE.exec(s);
  if (!m) return null;
  return `E${m[1]}${(m[2] || '').toLowerCase()}`;
}

/**
 * Найти добавку по коду или тегу OFF. Валидный, но отсутствующий в справочнике
 * код → `{ code, known: false }` (без name/category). Мусор → null.
 */
export function lookupEnumber(codeOrTag: unknown): EnumberInfo | null {
  const code = normalizeEnumberTag(codeOrTag);
  if (!code) return null;
  const entry = ENUMBERS[code];
  if (entry) {
    return { code: entry.code, name: entry.name, category: entry.category, known: true };
  }
  return { code, known: false };
}

/**
 * Извлечь все E-коды из строки или массива тегов OFF (дедупликация, порядок появления).
 * Мусорные элементы и не-E теги пропускаются.
 */
export function extractEnumbers(raw: unknown): string[] {
  const chunks: string[] = [];
  if (typeof raw === 'string') {
    chunks.push(raw);
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') chunks.push(item);
    }
  } else {
    return [];
  }

  const out: string[] = [];
  const seen = new Set<string>();
  const push = (code: string): void => {
    if (seen.has(code)) return;
    seen.add(code);
    out.push(code);
  };

  for (const chunk of chunks) {
    const direct = normalizeEnumberTag(chunk);
    if (direct) {
      push(direct);
      continue;
    }
    const re = new RegExp(ENUMBER_SCAN_RE.source, ENUMBER_SCAN_RE.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(chunk)) !== null) {
      push(`E${m[1]}${(m[2] || '').toLowerCase()}`);
    }
  }
  return out;
}

/**
 * Описать теги добавок OFF для UI. `count` — необязательный лимит числа позиций.
 * Неизвестные коды возвращаются только кодом (`known: false`, без name/category).
 */
export function describeAdditives(tags: unknown, count?: number): EnumberInfo[] {
  const codes = extractEnumbers(tags);
  const limit = typeof count === 'number' && Number.isFinite(count) && count > 0 ? Math.floor(count) : codes.length;
  const out: EnumberInfo[] = [];
  for (const code of codes) {
    if (out.length >= limit) break;
    const info = lookupEnumber(code);
    if (info) out.push(info);
  }
  return out;
}

/** Сводка по добавкам для UI: всего / известные / неизвестные + строка. */
export function additivesSummary(tags: unknown): AdditivesSummary {
  const items = describeAdditives(tags);
  const unknownCodes = items.filter((item) => !item.known).map((item) => item.code);
  const total = items.length;
  const known = total - unknownCodes.length;
  let text = 'Добавки не указаны';
  if (total > 0) {
    text = `Распознано ${known} из ${total}`;
    if (unknownCodes.length > 0) text += ` · без расшифровки: ${unknownCodes.join(', ')}`;
  }
  return { total, known, unknown: unknownCodes.length, unknownCodes, text };
}
