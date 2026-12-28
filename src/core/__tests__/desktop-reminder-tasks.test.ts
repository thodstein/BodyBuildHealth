/**
 * desktop-reminder-tasks.test.ts — резервный планировщик напоминаний Windows-версии
 * (desktop/reminder-tasks.cjs): чистые функции Task Scheduler, PowerShell-скрипт,
 * окно срабатывания и запуск PowerShell через внедряемый spawnImpl (без реальных
 * записей в Task Scheduler).
 */
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

interface TaskSpec {
  id: number;
  name: string;
  kind: 'once' | 'daily' | 'weekly';
  exePath: string;
  args: string;
  atMs?: number;
  hour?: number;
  minute?: number;
  weekday?: string;
}

interface FakeChild extends EventEmitter {
  stdout: EventEmitter;
  stderr: EventEmitter;
  kill: ReturnType<typeof vi.fn>;
}

type SpawnImpl = (exe: string, args: string[], options: Record<string, unknown>) => FakeChild;

interface ReminderTasksModule {
  TASK_FOLDER: string;
  TASK_PREFIX: string;
  FIRE_FLAG: string;
  DUE_TOLERANCE_MS: number;
  taskName: (id: unknown) => string;
  taskPathName: (id: unknown) => string;
  taskFolder: () => string;
  parseFireReminderArg: (argv: unknown) => number | null;
  normalizeWeekdayForTaskScheduler: (weekday: unknown) => string | null;
  buildTaskSpecs: (entries: unknown, exePath: unknown, nowMs?: number) => TaskSpec[];
  buildSyncScript: (specs: unknown, taskFolder?: string) => string;
  encodePowerShell: (script: string) => string;
  isReminderDue: (entry: unknown, nowMs: number, toleranceMs?: number, nextOccurrenceFn?: unknown) => boolean;
  isReminderLateDue: (entry: unknown, nowMs: number, options?: { earlyMs?: number; lateMs?: number }) => boolean;
  LATE_GRACE_MS: number;
  shouldIgnoreDuplicateFire: (entry: unknown, nowMs: number, toleranceMs?: number) => boolean;
  runPowerShell: (
    script: string,
    options?: { timeoutMs?: number; spawnImpl?: SpawnImpl; isEncoded?: boolean },
  ) => Promise<{ ok: boolean; stdout: string; stderr: string; error?: string }>;
  syncReminderTasks: (options?: {
    entries?: unknown;
    exePath?: unknown;
    nowMs?: number;
    skip?: boolean;
    spawnImpl?: SpawnImpl;
    timeoutMs?: number;
  }) => Promise<{ ok: boolean; skipped?: boolean; count: number; error?: string }>;
  unregisterAllReminderTasks: (options?: {
    spawnImpl?: SpawnImpl;
    timeoutMs?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  defaultShouldRunTaskScheduler: (options?: {
    isTestProfile?: boolean;
    env?: Record<string, string | undefined>;
  }) => boolean;
}

const reminderTasks = require('../../../desktop/reminder-tasks.cjs') as ReminderTasksModule;

const {
  TASK_FOLDER,
  TASK_PREFIX,
  FIRE_FLAG,
  DUE_TOLERANCE_MS,
  taskName,
  taskPathName,
  taskFolder,
  parseFireReminderArg,
  normalizeWeekdayForTaskScheduler,
  buildTaskSpecs,
  buildSyncScript,
  encodePowerShell,
  isReminderDue,
  isReminderLateDue,
  LATE_GRACE_MS,
  shouldIgnoreDuplicateFire,
  runPowerShell,
  syncReminderTasks,
  unregisterAllReminderTasks,
  defaultShouldRunTaskScheduler,
} = reminderTasks;

function local(y: number, m: number, d: number, h = 0, min = 0, sec = 0): number {
  return new Date(y, m - 1, d, h, min, sec, 0).getTime();
}

function createFakeChild(): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = vi.fn();
  return child;
}

function createClosingSpawn(
  params: {
    stdout?: string;
    stderr?: string;
    code?: number | null;
    signal?: string | null;
    emitError?: Error;
  } = {},
) {
  const { stdout = '', stderr = '', code = 0, signal = null, emitError } = params;
  return vi.fn((_exe: string, _args: string[], _options: Record<string, unknown>) => {
    const child = createFakeChild();
    queueMicrotask(() => {
      if (stdout) child.stdout.emit('data', Buffer.from(stdout, 'utf8'));
      if (stderr) child.stderr.emit('data', Buffer.from(stderr, 'utf8'));
      if (emitError) child.emit('error', emitError);
      child.emit('close', code, signal);
    });
    return child;
  });
}

function extractScriptFromEncodedArgs(args: string[]): string {
  const idx = args.indexOf('-EncodedCommand');
  expect(idx).toBeGreaterThanOrEqual(0);
  return Buffer.from(args[idx + 1], 'base64').toString('utf16le');
}

function extractPayload(script: string): unknown {
  const match = /FromBase64String\('([A-Za-z0-9+/=]+)'\)/.exec(script);
  expect(match).not.toBeNull();
  return JSON.parse(Buffer.from(match![1], 'base64').toString('utf8'));
}

const EXE_PATH = 'C:\\Program Files\\Health Engine\\Health Engine.exe';

describe('desktop reminder-tasks: чистые функции', () => {
  it('1. константы, taskFolder/taskName/taskPathName и валидация id', () => {
    expect(TASK_FOLDER).toBe('\\HealthEngine\\');
    expect(TASK_PREFIX).toBe('Reminder-');
    expect(FIRE_FLAG).toBe('--fire-reminder');
    expect(DUE_TOLERANCE_MS).toBe(120000);
    expect(taskFolder()).toBe('\\HealthEngine\\');

    expect(taskName(0)).toBe('HealthEngine\\Reminder-0');
    expect(taskName(42)).toBe('HealthEngine\\Reminder-42');
    expect(taskName(-1)).toBe('');
    expect(taskName(1.5)).toBe('');
    expect(taskName(Number.NaN)).toBe('');
    expect(taskName('7')).toBe('');
    expect(taskName(null)).toBe('');

    expect(taskPathName(42)).toBe('Reminder-42');
    expect(taskPathName(0)).toBe('Reminder-0');
    expect(taskPathName(-1)).toBe('');
    expect(taskPathName(1.5)).toBe('');
    expect(taskPathName('7')).toBe('');
  });

  it('2. parseFireReminderArg: --fire-reminder N и =N, невалидные → null', () => {
    expect(parseFireReminderArg(['HealthEngine.exe', '--fire-reminder', '42'])).toBe(42);
    expect(parseFireReminderArg(['--fire-reminder=7'])).toBe(7);
    expect(parseFireReminderArg(['--fire-reminder', '0'])).toBe(0);
    expect(parseFireReminderArg(['--fire-reminder=0'])).toBe(0);

    expect(parseFireReminderArg(['--fire-reminder'])).toBeNull();
    expect(parseFireReminderArg(['--fire-reminder='])).toBeNull();
    expect(parseFireReminderArg(['--fire-reminder', '-1'])).toBeNull();
    expect(parseFireReminderArg(['--fire-reminder', '1.5'])).toBeNull();
    expect(parseFireReminderArg(['--fire-reminder', 'abc'])).toBeNull();
    expect(parseFireReminderArg(['--fire-reminder=abc'])).toBeNull();
    expect(parseFireReminderArg(['--fire-reminder', '--other'])).toBeNull();
    expect(parseFireReminderArg(['--other', '1'])).toBeNull();
    expect(parseFireReminderArg([])).toBeNull();
    expect(parseFireReminderArg(null)).toBeNull();
    expect(parseFireReminderArg('--fire-reminder 1')).toBeNull();
  });

  it('2a. parseFireReminderArg: Chromium вставляет свои ключи между флагом и id (second-instance)', () => {
    // Реальный commandLine из Electron second-instance на Windows: ключи
    // Chromium оказываются между `--fire-reminder` и значением.
    expect(
      parseFireReminderArg([
        'Health Engine.exe',
        '--fire-reminder',
        '--allow-file-access-from-files',
        '--secure-schemes=app',
        '--source-app-id',
        '.',
        '8806',
      ]),
    ).toBe(8806);
    expect(parseFireReminderArg(['Health Engine.exe', '--fire-reminder', '--remote-debugging-port=0', '42'])).toBe(42);
    expect(parseFireReminderArg(['--fire-reminder', '--other', 'abc'])).toBeNull();
  });

  it('3. normalizeWeekdayForTaskScheduler: Capacitor 1..7 → Sunday..Saturday', () => {
    expect(normalizeWeekdayForTaskScheduler(1)).toBe('Sunday');
    expect(normalizeWeekdayForTaskScheduler(2)).toBe('Monday');
    expect(normalizeWeekdayForTaskScheduler(3)).toBe('Tuesday');
    expect(normalizeWeekdayForTaskScheduler(4)).toBe('Wednesday');
    expect(normalizeWeekdayForTaskScheduler(5)).toBe('Thursday');
    expect(normalizeWeekdayForTaskScheduler(6)).toBe('Friday');
    expect(normalizeWeekdayForTaskScheduler(7)).toBe('Saturday');

    expect(normalizeWeekdayForTaskScheduler(0)).toBeNull();
    expect(normalizeWeekdayForTaskScheduler(8)).toBeNull();
    expect(normalizeWeekdayForTaskScheduler(1.5)).toBeNull();
    expect(normalizeWeekdayForTaskScheduler('1')).toBeNull();
    expect(normalizeWeekdayForTaskScheduler(null)).toBeNull();
  });

  it('4. buildTaskSpecs: фильтрация once/recurring, args, exePath, weekday', () => {
    const now = local(2026, 12, 27, 10, 0);
    const entries = [
      { id: 1, kind: 'once', title: 'Тренировка', body: 'Пора', atMs: now + 60_000, createdAt: 1 },
      { id: 2, kind: 'once', title: 'Граница', body: 'B', atMs: now + 5_000, createdAt: 1 },
      { id: 3, kind: 'once', title: 'Граница+1', body: 'B', atMs: now + 5_001, createdAt: 1 },
      { id: 4, kind: 'once', title: 'Прошлое', body: 'B', atMs: now - 1_000, createdAt: 1 },
      { id: 5, kind: 'once', title: 'Битое', body: 'B', atMs: Number.NaN, createdAt: 1 },
      { id: 7, kind: 'recurring', title: 'Вода', body: 'B', repeat: 'daily', hour: 9, minute: 30, createdAt: 1 },
      {
        id: 8,
        kind: 'recurring',
        title: 'Взвешивание',
        body: 'B',
        repeat: 'weekly',
        hour: 8,
        minute: 15,
        weekday: 2,
        createdAt: 1,
      },
      { id: 9, kind: 'recurring', repeat: 'daily', hour: 24, minute: 0 },
      { id: 10, kind: 'recurring', repeat: 'weekly', hour: 8, minute: 15, weekday: 0 },
      { id: 11, kind: 'recurring', repeat: 'weekly', hour: 8, minute: 15 },
      { id: 12, kind: 'recurring', repeat: 'monthly', hour: 8, minute: 15 },
      { id: -1, kind: 'once', atMs: now + 60_000 },
      { id: 13, kind: 'unknown' },
      null,
    ];

    const specs = buildTaskSpecs(entries, EXE_PATH, now);
    expect(specs).toEqual([
      { id: 1, name: 'Reminder-1', kind: 'once', exePath: EXE_PATH, args: '--fire-reminder 1', atMs: now + 60_000 },
      { id: 3, name: 'Reminder-3', kind: 'once', exePath: EXE_PATH, args: '--fire-reminder 3', atMs: now + 5_001 },
      { id: 7, name: 'Reminder-7', kind: 'daily', exePath: EXE_PATH, args: '--fire-reminder 7', hour: 9, minute: 30 },
      {
        id: 8,
        name: 'Reminder-8',
        kind: 'weekly',
        exePath: EXE_PATH,
        args: '--fire-reminder 8',
        hour: 8,
        minute: 15,
        weekday: 'Monday',
      },
    ]);
    expect('title' in specs[0]).toBe(false);
    expect('body' in specs[0]).toBe(false);

    // id 0 валиден
    const zero = buildTaskSpecs([{ id: 0, kind: 'once', atMs: now + 60_000 }], EXE_PATH, now);
    expect(zero).toHaveLength(1);
    expect(zero[0]).toMatchObject({ id: 0, name: 'Reminder-0', args: '--fire-reminder 0' });

    // невалидный exePath / список
    expect(buildTaskSpecs(entries, '', now)).toEqual([]);
    expect(buildTaskSpecs(entries, '   ', now)).toEqual([]);
    expect(buildTaskSpecs(entries, null, now)).toEqual([]);
    expect(buildTaskSpecs(entries, 42, now)).toEqual([]);
    expect(buildTaskSpecs(null, EXE_PATH, now)).toEqual([]);
    expect(buildTaskSpecs([], EXE_PATH, now)).toEqual([]);
  });

  it('5. buildSyncScript: PowerShell, очистка, триггеры, base64 JSON, ASCII, без сырых данных', () => {
    const now = local(2026, 12, 27, 10, 0);
    const specs = buildTaskSpecs(
      [
        { id: 1, kind: 'once', title: 'Секрет', body: 'Тело', atMs: now + 60_000 },
        { id: 7, kind: 'recurring', repeat: 'daily', hour: 9, minute: 30 },
        { id: 8, kind: 'recurring', repeat: 'weekly', hour: 8, minute: 15, weekday: 2 },
      ],
      EXE_PATH,
      now,
    );
    const script = buildSyncScript(specs);

    expect(script).toContain("$ErrorActionPreference='Stop'");
    expect(script).toContain(
      "Get-ScheduledTask -TaskPath '\\HealthEngine\\' -ErrorAction SilentlyContinue | ForEach-Object { Unregister-ScheduledTask -TaskName $_.TaskName -TaskPath $_.TaskPath -Confirm:$false -ErrorAction SilentlyContinue }",
    );
    expect(script).toContain('New-ScheduledTaskAction -Execute $s.exePath -Argument $s.args');
    expect(script).toContain(
      'New-ScheduledTaskTrigger -Once -At ([DateTimeOffset]::FromUnixTimeMilliseconds([long]$s.atMs).LocalDateTime)',
    );
    expect(script).toContain(
      'New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours([int]$s.hour).AddMinutes([int]$s.minute))',
    );
    expect(script).toContain(
      'New-ScheduledTaskTrigger -Weekly -DaysOfWeek $s.weekday -At ([datetime]::Today.AddHours([int]$s.hour).AddMinutes([int]$s.minute))',
    );
    expect(script).toContain(
      'New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)',
    );
    expect(script).toContain(
      "Register-ScheduledTask -TaskName $s.name -TaskPath '\\HealthEngine\\' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null",
    );
    expect(script).not.toContain('-RunLevel');
    expect(script).not.toMatch(/-User\b/);

    // Скрипт ASCII-safe, сырые exePath/данные не интерполированы
    expect([...script].every((ch) => ch.charCodeAt(0) <= 0x7f)).toBe(true);
    expect(script).not.toContain(EXE_PATH);
    expect(script).not.toContain('Health Engine.exe');
    expect(script).not.toContain('Секрет');
    expect(script).not.toContain('Reminder-1');

    // base64 payload декодируется в исходные specs
    expect(extractPayload(script)).toEqual(specs);
    expect((extractPayload(script) as TaskSpec[])[0].args).toBe('--fire-reminder 1');

    // пустой список всё равно очищает папку и содержит пустой JSON-массив
    const empty = buildSyncScript([]);
    expect(empty).toContain('Unregister-ScheduledTask');
    expect(extractPayload(empty)).toEqual([]);
    expect(empty).toContain("Write-Output 'OK'");
    // кастомная папка (экранирование одинарных кавычек)
    const custom = buildSyncScript([], '\\HealthEngine\\');
    expect(custom).toContain("-TaskPath '\\HealthEngine\\'");
  });

  it('6. encodePowerShell: base64 UTF-16LE для -EncodedCommand', () => {
    const script = "Write-Output 'OK'";
    const encoded = encodePowerShell(script);
    expect(Buffer.from(encoded, 'base64').toString('utf16le')).toBe(script);
    expect(encoded).toBe(Buffer.from(script, 'utf16le').toString('base64'));
  });

  it('6a. isReminderLateDue: поздний запуск после сна (-StartWhenAvailable) в пределах 30 минут', () => {
    const now = local(2026, 12, 27, 10, 30);
    expect(LATE_GRACE_MS).toBe(30 * 60 * 1000);
    const once = (atMs: number, extra: Record<string, unknown> = {}) => ({
      id: 1,
      kind: 'once',
      title: 'T',
      body: 'B',
      createdAt: now,
      atMs,
      ...extra,
    });
    expect(isReminderLateDue(once(now - 20 * 60_000), now)).toBe(true);
    expect(isReminderLateDue(once(now - 31 * 60_000), now)).toBe(false);
    expect(isReminderLateDue(once(now + 90_000), now)).toBe(true);
    expect(isReminderLateDue(once(now + 5 * 60_000), now)).toBe(false);
    expect(isReminderLateDue(once(now - 20 * 60_000, { lastFiredAt: now - 1000 }), now)).toBe(false);
    // Ежедневное 10:10: в 10:30 опоздание 20 минут допустимо, 09:50 — 40 минут уже нет.
    const daily = (hour: number, minute: number) => ({
      id: 2,
      kind: 'recurring',
      title: 'D',
      body: 'B',
      repeat: 'daily',
      hour,
      minute,
      createdAt: now,
    });
    expect(isReminderLateDue(daily(10, 10), now)).toBe(true);
    expect(isReminderLateDue(daily(9, 50), now)).toBe(false);
    expect(isReminderLateDue({ id: 2, kind: 'recurring', repeat: 'weekly', weekday: 1, hour: 9, minute: 0 }, now)).toBe(
      false,
    );
    expect(isReminderLateDue(null, now)).toBe(false);
  });

  it('7. isReminderDue: once — симметричное окно допуска, границы и невалидные данные', () => {
    const now = local(2026, 12, 27, 10, 0);
    const once = (atMs: number, extra: Record<string, unknown> = {}) => ({
      id: 1,
      kind: 'once',
      title: 'T',
      body: 'B',
      createdAt: now,
      atMs,
      ...extra,
    });

    expect(isReminderDue(once(now), now)).toBe(true);
    expect(isReminderDue(once(now - 30_000), now)).toBe(true);
    expect(isReminderDue(once(now + 30_000), now)).toBe(true);
    expect(isReminderDue(once(now - 120_000), now)).toBe(true);
    expect(isReminderDue(once(now + 120_000), now)).toBe(true);
    expect(isReminderDue(once(now - 120_001), now)).toBe(false);
    expect(isReminderDue(once(now - 5 * 60_000), now)).toBe(false);
    expect(isReminderDue(once(now + 5 * 60_000), now)).toBe(false);

    expect(isReminderDue(once(Number.NaN), now)).toBe(false);
    expect(isReminderDue({ id: 1, kind: 'once' }, now)).toBe(false);
    expect(isReminderDue(null, now)).toBe(false);
    expect(isReminderDue(once(now), Number.NaN)).toBe(false);
    expect(isReminderDue(once(now), now, 10_000)).toBe(true);
    expect(isReminderDue(once(now - 10_000), now, 5_000)).toBe(false);

    // дедупликация по lastFiredAt (строго < tolerance)
    expect(isReminderDue(once(now, { lastFiredAt: now - 30_000 }), now)).toBe(false);
    expect(isReminderDue(once(now, { lastFiredAt: now + 30_000 }), now)).toBe(false);
    expect(isReminderDue(once(now, { lastFiredAt: now - 120_000 }), now)).toBe(true);
    expect(isReminderDue(once(now, { lastFiredAt: now - 5 * 60_000 }), now)).toBe(true);
  });

  it('8. isReminderDue: recurring daily/weekly, ±30s, 2min после, полночь, дедупликация', () => {
    const daily = { id: 7, kind: 'recurring', repeat: 'daily', hour: 9, minute: 30 };
    const at = local(2026, 12, 27, 9, 30);

    expect(isReminderDue(daily, at)).toBe(true);
    expect(isReminderDue(daily, at + 30_000)).toBe(true);
    expect(isReminderDue(daily, at - 30_000)).toBe(true);
    expect(isReminderDue(daily, at + 119_999)).toBe(true);
    expect(isReminderDue(daily, at + 120_000)).toBe(false);
    expect(isReminderDue(daily, at + 2 * 60_000)).toBe(false);
    expect(isReminderDue(daily, at - 120_000)).toBe(false);
    expect(isReminderDue({ ...daily, lastFiredAt: at - 30_000 }, at)).toBe(false);
    expect(isReminderDue({ ...daily, lastFiredAt: at - 5 * 60_000 }, at)).toBe(true);

    // вокруг полуночи: вчерашнее и завтрашнее срабатывание
    const late = { id: 8, kind: 'recurring', repeat: 'daily', hour: 23, minute: 59 };
    expect(isReminderDue(late, local(2026, 12, 28, 0, 0, 30))).toBe(true);
    const early = { id: 9, kind: 'recurring', repeat: 'daily', hour: 0, minute: 0 };
    expect(isReminderDue(early, local(2026, 12, 27, 23, 59, 30))).toBe(true);
    expect(isReminderDue(late, local(2026, 12, 28, 0, 2, 0))).toBe(false);

    // weekly: Capacitor 2 = понедельник (2026-12-28 — понедельник)
    const weekly = { id: 10, kind: 'recurring', repeat: 'weekly', hour: 8, minute: 15, weekday: 2 };
    const monday = local(2026, 12, 28, 8, 15);
    expect(new Date(monday).getDay()).toBe(1);
    expect(isReminderDue(weekly, monday)).toBe(true);
    expect(isReminderDue(weekly, monday + 30_000)).toBe(true);
    expect(isReminderDue(weekly, monday - 30_000)).toBe(true);
    expect(isReminderDue(weekly, monday + 2 * 60_000)).toBe(false);
    expect(isReminderDue(weekly, local(2026, 12, 29, 8, 15))).toBe(false);
    expect(isReminderDue(weekly, local(2026, 12, 27, 8, 15))).toBe(false);
    // weekly через полночь (понедельник 00:00, воскресенье 23:59:30)
    const weeklyMidnight = { id: 11, kind: 'recurring', repeat: 'weekly', hour: 0, minute: 0, weekday: 2 };
    expect(isReminderDue(weeklyMidnight, local(2026, 12, 27, 23, 59, 30))).toBe(true);

    // невалидные recurring
    expect(isReminderDue({ ...daily, hour: 24 }, at)).toBe(false);
    expect(isReminderDue({ ...daily, minute: 60 }, at)).toBe(false);
    expect(isReminderDue({ ...daily, repeat: 'monthly' }, at)).toBe(false);
    expect(isReminderDue({ ...weekly, weekday: 0 }, monday)).toBe(false);
    expect(isReminderDue(daily, Number.NaN)).toBe(false);
  });

  it('9. shouldIgnoreDuplicateFire: lastFiredAt рядом с now → true', () => {
    const now = local(2026, 12, 27, 10, 0);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: now }, now)).toBe(true);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: now - 30_000 }, now)).toBe(true);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: now + 30_000 }, now)).toBe(true);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: now - 119_999 }, now)).toBe(true);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: now - 120_000 }, now)).toBe(false);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: now - 30_000 }, now, 10_000)).toBe(false);
    expect(shouldIgnoreDuplicateFire({}, now)).toBe(false);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: Number.NaN }, now)).toBe(false);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: '123' }, now)).toBe(false);
    expect(shouldIgnoreDuplicateFire(null, now)).toBe(false);
    expect(shouldIgnoreDuplicateFire({ lastFiredAt: now - 1_000 }, Number.NaN)).toBe(false);
  });
});

describe('desktop reminder-tasks: PowerShell runner и синхронизация', () => {
  it('10. runPowerShell: powershell.exe -EncodedCommand, windowsHide, сбор stdout/stderr', async () => {
    const spawnImpl = createClosingSpawn({ stdout: 'OK\r\n', stderr: 'warning' }) as unknown as SpawnImpl;
    const res = await runPowerShell('QUJD', { spawnImpl, isEncoded: true });

    expect(spawnImpl).toHaveBeenCalledTimes(1);
    const [exe, args, options] = (spawnImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(exe).toBe('powershell.exe');
    expect(args).toContain('-EncodedCommand');
    expect(args[args.indexOf('-EncodedCommand') + 1]).toBe('QUJD');
    expect(args).toContain('-NoProfile');
    expect(args).toContain('-NonInteractive');
    expect(options).toMatchObject({ windowsHide: true });
    expect(res).toEqual({ ok: true, stdout: 'OK\r\n', stderr: 'warning' });

    // без isEncoded — обычный -Command
    const spawnPlain = createClosingSpawn() as unknown as SpawnImpl;
    const plainRes = await runPowerShell("Write-Output 'OK'", { spawnImpl: spawnPlain });
    const plainArgs = (spawnPlain as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
    expect(plainArgs).toContain('-Command');
    expect(plainArgs).not.toContain('-EncodedCommand');
    expect(plainRes.ok).toBe(true);
  });

  it('11. runPowerShell: ошибка spawnImpl/событие error → ok false, никогда не бросает', async () => {
    const throwing = vi.fn(() => {
      throw new Error('spawn failed');
    }) as unknown as SpawnImpl;
    const thrown = await runPowerShell('QUJD', { spawnImpl: throwing, isEncoded: true, timeoutMs: 100 });
    expect(thrown.ok).toBe(false);
    expect(thrown.error).toContain('spawn failed');

    const emitError = createClosingSpawn({ emitError: new Error('ENOENT powershell') }) as unknown as SpawnImpl;
    const errored = await runPowerShell('QUJD', { spawnImpl: emitError, isEncoded: true, timeoutMs: 100 });
    expect(errored.ok).toBe(false);
    expect(errored.error).toContain('ENOENT powershell');

    const empty = await runPowerShell('', { spawnImpl: throwing, isEncoded: true });
    expect(empty.ok).toBe(false);
  });

  it('12. runPowerShell: ненулевой код и таймаут с kill()', async () => {
    const failing = createClosingSpawn({ code: 1, stderr: 'Access denied' }) as unknown as SpawnImpl;
    const failed = await runPowerShell('QUJD', { spawnImpl: failing, isEncoded: true, timeoutMs: 100 });
    expect(failed.ok).toBe(false);
    expect(failed.stderr).toContain('Access denied');
    expect(failed.error).toContain('Access denied');

    let hungChild: FakeChild | null = null;
    const hungSpawn = vi.fn(() => {
      hungChild = createFakeChild();
      return hungChild;
    }) as unknown as SpawnImpl;
    const timedOut = await runPowerShell('QUJD', { spawnImpl: hungSpawn, isEncoded: true, timeoutMs: 15 });
    expect(timedOut.ok).toBe(false);
    expect(timedOut.error).toMatch(/timeout/i);
    expect(hungChild!.kill).toHaveBeenCalledTimes(1);
  });

  it('13. syncReminderTasks: skip не спавнит; невалидный exePath; пустой список чистит; успех count', async () => {
    const skipSpawn = vi.fn() as unknown as SpawnImpl;
    const skipped = await syncReminderTasks({
      entries: [{ id: 1, kind: 'once', atMs: Date.now() + 60_000 }],
      exePath: EXE_PATH,
      skip: true,
      spawnImpl: skipSpawn,
    });
    expect(skipped).toEqual({ ok: true, skipped: true, count: 0 });
    expect(skipSpawn).not.toHaveBeenCalled();

    const badSpawn = vi.fn() as unknown as SpawnImpl;
    const invalid = await syncReminderTasks({ entries: [], exePath: '', spawnImpl: badSpawn });
    expect(invalid.ok).toBe(false);
    expect(invalid.count).toBe(0);
    expect(badSpawn).not.toHaveBeenCalled();

    // пустой список всё равно вызывает PowerShell (очистка папки)
    const cleanupSpawn = createClosingSpawn({ stdout: 'OK\r\n' }) as unknown as SpawnImpl;
    const cleaned = await syncReminderTasks({ entries: [], exePath: EXE_PATH, spawnImpl: cleanupSpawn });
    expect(cleaned).toEqual({ ok: true, count: 0 });
    expect(cleanupSpawn).toHaveBeenCalledTimes(1);
    const cleanupArgs = (cleanupSpawn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
    const cleanupScript = extractScriptFromEncodedArgs(cleanupArgs);
    expect(cleanupScript).toContain('Unregister-ScheduledTask');
    expect(extractPayload(cleanupScript)).toEqual([]);

    // валидные записи: прошлый once отфильтрован, count = числу specs
    const now = local(2026, 12, 27, 10, 0);
    const syncSpawn = createClosingSpawn({ stdout: 'OK\r\n' }) as unknown as SpawnImpl;
    const synced = await syncReminderTasks({
      entries: [
        { id: 5, kind: 'once', atMs: now + 60_000 },
        { id: 8, kind: 'once', atMs: now - 1_000 },
        { id: 7, kind: 'recurring', repeat: 'daily', hour: 9, minute: 30 },
      ],
      exePath: EXE_PATH,
      nowMs: now,
      spawnImpl: syncSpawn,
    });
    expect(synced).toEqual({ ok: true, count: 2 });
    const syncArgs = (syncSpawn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
    const syncScript = extractScriptFromEncodedArgs(syncArgs);
    expect(syncScript).not.toContain(EXE_PATH);
    expect(extractPayload(syncScript)).toEqual([
      { id: 5, name: 'Reminder-5', kind: 'once', exePath: EXE_PATH, args: '--fire-reminder 5', atMs: now + 60_000 },
      {
        id: 7,
        name: 'Reminder-7',
        kind: 'daily',
        exePath: EXE_PATH,
        args: '--fire-reminder 7',
        hour: 9,
        minute: 30,
      },
    ]);
  });

  it('14. syncReminderTasks: ошибка PowerShell → ok false/error; unregisterAllReminderTasks', async () => {
    const failing = createClosingSpawn({ code: 1, stderr: 'Task Scheduler unavailable' }) as unknown as SpawnImpl;
    const failed = await syncReminderTasks({
      entries: [{ id: 1, kind: 'once', atMs: Date.now() + 60_000 }],
      exePath: EXE_PATH,
      spawnImpl: failing,
    });
    expect(failed.ok).toBe(false);
    expect(failed.count).toBe(0);
    expect(failed.error).toContain('Task Scheduler unavailable');

    const unregSpawn = createClosingSpawn({ stdout: 'OK\r\n' }) as unknown as SpawnImpl;
    const unregistered = await unregisterAllReminderTasks({ spawnImpl: unregSpawn });
    expect(unregistered).toEqual({ ok: true });
    expect(unregSpawn).toHaveBeenCalledTimes(1);
    const unregArgs = (unregSpawn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
    const unregScript = extractScriptFromEncodedArgs(unregArgs);
    expect(unregScript).toContain('Get-ScheduledTask');
    expect(unregScript).toContain('Unregister-ScheduledTask');
    expect(extractPayload(unregScript)).toEqual([]);

    const unregFail = createClosingSpawn({ code: 1, stderr: 'denied' }) as unknown as SpawnImpl;
    const unregFailed = await unregisterAllReminderTasks({ spawnImpl: unregFail });
    expect(unregFailed.ok).toBe(false);
    expect(unregFailed.error).toContain('denied');
  });

  it('15. defaultShouldRunTaskScheduler: тестовый профиль только по opt-in', () => {
    expect(defaultShouldRunTaskScheduler({ isTestProfile: false })).toBe(true);
    expect(defaultShouldRunTaskScheduler({ isTestProfile: false, env: {} })).toBe(true);
    expect(defaultShouldRunTaskScheduler({ isTestProfile: true, env: {} })).toBe(false);
    expect(defaultShouldRunTaskScheduler({ isTestProfile: true, env: { HE_DESKTOP_REMINDER_TASKS: '0' } })).toBe(false);
    expect(defaultShouldRunTaskScheduler({ isTestProfile: true, env: { HE_DESKTOP_REMINDER_TASKS: '1' } })).toBe(true);
    expect(defaultShouldRunTaskScheduler({ isTestProfile: false, env: { HE_DESKTOP_REMINDER_TASKS: '0' } })).toBe(true);
    expect(defaultShouldRunTaskScheduler()).toBe(true);
  });
});
