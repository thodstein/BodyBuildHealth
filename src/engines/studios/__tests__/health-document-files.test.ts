/**
 * health-document-files.test.ts — локальное хранилище файлов медицинских
 * документов (R7, V3 «Документы»): in-memory режим VITEST, валидация id/файла/
 * имени/размера, перезапись, очередь параллельных операций, production-путь
 * IndexedDB и честный fallback без исключений при недоступной базе.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  HEALTH_DOCUMENT_FILES_DB,
  HEALTH_DOCUMENT_FILE_MAX_BYTES,
  _resetHealthDocumentFilesForTests,
  clearDocumentFiles,
  hasDocumentFile,
  listDocumentFileIds,
  loadDocumentFile,
  removeDocumentFile,
  saveDocumentFile,
} from '../health-document-files';

const ORIGINAL_VITEST = process.env.VITEST;

/** jsdom-овский Blob не имеет .text()/arrayBuffer() — читаем через FileReader, как OCR-движок. */
function readFileText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () =>
      reject(reader.error instanceof Error ? reader.error : new Error('Не удалось прочитать файл'));
    reader.readAsText(file);
  });
}

function setVitestEnv(value: string | undefined): void {
  if (value === undefined) delete process.env.VITEST;
  else process.env.VITEST = value;
}

async function withProductionIdb<T>(fn: () => Promise<T>): Promise<T> {
  setVitestEnv('false');
  _resetHealthDocumentFilesForTests();
  await clearDocumentFiles();
  try {
    return await fn();
  } finally {
    await clearDocumentFiles();
    _resetHealthDocumentFilesForTests();
    setVitestEnv(ORIGINAL_VITEST);
  }
}

async function withBrokenIdb<T>(fn: () => Promise<T>): Promise<T> {
  setVitestEnv('false');
  _resetHealthDocumentFilesForTests();
  vi.stubGlobal('indexedDB', {
    open: () => {
      throw new Error('IndexedDB запрещён в приватном режиме');
    },
  });
  try {
    return await fn();
  } finally {
    vi.unstubAllGlobals();
    _resetHealthDocumentFilesForTests();
    setVitestEnv(ORIGINAL_VITEST);
  }
}

beforeEach(() => {
  _resetHealthDocumentFilesForTests();
});

afterEach(() => {
  setVitestEnv(ORIGINAL_VITEST);
  vi.unstubAllGlobals();
  _resetHealthDocumentFilesForTests();
});

describe('health-document-files — константы', () => {
  it('имя базы IndexedDB и лимит файла 25 МБ', () => {
    expect(HEALTH_DOCUMENT_FILES_DB).toBe('he_health_documents_files_db');
    expect(HEALTH_DOCUMENT_FILE_MAX_BYTES).toBe(25 * 1024 * 1024);
  });
});

describe('health-document-files — memory-режим VITEST', () => {
  it('сохраняет, читает File с именем/типом/содержимым, перезаписывает, удаляет и очищает', async () => {
    const file = new File(['alt 55, ast 30'], 'bio.pdf', { type: 'application/pdf' });
    expect(await saveDocumentFile('doc_1', file)).toBe(true);
    expect(await hasDocumentFile('doc_1')).toBe(true);
    expect(await listDocumentFileIds()).toEqual(['doc_1']);

    const loaded = await loadDocumentFile('doc_1');
    expect(loaded).toBeInstanceOf(File);
    expect(loaded!.name).toBe('bio.pdf');
    expect(loaded!.type).toBe('application/pdf');
    expect(loaded!.size).toBe(file.size);
    expect(await readFileText(loaded!)).toBe('alt 55, ast 30');
    expect(await loadDocumentFile('doc_missing')).toBeNull();
    expect(await hasDocumentFile('doc_missing')).toBe(false);

    // Перезапись по тому же id заменяет файл, а не плодит записи.
    const second = new File(['second scan'], 'bio2.png', { type: 'image/png' });
    expect(await saveDocumentFile('doc_1', second)).toBe(true);
    expect(await listDocumentFileIds()).toEqual(['doc_1']);
    const loadedSecond = await loadDocumentFile('doc_1');
    expect(loadedSecond!.name).toBe('bio2.png');
    expect(loadedSecond!.type).toBe('image/png');
    expect(await readFileText(loadedSecond!)).toBe('second scan');

    expect(await removeDocumentFile('doc_1')).toBe(true);
    expect(await removeDocumentFile('doc_1')).toBe(false);
    expect(await hasDocumentFile('doc_1')).toBe(false);
    expect(await loadDocumentFile('doc_1')).toBeNull();
    expect(await listDocumentFileIds()).toEqual([]);

    expect(await saveDocumentFile('doc_b', file)).toBe(true);
    expect(await saveDocumentFile('doc_a', file)).toBe(true);
    expect(await listDocumentFileIds()).toEqual(['doc_a', 'doc_b']);
    await clearDocumentFiles();
    expect(await listDocumentFileIds()).toEqual([]);
    expect(await hasDocumentFile('doc_a')).toBe(false);
  });

  it('имя: opts.name → имя File → document, обрезка до 260; id обрезается trim; пустой файл допустим', async () => {
    const blob = new Blob(['data'], { type: 'text/plain' });
    expect(await saveDocumentFile('  doc_trim  ', blob)).toBe(true);
    expect(await hasDocumentFile('doc_trim')).toBe(true);
    const noName = await loadDocumentFile('doc_trim');
    expect(noName!.name).toBe('document');
    expect(noName!.type).toBe('text/plain');

    expect(await saveDocumentFile('doc_opt', blob, { name: '  Выписка.txt  ' })).toBe(true);
    const withOpt = await loadDocumentFile('doc_opt');
    expect(withOpt!.name).toBe('Выписка.txt');

    const file = new File(['scan'], 'scan.png', { type: 'image/png' });
    expect(await saveDocumentFile('doc_file', file)).toBe(true);
    expect((await loadDocumentFile('doc_file'))!.name).toBe('scan.png');

    const optWins = await saveDocumentFile('doc_file', file, { name: '  Другое имя.png ' });
    expect(optWins).toBe(true);
    expect((await loadDocumentFile('doc_file'))!.name).toBe('Другое имя.png');

    expect(await saveDocumentFile('doc_long', file, { name: 'я'.repeat(400) })).toBe(true);
    expect((await loadDocumentFile('doc_long'))!.name.length).toBe(260);

    const empty = new File([], 'empty.pdf', { type: 'application/pdf' });
    expect(await saveDocumentFile('doc_empty', empty)).toBe(true);
    const loadedEmpty = await loadDocumentFile('doc_empty');
    expect(loadedEmpty!.size).toBe(0);
    expect(await readFileText(loadedEmpty!)).toBe('');
  });

  it('валидирует id, Blob и размер: невалидное не сохраняется', async () => {
    const file = new File(['ok'], 'ok.pdf', { type: 'application/pdf' });
    expect(await saveDocumentFile('', file)).toBe(false);
    expect(await saveDocumentFile('   ', file)).toBe(false);
    expect(await saveDocumentFile('x'.repeat(81), file)).toBe(false);
    expect(await saveDocumentFile(123 as unknown as string, file)).toBe(false);
    expect(await saveDocumentFile('doc_ok', null as unknown as Blob)).toBe(false);
    expect(await saveDocumentFile('doc_ok', { size: 10, type: 'application/pdf' } as unknown as Blob)).toBe(false);
    expect(await saveDocumentFile('doc_ok', 'not-a-blob' as unknown as Blob)).toBe(false);
    expect(await listDocumentFileIds()).toEqual([]);

    expect(await loadDocumentFile('')).toBeNull();
    expect(await loadDocumentFile('x'.repeat(81))).toBeNull();
    expect(await hasDocumentFile('')).toBe(false);
    expect(await removeDocumentFile('')).toBe(false);

    const tooBig = {
      size: HEALTH_DOCUMENT_FILE_MAX_BYTES + 1,
      type: 'application/pdf',
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as Blob;
    expect(await saveDocumentFile('doc_big', tooBig)).toBe(false);
    expect(await hasDocumentFile('doc_big')).toBe(false);
    expect(await listDocumentFileIds()).toEqual([]);

    // Пустой файл (size 0) — допустим: OCR сам сообщит, что читать нечего.
    expect(await saveDocumentFile('doc_zero', new File([], 'zero.pdf'))).toBe(true);
    expect((await loadDocumentFile('doc_zero'))!.size).toBe(0);
  });

  it('очередь: параллельные save/remove/load не теряют записи и соблюдают порядок', async () => {
    const fileA = new File(['a'], 'a.pdf', { type: 'application/pdf' });
    const fileB = new File(['b'], 'b.pdf', { type: 'application/pdf' });
    const fileC = new File(['c'], 'c.pdf', { type: 'application/pdf' });
    await saveDocumentFile('a', fileA);

    const results = await Promise.all([
      saveDocumentFile('b', fileB),
      saveDocumentFile('c', fileC),
      removeDocumentFile('a'),
      saveDocumentFile('d', fileB),
      removeDocumentFile('d'),
    ]);
    expect(results).toEqual([true, true, true, true, true]);
    expect(await listDocumentFileIds()).toEqual(['b', 'c']);
    expect(await hasDocumentFile('a')).toBe(false);
    expect(await hasDocumentFile('d')).toBe(false);
    expect((await loadDocumentFile('b'))!.name).toBe('b.pdf');

    const [, queuedLoad] = await Promise.all([saveDocumentFile('e', fileC), loadDocumentFile('e')]);
    expect(queuedLoad!.name).toBe('c.pdf');
    expect(await listDocumentFileIds()).toEqual(['b', 'c', 'e']);
  });

  it('_resetHealthDocumentFilesForTests очищает состояние между тестами', async () => {
    await saveDocumentFile('doc_reset', new File(['x'], 'x.pdf', { type: 'application/pdf' }));
    expect(await hasDocumentFile('doc_reset')).toBe(true);
    _resetHealthDocumentFilesForTests();
    expect(await hasDocumentFile('doc_reset')).toBe(false);
    expect(await listDocumentFileIds()).toEqual([]);
  });
});

describe('health-document-files — IndexedDB и fallback', () => {
  it('production-путь через IndexedDB: запись, чтение, список, удаление и очистка', async () => {
    await withProductionIdb(async () => {
      const file = new File(['x-ray labs'], 'labs.pdf', { type: 'application/pdf' });
      expect(await saveDocumentFile('doc_idb', file, { name: 'labs.pdf' })).toBe(true);
      expect(await hasDocumentFile('doc_idb')).toBe(true);
      expect(await listDocumentFileIds()).toEqual(['doc_idb']);

      const loaded = await loadDocumentFile('doc_idb');
      expect(loaded).toBeInstanceOf(File);
      expect(loaded!.name).toBe('labs.pdf');
      expect(loaded!.type).toBe('application/pdf');
      expect(loaded!.size).toBe(file.size);
      expect(await readFileText(loaded!)).toBe('x-ray labs');

      expect(await removeDocumentFile('doc_idb')).toBe(true);
      expect(await removeDocumentFile('doc_idb')).toBe(false);
      expect(await hasDocumentFile('doc_idb')).toBe(false);
      expect(await listDocumentFileIds()).toEqual([]);

      expect(await saveDocumentFile('doc_2', file)).toBe(true);
      expect(await saveDocumentFile('doc_3', file)).toBe(true);
      expect(await listDocumentFileIds()).toEqual(['doc_2', 'doc_3']);
      await clearDocumentFiles();
      expect(await listDocumentFileIds()).toEqual([]);
      expect(await hasDocumentFile('doc_2')).toBe(false);
    });
  });

  it('fallback при недоступном IndexedDB (приватный режим): не бросает, сессия читает, save честно false', async () => {
    await withBrokenIdb(async () => {
      const file = new File(['private'], 'secret.pdf', { type: 'application/pdf' });
      expect(await saveDocumentFile('doc_private', file)).toBe(false);
      expect(await hasDocumentFile('doc_private')).toBe(true);
      expect(await listDocumentFileIds()).toEqual(['doc_private']);

      const loaded = await loadDocumentFile('doc_private');
      expect(loaded!.name).toBe('secret.pdf');
      expect(loaded!.type).toBe('application/pdf');
      expect(await readFileText(loaded!)).toBe('private');

      expect(await removeDocumentFile('doc_private')).toBe(true);
      expect(await hasDocumentFile('doc_private')).toBe(false);
      expect(await removeDocumentFile('doc_private')).toBe(false);
      expect(await listDocumentFileIds()).toEqual([]);
      await clearDocumentFiles();
    });
  });

  it('fallback при ошибке открытия IndexedDB: не бросает и сохраняет файл в памяти сессии', async () => {
    setVitestEnv('false');
    _resetHealthDocumentFilesForTests();
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: Record<string, unknown> = { error: new Error('доступ запрещён') };
        Promise.resolve().then(() => {
          const onerror = req.onerror as (() => void) | undefined;
          if (onerror) onerror();
        });
        return req;
      },
    });
    try {
      const file = new File(['blocked'], 'blocked.pdf', { type: 'application/pdf' });
      expect(await saveDocumentFile('doc_blocked', file)).toBe(false);
      expect(await hasDocumentFile('doc_blocked')).toBe(true);
      const loaded = await loadDocumentFile('doc_blocked');
      expect(loaded!.name).toBe('blocked.pdf');
      expect(await readFileText(loaded!)).toBe('blocked');
      expect(await removeDocumentFile('doc_blocked')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      _resetHealthDocumentFilesForTests();
      setVitestEnv(ORIGINAL_VITEST);
    }
  });
});
