/**
 * manual-backup-selection.test.tsx — выборочное восстановление бэкапа
 * планировщика: категории и программы по одной.
 *
 * Гейты движка: без selection — прежнее полное поведение; merge выбранных
 * программ (локальные вне файла/невыбранные сохраняются, лимит 30 до записи);
 * невыбранные категории не трогаются и не удаляются как сироты; сироты и
 * preflight квоты — только в выбранном scope; частичные checkpoints/history
 * фильтруются по выбранным id; откат partial-записи возвращает программы и
 * удалённых сирот; restoredProgramIds — фактически записанные программы.
 *
 * UI: кнопки-переключатели с aria-pressed и minHeight 44 без checkbox/select,
 * все программы видны, частичный выбор убирает «Удалится N программ» и делает
 * merge, «всё снято» блокирует restore, ошибка записи даёт alert и откат.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { PL_RUNTIME_KEY } from '../../../../core/pl-runtime-events';
import { UNDO_HISTORY_KEY } from '../hooks/program-undo-history';
import {
  CHECKPOINTS_KEY,
  MANUAL_BACKUP_KIND,
  MANUAL_BACKUP_MAX_PROGRAMS,
  MANUAL_BACKUP_VERSION,
  PL_RUNTIME_SRC_KEY,
  USER_PROGRAMS_KEY,
  manualBackupBytes,
  restoreManualBackup,
  type ManualBackup,
  type ManualBackupRestoreSelection,
} from '../manual-backup';
import { ManualBackupCard } from '../ManualBackupCard';
import { ConfirmDialogProvider } from '../ConfirmDialog';

class FakeStorage {
  readonly map = new Map<string, string>();
  readonly failOn = new Set<string>();
  readonly throwOnGet = new Set<string>();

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
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeProgram(id = 'prog_backup', title = 'Бэкап-программа'): UserProgram {
  return {
    meta: {
      id,
      title,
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

function historyKey(programId: string): string {
  return `${UNDO_HISTORY_KEY}:${programId}`;
}

function makeCheckpoint(id: string, program: UserProgram, title = 'Точка') {
  return {
    id,
    programId: program.meta.id,
    title,
    at: '2026-12-01T10:00:00.000Z',
    weeks: 1,
    sessions: 1,
    json: JSON.stringify(program),
  };
}

function makeBackup(keys: Record<string, string>): ManualBackup {
  return {
    app: 'bodybuildhealth',
    kind: MANUAL_BACKUP_KIND,
    version: MANUAL_BACKUP_VERSION,
    createdAt: '2026-12-04T00:00:00.000Z',
    keys,
    droppedPrograms: 0,
  };
}

function backupJson(keys: Record<string, string>): string {
  return JSON.stringify(makeBackup(keys));
}

function fakeFile(name: string, text: string) {
  return { name, size: text.length, type: 'application/json', text: async () => text };
}

function chooseFile(input: HTMLInputElement, file: ReturnType<typeof fakeFile>) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

describe('restoreManualBackup — selection: программы', () => {
  it('без selection — прежнее полное поведение и restoredProgramIds = все программы файла', () => {
    const fileProgram = makeProgram('p_file', 'Из файла');
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([fileProgram]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp_file', fileProgram)]),
      [PL_RUNTIME_KEY]: '{"days":[]}',
      [historyKey('p_file')]: '{"past":[],"future":[]}',
    });
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram('p_local')]));
    target.setItem(historyKey('p_orphan'), '{"past":["x"],"future":[]}');
    target.setItem(PL_RUNTIME_SRC_KEY, '{"old":true}');

    const result = restoreManualBackup(backup, target);

    expect(result.error).toBeNull();
    expect(result.skipped).toEqual([]);
    expect(result.restored).toEqual(
      expect.arrayContaining([USER_PROGRAMS_KEY, CHECKPOINTS_KEY, PL_RUNTIME_KEY, historyKey('p_file')]),
    );
    expect(result.removed).toEqual(expect.arrayContaining([historyKey('p_orphan'), PL_RUNTIME_SRC_KEY]));
    expect(result.restoredProgramIds).toEqual(['p_file']);
    const stored = JSON.parse(target.getItem(USER_PROGRAMS_KEY)!);
    expect(stored.map((p: any) => p.meta.id)).toEqual(['p_file']);
  });

  it("selection со всеми категориями и programs: 'all' эквивалентен restore без selection", () => {
    const fileProgram = makeProgram('p_file', 'Из файла');
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([fileProgram]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp_file', fileProgram)]),
      [PL_RUNTIME_KEY]: '{"days":[]}',
      [historyKey('p_file')]: '{"past":[],"future":[]}',
    });
    const seed = () => {
      const target = new FakeStorage();
      target.setItem(CHECKPOINTS_KEY, '[]');
      target.setItem(historyKey('orphan'), '{"past":["x"],"future":[]}');
      return target;
    };
    const targetFull = seed();
    const targetSelected = seed();
    const full = restoreManualBackup(backup, targetFull);
    const selected = restoreManualBackup(backup, targetSelected, {
      selection: { programs: 'all', checkpoints: true, runtime: true, history: true },
    });
    const normalize = (r: typeof full) => ({
      ...r,
      restored: [...r.restored].sort(),
      removed: [...r.removed].sort(),
      skipped: [...r.skipped].sort(),
    });
    expect(normalize(selected)).toEqual(normalize(full));
    expect(Object.fromEntries(targetSelected.map)).toEqual(Object.fromEntries(targetFull.map));
  });

  it('programs: [id] — merge: локальные вне файла и невыбранные сохраняются, выбранная обновляется/добавляется', () => {
    const local = makeProgram('p_local', 'Локальная');
    const sharedOld = makeProgram('p_shared', 'Старая общая');
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, JSON.stringify([local, sharedOld]));
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([
        makeProgram('p_shared', 'Новая общая'),
        makeProgram('p_new', 'Новая из файла'),
        makeProgram('p_unchecked', 'Невыбранная из файла'),
      ]),
    });
    const selection: ManualBackupRestoreSelection = {
      programs: ['p_shared', 'p_new'],
      checkpoints: false,
      runtime: false,
      history: false,
    };

    const result = restoreManualBackup(backup, target, { selection });

    expect(result.error).toBeNull();
    expect(result.restored).toEqual([USER_PROGRAMS_KEY]);
    expect(result.skipped).toEqual([]);
    expect(result.restoredProgramIds).toEqual(['p_shared', 'p_new']);
    const stored = JSON.parse(target.getItem(USER_PROGRAMS_KEY)!);
    expect(stored.map((p: any) => p.meta.id)).toEqual(['p_local', 'p_shared', 'p_new']);
    expect(stored.map((p: any) => p.meta.title)).toEqual(['Локальная', 'Новая общая', 'Новая из файла']);
  });

  it('merge поверх пустого he_user_programs добавляет выбранные программы', () => {
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, '[]');
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_new', 'Новая')]),
    });
    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['p_new'], checkpoints: false, runtime: false, history: false },
    });
    expect(result.error).toBeNull();
    expect(result.restoredProgramIds).toEqual(['p_new']);
    const stored = JSON.parse(target.getItem(USER_PROGRAMS_KEY)!);
    expect(stored.map((p: any) => p.meta.id)).toEqual(['p_new']);
  });

  it('merge больше 30 программ — ошибка до записи, ничего не изменено', () => {
    const locals = Array.from({ length: MANUAL_BACKUP_MAX_PROGRAMS }, (_, i) => makeProgram(`p_local_${i}`));
    const localRaw = JSON.stringify(locals);
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, localRaw);
    target.setItem(PL_RUNTIME_KEY, '{"local":true}');
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_new', '31-я')]),
      [PL_RUNTIME_KEY]: '{"backup":true}',
    });

    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['p_new'], checkpoints: false, runtime: true, history: false },
    });

    expect(result.error).toContain('30');
    expect(result.rolledBack).toBe(false);
    expect(result.restored).toEqual([]);
    expect(result.restoredProgramIds).toEqual([]);
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe(localRaw);
    expect(target.getItem(PL_RUNTIME_KEY)).toBe('{"local":true}');
  });

  it('битый JSON текущих программ при merge — ошибка до записи', () => {
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, '{oops');
    target.setItem(PL_RUNTIME_KEY, '{"local":true}');
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_new')]),
      [PL_RUNTIME_KEY]: '{"backup":true}',
    });
    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['p_new'], checkpoints: false, runtime: true, history: false },
    });
    expect(result.error).toContain('не JSON');
    expect(result.restored).toEqual([]);
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe('{oops');
    expect(target.getItem(PL_RUNTIME_KEY)).toBe('{"local":true}');
  });

  it('getItem текущих программ бросил при merge — ошибка до записи', () => {
    const target = new FakeStorage();
    target.throwOnGet.add(USER_PROGRAMS_KEY);
    const backup = makeBackup({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_new')]) });
    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['p_new'], checkpoints: false, runtime: false, history: false },
    });
    expect(result.error).toMatch(/прочитать текущие программы/i);
    expect(result.restored).toEqual([]);
    expect(result.restoredProgramIds).toEqual([]);
    expect(target.map.size).toBe(0);
  });

  it('programs: false — he_user_programs не трогается, restoredProgramIds = []', () => {
    const localRaw = JSON.stringify([makeProgram('p_keep', 'Остаётся')]);
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, localRaw);
    target.setItem(PL_RUNTIME_KEY, '{"local":true}');
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_new')]),
      [PL_RUNTIME_KEY]: '{"backup":true}',
    });
    const result = restoreManualBackup(backup, target, {
      selection: { programs: false, checkpoints: false, runtime: true, history: false },
    });
    expect(result.error).toBeNull();
    expect(result.restored).toEqual([PL_RUNTIME_KEY]);
    expect(result.skipped).toContain(USER_PROGRAMS_KEY);
    expect(result.restoredProgramIds).toEqual([]);
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe(localRaw);
    expect(target.getItem(PL_RUNTIME_KEY)).toBe('{"backup":true}');
  });
});

describe('restoreManualBackup — selection: категории, сироты и preflight', () => {
  it('checkpoints/runtime/history false — ключи не тронуты и не удаляются как сироты, даже если их нет в бэкапе', () => {
    const oldProgram = makeProgram('p_old', 'Старая');
    const localCp = JSON.stringify([makeCheckpoint('cp_local', oldProgram)]);
    const localSrc = '{"programId":"p_old","week":1,"startDate":"2026-01-01","enabled":true,"token":"t"}';
    const localHistory = '{"past":["old"],"future":[]}';
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, JSON.stringify([oldProgram]));
    target.setItem(CHECKPOINTS_KEY, localCp);
    target.setItem(PL_RUNTIME_KEY, '{"days":[]}');
    target.setItem(PL_RUNTIME_SRC_KEY, localSrc);
    target.setItem(historyKey('p_old'), localHistory);
    const backup = makeBackup({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_new')]) });

    const result = restoreManualBackup(backup, target, {
      selection: { programs: 'all', checkpoints: false, runtime: false, history: false },
    });

    expect(result.error).toBeNull();
    expect(result.restored).toEqual([USER_PROGRAMS_KEY]);
    expect(result.removed).toEqual([]);
    expect(target.getItem(CHECKPOINTS_KEY)).toBe(localCp);
    expect(target.getItem(PL_RUNTIME_KEY)).toBe('{"days":[]}');
    expect(target.getItem(PL_RUNTIME_SRC_KEY)).toBe(localSrc);
    expect(target.getItem(historyKey('p_old'))).toBe(localHistory);
    expect(JSON.parse(target.getItem(USER_PROGRAMS_KEY)!).map((p: any) => p.meta.id)).toEqual(['p_new']);
  });

  it('частичный выбор: локальная история выбранных id без записи в файле не удаляется, невыбранные ключи остаются', () => {
    const pA = makeProgram('pA', 'A old');
    const pB = makeProgram('pB', 'B local');
    const pAnew = makeProgram('pA', 'A new');
    const pBnew = makeProgram('pB', 'B new');
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, JSON.stringify([pA, pB]));
    target.setItem(PL_RUNTIME_KEY, '{"local":true}');
    target.setItem(historyKey('pA'), '{"past":["oldA"],"future":[]}');
    target.setItem(historyKey('pB'), '{"past":["localB"],"future":[]}');
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([pAnew, pBnew]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cpA', pAnew), makeCheckpoint('cpB', pBnew)]),
      [historyKey('pB')]: '{"past":["backupB"],"future":[]}',
    });

    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['pA'], checkpoints: true, runtime: false, history: true },
    });

    expect(result.error).toBeNull();
    expect(target.getItem(PL_RUNTIME_KEY)).toBe('{"local":true}');
    // В partial-режиме история не удаляется как сирота: локальная история pA остаётся,
    // история pB из файла не пишется (pB не выбран), локальная pB не тронута.
    expect(result.removed).toEqual([]);
    expect(target.getItem(historyKey('pA'))).toBe('{"past":["oldA"],"future":[]}');
    expect(target.getItem(historyKey('pB'))).toBe('{"past":["localB"],"future":[]}');
    expect(result.restored).not.toContain(historyKey('pB'));
    expect(result.skipped).toContain(historyKey('pB'));
    const stored = JSON.parse(target.getItem(USER_PROGRAMS_KEY)!);
    expect(stored.map((p: any) => `${p.meta.id}:${p.meta.title}`)).toEqual(['pA:A new', 'pB:B local']);
    const cps = JSON.parse(target.getItem(CHECKPOINTS_KEY)!);
    expect(cps.map((cp: any) => cp.id)).toEqual(['cpA']);
  });

  it('частичный выбор фильтрует checkpoints и history по выбранным id, сохраняя локальные данные остальных программ', () => {
    const pAold = makeProgram('pA', 'A old');
    const pBlocal = makeProgram('pB', 'B local');
    const pAnew = makeProgram('pA', 'A new');
    const pBnew = makeProgram('pB', 'B new');
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, JSON.stringify([pAold, pBlocal]));
    target.setItem(
      CHECKPOINTS_KEY,
      JSON.stringify([makeCheckpoint('cpA_old', pAold), makeCheckpoint('cp_local_B', pBlocal)]),
    );
    target.setItem(historyKey('pA'), '{"past":["oldA"],"future":[]}');
    target.setItem(historyKey('pB'), '{"past":["localB"],"future":[]}');
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([pAnew, pBnew]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cpA', pAnew), makeCheckpoint('cpB', pBnew)]),
      [historyKey('pA')]: '{"past":["backupA"],"future":[]}',
      [historyKey('pB')]: '{"past":["backupB"],"future":[]}',
    });

    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['pA'], checkpoints: true, runtime: false, history: true },
    });

    expect(result.error).toBeNull();
    expect(result.restoredProgramIds).toEqual(['pA']);
    const cps = JSON.parse(target.getItem(CHECKPOINTS_KEY)!);
    // cpA_old выбранной pA заменён записью из файла, cp_local_B невыбранной pB сохранён.
    expect(cps.map((cp: any) => cp.id).sort()).toEqual(['cpA', 'cp_local_B']);
    expect(target.getItem(historyKey('pA'))).toBe('{"past":["backupA"],"future":[]}');
    expect(target.getItem(historyKey('pB'))).toBe('{"past":["localB"],"future":[]}');
    expect(result.restored).toContain(CHECKPOINTS_KEY);
    expect(result.restored).toContain(historyKey('pA'));
    expect(result.restored).not.toContain(historyKey('pB'));
    expect(result.skipped).toContain(historyKey('pB'));
  });

  it('programs: false + checkpoints/history true — per-program категории не применяются, runtime работает независимо', () => {
    const localProgram = makeProgram('p_local', 'Локальная');
    const localRaw = JSON.stringify([localProgram]);
    const localCp = JSON.stringify([makeCheckpoint('cp_local', localProgram)]);
    const localHistory = '{"past":["local"],"future":[]}';
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_new', 'Из файла')]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp_backup', makeProgram('p_new', 'Из файла'))]),
      [historyKey('p_new')]: '{"past":["backup"],"future":[]}',
      [PL_RUNTIME_KEY]: '{"backup":true}',
    });
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, localRaw);
    target.setItem(CHECKPOINTS_KEY, localCp);
    target.setItem(historyKey('p_local'), localHistory);
    target.setItem(PL_RUNTIME_SRC_KEY, '{"orphan_src":true}');

    const result = restoreManualBackup(backup, target, {
      selection: { programs: false, checkpoints: true, history: true, runtime: true },
    });

    expect(result.error).toBeNull();
    expect(result.restored).toEqual([PL_RUNTIME_KEY]);
    expect(result.restoredProgramIds).toEqual([]);
    expect(result.removed).toEqual([PL_RUNTIME_SRC_KEY]);
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe(localRaw);
    expect(target.getItem(CHECKPOINTS_KEY)).toBe(localCp);
    expect(target.getItem(historyKey('p_local'))).toBe(localHistory);
    expect(target.getItem(historyKey('p_new'))).toBeNull();
    expect(target.getItem(PL_RUNTIME_KEY)).toBe('{"backup":true}');
    expect(target.getItem(PL_RUNTIME_SRC_KEY)).toBeNull();
    expect(result.skipped).toEqual(expect.arrayContaining([USER_PROGRAMS_KEY, CHECKPOINTS_KEY, historyKey('p_new')]));
  });

  it('programs: [] нормализуется в false — как programs: false (per-program не трогаются, runtime работает)', () => {
    const localProgram = makeProgram('p_local', 'Локальная');
    const localRaw = JSON.stringify([localProgram]);
    const localCp = JSON.stringify([makeCheckpoint('cp_local', localProgram)]);
    const localHistory = '{"past":["local"],"future":[]}';
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_new')]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp_backup', makeProgram('p_new'))]),
      [historyKey('p_new')]: '{"past":["backup"],"future":[]}',
      [PL_RUNTIME_KEY]: '{"backup":true}',
    });
    const makeTarget = () => {
      const target = new FakeStorage();
      target.setItem(USER_PROGRAMS_KEY, localRaw);
      target.setItem(CHECKPOINTS_KEY, localCp);
      target.setItem(historyKey('p_local'), localHistory);
      return target;
    };
    const withEmpty = makeTarget();
    const withFalse = makeTarget();
    const emptyResult = restoreManualBackup(backup, withEmpty, {
      selection: { programs: [], checkpoints: true, history: true, runtime: true },
    });
    const falseResult = restoreManualBackup(backup, withFalse, {
      selection: { programs: false, checkpoints: true, history: true, runtime: true },
    });

    expect(emptyResult.error).toBeNull();
    expect(emptyResult.restoredProgramIds).toEqual([]);
    expect(emptyResult.restored).toEqual(falseResult.restored);
    expect([...emptyResult.skipped].sort()).toEqual([...falseResult.skipped].sort());
    expect(Object.fromEntries(withEmpty.map)).toEqual(Object.fromEntries(withFalse.map));
    expect(withEmpty.getItem(USER_PROGRAMS_KEY)).toBe(localRaw);
    expect(withEmpty.getItem(CHECKPOINTS_KEY)).toBe(localCp);
    expect(withEmpty.getItem(historyKey('p_local'))).toBe(localHistory);
    expect(withEmpty.getItem(historyKey('p_new'))).toBeNull();
    expect(withEmpty.getItem(PL_RUNTIME_KEY)).toBe('{"backup":true}');
  });

  it('частичный выбор без checkpoints/history выбранной программы в файле — локальные данные не удаляются', () => {
    const pA = makeProgram('pA', 'A old');
    const localCp = JSON.stringify([makeCheckpoint('cp_local_A', pA)]);
    const localHistory = '{"past":["localA"],"future":[]}';
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, JSON.stringify([pA]));
    target.setItem(CHECKPOINTS_KEY, localCp);
    target.setItem(historyKey('pA'), localHistory);
    const backup = makeBackup({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('pA', 'A new')]) });

    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['pA'], checkpoints: true, runtime: false, history: true },
    });

    expect(result.error).toBeNull();
    expect(result.restored).toEqual([USER_PROGRAMS_KEY]);
    expect(result.removed).toEqual([]);
    expect(result.restoredProgramIds).toEqual(['pA']);
    expect(target.getItem(CHECKPOINTS_KEY)).toBe(localCp);
    expect(target.getItem(historyKey('pA'))).toBe(localHistory);
    expect(JSON.parse(target.getItem(USER_PROGRAMS_KEY)!)[0].meta.title).toBe('A new');
  });

  it('частичный выбор: записи checkpoints невыбранных id в файле не заменяют локальные точки выбранной программы', () => {
    const pA = makeProgram('pA', 'A old');
    const pB = makeProgram('pB', 'B old');
    const localCp = JSON.stringify([makeCheckpoint('cp_local_A', pA)]);
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, JSON.stringify([pA, pB]));
    target.setItem(CHECKPOINTS_KEY, localCp);
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('pA', 'A new'), makeProgram('pB', 'B new')]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cpB', makeProgram('pB', 'B new'))]),
    });
    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['pA'], checkpoints: true, runtime: false, history: false },
    });
    expect(result.error).toBeNull();
    expect(result.restored).toEqual([USER_PROGRAMS_KEY]);
    expect(result.skipped).toContain(CHECKPOINTS_KEY);
    expect(target.getItem(CHECKPOINTS_KEY)).toBe(localCp);
  });

  it('частичный выбор: точки невыбранной программы защищены от вытеснения большими точками выбранной из файла', () => {
    const bigProgram = (id: string, title: string, chars: number, fill: string): UserProgram => {
      const program = makeProgram(id, title);
      program.bb!.weeks[0].sessions[0].blocks[0].comment = fill.repeat(chars);
      return program;
    };
    const pAold = makeProgram('pA', 'A old');
    const pB = makeProgram('pB', 'B local');
    const localB = makeCheckpoint('cp_local_B', bigProgram('pB', 'B local', 240_000, 'b'));
    localB.at = '2026-12-01T10:00:00.000Z';
    const backupA = makeCheckpoint('cp_backup_A', bigProgram('pA', 'A new', 260_000, 'a'));
    backupA.at = '2026-12-02T10:00:00.000Z';
    // Каждая точка по отдельности влезает в 1 МБ, вместе — уже нет; точка из файла новее.
    expect(JSON.stringify([localB]).length * 2).toBeLessThanOrEqual(1_000_000);
    expect(JSON.stringify([backupA]).length * 2).toBeLessThanOrEqual(1_000_000);
    expect(JSON.stringify([backupA, localB]).length * 2).toBeGreaterThan(1_000_000);

    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, JSON.stringify([pAold, pB]));
    target.setItem(CHECKPOINTS_KEY, JSON.stringify([localB]));
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('pA', 'A new')]),
      [CHECKPOINTS_KEY]: JSON.stringify([backupA]),
    });

    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['pA'], checkpoints: true, runtime: false, history: false },
    });

    expect(result.error).toBeNull();
    const stored = JSON.parse(target.getItem(CHECKPOINTS_KEY)!) as Array<{ id: string; programId: string }>;
    expect(stored.map((cp) => cp.id)).toEqual(['cp_local_B']);
    expect(stored[0].programId).toBe('pB');
    expect(JSON.stringify(stored).length * 2).toBeLessThanOrEqual(1_000_000);
    expect(result.droppedCheckpoints).toBeGreaterThanOrEqual(1);
  });

  it('preflight учитывает байты имён ключей: limit = sum(key+value) → успех, limit - 1 → ошибка до записи', () => {
    const backup = makeBackup({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_file')]) });
    const exact = manualBackupBytes(USER_PROGRAMS_KEY) + manualBackupBytes(backup.keys[USER_PROGRAMS_KEY]);

    const okTarget = new FakeStorage();
    const okResult = restoreManualBackup(backup, okTarget, { limitBytes: exact });
    expect(okResult.error).toBeNull();
    expect(okTarget.getItem(USER_PROGRAMS_KEY)).toBe(backup.keys[USER_PROGRAMS_KEY]);

    const lowTarget = new FakeStorage();
    const lowResult = restoreManualBackup(backup, lowTarget, { limitBytes: exact - 1 });
    expect(lowResult.error).toContain('Не хватает места');
    expect(lowResult.restored).toEqual([]);
    expect(lowResult.rolledBack).toBe(false);
    expect(lowTarget.getItem(USER_PROGRAMS_KEY)).toBeNull();
    expect(lowTarget.map.size).toBe(0);
  });

  it('preflight учитывает байты имён ключей в merge-режиме (merged-программы)', () => {
    const localRaw = '[]';
    const backup = makeBackup({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_merge', 'Merged')]) });
    const probeTarget = new FakeStorage();
    probeTarget.setItem(USER_PROGRAMS_KEY, localRaw);
    const probe = restoreManualBackup(backup, probeTarget, {
      selection: { programs: ['p_merge'], checkpoints: false, runtime: false, history: false },
    });
    expect(probe.error).toBeNull();
    const mergedValue = probeTarget.getItem(USER_PROGRAMS_KEY)!;
    const exact = manualBackupBytes(USER_PROGRAMS_KEY) + manualBackupBytes(mergedValue);

    const okTarget = new FakeStorage();
    okTarget.setItem(USER_PROGRAMS_KEY, localRaw);
    const okResult = restoreManualBackup(backup, okTarget, {
      limitBytes: exact,
      selection: { programs: ['p_merge'], checkpoints: false, runtime: false, history: false },
    });
    expect(okResult.error).toBeNull();
    expect(okTarget.getItem(USER_PROGRAMS_KEY)).toBe(mergedValue);

    const lowTarget = new FakeStorage();
    lowTarget.setItem(USER_PROGRAMS_KEY, localRaw);
    const lowResult = restoreManualBackup(backup, lowTarget, {
      limitBytes: exact - 1,
      selection: { programs: ['p_merge'], checkpoints: false, runtime: false, history: false },
    });
    expect(lowResult.error).toContain('Не хватает места');
    expect(lowResult.restored).toEqual([]);
    expect(lowTarget.getItem(USER_PROGRAMS_KEY)).toBe(localRaw);
    expect(lowTarget.map.size).toBe(1);
  });

  it('preflight квоты учитывает только выбранные reclaimable: невыбранный runtime-сирота не освобождает место', () => {
    const backup = makeBackup({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_file')]) });
    const backupValueBytes = manualBackupBytes(backup.keys[USER_PROGRAMS_KEY]);
    const limitBytes = backupValueBytes + manualBackupBytes(USER_PROGRAMS_KEY) + 64;
    const orphanValue = JSON.stringify({ days: [], pad: 'x'.repeat(20_000) });
    const makeTarget = () => {
      const target = new FakeStorage();
      target.setItem(PL_RUNTIME_KEY, orphanValue);
      return target;
    };

    const blocked = makeTarget();
    const blockedResult = restoreManualBackup(backup, blocked, {
      limitBytes,
      selection: { programs: 'all', checkpoints: false, runtime: false, history: false },
    });
    expect(blockedResult.error).toContain('Не хватает места');
    expect(blockedResult.rolledBack).toBe(false);
    expect(blocked.getItem(PL_RUNTIME_KEY)).toBe(orphanValue);
    expect(blocked.getItem(USER_PROGRAMS_KEY)).toBeNull();

    const allowed = makeTarget();
    const allowedResult = restoreManualBackup(backup, allowed, {
      limitBytes,
      selection: { programs: 'all', checkpoints: false, runtime: true, history: false },
    });
    expect(allowedResult.error).toBeNull();
    expect(allowedResult.removed).toContain(PL_RUNTIME_KEY);
    expect(allowed.getItem(PL_RUNTIME_KEY)).toBeNull();
    expect(allowed.getItem(USER_PROGRAMS_KEY)).toBe(backup.keys[USER_PROGRAMS_KEY]);
  });

  it('rollback при ошибке записи в partial-режиме возвращает прежние программы и удалённых сирот', () => {
    const localPrograms = JSON.stringify([makeProgram('p_local', 'Локальная'), makeProgram('pA', 'A old')]);
    const runtimeValue = '{"days":[],"keep":true}';
    const target = new FakeStorage();
    target.setItem(USER_PROGRAMS_KEY, localPrograms);
    target.setItem(PL_RUNTIME_KEY, runtimeValue);
    target.failOn.add(historyKey('pA'));
    const backup = makeBackup({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('pA', 'A new'), makeProgram('pB', 'B new')]),
      [historyKey('pA')]: '{"past":["backupA"],"future":[]}',
    });

    const result = restoreManualBackup(backup, target, {
      selection: { programs: ['pA'], checkpoints: false, runtime: true, history: true },
    });

    expect(result.error).not.toBeNull();
    expect(result.error).toContain('откачены');
    expect(result.rolledBack).toBe(true);
    expect(result.restored).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.restoredProgramIds).toEqual([]);
    expect(target.getItem(USER_PROGRAMS_KEY)).toBe(localPrograms);
    expect(target.getItem(PL_RUNTIME_KEY)).toBe(runtimeValue);
    expect(target.getItem(historyKey('pA'))).toBeNull();
  });
});

describe('ManualBackupCard — выборочное восстановление', () => {
  it('предпросмотр: категории и программы — кнопки aria-pressed 44px без checkbox/select, показаны все программы', async () => {
    const programs = Array.from({ length: 8 }, (_, i) => makeProgram(`p_${i}`, `Программа ${i + 1}`));
    const p0 = programs[0];
    const fileText = backupJson({
      [USER_PROGRAMS_KEY]: JSON.stringify(programs),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp0', p0)]),
      [PL_RUNTIME_KEY]: '{"days":[]}',
      [PL_RUNTIME_SRC_KEY]: JSON.stringify({
        programId: p0.meta.id,
        week: 1,
        startDate: '2026-12-01',
        enabled: true,
        token: 't',
      }),
      [historyKey('p_0')]: '{"past":[],"future":[]}',
    });
    const { container } = render(createElement(ManualBackupCard, { onRestored: vi.fn() }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', fileText));

    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    for (const category of ['programs', 'checkpoints', 'runtime', 'history']) {
      const btn = preview.querySelector(`[data-manual-backup-pick-category="${category}"]`) as HTMLButtonElement;
      expect(btn, `категория ${category}`).toBeTruthy();
      expect(btn.getAttribute('data-manual-backup-pick')).toBe('1');
      expect(btn.getAttribute('aria-pressed')).toBe('true');
      expect(btn.style.minHeight).toBe('44px');
    }
    const pickPrograms = Array.from(
      preview.querySelectorAll('[data-manual-backup-pick-program]'),
    ) as HTMLButtonElement[];
    expect(pickPrograms).toHaveLength(8);
    for (const btn of pickPrograms) {
      expect(btn.getAttribute('aria-pressed')).toBe('true');
      expect(btn.style.minHeight).toBe('44px');
    }
    expect(preview.querySelectorAll('input[type="checkbox"], select').length).toBe(0);

    fireEvent.click(preview.querySelector('[data-manual-backup-pick-category="history"]') as HTMLElement);
    expect(preview.querySelector('[data-manual-backup-pick-category="history"]')!.getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('частичный выбор: сняли одну программу — «Удалится» исчезло, restore делает merge и сохраняет остальные', async () => {
    const backupA = makeProgram('p_shared', 'Общая из файла');
    const backupB = makeProgram('p_extra', 'Дополнительная из файла');
    const localA = makeProgram('p_shared', 'Общая локальная');
    const localOnly = makeProgram('p_local_only', 'Только локальная');
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([localA, localOnly]));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', backupJson({ [USER_PROGRAMS_KEY]: JSON.stringify([backupA, backupB]) })));

    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    const removeNote = preview.querySelector('[data-manual-backup-remove-count]') as HTMLElement;
    expect(removeNote).toBeTruthy();
    expect(removeNote.textContent).toContain('Удалится 1 программа');
    expect(removeNote.textContent).toContain('Только локальная');

    fireEvent.click(preview.querySelector('[data-manual-backup-pick-program="p_extra"]') as HTMLElement);
    expect(preview.querySelector('[data-manual-backup-pick-program="p_extra"]')!.getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(preview.querySelector('[data-manual-backup-remove-count]')).toBeNull();
    const partialNote = preview.querySelector('[data-manual-backup-partial-note]') as HTMLElement;
    expect(partialNote).toBeTruthy();
    expect(partialNote.textContent).toMatch(/останутся без изменений/i);
    expect(preview.querySelector('[data-manual-backup-overwrite]')).toBeTruthy();

    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(true));
    const stored = JSON.parse(localStorage.getItem(USER_PROGRAMS_KEY) ?? '[]');
    expect(stored.map((p: any) => p.meta.id)).toEqual(['p_shared', 'p_local_only']);
    expect(stored.map((p: any) => p.meta.title)).toEqual(['Общая из файла', 'Только локальная']);
    const status = container.querySelector('[data-manual-backup-status="ok"]') as HTMLElement;
    expect(status.textContent).toContain('Восстановлено');
    expect(status.textContent).toContain('1 программа');
    expect(container.querySelector('[data-manual-backup-preview]')).toBeNull();
  });

  it('частичное восстановление: подтверждение «Восстановить выбранное?», кнопка подтверждения одна — «Восстановить»', async () => {
    const backupA = makeProgram('pA', 'A из файла');
    const backupB = makeProgram('pB', 'B из файла');
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([makeProgram('pLocal', 'Локальная')]));
    const onRestored = vi.fn();
    const { container } = render(
      createElement(ConfirmDialogProvider, null, createElement(ManualBackupCard, { onRestored })),
    );
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', backupJson({ [USER_PROGRAMS_KEY]: JSON.stringify([backupA, backupB]) })));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-pick-program="pB"]') as HTMLElement);
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    await waitFor(() => expect(screen.getByText('Восстановить выбранное?')).toBeInTheDocument());
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('выбранные программы (1 программа)');
    expect(dialog.textContent).toContain('Остальные программы в хранилище останутся без изменений');
    expect(dialog.textContent).toContain('Остальные данные не изменятся');
    expect(dialog.textContent).not.toContain('контрольные точки');
    expect(dialog.textContent).not.toContain('план недели');
    expect(dialog.textContent).not.toContain('история правок');
    const confirmButtons = screen.getAllByRole('button', { name: 'Восстановить' });
    expect(confirmButtons).toHaveLength(1);
    fireEvent.click(confirmButtons[0]);

    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(true));
    const stored = JSON.parse(localStorage.getItem(USER_PROGRAMS_KEY) ?? '[]');
    expect(stored.map((p: any) => p.meta.id)).toEqual(['pLocal', 'pA']);
  });

  it('всё снято — кнопка restore disabled и текст «Выберите, что восстановить»', async () => {
    const p = makeProgram('p1');
    const fileText = backupJson({
      [USER_PROGRAMS_KEY]: JSON.stringify([p]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp1', p)]),
      [PL_RUNTIME_KEY]: '{"days":[]}',
      [historyKey('p1')]: '{"past":[],"future":[]}',
    });
    const { container } = render(createElement(ManualBackupCard, { onRestored: vi.fn() }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', fileText));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });

    fireEvent.click(preview.querySelector('[data-manual-backup-pick-category="programs"]') as HTMLElement);
    expect(preview.querySelector('[data-manual-backup-pick-program="p1"]')!.getAttribute('aria-pressed')).toBe('false');
    for (const category of ['checkpoints', 'runtime', 'history']) {
      fireEvent.click(preview.querySelector(`[data-manual-backup-pick-category="${category}"]`) as HTMLElement);
    }

    const restore = preview.querySelector('[data-manual-backup-restore]') as HTMLButtonElement;
    expect(restore.disabled).toBe(true);
    expect(restore.textContent).toContain('Выберите, что восстановить');
    expect(preview.querySelector('[data-manual-backup-partial-note]')!.textContent).toContain('Программы не выбраны');

    fireEvent.click(preview.querySelector('[data-manual-backup-pick-category="programs"]') as HTMLElement);
    expect((preview.querySelector('[data-manual-backup-restore]') as HTMLButtonElement).disabled).toBe(false);
    expect(preview.querySelector('[data-manual-backup-partial-note]')).toBeNull();
  });

  it('сняли runtime/checkpoints/history — соответствующие ключи не изменились после restore', async () => {
    const pOld = makeProgram('p1', 'Старая');
    const pNew = makeProgram('p1', 'Новая');
    const localCp = JSON.stringify([makeCheckpoint('cp_local', pOld)]);
    const localHistory = '{"past":["local"],"future":[]}';
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([pOld]));
    localStorage.setItem(CHECKPOINTS_KEY, localCp);
    localStorage.setItem(PL_RUNTIME_KEY, '{"local":true}');
    localStorage.setItem(PL_RUNTIME_SRC_KEY, '{"local_src":true}');
    localStorage.setItem(historyKey('p1'), localHistory);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(
      input,
      fakeFile(
        'backup.json',
        backupJson({
          [USER_PROGRAMS_KEY]: JSON.stringify([pNew]),
          [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp_backup', pNew)]),
          [PL_RUNTIME_KEY]: '{"backup":true}',
          [PL_RUNTIME_SRC_KEY]: '{"backup_src":true}',
          [historyKey('p1')]: '{"past":["backup"],"future":[]}',
        }),
      ),
    );
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    for (const category of ['checkpoints', 'runtime', 'history']) {
      fireEvent.click(preview.querySelector(`[data-manual-backup-pick-category="${category}"]`) as HTMLElement);
      expect(
        preview.querySelector(`[data-manual-backup-pick-category="${category}"]`)!.getAttribute('aria-pressed'),
      ).toBe('false');
    }
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(true));
    expect(JSON.parse(localStorage.getItem(USER_PROGRAMS_KEY)!)[0].meta.title).toBe('Новая');
    expect(localStorage.getItem(CHECKPOINTS_KEY)).toBe(localCp);
    expect(localStorage.getItem(PL_RUNTIME_KEY)).toBe('{"local":true}');
    expect(localStorage.getItem(PL_RUNTIME_SRC_KEY)).toBe('{"local_src":true}');
    expect(localStorage.getItem(historyKey('p1'))).toBe(localHistory);
    const status = container.querySelector('[data-manual-backup-status="ok"]') as HTMLElement;
    expect(status.textContent).toContain('Восстановлено');
    expect(status.textContent).toContain('1 программа');
    expect(status.textContent).toContain('Не записано');
  });

  it('полный сценарий (всё выбрано по умолчанию): пишет все ключи и показывает статус ok', async () => {
    const p = makeProgram('p1', 'Полная');
    const runtime = '{"days":[{"day":1,"name":"Ноги"}]}';
    const keys = {
      [USER_PROGRAMS_KEY]: JSON.stringify([p]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp1', p)]),
      [PL_RUNTIME_KEY]: runtime,
      [PL_RUNTIME_SRC_KEY]: JSON.stringify({
        programId: 'p1',
        week: 1,
        startDate: '2026-12-01',
        enabled: true,
        token: 't',
      }),
      [historyKey('p1')]: '{"past":[],"future":[]}',
    };
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', backupJson(keys)));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(true));
    for (const [key, value] of Object.entries(keys)) {
      expect(localStorage.getItem(key)).toBe(value);
    }
    const status = container.querySelector('[data-manual-backup-status="ok"]') as HTMLElement;
    expect(status.textContent).toContain('Восстановлено');
    expect(status.textContent).toContain('1 программа');
    expect(status.textContent).toContain('1 точка');
    expect(status.textContent).toContain('план недели');
    expect(status.textContent).toContain('история правок (p1)');
  });

  it('категории, которых нет в бэкапе, недоступны и не удаляют локальные данные', async () => {
    const local = makeProgram('p1', 'Локальная');
    const localCp = JSON.stringify([makeCheckpoint('cp_local', local)]);
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([local]));
    localStorage.setItem(CHECKPOINTS_KEY, localCp);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(
      input,
      fakeFile('backup.json', backupJson({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p2')]) })),
    );
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    for (const category of ['checkpoints', 'runtime', 'history']) {
      const btn = preview.querySelector(`[data-manual-backup-pick-category="${category}"]`) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
      expect(btn.getAttribute('aria-pressed')).toBe('false');
    }
    expect(preview.textContent).toContain('категории недоступны');

    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(true));
    expect(JSON.parse(localStorage.getItem(USER_PROGRAMS_KEY)!)[0].meta.id).toBe('p2');
    expect(localStorage.getItem(CHECKPOINTS_KEY)).toBe(localCp);
  });

  it('ошибка записи в хранилище: alert об откате и прежние программы сохранены', async () => {
    const localProgram = makeProgram('pLocal', 'Локальная');
    const localPrograms = JSON.stringify([localProgram]);
    const localCp = JSON.stringify([makeCheckpoint('cp_local', localProgram)]);
    localStorage.setItem(USER_PROGRAMS_KEY, localPrograms);
    localStorage.setItem(CHECKPOINTS_KEY, localCp);
    const backupProgram = makeProgram('pNew', 'Новая');
    const keys = {
      [USER_PROGRAMS_KEY]: JSON.stringify([backupProgram]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp_new', backupProgram)]),
    };
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const originalSet = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === CHECKPOINTS_KEY) throw new Error('QuotaExceededError');
      originalSet(key, value);
    });
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', backupJson(keys)));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('откачены');
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBe(localPrograms);
    expect(localStorage.getItem(CHECKPOINTS_KEY)).toBe(localCp);
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('confirm (полный режим, все категории): прежний текст о перезаписи всех данных', async () => {
    const p = makeProgram('p1', 'Полная');
    const fileText = backupJson({
      [USER_PROGRAMS_KEY]: JSON.stringify([p]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp1', p)]),
      [PL_RUNTIME_KEY]: '{"days":[]}',
      [PL_RUNTIME_SRC_KEY]: '{"programId":"p1","week":1,"startDate":"2026-12-01","enabled":true,"token":"t"}',
      [historyKey('p1')]: '{"past":[],"future":[]}',
    });
    const { container } = render(
      createElement(ConfirmDialogProvider, null, createElement(ManualBackupCard, { onRestored: vi.fn() })),
    );
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', fileText));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Восстановить бэкап?');
    expect(dialog.textContent).toContain(
      'Текущие программы, контрольные точки, план недели, авто-переход недель и история правок будут перезаписаны данными из файла.',
    );
    expect(dialog.textContent).not.toContain('Остальные данные не изменятся');
  });

  it('confirm (в бэкапе только программы): перечисляет только программы и «Остальные данные не изменятся»', async () => {
    const fileText = backupJson({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p1', 'Только программа')]) });
    const { container } = render(
      createElement(ConfirmDialogProvider, null, createElement(ManualBackupCard, { onRestored: vi.fn() })),
    );
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', fileText));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Восстановить бэкап?');
    expect(dialog.textContent).toContain('Будут перезаписаны данными из файла: программы.');
    expect(dialog.textContent).toContain('Остальные данные не изменятся');
    expect(dialog.textContent).not.toContain('контрольные точки');
    expect(dialog.textContent).not.toContain('план недели');
    expect(dialog.textContent).not.toContain('история правок');
  });

  it('confirm (снята категория): перечисляет только активные категории и «Остальные данные не изменятся»', async () => {
    const p = makeProgram('p1', 'Полная');
    const fileText = backupJson({
      [USER_PROGRAMS_KEY]: JSON.stringify([p]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cp1', p)]),
      [PL_RUNTIME_KEY]: '{"days":[]}',
      [PL_RUNTIME_SRC_KEY]: '{"programId":"p1","week":1,"startDate":"2026-12-01","enabled":true,"token":"t"}',
      [historyKey('p1')]: '{"past":[],"future":[]}',
    });
    const { container } = render(
      createElement(ConfirmDialogProvider, null, createElement(ManualBackupCard, { onRestored: vi.fn() })),
    );
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', fileText));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-pick-category="runtime"]') as HTMLElement);
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Восстановить выбранное?');
    expect(dialog.textContent).toContain('программы');
    expect(dialog.textContent).toContain('контрольные точки');
    expect(dialog.textContent).toContain('история правок');
    expect(dialog.textContent).not.toContain('план недели');
    expect(dialog.textContent).toContain('Остальные данные не изменятся');
  });

  it('счётчики по выбранным программам; при снятых программах checkpoints/history disabled, runtime работает', async () => {
    const pA = makeProgram('pA', 'A');
    const pB = makeProgram('pB', 'B');
    const localProgram = makeProgram('pLocal', 'Локальная');
    const localPrograms = JSON.stringify([localProgram]);
    const localCp = JSON.stringify([makeCheckpoint('cp_local', localProgram)]);
    const localHistory = '{"past":["local"],"future":[]}';
    localStorage.setItem(USER_PROGRAMS_KEY, localPrograms);
    localStorage.setItem(CHECKPOINTS_KEY, localCp);
    localStorage.setItem(historyKey('pLocal'), localHistory);
    localStorage.setItem(PL_RUNTIME_KEY, '{"local_runtime":true}');
    localStorage.setItem(PL_RUNTIME_SRC_KEY, '{"local_src":true}');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(
      input,
      fakeFile(
        'backup.json',
        backupJson({
          [USER_PROGRAMS_KEY]: JSON.stringify([pA, pB]),
          [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cpA', pA), makeCheckpoint('cpB', pB)]),
          [PL_RUNTIME_KEY]: '{"backup":true}',
          [PL_RUNTIME_SRC_KEY]: '{"backup_src":true}',
          [historyKey('pA')]: '{"past":["a"],"future":[]}',
          [historyKey('pB')]: '{"past":["b"],"future":[]}',
        }),
      ),
    );
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    const category = (name: string) =>
      preview.querySelector(`[data-manual-backup-pick-category="${name}"]`) as HTMLButtonElement;
    expect(category('checkpoints').textContent).toContain('Точки сохранения (2)');
    expect(category('history').textContent).toContain('История правок (2)');

    fireEvent.click(preview.querySelector('[data-manual-backup-pick-program="pB"]') as HTMLElement);
    expect(category('checkpoints').textContent).toContain('Точки сохранения (1)');
    expect(category('history').textContent).toContain('История правок (1)');

    fireEvent.click(preview.querySelector('[data-manual-backup-pick-program="pA"]') as HTMLElement);
    expect(category('checkpoints').textContent).toContain('Точки сохранения (0)');
    expect(category('history').textContent).toContain('История правок (0)');
    expect(category('checkpoints').disabled).toBe(true);
    expect(category('history').disabled).toBe(true);
    expect(category('checkpoints').getAttribute('aria-pressed')).toBe('false');
    expect(category('history').getAttribute('aria-pressed')).toBe('false');
    expect(category('runtime').disabled).toBe(false);
    expect(category('runtime').getAttribute('aria-pressed')).toBe('true');
    expect(preview.querySelector('[data-manual-backup-pick-note="per-program"]')!.textContent).toContain(
      'только вместе с программами',
    );
    expect(preview.querySelector('[data-manual-backup-partial-note]')!.textContent).toContain(
      'останутся без изменений',
    );

    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(true));
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBe(localPrograms);
    expect(localStorage.getItem(CHECKPOINTS_KEY)).toBe(localCp);
    expect(localStorage.getItem(historyKey('pLocal'))).toBe(localHistory);
    expect(localStorage.getItem(PL_RUNTIME_KEY)).toBe('{"backup":true}');
    expect(localStorage.getItem(PL_RUNTIME_SRC_KEY)).toBe('{"backup_src":true}');
    const status = container.querySelector('[data-manual-backup-status="ok"]') as HTMLElement;
    expect(status.textContent).toContain('Восстановлено');
    expect(status.textContent).toContain('план недели');
  });

  it('partial без checkpoints/history для выбранной программы — счётчики 0 и категории disabled', async () => {
    const pA = makeProgram('pA', 'A');
    const pB = makeProgram('pB', 'B');
    const fileText = backupJson({
      [USER_PROGRAMS_KEY]: JSON.stringify([pA, pB]),
      [CHECKPOINTS_KEY]: JSON.stringify([makeCheckpoint('cpB', pB)]),
      [historyKey('pB')]: '{"past":["b"],"future":[]}',
    });
    const { container } = render(createElement(ManualBackupCard, { onRestored: vi.fn() }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', fileText));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-pick-program="pB"]') as HTMLElement);
    const cpBtn = preview.querySelector('[data-manual-backup-pick-category="checkpoints"]') as HTMLButtonElement;
    const histBtn = preview.querySelector('[data-manual-backup-pick-category="history"]') as HTMLButtonElement;
    expect(cpBtn.textContent).toContain('Точки сохранения (0)');
    expect(histBtn.textContent).toContain('История правок (0)');
    expect(cpBtn.disabled).toBe(true);
    expect(histBtn.disabled).toBe(true);
    expect(cpBtn.getAttribute('aria-pressed')).toBe('false');
    expect(histBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('откат не удался, но сирота удалена (removed > 0) → onRestored(false)', async () => {
    const backup = backupJson({
      [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('pNew', 'Новая')]),
      [PL_RUNTIME_KEY]: '{"backup":true}',
    });
    localStorage.setItem(PL_RUNTIME_SRC_KEY, '{"orphan_src":true}');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', backup));
    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Откатить изменения не удалось');
    expect(localStorage.getItem(PL_RUNTIME_SRC_KEY)).toBeNull();
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(false));
  });
});

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});
