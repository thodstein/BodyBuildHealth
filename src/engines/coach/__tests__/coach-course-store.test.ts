/**
 * coach-course-store.test.ts — чтение курса из базы пространства атлета.
 *
 * Обещания:
 *  • пустая/отсутствующая база — это «курса нет», а не ошибка;
 *  • ошибка загрузки/открытия базы (`db`) и ошибка чтения (`read`) различимы;
 *  • старая обёртка `readCourseRows` остаётся совместимой и возвращает строки
 *    или пустой список.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stub = vi.hoisted(() => ({
  loadDb: vi.fn(),
}));

vi.mock('../../../core/lazy-db', () => ({ loadDb: stub.loadDb }));

import { readCourseRows, readCourseRowsChecked } from '../coach-course-store';

interface FakeDbOptions {
  storeExists?: boolean;
  rows?: unknown[];
  getAllError?: boolean;
  transactionThrows?: boolean;
  closeThrows?: boolean;
}

function fakeDatabase(opts: FakeDbOptions = {}) {
  const close = vi.fn(() => {
    if (opts.closeThrows) throw new Error('close failed');
  });
  const req: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
  const store = {
    getAll: () => {
      if (opts.getAllError) queueMicrotask(() => req.onerror?.());
      else {
        req.result = opts.rows ?? [];
        queueMicrotask(() => req.onsuccess?.());
      }
      return req;
    },
  };
  const tx = {
    objectStore: () => store,
    onabort: null as null | (() => void),
    onerror: null as null | (() => void),
  };
  return {
    close,
    objectStoreNames: { contains: () => opts.storeExists !== false },
    transaction: () => {
      if (opts.transactionThrows) throw new Error('tx failed');
      return tx;
    },
  };
}

function fakeLazyDb(open: () => Promise<unknown>) {
  return { openSpaceDb: vi.fn(open) };
}

beforeEach(() => {
  stub.loadDb.mockReset();
});

describe('readCourseRowsChecked', () => {
  it('успешное чтение оставляет только объекты-строки', async () => {
    stub.loadDb.mockResolvedValue(
      fakeLazyDb(async () =>
        fakeDatabase({
          rows: [{ id: 'coach_course_1', doseValue: 500 }, null, 'строка', 42],
        }),
      ),
    );
    const res = await readCourseRowsChecked('asp_a1');
    expect(res).toEqual({ ok: true, rows: [{ id: 'coach_course_1', doseValue: 500 }], error: null });
  });

  it('отсутствующая база или стора — не ошибка, а «курса нет»', async () => {
    stub.loadDb.mockResolvedValue(fakeLazyDb(async () => null));
    expect(await readCourseRowsChecked('asp_a1')).toEqual({ ok: true, rows: [], error: null });

    stub.loadDb.mockResolvedValue(fakeLazyDb(async () => fakeDatabase({ storeExists: false })));
    expect(await readCourseRowsChecked('asp_a1')).toEqual({ ok: true, rows: [], error: null });
  });

  it('загрузка или открытие базы упали → ошибка db', async () => {
    stub.loadDb.mockRejectedValueOnce(new Error('chunk failed'));
    expect(await readCourseRowsChecked('asp_a1')).toEqual({ ok: false, rows: [], error: 'db' });

    stub.loadDb.mockResolvedValueOnce(
      fakeLazyDb(async () => {
        throw new Error('open failed');
      }),
    );
    expect(await readCourseRowsChecked('asp_a1')).toEqual({ ok: false, rows: [], error: 'db' });

    expect(await readCourseRowsChecked('')).toEqual({ ok: false, rows: [], error: 'db' });
  });

  it('ошибка запроса чтения → ошибка read, не пустой курс', async () => {
    stub.loadDb.mockResolvedValue(fakeLazyDb(async () => fakeDatabase({ getAllError: true })));
    expect(await readCourseRowsChecked('asp_a1')).toEqual({ ok: false, rows: [], error: 'read' });

    stub.loadDb.mockResolvedValue(fakeLazyDb(async () => fakeDatabase({ transactionThrows: true })));
    expect(await readCourseRowsChecked('asp_a1')).toEqual({ ok: false, rows: [], error: 'read' });
  });

  it('старая обёртка readCourseRows возвращает строки или пустой список', async () => {
    stub.loadDb.mockResolvedValue(fakeLazyDb(async () => fakeDatabase({ rows: [{ id: 'x' }] })));
    expect(await readCourseRows('asp_a1')).toEqual([{ id: 'x' }]);

    stub.loadDb.mockResolvedValue(fakeLazyDb(async () => fakeDatabase({ getAllError: true })));
    expect(await readCourseRows('asp_a1')).toEqual([]);

    stub.loadDb.mockRejectedValue(new Error('db down'));
    expect(await readCourseRows('asp_a1')).toEqual([]);
  });
});
