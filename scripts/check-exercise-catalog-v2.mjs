#!/usr/bin/env node
/**
 * check-exercise-catalog-v2.mjs — verify-скрипт каталога упражнений v2 (E-01 / E-09).
 *
 * Статус: legacy-алиас и эталонная реализация. Боевая проверка
 * `npm run verify:exercise-catalog-v2` идёт через нативный Rust CLI
 * (`he-verify exercise-catalog-v2`, tools/he-verify/src/exercise_catalog.rs);
 * этот модуль остаётся официальным алиасом (`node scripts/check-exercise-catalog-v2.mjs`)
 * и источником validateCatalog() для юнит-тестов.
 * Паритет: правила валидации, коды выхода и структура вывода (OK/FAIL, missing, лимит 40
 * ошибок + «…и ещё N») совпадают с Rust 1-в-1; текст диагностики битого JSON/ошибки
 * чтения файла отличается (serde_json/ОС здесь — V8/Node в Rust-версии).
 *
 * Источник правды: src/data/exercise-catalog-v2.json (free-exercise-db, Unlicense).
 * Движок exercise-catalog-v2.engine.ts читает этот JSON и санитизирует записи
 * (id/name обязательны; force/level/mechanic/equipment/category — строки или null;
 * primary/secondary/instructions — массивы строк). Медиа-индекс движок не
 * импортирует, поэтому проверки медиа здесь нет.
 *
 * Проверки:
 *  - JSON разбирается; корень — массив (или { exercises: [...] });
 *  - упражнений не меньше MIN_EXERCISES (800);
 *  - у каждой записи непустые id и name; id уникальны;
 *  - обязательные строковые поля не пустые (null допустим только для
 *    необязательных force/level/mechanic/equipment/category);
 *  - primary/secondary/instructions — массивы строк (secondary и instructions
 *    могут быть пустыми массивами; пустые элементы инструкций движок
 *    отфильтровывает, в мышцах пустые элементы запрещены);
 *  - размер файла не больше 1.2 МБ.
 *
 * Запуск: node scripts/check-exercise-catalog-v2.mjs [путь-к-json]
 * Код выхода: 0 — всё хорошо, 1 — есть нарушения (список в stderr).
 * validateCatalog() экспортируется для юнит-тестов.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_REL = 'src/data/exercise-catalog-v2.json';
export const CATALOG_FILE = path.join(ROOT, CATALOG_REL);
export const MIN_EXERCISES = 800;
export const MAX_CATALOG_BYTES = Math.round(1.2 * 1024 * 1024); // 1.2 МБ = 1 258 291 байт

/** Обязательные непустые строковые поля записи. */
const REQUIRED_STRING_FIELDS = ['id', 'name'];
/** Необязательные поля: null или непустая строка (пустая строка — нарушение). */
const OPTIONAL_STRING_FIELDS = ['force', 'level', 'mechanic', 'equipment', 'category'];
/** Массивы строк: primary обязателен и непуст; secondary/instructions могут быть пустыми. */
const ARRAY_FIELDS = ['primary', 'secondary', 'instructions'];
const SUMMARY_FIELDS = [...REQUIRED_STRING_FIELDS, ...OPTIONAL_STRING_FIELDS, ...ARRAY_FIELDS];

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractList(data) {
  if (Array.isArray(data)) return { list: data, shape: 'array' };
  if (isRecord(data) && Array.isArray(data.exercises)) return { list: data.exercises, shape: 'object' };
  return null;
}

/**
 * Проверить данные каталога v2.
 * @param {unknown} data разобранный JSON
 * @param {{ sizeBytes?: number, minCount?: number, maxBytes?: number }} [options]
 * @returns {{ ok: boolean, errors: string[], stats: { shape: string | null, count: number, sizeBytes: number | null, missing: Record<string, number>, duplicateIds: string[] } }}
 */
export function validateCatalog(data, options = {}) {
  const errors = [];
  const minCount = typeof options.minCount === 'number' ? options.minCount : MIN_EXERCISES;
  const maxBytes = typeof options.maxBytes === 'number' ? options.maxBytes : MAX_CATALOG_BYTES;
  const sizeBytes = typeof options.sizeBytes === 'number' ? options.sizeBytes : null;
  const missing = {};
  for (const field of SUMMARY_FIELDS) missing[field] = 0;
  const duplicateIds = [];
  const seenIds = new Map();
  const stats = { shape: null, count: 0, sizeBytes, missing, duplicateIds };

  if (sizeBytes !== null && sizeBytes > maxBytes) {
    errors.push(
      `Размер файла ${sizeBytes} байт (${(sizeBytes / 1024).toFixed(1)} КБ) больше лимита 1.2 МБ (${maxBytes} байт)`,
    );
  }

  const extracted = extractList(data);
  if (!extracted) {
    errors.push('Ожидался массив упражнений или объект { exercises: [...] }');
    return { ok: false, errors, stats };
  }
  stats.shape = extracted.shape;
  stats.count = extracted.list.length;
  if (extracted.list.length < minCount) {
    errors.push(`Упражнений меньше минимума: ${extracted.list.length} < ${minCount}`);
  }

  for (let i = 0; i < extracted.list.length; i += 1) {
    const item = extracted.list[i];
    const where = `Запись ${i + 1}`;
    if (!isRecord(item)) {
      errors.push(`${where}: ожидался объект упражнения`);
      for (const field of SUMMARY_FIELDS) missing[field] += 1;
      continue;
    }

    for (const field of REQUIRED_STRING_FIELDS) {
      const value = item[field];
      if (typeof value !== 'string' || !value.trim()) {
        errors.push(`${where}: пустое или отсутствующее поле ${field}`);
        missing[field] += 1;
      } else if (value !== value.trim()) {
        errors.push(`${where}: поле ${field} содержит пробелы по краям`);
      }
    }

    if (typeof item.id === 'string' && item.id.trim()) {
      const id = item.id.trim();
      if (seenIds.has(id)) {
        if (!duplicateIds.includes(id)) duplicateIds.push(id);
        errors.push(`Дубликат id «${id}»: записи ${seenIds.get(id)} и ${i + 1}`);
      } else {
        seenIds.set(id, i + 1);
      }
    }

    for (const field of OPTIONAL_STRING_FIELDS) {
      if (!(field in item) || item[field] === null) {
        missing[field] += 1;
        continue;
      }
      const value = item[field];
      if (typeof value !== 'string') {
        errors.push(`${where}: поле ${field} должно быть строкой или null`);
        missing[field] += 1;
      } else if (!value.trim()) {
        errors.push(`${where}: пустая строка в поле ${field}`);
        missing[field] += 1;
      } else if (value !== value.trim()) {
        errors.push(`${where}: поле ${field} содержит пробелы по краям`);
      }
    }

    for (const field of ARRAY_FIELDS) {
      const value = item[field];
      if (!Array.isArray(value)) {
        errors.push(`${where}: поле ${field} должно быть массивом строк`);
        missing[field] += 1;
        continue;
      }
      if (field === 'primary' && value.length === 0) {
        errors.push(`${where}: пустой список primary`);
        missing[field] += 1;
        continue;
      }
      let badItems = 0;
      for (const entry of value) {
        if (typeof entry !== 'string') badItems += 1;
        // В instructions исходника free-exercise-db встречаются пустые строки
        // (2 упражнения); движок их отфильтровывает (toStringArray), поэтому
        // для instructions пустые элементы допустимы, для мышц — нет.
        else if (field !== 'instructions' && !entry.trim()) badItems += 1;
      }
      if (badItems > 0) {
        errors.push(`${where}: в поле ${field} ${badItems} нестроковых/пустых элемент(ов)`);
      }
    }
  }

  return { ok: errors.length === 0, errors, stats };
}

function main(argv) {
  const arg = argv[2];
  const target = arg ? path.resolve(process.cwd(), arg) : CATALOG_FILE;
  if (!fs.existsSync(target)) {
    console.error(`[exercise-catalog-v2] FAIL: файл не найден: ${target}`);
    return 1;
  }
  let sizeBytes;
  let raw;
  try {
    sizeBytes = fs.statSync(target).size;
    raw = fs.readFileSync(target, 'utf8');
  } catch (err) {
    console.error(
      `[exercise-catalog-v2] FAIL: не удалось прочитать ${target}: ${err instanceof Error ? err.message : err}`,
    );
    return 1;
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error(
      `[exercise-catalog-v2] FAIL: JSON не разбирается (${(sizeBytes / 1024).toFixed(1)} КБ): ${err instanceof Error ? err.message : err}`,
    );
    return 1;
  }
  const result = validateCatalog(data, { sizeBytes });
  const sizeKb = (sizeBytes / 1024).toFixed(1);
  const missingStr = Object.entries(result.stats.missing)
    .map(([field, n]) => `${field}=${n}`)
    .join(' ');
  if (!result.ok) {
    console.error(
      `[exercise-catalog-v2] FAIL: ${result.errors.length} нарушений (упражнений: ${result.stats.count}, размер: ${sizeKb} КБ, дублей id: ${result.stats.duplicateIds.length}, missing: ${missingStr})`,
    );
    const shown = result.errors.slice(0, 40);
    for (const err of shown) console.error(`  - ${err}`);
    if (result.errors.length > shown.length) {
      console.error(`  …и ещё ${result.errors.length - shown.length} нарушений`);
    }
    return 1;
  }
  console.log(
    `[exercise-catalog-v2] OK: ${result.stats.count} упражнений, ${sizeKb} КБ (${sizeBytes} байт, лимит 1.2 МБ), дублей id: 0, missing: ${missingStr}`,
  );
  return 0;
}

const isDirectRun = (() => {
  try {
    // Windows: буква диска может прийти в другом регистре — сравниваем без учёта регистра.
    const a = path.resolve(process.argv[1] || '');
    const b = path.resolve(fileURLToPath(import.meta.url));
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  process.exitCode = main(process.argv);
}
