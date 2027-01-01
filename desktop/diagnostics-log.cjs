'use strict';

/**
 * diagnostics-log.cjs — локальная диагностика Windows-версии Health Engine
 * (desktop/main.cjs): JSONL-журнал событий с суточной ротацией и жёстким
 * лимитом размера (≤ 2 МБ × 5 файлов на дату).
 *
 * Чистый CommonJS, только встроенные модули Node.js (node:fs, node:path).
 * Файлы: `<dir>/app-YYYYMMDD.jsonl` (активный) и `app-YYYYMMDD.N.jsonl`
 * (ротации, N = 1 — самая свежая). Каталог создаётся лениво при первой записи.
 *
 * Все публичные функции безопасны к ошибкам файловой системы: запись
 * возвращает false, чтение — пустое значение/безопасный фолбэк, исключения
 * наружу не выбрасываются. Сети нет.
 */

const nodeFs = require('node:fs');
const nodePath = require('node:path');

const MAX_LOG_BYTES = 2 * 1024 * 1024;
const MAX_LOG_FILES = 5;
const MAX_STRING_LENGTH = 500;
const MAX_OBJECT_DEPTH = 4;
const MAX_ARRAY_ITEMS = 50;
const MAX_EVENT_LENGTH = 80;
const MAX_TAIL_LINES = 80;
const MAX_BUNDLE_BYTES = 1024 * 1024;
const TRUNCATION_MARKER = '…truncated';
const REDACTED = '[redacted]';
const SENSITIVE_KEY_PATTERN = /token|password|secret|pin|cookie|authorization/i;
const DIAGNOSTIC_FILE_PATTERN = /^app-.*\.jsonl$/;
const ROTATED_FILE_NAME_PATTERN = /^app-(\d{8})(?:\.(\d+))?\.jsonl$/;
const BUNDLE_HEADER = '# Health Engine diagnostics\n';

function resolveFs(fsModule) {
  return fsModule && typeof fsModule === 'object' ? fsModule : nodeFs;
}

function normalizePositiveInt(value, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const intValue = Math.floor(value);
  return intValue >= 1 ? intValue : fallback;
}

/**
 * JSON-безопасная копия произвольного значения для записи в журнал:
 *  • строки длиннее 500 символов обрезаются и получают '…';
 *  • вложенность объектов/массивов — не глубже 4 уровней ('[max-depth]');
 *  • массивы — не длиннее 50 элементов;
 *  • значения ключей, совпадающих с /token|password|secret|pin|cookie|authorization/i,
 *    заменяются на '[redacted]';
 *  • циклические ссылки заменяются на '[circular]';
 *  • NaN/Infinity → null, BigInt → строка, Date → ISO-строка.
 */
function sanitizeValue(value, depth, seen) {
  if (value === null) return null;
  const valueType = typeof value;
  if (valueType === 'string') {
    return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…` : value;
  }
  if (valueType === 'number') return Number.isFinite(value) ? value : null;
  if (valueType === 'boolean') return value;
  if (valueType === 'bigint') return value.toString();
  if (valueType === 'undefined') return null;
  if (valueType === 'function') return '[function]';
  if (valueType === 'symbol') return value.toString();

  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isNaN(time) ? null : value.toISOString();
  }
  if (seen.has(value)) return '[circular]';
  if (depth >= MAX_OBJECT_DEPTH) return '[max-depth]';

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const limit = Math.min(value.length, MAX_ARRAY_ITEMS);
      const out = new Array(limit);
      for (let index = 0; index < limit; index += 1) {
        out[index] = sanitizeValue(value[index], depth + 1, seen);
      }
      return out;
    }
    const out = {};
    for (const key of Object.keys(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = REDACTED;
      } else {
        out[key] = sanitizeValue(value[key], depth + 1, seen);
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function sanitizeDiagnosticData(value) {
  try {
    return sanitizeValue(value, 0, new WeakSet());
  } catch {
    return null;
  }
}

/** Локальная дата (не UTC) в формате YYYYMMDD — как в имени файла. */
function formatLocalDateKey(ms) {
  const date = new Date(ms);
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function diagnosticFileName(ms) {
  return `app-${formatLocalDateKey(ms)}.jsonl`;
}

function rotatedFileName(baseName, index) {
  return `${baseName}.${index}.jsonl`;
}

function parseRotatedFileName(name) {
  const match = ROTATED_FILE_NAME_PATTERN.exec(name);
  if (!match) return null;
  return { date: match[1], index: match[2] ? Number(match[2]) : 0 };
}

/**
 * Хронологический порядок файлов (старые → новые): сначала по дате, внутри
 * даты сначала самые старые ротации (.max → .1), активный файл последний.
 */
function sortChronologically(names) {
  return names.slice().sort((left, right) => {
    const leftParsed = parseRotatedFileName(left);
    const rightParsed = parseRotatedFileName(right);
    if (leftParsed && rightParsed) {
      if (leftParsed.date !== rightParsed.date) return leftParsed.date < rightParsed.date ? -1 : 1;
      return rightParsed.index - leftParsed.index;
    }
    if (leftParsed) return -1;
    if (rightParsed) return 1;
    if (left < right) return -1;
    return left > right ? 1 : 0;
  });
}

/**
 * Ротация активного файла перед переполнением:
 * active → .1, .1 → .2, … до maxFiles-1; самый старый файл удаляется.
 * При maxFiles = 1 активный файл просто удаляется (остаётся один слот).
 */
function rotateLogFile(fsModule, dir, baseName, maxFiles) {
  const activePath = nodePath.join(dir, `${baseName}.jsonl`);
  if (maxFiles <= 1) {
    try {
      fsModule.unlinkSync(activePath);
    } catch {
      /* активного файла может не быть */
    }
    return;
  }
  const oldestIndex = maxFiles - 1;
  try {
    fsModule.unlinkSync(nodePath.join(dir, rotatedFileName(baseName, oldestIndex)));
  } catch {
    /* самого старого файла может не быть */
  }
  for (let index = oldestIndex - 1; index >= 1; index -= 1) {
    const fromPath = nodePath.join(dir, rotatedFileName(baseName, index));
    const toPath = nodePath.join(dir, rotatedFileName(baseName, index + 1));
    try {
      fsModule.renameSync(fromPath, toPath);
    } catch (error) {
      if (!error || error.code !== 'ENOENT') throw error;
    }
  }
  try {
    fsModule.renameSync(activePath, nodePath.join(dir, rotatedFileName(baseName, 1)));
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error;
  }
}

/**
 * Создаёт логгер диагностики.
 * @param {object} options
 * @param {string} options.dir — каталог журналов (создаётся при первой записи).
 * @param {() => number} [options.now] — источник времени (мс), по умолчанию Date.now.
 * @param {number} [options.maxBytes] — порог ротации активного файла (2 МБ).
 * @param {number} [options.maxFiles] — максимум файлов на дату, включая активный (5).
 * @param {object} [options.fsModule] — инъекция модуля fs (для тестов).
 * @returns {{ log: (event: unknown, data?: unknown) => boolean }}
 */
function createDiagnosticsLog(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const dir = typeof opts.dir === 'string' && opts.dir.trim().length > 0 ? opts.dir : '';
  const nowFn = typeof opts.now === 'function' ? opts.now : Date.now;
  const maxBytes = normalizePositiveInt(opts.maxBytes, MAX_LOG_BYTES);
  const maxFiles = normalizePositiveInt(opts.maxFiles, MAX_LOG_FILES);
  const fsModule = resolveFs(opts.fsModule);

  function log(event, data) {
    try {
      if (!dir) return false;
      const nowMs = nowFn();
      if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return false;
      const ts = new Date(nowMs).toISOString();
      const baseName = `app-${formatLocalDateKey(nowMs)}`;
      const activePath = nodePath.join(dir, `${baseName}.jsonl`);
      const record = `${JSON.stringify({
        ts,
        event: String(event).slice(0, MAX_EVENT_LENGTH),
        data: sanitizeDiagnosticData(data || {}),
      })}\n`;
      const recordBytes = Buffer.byteLength(record, 'utf8');

      fsModule.mkdirSync(dir, { recursive: true });
      let currentSize = 0;
      try {
        const stat = fsModule.statSync(activePath);
        if (stat && Number.isFinite(stat.size)) currentSize = stat.size;
      } catch {
        currentSize = 0;
      }
      if (currentSize > 0 && currentSize + recordBytes > maxBytes) {
        rotateLogFile(fsModule, dir, baseName, maxFiles);
      }
      fsModule.appendFileSync(activePath, record, 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  return { log };
}

/**
 * Имена файлов диагностики `app-*.jsonl` в каталоге, по возрастанию имени.
 * Отсутствующий/недоступный каталог → [].
 */
function listDiagnosticFiles(dir, fsModule) {
  try {
    const fsm = resolveFs(fsModule);
    if (typeof dir !== 'string' || dir.length === 0) return [];
    const entries = fsm.readdirSync(dir);
    if (!Array.isArray(entries)) return [];
    return entries
      .filter((name) => typeof name === 'string' && DIAGNOSTIC_FILE_PATTERN.test(name))
      .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  } catch {
    return [];
  }
}

/**
 * Последние `maxLines` строк журнала (по всем файлам, старые → новые),
 * каждая завершается '\n'. Ошибки/отсутствие файлов → ''.
 */
function readDiagnosticTail(dir, maxLines = MAX_TAIL_LINES, fsModule) {
  try {
    const fsm = resolveFs(fsModule);
    const limit =
      typeof maxLines === 'number' && Number.isFinite(maxLines) && maxLines >= 0
        ? Math.floor(maxLines)
        : MAX_TAIL_LINES;
    if (limit === 0) return '';

    const files = sortChronologically(listDiagnosticFiles(dir, fsm));
    const collectedNewestFirst = [];
    for (let fileIndex = files.length - 1; fileIndex >= 0 && collectedNewestFirst.length < limit; fileIndex -= 1) {
      const filePath = nodePath.join(dir, files[fileIndex]);
      let content = '';
      try {
        const raw = fsm.readFileSync(filePath, 'utf8');
        content = Buffer.isBuffer(raw) ? raw.toString('utf8') : typeof raw === 'string' ? raw : '';
      } catch {
        continue;
      }
      if (content.length === 0) continue;
      const fileLines = content.split(/\r?\n/);
      for (
        let lineIndex = fileLines.length - 1;
        lineIndex >= 0 && collectedNewestFirst.length < limit;
        lineIndex -= 1
      ) {
        const line = fileLines[lineIndex];
        if (line.length === 0) continue;
        collectedNewestFirst.push(line);
      }
    }
    if (collectedNewestFirst.length === 0) return '';
    collectedNewestFirst.reverse();
    return `${collectedNewestFirst.join('\n')}\n`;
  } catch {
    return '';
  }
}

/** Побайтовая обрезка UTF-8 строки без разрыва многобайтового символа. */
function sliceUtf8Bytes(text, maxBytes) {
  if (maxBytes <= 0) return '';
  const buffer = Buffer.from(text, 'utf8');
  if (buffer.length <= maxBytes) return text;
  let end = maxBytes;
  while (end > 0 && end < buffer.length && (buffer[end] & 0xc0) === 0x80) {
    end -= 1;
  }
  return buffer.subarray(0, end).toString('utf8');
}

/**
 * Текстовый бандл для экспорта/диагностики:
 *  строка `# Health Engine diagnostics\n`;
 *  строка JSON метаданных (appVersion/platform/generatedAt + переданный meta);
 *  содержимое всех файлов `app-*.jsonl` (старые → новые) не длиннее 1 МБ,
 *  при обрезке в конце добавляется '…truncated'. Никогда не бросает.
 */
function buildDiagnosticsBundle(dir, meta = {}, fsModule) {
  let metaJson = '{}';
  try {
    const fsm = resolveFs(fsModule);
    const rawMeta = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};
    const mergedMeta = {
      appVersion: '',
      platform: process.platform,
      generatedAt: new Date().toISOString(),
      ...rawMeta,
    };
    const cleanMeta = sanitizeDiagnosticData(mergedMeta);
    metaJson = JSON.stringify(cleanMeta && typeof cleanMeta === 'object' ? cleanMeta : {});

    const files = sortChronologically(listDiagnosticFiles(dir, fsm));
    const markerBytes = Buffer.byteLength(TRUNCATION_MARKER, 'utf8');
    let remainingBytes = MAX_BUNDLE_BYTES;
    let body = '';
    for (const name of files) {
      let content = '';
      try {
        const raw = fsm.readFileSync(nodePath.join(dir, name));
        content = Buffer.isBuffer(raw) ? raw.toString('utf8') : typeof raw === 'string' ? raw : '';
      } catch {
        continue;
      }
      if (content.length === 0) continue;
      const contentBytes = Buffer.byteLength(content, 'utf8');
      if (contentBytes <= remainingBytes) {
        body += content;
        remainingBytes -= contentBytes;
        continue;
      }
      const budget = Math.max(0, remainingBytes - markerBytes);
      body += `${sliceUtf8Bytes(content, budget)}${TRUNCATION_MARKER}`;
      remainingBytes = 0;
      break;
    }
    return `${BUNDLE_HEADER}${metaJson}\n${body}`;
  } catch {
    return `${BUNDLE_HEADER}${metaJson}\n`;
  }
}

const MAX_CRASH_DUMPS = 20;
const MAX_CRASH_SCAN_DEPTH = 2;
const MAX_CRASH_NAME_LENGTH = 160;

/**
 * D-18: список локальных crash-дампов в каталоге (userData/crashes, включая
 * вложенные папки Crashpad) для показа в диагностическом бандле. Возвращает
 * `{ file, size, modifiedAt }` от свежих к старым; ошибки/отсутствие → [].
 */
function listCrashDumps(dir, fsModule) {
  try {
    const fsm = resolveFs(fsModule);
    if (typeof dir !== 'string' || dir.length === 0) return [];
    const collected = [];
    const walk = (currentDir, prefix, depth) => {
      let entries;
      try {
        entries = fsm.readdirSync(currentDir, { withFileTypes: true });
      } catch {
        return;
      }
      if (!Array.isArray(entries)) return;
      for (const entry of entries) {
        if (!entry || typeof entry.name !== 'string') continue;
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory && entry.isDirectory()) {
          if (depth < MAX_CRASH_SCAN_DEPTH) walk(nodePath.join(currentDir, entry.name), relative, depth + 1);
          continue;
        }
        if (entry.isFile && !entry.isFile()) continue;
        try {
          const stat = fsm.statSync(nodePath.join(currentDir, entry.name));
          if (!stat || !stat.isFile()) continue;
          collected.push({
            file: relative.slice(0, MAX_CRASH_NAME_LENGTH),
            size: Number.isFinite(stat.size) ? stat.size : 0,
            modifiedAt: Number.isFinite(stat.mtimeMs) ? Math.floor(stat.mtimeMs) : 0,
          });
        } catch {
          /* файл мог исчезнуть между readdir и stat */
        }
      }
    };
    walk(dir, '', 0);
    collected.sort((left, right) => right.modifiedAt - left.modifiedAt || (left.file < right.file ? -1 : 1));
    return collected.slice(0, MAX_CRASH_DUMPS);
  } catch {
    return [];
  }
}

module.exports = {
  MAX_LOG_BYTES,
  MAX_LOG_FILES,
  sanitizeDiagnosticData,
  createDiagnosticsLog,
  listDiagnosticFiles,
  readDiagnosticTail,
  buildDiagnosticsBundle,
  listCrashDumps,
};
