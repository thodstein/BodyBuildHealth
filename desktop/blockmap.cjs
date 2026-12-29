'use strict';

/**
 * blockmap.cjs — клиентская часть дифференциальной загрузки NSIS-установщика
 * по `.blockmap` electron-builder (формат v2).
 *
 * Файл `.blockmap` — это gzip-сжатый JSON вида
 * `{ version: "2", files: [{ name, offset, sizes: [...], checksums: [...] }] }`.
 * Контрольные суммы блоков непрозрачны: мы не пересчитываем их, а сравниваем
 * строки между старым и новым blockmap; итоговая проверка SHA-256 установщика
 * гарантирует корректность результата.
 *
 * Чистый CommonJS без внешних зависимостей (только встроенные модули Node).
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const BLOCKMAP_VERSION = '2';
const MAX_TOTAL_BYTES = 4 * 1024 * 1024 * 1024; // 4 ГиБ
const MAX_BLOCKS = 500000;
const MAX_CHECKSUM_LENGTH = 128;
const MAX_DECOMPRESSED_BYTES = 64 * 1024 * 1024;
const COPY_CHUNK_BYTES = 4 * 1024 * 1024;
const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;

function blockmapError(message) {
  return new Error(`Некорректный blockmap: ${message}`);
}

function isSafeNonNegativeInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isSafePositiveInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/**
 * Разбирает blockmap (Buffer с gzip или обычным JSON, либо строку JSON).
 * Возвращает `{ version, blocks: [{ index, offset, size, checksum }], totalSize }`.
 * Блоки отсортированы по offset; перекрытия отклоняются. Бросает Error.
 */
function parseBlockmap(input) {
  let text;
  if (typeof input === 'string') {
    text = input;
  } else if (Buffer.isBuffer(input) || input instanceof Uint8Array) {
    const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
    if (!buffer.length) throw blockmapError('пустой ввод');
    if (buffer.length >= 2 && buffer[0] === GZIP_MAGIC_0 && buffer[1] === GZIP_MAGIC_1) {
      let uncompressed;
      try {
        uncompressed = zlib.gunzipSync(buffer, { maxOutputLength: MAX_DECOMPRESSED_BYTES });
      } catch {
        throw blockmapError('не удалось распаковать gzip');
      }
      text = uncompressed.toString('utf8');
    } else {
      text = buffer.toString('utf8');
    }
  } else {
    throw blockmapError('ожидается Buffer или строка JSON');
  }

  text = text.replace(/^\uFEFF/, '');
  if (!text.trim()) throw blockmapError('пустой JSON');

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw blockmapError('невалидный JSON');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw blockmapError('ожидается объект');
  }

  const version = data.version;
  // Формат v2 — основной; v1 с той же формой files допускаем, остальное — нет.
  if (version !== '2' && version !== '1') {
    throw blockmapError(`неподдерживаемая версия "${String(version)}"`);
  }

  if (!Array.isArray(data.files) || data.files.length === 0) {
    throw blockmapError('files должен быть непустым массивом');
  }

  const rawBlocks = [];
  let totalSize = 0;

  for (const file of data.files) {
    if (!file || typeof file !== 'object' || Array.isArray(file)) {
      throw blockmapError('элемент files должен быть объектом');
    }
    const offset = file.offset;
    if (!isSafeNonNegativeInt(offset)) {
      throw blockmapError('offset должен быть неотрицательным целым');
    }
    if (!Array.isArray(file.sizes) || file.sizes.length === 0) {
      throw blockmapError('sizes должен быть непустым массивом');
    }
    if (!Array.isArray(file.checksums) || file.checksums.length !== file.sizes.length) {
      throw blockmapError('sizes и checksums должны быть массивами одинаковой длины');
    }

    let cursor = offset;
    for (let i = 0; i < file.sizes.length; i += 1) {
      const size = file.sizes[i];
      const checksum = file.checksums[i];
      if (!isSafePositiveInt(size)) {
        throw blockmapError('размер блока должен быть положительным целым');
      }
      if (
        typeof checksum !== 'string' ||
        checksum.length === 0 ||
        checksum.length > MAX_CHECKSUM_LENGTH ||
        !checksum.trim()
      ) {
        throw blockmapError('контрольная сумма блока должна быть непустой строкой до 128 символов');
      }
      if (rawBlocks.length >= MAX_BLOCKS) {
        throw blockmapError('слишком много блоков');
      }
      const end = cursor + size;
      if (!Number.isSafeInteger(end) || end > MAX_TOTAL_BYTES) {
        throw blockmapError('размер превышает 4 ГиБ');
      }
      rawBlocks.push({ offset: cursor, size, checksum });
      cursor = end;
      if (cursor > totalSize) totalSize = cursor;
    }
  }

  if (rawBlocks.length === 0) throw blockmapError('нет блоков');
  if (totalSize > MAX_TOTAL_BYTES) throw blockmapError('размер превышает 4 ГиБ');

  rawBlocks.sort((a, b) => a.offset - b.offset);
  let prevEnd = -1;
  for (const block of rawBlocks) {
    if (prevEnd >= 0 && block.offset < prevEnd) {
      throw blockmapError('блоки перекрываются');
    }
    prevEnd = block.offset + block.size;
  }

  const blocks = rawBlocks.map((block, index) => ({
    index,
    offset: block.offset,
    size: block.size,
    checksum: block.checksum,
  }));

  return { version, blocks, totalSize };
}

/**
 * Планирует сборку нового файла из блоков старого (copy) и новых (download).
 * Возвращает `{ actions, ranges, copyBytes, downloadBytes, totalBytes }`.
 */
const MAX_MERGED_RANGE_BYTES = 8 * 1024 * 1024;

function planDifferential(oldMap, newMap) {
  if (!oldMap || typeof oldMap !== 'object' || !Array.isArray(oldMap.blocks)) {
    throw new Error('Некорректный старый blockmap');
  }
  if (!newMap || typeof newMap !== 'object' || !Array.isArray(newMap.blocks)) {
    throw new Error('Некорректный новый blockmap');
  }

  const oldByChecksum = new Map();
  for (const block of oldMap.blocks) {
    if (!block || typeof block !== 'object') throw new Error('Некорректный блок старого blockmap');
    if (
      !isSafeNonNegativeInt(block.offset) ||
      !isSafePositiveInt(block.size) ||
      typeof block.checksum !== 'string' ||
      !block.checksum
    ) {
      throw new Error('Некорректный блок старого blockmap');
    }
    // Первое вхождение контрольной суммы; переиспользуем только при совпадении размера.
    if (!oldByChecksum.has(block.checksum)) {
      oldByChecksum.set(block.checksum, { offset: block.offset, size: block.size });
    }
  }

  const actions = [];
  const ranges = [];
  let copyBytes = 0;
  let downloadBytes = 0;
  let lastEnd = 0;

  for (const block of newMap.blocks) {
    if (!block || typeof block !== 'object') throw new Error('Некорректный блок нового blockmap');
    if (
      !isSafeNonNegativeInt(block.offset) ||
      !isSafePositiveInt(block.size) ||
      typeof block.checksum !== 'string' ||
      !block.checksum
    ) {
      throw new Error('Некорректный блок нового blockmap');
    }

    const old = oldByChecksum.get(block.checksum);
    if (old && old.size === block.size) {
      actions.push({ type: 'copy', from: old.offset, size: block.size });
      copyBytes += block.size;
    } else {
      actions.push({ type: 'download', to: block.offset, size: block.size });
      downloadBytes += block.size;
      const start = block.offset;
      const end = block.offset + block.size - 1;
      const prev = ranges.length > 0 ? ranges[ranges.length - 1] : null;
      // Сливаем подряд идущие блоки в ограниченные диапазоны (≤ 8 МиБ): клиент
      // качает диапазон одним буфером, иначе при большой доле изменений в
      // 530-МБ установщике пришлось бы держать в памяти сотни МБ.
      if (prev && prev.end + 1 === start && end - prev.start + 1 <= MAX_MERGED_RANGE_BYTES) {
        prev.end = end;
      } else {
        ranges.push({ start, end });
      }
    }
    const blockEnd = block.offset + block.size;
    if (blockEnd > lastEnd) lastEnd = blockEnd;
  }

  const totalBytes = isSafeNonNegativeInt(newMap.totalSize) ? newMap.totalSize : lastEnd;
  return { actions, ranges, copyBytes, downloadBytes, totalBytes };
}

function writeAll(fd, buffer, length) {
  let offset = 0;
  while (offset < length) {
    const written = fs.writeSync(fd, buffer, offset, length - offset, null);
    if (typeof written !== 'number' || written <= 0) {
      throw new Error('Не удалось записать данные в файл');
    }
    offset += written;
  }
}

/**
 * Последовательно собирает destPath по плану: copy-блоки читаются из oldPath,
 * download-диапазоны запрашиваются через fetchRange(start, end) -> Promise<Buffer>.
 * При любой ошибке закрывает дескрипторы, удаляет destPath и пробрасывает ошибку.
 */
async function applyPlan({ oldPath, destPath, plan, fetchRange } = {}) {
  if (typeof oldPath !== 'string' || !oldPath.trim()) {
    throw new Error('Не указан путь к старому установщику');
  }
  if (typeof destPath !== 'string' || !destPath.trim()) {
    throw new Error('Не указан путь для сохранения установщика');
  }
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.actions)) {
    throw new Error('Некорректный план дифференциальной сборки');
  }
  if (typeof fetchRange !== 'function') {
    throw new Error('Не указана функция загрузки диапазона');
  }
  if (!isSafeNonNegativeInt(plan.totalBytes)) {
    throw new Error('Некорректный итоговый размер в плане');
  }

  let oldFd = null;
  let destFd = null;
  try {
    try {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
    } catch {
      /* ошибка открытия destPath ниже будет обработана */
    }
    oldFd = fs.openSync(oldPath, 'r');
    destFd = fs.openSync(destPath, 'w');

    const readChunk = Buffer.allocUnsafe(COPY_CHUNK_BYTES);
    let position = 0;

    for (let i = 0; i < plan.actions.length; i += 1) {
      const action = plan.actions[i];
      if (!action || typeof action !== 'object') {
        throw new Error('Некорректное действие плана');
      }

      if (action.type === 'copy') {
        if (!isSafeNonNegativeInt(action.from) || !isSafePositiveInt(action.size)) {
          throw new Error('Некорректное copy-действие плана');
        }
        let copied = 0;
        while (copied < action.size) {
          const want = Math.min(COPY_CHUNK_BYTES, action.size - copied);
          let bytesRead = 0;
          try {
            bytesRead = fs.readSync(oldFd, readChunk, 0, want, action.from + copied);
          } catch (error) {
            throw new Error(
              `Не удалось прочитать старый установщик: ${error && error.message ? error.message : error}`,
            );
          }
          if (bytesRead <= 0) {
            throw new Error('Старый установщик короче, чем требуется планом');
          }
          writeAll(destFd, readChunk, bytesRead);
          copied += bytesRead;
        }
        position += action.size;
        continue;
      }

      if (action.type === 'download') {
        if (!isSafeNonNegativeInt(action.to) || !isSafePositiveInt(action.size)) {
          throw new Error('Некорректное download-действие плана');
        }
        const runStart = action.to;
        if (runStart !== position) {
          throw new Error('Смещение загрузки не совпадает с позицией в файле');
        }
        let runEnd = runStart + action.size - 1;
        let j = i + 1;
        while (j < plan.actions.length) {
          const next = plan.actions[j];
          if (!next || typeof next !== 'object' || next.type !== 'download') break;
          if (!isSafeNonNegativeInt(next.to) || !isSafePositiveInt(next.size)) {
            throw new Error('Некорректное download-действие плана');
          }
          if (next.to !== runEnd + 1) break;
          runEnd = next.to + next.size - 1;
          j += 1;
        }
        const expectedLength = runEnd - runStart + 1;
        const downloaded = await fetchRange(runStart, runEnd);
        if (!downloadableBuffer(downloaded)) {
          throw new Error('Загрузчик диапазона вернул некорректные данные');
        }
        const chunk = Buffer.isBuffer(downloaded) ? downloaded : Buffer.from(downloaded);
        if (chunk.length !== expectedLength) {
          throw new Error(
            `Размер загруженного диапазона не совпал: ожидалось ${expectedLength}, получено ${chunk.length}`,
          );
        }
        writeAll(destFd, chunk, chunk.length);
        position += expectedLength;
        i = j - 1;
        continue;
      }

      throw new Error(`Неизвестное действие плана: ${String(action.type)}`);
    }

    const stats = fs.fstatSync(destFd);
    if (stats.size !== plan.totalBytes || position !== plan.totalBytes) {
      throw new Error(
        `Размер результата не совпал: ожидалось ${plan.totalBytes}, получено ${Math.max(stats.size, position)}`,
      );
    }

    fs.closeSync(destFd);
    destFd = null;
    fs.closeSync(oldFd);
    oldFd = null;
  } catch (error) {
    if (oldFd !== null) {
      try {
        fs.closeSync(oldFd);
      } catch {
        /* ignore */
      }
      oldFd = null;
    }
    if (destFd !== null) {
      try {
        fs.closeSync(destFd);
      } catch {
        /* ignore */
      }
      destFd = null;
    }
    try {
      fs.unlinkSync(destPath);
    } catch {
      /* файл мог не создаваться или уже удалён */
    }
    throw error instanceof Error ? error : new Error(String(error));
  }
}

function downloadableBuffer(value) {
  return Buffer.isBuffer(value) || value instanceof Uint8Array;
}

module.exports = {
  BLOCKMAP_VERSION,
  MAX_TOTAL_BYTES,
  MAX_BLOCKS,
  MAX_CHECKSUM_LENGTH,
  MAX_DECOMPRESSED_BYTES,
  COPY_CHUNK_BYTES,
  parseBlockmap,
  planDifferential,
  applyPlan,
};
