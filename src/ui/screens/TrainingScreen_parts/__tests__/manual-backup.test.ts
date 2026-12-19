/**
 * manual-backup.test.ts — полный перенос ручного планировщика: программы +
 * именованные контрольные точки + `he_pl_runtime`/sidecar авто-перехода недель
 * + undo-история.
 *
 * Гейты: round-trip, чужой/старый файл, битые программы/чекпоинты, лимиты в
 * UTF-16 байтах (4 МБ на значение, 8 МБ на бэкап, 16 МБ файл), атомарный restore
 * с откатом по квоте, preflight свободного места, удаление сирот до записи,
 * APK-сохранение через `saveTextFileApk` и честные статусы карточки.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { PL_RUNTIME_KEY } from '../../../../core/pl-runtime-events';
import { EDITOR_HISTORY_EVENT, UNDO_HISTORY_KEY } from '../hooks/program-undo-history';
import { readPlanRuntimeSource, runtimeToken, syncPlanWeek } from '../../../../engines/user-program/plan-auto-advance';
import {
  CHECKPOINTS_KEY,
  MANUAL_BACKUP_FILE_MAX_BYTES,
  MANUAL_BACKUP_KIND,
  MANUAL_BACKUP_MAX_PROGRAMS,
  MANUAL_BACKUP_TOTAL_MAX_BYTES,
  MANUAL_BACKUP_VALUE_MAX_BYTES,
  MANUAL_BACKUP_VERSION,
  PL_RUNTIME_SRC_KEY,
  USER_PROGRAMS_KEY,
  backupProgramsForPreview,
  collectManualBackup,
  manualBackupBytes,
  normalizeProgramsForBackup,
  parseManualBackup,
  removedProgramsForPreview,
  restoreManualBackup,
  type ManualBackup,
} from '../manual-backup';
import { ManualBackupCard } from '../ManualBackupCard';

const saveTextFileApkMock = vi.hoisted(() => vi.fn());
vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, saveTextFileApk: saveTextFileApkMock };
});

class FakeStorage {
  readonly map = new Map<string, string>();
  readonly failOn = new Set<string>();
  readonly throwOnGet = new Set<string>();
  /** Если задано — как localStorage бросает QuotaExceeded при превышении (UTF-16 байты). */
  quotaBytes: number | null = null;

  private usedBytes(replacingKey?: string, replacingValue?: string): number {
    let used = 0;
    for (const [key, value] of this.map) {
      if (key === replacingKey) continue;
      used += manualBackupBytes(key) + manualBackupBytes(value);
    }
    if (replacingKey !== undefined && replacingValue !== undefined) {
      used += manualBackupBytes(replacingKey) + manualBackupBytes(replacingValue);
    }
    return used;
  }

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  getItem(key: string): string | null {
    if (this.throwOnGet.has(key)) throw new Error('SecurityError');
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failOn.has(key)) throw new Error('QuotaExceededError');
    if (this.quotaBytes != null && this.usedBytes(key, value) > this.quotaBytes) {
      throw new Error('QuotaExceededError');
    }
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeProgram(id = 'prog_backup'): UserProgram {
  return {
    meta: {
      id,
      title: 'Бэкап-программа',
      author: 'Тест',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 1,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              id: `ses_${id}`,
              name: 'День 1: Ноги',
              focus: '',
              blocks: [
                {
                  id: `blk_${id}`,
                  type: 'compound',
                  exerciseName: 'Приседания',
                  muscle: 'quads',
                  role: 'primary',
                  sets: [{ reps: 5, rir: 2, weight: 120 }],
                },
              ],
            },
          ],
        },
      ],
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
    },
  };
}

/** Программа ~`chars` символов комментария: валидная форма, крупный JSON. */
function makeBigProgram(chars: number): UserProgram {
  const program = makeProgram();
  program.bb!.weeks[0].sessions[0].blocks[0].comment = 'x'.repeat(chars);
  return program;
}

function historyKey(programId: string): string {
  return `${UNDO_HISTORY_KEY}:${programId}`;
}

const RUNTIME_START = '2026-12-01';

function runtimePayload(): string {
  return JSON.stringify({ days: [{ day: 1, name: 'Ноги' }], startDate: RUNTIME_START });
}

/** Хранилище как после реальной работы: программы, точка, рантайм, sidecar, undo и чужой ключ. */
function seedStorage(): FakeStorage {
  const storage = new FakeStorage();
  const program = makeProgram();
  const runtime = runtimePayload();
  storage.setItem(USER_PROGRAMS_KEY, JSON.stringify([program]));
  storage.setItem(
    CHECKPOINTS_KEY,
    JSON.stringify([
      {
        id: 'cp_1',
        programId: program.meta.id,
        title: 'Перед делодом',
        at: '2026-12-01T10:00:00.000Z',
        weeks: 1,
        sessions: 1,
        json: JSON.stringify(program),
      },
    ]),
  );
  storage.setItem(PL_RUNTIME_KEY, runtime);
  storage.setItem(
    PL_RUNTIME_SRC_KEY,
    JSON.stringify({
      programId: program.meta.id,
      week: 1,
      startDate: RUNTIME_START,
      enabled: true,
      token: runtimeToken(runtime),
    }),
  );
  storage.setItem(historyKey(program.meta.id), JSON.stringify({ past: ['{"title":"старый шаг"}'], future: [] }));
  storage.setItem('he_pl_session', '{"secret":true}');
  return storage;
}

function backupFile(keys: Record<string, string>): string {
  return JSON.stringify({
    app: 'bodybuildhealth',
    kind: MANUAL_BACKUP_KIND,
    version: MANUAL_BACKUP_VERSION,
    createdAt: '2026-12-04T00:00:00.000Z',
    keys,
  });
}

describe('collectManualBackup — состав бэкапа', () => {
  it('round-trip: программы, контрольные точки, план недели, sidecar и история правок', () => {
    const source = seedStorage();
    const program = makeProgram();
    const backup = collectManualBackup(source, () => '2026-12-04T00:00:00.000Z');

    expect(backup).not.toBeNull();
    expect(backup!.app).toBe('bodybuildhealth');
    expect(backup!.kind).toBe(MANUAL_BACKUP_KIND);
    expect(backup!.version).toBe(MANUAL_BACKUP_VERSION);
    expect(backup!.createdAt).toBe('2026-12-04T00:00:00.000Z');
    const expectedKeys = [
      USER_PROGRAMS_KEY,
      CHECKPOINTS_KEY,
      PL_RUNTIME_KEY,
      PL_RUNTIME_SRC_KEY,
      historyKey(program.meta.id),
    ];
    expect(Object.keys(backup!.keys).sort()).toEqual(expectedKeys.sort());
    // Чужой ключ (PL-сессия) не попадает в бэкап планировщика.
    expect(backup!.keys['he_pl_session']).toBeUndefined();

    const parsed = parseManualBackup(JSON.stringify(backup));
    expect(parsed.error).toBeNull();
    expect(parsed.backup).not.toBeNull();

    const target = new FakeStorage();
    const result = restoreManualBackup(parsed.backup!, target);
    expect(result.error).toBeNull();
    expect(result.skipped).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.restored.sort()).toEqual(expectedKeys.sort());
    for (const key of expectedKeys) {
      expect(target.getItem(key)).toBe(source.getItem(key));
    }
  });

  it('хранилище без he_user_programs: null, а не пустой «бэкап»', () => {
    const storage = new FakeStorage();
    storage.setItem(CHECKPOINTS_KEY, '[]');
    storage.setItem(historyKey('prog_x'), '{"past":[],"future":[]}');
    expect(collectManualBackup(storage)).toBeNull();
  });

  it('битые программы не блокируют бэкап: валидные экспортируются, droppedPrograms считает битые', () => {
    const storage = new FakeStorage();
    const valid = makeProgram();
    storage.setItem(USER_PROGRAMS_KEY, JSON.stringify([valid, { meta: { id: 'broken' } }, null]));

    const backup = collectManualBackup(storage);
    expect(backup).not.toBeNull();
    expect(backup!.droppedPrograms).toBe(2);
    const kept = JSON.parse(backup!.keys[USER_PROGRAMS_KEY]);
    expect(kept).toHaveLength(1);
    expect(kept[0].meta.id).toBe(valid.meta.id);
    // Файл с отфильтрованным подмножеством принимается обратно; счётчик не теряется.
    const reparsed = parseManualBackup(JSON.stringify(backup));
    expect(reparsed.error).toBeNull();
    expect(reparsed.backup?.droppedPrograms).toBe(2);
  });

  it('только битые программы: null — экспортировать нечего', () => {
    const storage = new FakeStorage();
    storage.setItem(USER_PROGRAMS_KEY, JSON.stringify([{ meta: { id: 'broken' } }]));
    expect(collectManualBackup(storage)).toBeNull();
  });

  it('легаси-программа без новых meta-полей мигрируется, а не считается битой', () => {
    const legacy = makeProgram('legacy_prog');
    const legacyMeta = legacy.meta as any;
    delete legacyMeta.daysPerWeek;
    delete legacyMeta.weeks;
    delete legacyMeta.author;
    delete legacyMeta.source;
    const storage = new FakeStorage();
    storage.setItem(USER_PROGRAMS_KEY, JSON.stringify([legacy]));

    const backup = collectManualBackup(storage);
    expect(backup).not.toBeNull();
    expect(backup!.droppedPrograms).toBe(0);
    const kept = JSON.parse(backup!.keys[USER_PROGRAMS_KEY]);
    expect(kept).toHaveLength(1);
    expect(kept[0].meta.id).toBe('legacy_prog');
    expect(Number.isInteger(kept[0].meta.daysPerWeek)).toBe(true);
    expect(Number.isInteger(kept[0].meta.weeks)).toBe(true);
    expect(backupProgramsForPreview(backup!).map((p) => p.meta.id)).toEqual(['legacy_prog']);
    expect(parseManualBackup(JSON.stringify(backup)).error).toBeNull();

    const normalized = normalizeProgramsForBackup(JSON.stringify([legacy]));
    expect(normalized?.programs).toHaveLength(1);
    expect(normalized?.dropped).toBe(0);
  });

  it('превью удаляемых программ видит легаси-программу в хранилище, отсутствующую в файле', () => {
    const legacy = makeProgram('legacy_stored');
    const legacyMeta = legacy.meta as any;
    delete legacyMeta.daysPerWeek;
    delete legacyMeta.weeks;
    delete legacyMeta.author;
    delete legacyMeta.source;
    const storage = new FakeStorage();
    storage.setItem(USER_PROGRAMS_KEY, JSON.stringify([legacy]));

    const other = makeProgram('other_in_file');
    const parsed = parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: JSON.stringify([other]) }));
    expect(parsed.error).toBeNull();
    const removed = removedProgramsForPreview(parsed.backup!, storage);
    expect(removed.map((item) => item.id)).toContain('legacy_stored');
  });

  it('getItem по программам бросил — это не «нет программ», а ошибка чтения', () => {
    const storage = new FakeStorage();
    storage.throwOnGet.add(USER_PROGRAMS_KEY);
    expect(() => collectManualBackup(storage)).toThrow(/прочитать программы/i);
  });

  it('слишком большое значение — в oversize[] по UTF-16 байтам, а не молча', () => {
    const storage = new FakeStorage();
    storage.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram()]));
    const hugeKey = historyKey('prog_huge');
    storage.setItem(hugeKey, 'x'.repeat(MANUAL_BACKUP_VALUE_MAX_BYTES / 2 + 1));

    const backup = collectManualBackup(storage);
    expect(backup).not.toBeNull();
    expect(backup!.oversize).toEqual([hugeKey]);
    expect(backup!.keys[hugeKey]).toBeUndefined();
    expect(JSON.parse(backup!.keys[USER_PROGRAMS_KEY])).toHaveLength(1);
    expect(MANUAL_BACKUP_VALUE_MAX_BYTES).toBe(4 * 1024 * 1024);
  });

  it('суммарный лимит 8 МБ считается по байтам: лишний ключ в oversize, программы остаются', () => {
    const storage = new FakeStorage();
    const bigProgram = makeBigProgram(2_000_000); // ~4 МБ UTF-16, но в лимит значения влезает
    storage.setItem(USER_PROGRAMS_KEY, JSON.stringify([bigProgram]));
    storage.setItem(CHECKPOINTS_KEY, 'c'.repeat(1_100_000)); // 2,2 МБ
    storage.setItem(PL_RUNTIME_KEY, 'r'.repeat(1_100_000)); // 2,2 МБ → 8,4 МБ суммарно

    const backup = collectManualBackup(storage);
    expect(backup).not.toBeNull();
    expect(backup!.keys[USER_PROGRAMS_KEY]).toBeDefined();
    expect(backup!.keys[CHECKPOINTS_KEY]).toBeDefined();
    expect(backup!.keys[PL_RUNTIME_KEY]).toBeUndefined();
    expect(backup!.oversize).toEqual([PL_RUNTIME_KEY]);
    expect(MANUAL_BACKUP_TOTAL_MAX_BYTES).toBe(8 * 1024 * 1024);
  });

  it('программа ~2 МБ символов экспортируется и принимается обратно', () => {
    const storage = new FakeStorage();
    storage.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeBigProgram(2_000_000)]));

    const backup = collectManualBackup(storage);
    expect(backup).not.toBeNull();
    expect(backup!.oversize).toBeUndefined();
    expect(backup!.keys[USER_PROGRAMS_KEY]).toBeDefined();

    const parsed = parseManualBackup(JSON.stringify(backup));
    expect(parsed.error).toBeNull();
    const target = new FakeStorage();
    const result = restoreManualBackup(parsed.backup!, target);
    expect(result.error).toBeNull();
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe(backup!.keys[USER_PROGRAMS_KEY]);
  });

  it('симметрия бюджета: sum(key+value) = 8 МБ проходит collect/parse/restore, +1 символ отклоняется уже на parse', () => {
    const targetChars = MANUAL_BACKUP_TOTAL_MAX_BYTES / 2 - USER_PROGRAMS_KEY.length;
    const program = makeProgram('prog_exact_budget');
    program.bb!.weeks[0].sessions[0].blocks[0].comment = '';
    const emptyLen = JSON.stringify([program]).length;
    program.bb!.weeks[0].sessions[0].blocks[0].comment = 'x'.repeat(targetChars - emptyLen);
    const programsValue = JSON.stringify([program]);
    expect(programsValue.length).toBe(targetChars);
    expect(manualBackupBytes(USER_PROGRAMS_KEY) + manualBackupBytes(programsValue)).toBe(MANUAL_BACKUP_TOTAL_MAX_BYTES);

    const storage = new FakeStorage();
    storage.setItem(USER_PROGRAMS_KEY, programsValue);
    const collected = collectManualBackup(storage, () => '2026-12-04T00:00:00.000Z');
    expect(collected).not.toBeNull();
    expect(collected!.oversize).toBeUndefined();
    expect(collected!.keys[USER_PROGRAMS_KEY]).toBe(programsValue);

    const parsed = parseManualBackup(JSON.stringify(collected));
    expect(parsed.error).toBeNull();
    expect(parsed.backup).not.toBeNull();

    const target = new FakeStorage();
    target.quotaBytes = MANUAL_BACKUP_TOTAL_MAX_BYTES;
    const restored = restoreManualBackup(parsed.backup!, target);
    expect(restored.error).toBeNull();
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe(programsValue);

    const over = parseManualBackup(
      JSON.stringify({ ...collected, keys: { [USER_PROGRAMS_KEY]: programsValue + ' ' } }),
    );
    expect(over.backup).toBeNull();
    expect(over.error).toContain('8,0 МБ');
  });
});

describe('parseManualBackup — формат, allowlist и битые данные', () => {
  it('BOM в начале файла снимается до JSON.parse (как CSV-импорт)', () => {
    const file = '\uFEFF' + backupFile({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram()]) });
    const parsed = parseManualBackup(file);
    expect(parsed.error).toBeNull();
    expect(parsed.backup).not.toBeNull();
    expect(JSON.parse(parsed.backup!.keys[USER_PROGRAMS_KEY])).toHaveLength(1);
  });

  it('старый/чужой JSON — понятная ошибка', () => {
    const plBackup = JSON.stringify({ app: 'bodybuildhealth', kind: 'pl-backup', version: 1, keys: {} });
    expect(parseManualBackup(plBackup).error).toContain('планировщик');

    const oldVersion = JSON.stringify({
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: 0,
      keys: { [USER_PROGRAMS_KEY]: '[]' },
    });
    expect(parseManualBackup(oldVersion).error).toContain('Версия');

    expect(parseManualBackup('не json').error).toContain('JSON');
    expect(parseManualBackup('').error).toContain('Пустой');
    expect(parseManualBackup('[]').error).toContain('структура');
  });

  it('битые программы (не JSON / не массив / неверная форма) не восстанавливаются', () => {
    expect(parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: '{oops' })).error).toContain('не JSON');
    expect(parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: '{"meta":{}}' })).error).toContain('массив');

    const broken = JSON.stringify([{ meta: { id: 'x', title: 'битая', direction: 'bb', daysPerWeek: 4, weeks: 4 } }]);
    const result = parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: broken }));
    expect(result.backup).toBeNull();
    expect(result.error).toContain('№1');
  });

  it('пустой массив программ — ошибка (иначе restore стёр бы все программы)', () => {
    const result = parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: '[]' }));
    expect(result.backup).toBeNull();
    expect(result.error).toContain('нет программ');
  });

  it('больше 30 программ — явная ошибка, а не молчаливый cap', () => {
    const programs = Array.from({ length: MANUAL_BACKUP_MAX_PROGRAMS + 1 }, (_, i) => makeProgram(`prog_${i}`));
    const result = parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: JSON.stringify(programs) }));
    expect(result.backup).toBeNull();
    expect(result.error).toContain('больше 30');
  });

  it('ровно 30 программ проходят', () => {
    const programs = Array.from({ length: MANUAL_BACKUP_MAX_PROGRAMS }, (_, i) => makeProgram(`prog_${i}`));
    expect(parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: JSON.stringify(programs) })).error).toBeNull();
  });

  it('битые контрольные точки (нет title/at) не проходят', () => {
    const program = JSON.stringify([makeProgram()]);
    const noTitle = JSON.stringify([
      { id: 'cp_1', programId: 'prog_backup', at: '2026-12-01T10:00:00.000Z', json: '{}' },
    ]);
    const titleError = parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: program, [CHECKPOINTS_KEY]: noTitle }));
    expect(titleError.backup).toBeNull();
    expect(titleError.error).toContain('Контрольная точка №1');

    const noAt = JSON.stringify([{ id: 'cp_1', programId: 'prog_backup', title: 'Точка', json: '{}' }]);
    const atError = parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: program, [CHECKPOINTS_KEY]: noAt }));
    expect(atError.backup).toBeNull();
    expect(atError.error).toContain('Контрольная точка №1');

    const valid = JSON.stringify([
      { id: 'cp_1', programId: 'prog_backup', title: 'Точка', at: '2026-12-01T10:00:00.000Z', json: '{}' },
    ]);
    expect(parseManualBackup(backupFile({ [USER_PROGRAMS_KEY]: program, [CHECKPOINTS_KEY]: valid })).error).toBeNull();
  });

  it('без he_user_programs восстанавливать нечего', () => {
    const result = parseManualBackup(backupFile({ [CHECKPOINTS_KEY]: '[]' }));
    expect(result.backup).toBeNull();
    expect(result.error).toContain('нет программ');
  });

  it('превышение лимита значения (4 МБ UTF-16) — ошибка, а не частичное восстановление', () => {
    const result = parseManualBackup(
      backupFile({
        [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram()]),
        [historyKey('prog_x')]: 'x'.repeat(MANUAL_BACKUP_VALUE_MAX_BYTES / 2 + 1),
      }),
    );
    expect(result.backup).toBeNull();
    expect(result.error).toContain('лимита 4,0 МБ');
  });

  it('превышение суммарного лимита 8 МБ — ошибка', () => {
    const result = parseManualBackup(
      backupFile({
        [USER_PROGRAMS_KEY]: 'p'.repeat(3_000_000), // 6 МБ UTF-16
        [historyKey('prog_x')]: 'x'.repeat(1_500_000), // ещё 3 МБ UTF-16
      }),
    );
    expect(result.backup).toBeNull();
    expect(result.error).toContain('больше 8,0 МБ');
  });

  it('валидный файл принимается, чужие ключи в него не попадают', () => {
    const program = JSON.stringify([makeProgram()]);
    const result = parseManualBackup(
      backupFile({
        [USER_PROGRAMS_KEY]: program,
        [historyKey('prog_backup')]: '{"past":[],"future":[]}',
        he_pl_session: '{}',
      }),
    );
    expect(result.error).toBeNull();
    expect(result.backup!.keys[USER_PROGRAMS_KEY]).toBe(program);
    expect(result.backup!.keys[historyKey('prog_backup')]).toBe('{"past":[],"future":[]}');
    expect(result.backup!.keys['he_pl_session']).toBeUndefined();
  });
});

describe('гейт размера файла — запас поверх UTF-16 бюджета значений', () => {
  it('лимит файла вдвое больше бюджета: UTF-8 кириллицы и JSON-экранирование не режутся', () => {
    expect(MANUAL_BACKUP_FILE_MAX_BYTES).toBeGreaterThanOrEqual(MANUAL_BACKUP_TOTAL_MAX_BYTES * 2);
  });

  it('валидный кириллический бэкап у потолка бюджета проходит parse и file-гейт карточки', () => {
    const program = makeProgram();
    program.bb!.weeks[0].sessions[0].blocks[0].comment = '';
    const emptyLen = JSON.stringify([program]).length;
    // Бюджет считает ключ+значение: оставляем место под имя `he_user_programs`.
    const maxChars = Math.floor(MANUAL_BACKUP_TOTAL_MAX_BYTES / 2) - USER_PROGRAMS_KEY.length - emptyLen;
    expect(maxChars).toBeGreaterThan(4_000_000);
    program.bb!.weeks[0].sessions[0].blocks[0].comment = 'я'.repeat(maxChars);
    const programsValue = JSON.stringify([program]);
    const entryBytes = manualBackupBytes(USER_PROGRAMS_KEY) + manualBackupBytes(programsValue);
    expect(entryBytes).toBeLessThanOrEqual(MANUAL_BACKUP_TOTAL_MAX_BYTES);
    expect(entryBytes).toBeGreaterThan(MANUAL_BACKUP_TOTAL_MAX_BYTES - 16);

    const backup: ManualBackup = {
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: '2026-12-04T00:00:00.000Z',
      keys: { [USER_PROGRAMS_KEY]: programsValue },
      droppedPrograms: 0,
    };
    // Как в handleDownload: файл пишется pretty-JSON в UTF-8.
    const text = JSON.stringify(backup, null, 2);
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(MANUAL_BACKUP_FILE_MAX_BYTES);
    const parsed = parseManualBackup(text);
    expect(parsed.error).toBeNull();
    expect(parsed.backup).not.toBeNull();
  });
});

describe('restoreManualBackup — атомарная запись и честные ошибки', () => {
  it('квота: откат записанного к снапшоту, error + rolledBack', () => {
    const source = new FakeStorage();
    source.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram()]));
    source.setItem(CHECKPOINTS_KEY, '[]');
    const backup = collectManualBackup(source)!;

    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, 'старые программы');
    target.setItem(CHECKPOINTS_KEY, 'старые точки');
    target.setItem(PL_RUNTIME_KEY, 'старый рантайм');
    target.failOn.add(CHECKPOINTS_KEY);
    const result = restoreManualBackup(backup, target);

    expect(result.error).toContain('отменено');
    expect(result.rolledBack).toBe(true);
    expect(result.restored).toEqual([]);
    expect(result.skipped).toEqual(Object.keys(backup.keys));
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe('старые программы');
    expect(target.getItem(CHECKPOINTS_KEY)).toBe('старые точки');
    expect(target.getItem(PL_RUNTIME_KEY)).toBe('старый рантайм');
  });

  it('сирота освобождает место ДО записи: restore проходит при квоте, хватающей только без сироты', () => {
    const source = new FakeStorage();
    source.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram()]));
    const backup = collectManualBackup(source)!;

    const target = new FakeStorage();
    const orphanKey = historyKey('old');
    const orphanValue = 'h'.repeat(20_000);
    target.setItem(orphanKey, orphanValue);
    const backupStorageBytes = Object.entries(backup.keys).reduce(
      (sum, [key, value]) => sum + manualBackupBytes(key) + manualBackupBytes(value),
      0,
    );
    const limitBytes = backupStorageBytes + 64;
    target.quotaBytes = limitBytes;
    // С сиротой квота не пройдёт: запись до её удаления упала бы QuotaExceeded.
    expect(manualBackupBytes(orphanKey) + manualBackupBytes(orphanValue) + backupStorageBytes).toBeGreaterThan(
      limitBytes,
    );

    const result = restoreManualBackup(backup, target, { limitBytes });

    expect(result.error).toBeNull();
    expect(result.rolledBack).toBe(false);
    expect(result.removed).toContain(orphanKey);
    expect(target.map.has(orphanKey)).toBe(false);
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe(backup.keys[USER_PROGRAMS_KEY]);
  });

  it('ошибка записи на втором ключе: откат возвращает и записанное, и удалённую сироту', () => {
    const backup: ManualBackup = {
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: '',
      droppedPrograms: 0,
      keys: {
        [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram()]),
        [CHECKPOINTS_KEY]: '[]',
      },
    };
    const target = new FakeStorage();
    const orphanKey = historyKey('old');
    target.setItem(orphanKey, '{"past":["старое"],"future":[]}');
    target.setItem(USER_PROGRAMS_KEY, 'старые программы');
    target.setItem(CHECKPOINTS_KEY, 'старые точки');
    target.failOn.add(CHECKPOINTS_KEY); // второй ключ бэкапа
    const before = Object.fromEntries(target.map);

    const result = restoreManualBackup(backup, target);

    expect(result.error).not.toBeNull();
    expect(result.error).toContain('откачены');
    expect(result.rolledBack).toBe(true);
    expect(result.restored).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(Object.fromEntries(target.map)).toEqual(before);
    expect(target.getItem(orphanKey)).toBe('{"past":["старое"],"future":[]}');
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe('старые программы');
    expect(target.getItem(CHECKPOINTS_KEY)).toBe('старые точки');
  });

  it('успешный restore удаляет сирот и возвращает их в removed', () => {
    const backup: ManualBackup = {
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: '',
      droppedPrograms: 0,
      keys: { [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram()]) },
    };
    const target = new FakeStorage();
    target.setItem(historyKey('orphan'), '{"past":[],"future":[]}');
    target.setItem(PL_RUNTIME_KEY, '{"days":[]}');

    const result = restoreManualBackup(backup, target);

    expect(result.error).toBeNull();
    expect(result.removed).toEqual(expect.arrayContaining([historyKey('orphan'), PL_RUNTIME_KEY]));
    expect(target.getItem(historyKey('orphan'))).toBeNull();
    expect(target.getItem(PL_RUNTIME_KEY)).toBeNull();
  });

  it('preflight: не хватает свободного места — ошибка до первой записи', () => {
    const backup: ManualBackup = {
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: '',
      droppedPrograms: 0,
      keys: { [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram()]) },
    };
    const target = new FakeStorage();
    target.setItem('he_pl_session', '{"secret":true}');
    const result = restoreManualBackup(backup, target, { limitBytes: 100 });

    expect(result.error).toContain('Не хватает места');
    expect(result.rolledBack).toBe(false);
    expect(result.restored).toEqual([]);
    expect(target.getItem(USER_PROGRAMS_KEY)).toBeNull();
    expect(target.getItem('he_pl_session')).toBe('{"secret":true}');
  });

  it('чужие ключи пропускает и не пишет', () => {
    const backup: ManualBackup = {
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: '',
      droppedPrograms: 0,
      keys: { [USER_PROGRAMS_KEY]: '[]', he_pl_session: '{"secret":true}' },
    };
    const target = new FakeStorage();
    const result = restoreManualBackup(backup, target);

    expect(result.error).toBeNull();
    expect(result.restored).toEqual([USER_PROGRAMS_KEY]);
    expect(result.skipped).toEqual(['he_pl_session']);
    expect(target.getItem('he_pl_session')).toBeNull();
  });

  it('после успешного restore удаляет сирот (история/план недели) и сообщает UI', () => {
    const source = new FakeStorage();
    source.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram()]));
    source.setItem(historyKey('prog_backup'), '{"past":[],"future":[]}');
    const backup = collectManualBackup(source)!;

    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, '[]');
    target.setItem(historyKey('orphan'), '{"past":["x"],"future":[]}');
    target.setItem(PL_RUNTIME_KEY, '{"days":[]}');
    target.setItem(
      PL_RUNTIME_SRC_KEY,
      '{"programId":"old","week":1,"startDate":"2026-01-01","enabled":true,"token":"t"}',
    );
    target.setItem(CHECKPOINTS_KEY, '[]'); // ключа нет в бэкапе → сирота

    const historyChanged = vi.fn();
    window.addEventListener(EDITOR_HISTORY_EVENT, historyChanged);
    try {
      const result = restoreManualBackup(backup, target);
      expect(result.error).toBeNull();
      expect(result.removed).toEqual(
        expect.arrayContaining([CHECKPOINTS_KEY, historyKey('orphan'), PL_RUNTIME_KEY, PL_RUNTIME_SRC_KEY]),
      );
      expect(target.getItem(historyKey('orphan'))).toBeNull();
      expect(target.getItem(PL_RUNTIME_KEY)).toBeNull();
      expect(target.getItem(PL_RUNTIME_SRC_KEY)).toBeNull();
      expect(target.getItem(CHECKPOINTS_KEY)).toBeNull();
      expect(target.getItem(historyKey('prog_backup'))).toBe('{"past":[],"future":[]}');
      expect(historyChanged).toHaveBeenCalled();
    } finally {
      window.removeEventListener(EDITOR_HISTORY_EVENT, historyChanged);
    }
  });

  it('restore без he_planner_checkpoints удаляет старые точки как сирот', () => {
    const source = new FakeStorage();
    source.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram()]));
    const backup = collectManualBackup(source)!;

    const target = new FakeStorage();
    target.setItem(CHECKPOINTS_KEY, '[]');
    const result = restoreManualBackup(backup, target);

    expect(result.error).toBeNull();
    expect(result.removed).toContain(CHECKPOINTS_KEY);
    expect(target.getItem(CHECKPOINTS_KEY)).toBeNull();
  });

  it('битые точки бэкапа отбрасываются, валидные восстанавливаются', () => {
    const program = makeProgram();
    const point = {
      id: 'cp_good',
      programId: program.meta.id,
      title: 'Целая',
      at: '2026-12-01T10:00:00.000Z',
      weeks: 1,
      sessions: 1,
      json: JSON.stringify(program),
    };
    const file = backupFile({
      [USER_PROGRAMS_KEY]: JSON.stringify([program]),
      [CHECKPOINTS_KEY]: JSON.stringify([
        point,
        { ...point, id: 'cp_bad_json', json: '{oops' },
        { ...point, id: 'cp_wrong_shape', json: JSON.stringify({ meta: { id: 'x' } }) },
      ]),
    });

    const parsed = parseManualBackup(file);
    expect(parsed.error).toBeNull();
    expect(parsed.backup!.droppedCheckpoints).toBe(2);

    const target = new FakeStorage();
    const result = restoreManualBackup(parsed.backup!, target);
    expect(result.error).toBeNull();
    expect(result.droppedCheckpoints).toBe(2);
    const written = JSON.parse(target.getItem(CHECKPOINTS_KEY)!);
    expect(written).toHaveLength(1);
    expect(written[0].id).toBe('cp_good');
  });

  it('restore напрямую отбрасывает точку с битым json, не отменяя программы', () => {
    const program = makeProgram();
    const point = {
      id: 'cp_good',
      programId: program.meta.id,
      title: 'Целая',
      at: '2026-12-01T10:00:00.000Z',
      weeks: 1,
      sessions: 1,
      json: JSON.stringify(program),
    };
    const backup: ManualBackup = {
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: '',
      droppedPrograms: 0,
      keys: {
        [USER_PROGRAMS_KEY]: JSON.stringify([program]),
        [CHECKPOINTS_KEY]: JSON.stringify([point, { ...point, id: 'cp_bad', json: '{' }]),
      },
    };
    const target = new FakeStorage();
    const result = restoreManualBackup(backup, target);

    expect(result.error).toBeNull();
    expect(result.droppedCheckpoints).toBe(1);
    expect(JSON.parse(target.getItem(CHECKPOINTS_KEY)!)).toHaveLength(1);
  });

  it('he_pl_runtime в бэкапе: syncPlanWeek после restore на чистом устройстве не теряет sidecar', () => {
    const source = seedStorage();
    const program = makeProgram();
    const backup = collectManualBackup(source)!;
    const parsed = parseManualBackup(JSON.stringify(backup))!;
    const target = new FakeStorage();
    const result = restoreManualBackup(parsed.backup!, target);
    expect(result.error).toBeNull();

    const runtime = target.getItem(PL_RUNTIME_KEY);
    expect(runtime).toBe(runtimePayload());

    const sync = syncPlanWeek({ today: RUNTIME_START, storage: target, getProgram: () => program });
    expect(sync.reason).not.toBe('replaced');
    const sidecar = readPlanRuntimeSource(target);
    expect(sidecar).not.toBeNull();
    expect(sidecar!.token).toBe(runtimeToken(runtime));
    expect(target.getItem(PL_RUNTIME_SRC_KEY)).not.toBeNull();
  });
});

describe('ManualBackupCard — APK-сохранение и честные статусы', () => {
  const src = readFileSync('src/ui/screens/TrainingScreen_parts/ManualBackupCard.tsx', 'utf8');
  const code = src
    .split(/\r?\n/)
    .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .join('\n');

  it('APK: успех сохраняется через saveTextFileApk, статус «Сохранено»', async () => {
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram()]));
    saveTextFileApkMock.mockResolvedValue('saved');
    render(createElement(ManualBackupCard, { onRestored: () => undefined }));

    fireEvent.click(screen.getByLabelText('Скачать бэкап планировщика'));
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));

    const [filename, text, mime] = saveTextFileApkMock.mock.calls[0];
    expect(filename).toMatch(/^manual-planner-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(text).kind).toBe(MANUAL_BACKUP_KIND);
    expect(mime).toContain('application/json');

    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('Сохранено');
    expect(status.textContent).toContain('1 программа');
  });

  it('APK: битые программы не блокируют экспорт, статус говорит сколько пропущено', async () => {
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram(), { meta: { id: 'broken' } }]));
    saveTextFileApkMock.mockResolvedValue('saved');
    render(createElement(ManualBackupCard, { onRestored: () => undefined }));

    fireEvent.click(screen.getByLabelText('Скачать бэкап планировщика'));
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));

    const [, text] = saveTextFileApkMock.mock.calls[0];
    const savedPrograms = JSON.parse(JSON.parse(text).keys[USER_PROGRAMS_KEY]);
    expect(savedPrograms).toHaveLength(1);

    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('1 программа');
    expect(status.textContent).toContain('Пропущено 1 битая программа');
    expect(status.textContent).not.toContain('Бэкап не создан');
  });

  it('APK: отказ сохранения — ошибка, а не «скачано»', async () => {
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram()]));
    saveTextFileApkMock.mockResolvedValue('failed');
    render(createElement(ManualBackupCard, { onRestored: () => undefined }));

    fireEvent.click(screen.getByLabelText('Скачать бэкап планировщика'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Не удалось сохранить файл');
    expect(alert.textContent).not.toContain('Сохранено');
  });

  it('файл больше лимита отклоняется до file.text()', async () => {
    const { container } = render(createElement(ManualBackupCard, { onRestored: () => undefined }));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const read = vi.fn(async () => '{}');
    const fake = { name: 'big.json', size: MANUAL_BACKUP_FILE_MAX_BYTES + 1, text: read };
    Object.defineProperty(input, 'files', { value: [fake], configurable: true });
    fireEvent.change(input);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('больше лимита');
    expect(read).not.toHaveBeenCalled();
  });

  it('restore перечисляет только ключи из файла, без выдуманного авто-перехода', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    localStorage.setItem(USER_PROGRAMS_KEY, '[]');
    const onRestored = vi.fn();
    const fileText = backupFile({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram()]),
      [CHECKPOINTS_KEY]: '[]',
    });
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const fake = { name: 'backup.json', size: fileText.length, text: async () => fileText };
    Object.defineProperty(input, 'files', { value: [fake], configurable: true });
    fireEvent.change(input);

    // Новый шаг предпросмотра: файл разобран, запись — только по кнопке «Восстановить».
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBe('[]');
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Восстановлено'));
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('1 программа');
    expect(status.textContent).toContain('0 точек');
    expect(status.textContent).not.toContain('авто-переход');
    expect(status.textContent).not.toContain('история правок');
    expect(onRestored).toHaveBeenCalledWith(true);
  });

  it('две кнопки по 44px и скрытый file-input только для .json', () => {
    const { getByLabelText, container } = render(createElement(ManualBackupCard, { onRestored: () => undefined }));

    const download = getByLabelText('Скачать бэкап планировщика') as HTMLButtonElement;
    const restore = getByLabelText('Восстановить бэкап планировщика') as HTMLButtonElement;
    expect(download.tagName).toBe('BUTTON');
    expect(restore.tagName).toBe('BUTTON');
    expect(download.style.minHeight).toBe('44px');
    expect(restore.style.minHeight).toBe('44px');

    const input = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.accept).toContain('.json');
    expect(input!.style.display).toBe('none');
  });

  it('статический гейт: no select/checkbox/a.download, saveTextFileApk, role alert/status, file.size', () => {
    expect(code).not.toMatch(/<select[\s>]/);
    expect(code).not.toMatch(/type=\{?["']checkbox["']/);
    expect(code).not.toContain('downloadJson');
    expect(code).not.toContain('a.download');
    expect(code).toContain('saveTextFileApk');
    expect(code).toContain("'alert' : 'status'");
    expect(code).toContain('useConfirmDialog');
    expect(code).toContain('minHeight: 44');
    expect(code).toContain('file.size');
    expect(code).toContain('MANUAL_BACKUP_FILE_MAX_BYTES');
  });
});

beforeEach(() => {
  localStorage.clear();
  saveTextFileApkMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});
