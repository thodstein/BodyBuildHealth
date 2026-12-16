/**
 * db-space-databases-errors.test.ts — deleteSpaceDatabases не выдаёт сбой
 * удаления базы за успех: onerror/onblocked должны отклонять промис, иначе
 * «отключиться / удалить данные» соврёт, а база останется на диске.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { deleteSpaceDatabases } from '../db';
import { athleteSpaceId } from '../data-space';

describe('deleteSpaceDatabases: ошибки удаления не скрываются', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const failDelete = (event: 'onerror' | 'onblocked') => {
    vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation((() => {
      const req: {
        onsuccess: null | (() => void);
        onerror: null | (() => void);
        onblocked: null | (() => void);
      } = { onsuccess: null, onerror: null, onblocked: null };
      Promise.resolve().then(() => {
        if (event === 'onerror') req.onerror?.();
        else req.onblocked?.();
      });
      return req as unknown as IDBOpenDBRequest;
    }) as unknown as typeof indexedDB.deleteDatabase);
  };

  it('onerror отклоняет промис, а не резолвит успех', async () => {
    failDelete('onerror');
    await expect(deleteSpaceDatabases([athleteSpaceId('a1')])).rejects.toThrow(/Не удалось удалить базы/);
  });

  it('onblocked отклоняет промис (другое окно держит базу)', async () => {
    failDelete('onblocked');
    await expect(deleteSpaceDatabases([athleteSpaceId('a1')])).rejects.toThrow(/blocked/);
  });
});
