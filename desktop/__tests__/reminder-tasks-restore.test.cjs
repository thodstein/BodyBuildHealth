'use strict';

/**
 * reminder-tasks-restore.test.cjs — D-19/D-17: план синхронизации Планировщика
 * при восстановлении напоминаний (не синкать при нуле напоминаний; чистить
 * оставшиеся задачи только по свидетельству прошлого статуса).
 */

const tasks = require('../reminder-tasks.cjs');

describe('reminder-tasks: план восстановления Планировщика (D-19/D-17)', () => {
  it('statusShowsReminderTasks реагирует на expected/registered > 0', () => {
    expect(tasks.statusShowsReminderTasks({ expected: 1, registered: 0 })).toBe(true);
    expect(tasks.statusShowsReminderTasks({ expected: 0, registered: 2 })).toBe(true);
    expect(tasks.statusShowsReminderTasks({ expected: 0, registered: 0 })).toBe(false);
    expect(tasks.statusShowsReminderTasks(null)).toBe(false);
    expect(tasks.statusShowsReminderTasks({ expected: 'x' })).toBe(false);
  });

  it('при нуле напоминаний синхронизация не запускается', () => {
    expect(tasks.planRestoreReminderScheduler({ entryCount: 0, lastStatus: { expected: 0, registered: 0 } })).toEqual({
      persist: true,
      syncTasks: false,
      cleanupStaleTasks: false,
    });
    expect(tasks.planRestoreReminderScheduler({})).toEqual({
      persist: true,
      syncTasks: false,
      cleanupStaleTasks: false,
    });
  });

  it('при нуле напоминаний и следах задач в Планировщике — только очистка', () => {
    const plan = tasks.planRestoreReminderScheduler({
      entryCount: 0,
      lastStatus: { expected: 2, registered: 2 },
    });
    expect(plan).toEqual({ persist: true, syncTasks: false, cleanupStaleTasks: true });
    expect(tasks.unregisterAllReminderTasks).toBeTypeOf('function');
  });

  it('при наличии напоминаний синхронизация задач выполняется', () => {
    expect(tasks.planRestoreReminderScheduler({ entryCount: 3, lastStatus: { expected: 0, registered: 0 } })).toEqual({
      persist: true,
      syncTasks: true,
      cleanupStaleTasks: false,
    });
    expect(tasks.planRestoreReminderScheduler({ entryCount: 1, lastStatus: { expected: 1, registered: 1 } })).toEqual({
      persist: true,
      syncTasks: true,
      cleanupStaleTasks: false,
    });
  });
});
