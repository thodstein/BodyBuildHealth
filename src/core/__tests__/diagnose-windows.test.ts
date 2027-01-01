// @vitest-environment node
/**
 * diagnose-windows.test.ts — диагностика установленной Windows-версии
 * (scripts/diagnose-windows.mjs, roadmap п. 4.1): толерантное чтение файлов
 * userData, лимиты истории/журнала, инъекция execFileSyncImpl для
 * версии/протокола/Планировщика, предупреждения, форматирование, CLI и
 * гарантия «только чтение» (снимок файлов до/после).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface UserDataInfo {
  dir: string;
  exists: boolean;
  error: string | null;
}

interface InstalledInfo {
  exePath: string;
  exists: boolean;
  size: number | null;
  mtimeMs: number | null;
  mtime: string | null;
  version: string | null;
  versionSource: 'option' | 'powershell' | 'none';
  versionError: string | null;
  appAsarExists: boolean;
  error: string | null;
}

interface UpdateStateInfo {
  file: string;
  exists: boolean;
  parseError: string | null;
  phase: string;
  currentVersion: string;
  latestVersion: string;
  errorCode: string;
  signatureStatus: string;
  checksumVerified: boolean;
  installerName: string;
}

interface UpdateHistoryEvent {
  at: number;
  phase: string;
  fromVersion: string;
  latestVersion: string;
  errorCode: string;
}

interface UpdateHistoryInfo {
  file: string;
  exists: boolean;
  parseError: string | null;
  total: number;
  events: UpdateHistoryEvent[];
}

interface ReminderStatusInfo {
  file: string;
  exists: boolean;
  parseError: string | null;
  ok: boolean;
  expected: number;
  registered: number;
  missing: number;
  error: string;
  lastSyncAt: number;
}

interface ReminderLogEntry {
  at: number;
  ok: boolean;
  skipped: boolean;
  expected: number;
  registered: number;
  missing: number;
  error: string;
}

interface ReminderLogInfo {
  file: string;
  exists: boolean;
  parseError: string | null;
  total: number;
  events: ReminderLogEntry[];
}

interface UpdateEntry {
  name: string;
  kind: 'exe' | 'part';
  size: number;
  mtimeMs: number;
  mtime: string;
  ageDays: number;
}

interface UpdatesInfo {
  dir: string;
  exists: boolean;
  parseError: string | null;
  entries: UpdateEntry[];
  totalBytes: number;
  installerCount: number;
  partCount: number;
}

interface RollbackHoldInfo {
  file: string;
  exists: boolean;
  parseError: string | null;
  value: Record<string, string | number | boolean | null> | null;
}

interface SpeechTmpInfo {
  dir: string;
  exists: boolean;
  fileCount: number;
  totalBytes: number;
  files: Array<{ name: string; size: number }>;
  parseError: string | null;
}

interface DesktopSettingsInfo {
  file: string;
  exists: boolean;
  parseError: string | null;
  closeToTray: boolean | null;
  startAtLogin: boolean | null;
}

interface ProtocolInfo {
  scheme: string;
  registered: boolean;
  command: string;
  skipped: boolean;
  error: string | null;
}

interface ScheduledTasksInfo {
  folder: string;
  tasks: string[] | null;
  tasksError: string | null;
  skipped: boolean;
}

interface DiskInfo {
  path: string;
  freeBytes: number | null;
  totalBytes: number | null;
  error: string | null;
}

interface DiagnosticsEvent {
  at: number;
  level: string;
  event: string;
  message: string;
}

interface DiagnosticsInfo {
  dir: string;
  exists: boolean;
  error: string | null;
  fileCount: number;
  totalBytes: number;
  lastFile: string;
  lastFileSize: number;
  lastFileMtime: number | null;
  lastFileAgeDays: number | null;
  lines: number;
  parseErrors: number;
  events: DiagnosticsEvent[];
  truncated: boolean;
}

interface DiagnoseReport {
  app: string;
  platform: string;
  generatedAt: string;
  now: number;
  userData: UserDataInfo;
  installed: InstalledInfo;
  updateState: UpdateStateInfo;
  updateHistory: UpdateHistoryInfo;
  reminderStatus: ReminderStatusInfo;
  reminderLog: ReminderLogInfo;
  updates: UpdatesInfo;
  rollbackHold: RollbackHoldInfo;
  speechTmp: SpeechTmpInfo;
  desktopSettings: DesktopSettingsInfo;
  diagnostics: DiagnosticsInfo;
  protocol: ProtocolInfo;
  scheduledTasks: ScheduledTasksInfo;
  disk: DiskInfo;
  warnings: string[];
}

interface FakeStatfs {
  bsize?: number;
  blocks?: number;
  bfree?: number;
  bavail?: number;
}

interface CollectOptions {
  userDataDir?: string;
  updatesDir?: string;
  diagnosticsDir?: string;
  diagnosticsTail?: number;
  installedExePath?: string;
  installedVersion?: string;
  platform?: string;
  now?: number | Date;
  env?: Record<string, string | undefined>;
  execFileSyncImpl?: (file: string, args: string[], options?: Record<string, unknown>) => string | Buffer;
  statfsImpl?: (target: string) => FakeStatfs;
  checkTasks?: boolean;
  checkRegistry?: boolean;
}

interface ParsedCliArgs {
  json: boolean;
  userDataDir: string | null;
  installedExePath: string | null;
  checkTasks: boolean;
  checkRegistry: boolean;
  help: boolean;
}

interface RunCliIo {
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
}

interface RunCliResult {
  exitCode: number;
  report?: DiagnoseReport;
}

interface DiagnoseModule {
  collectWindowsDiagnostics: (options?: CollectOptions) => DiagnoseReport;
  formatWindowsDiagnostics: (report: DiagnoseReport, options?: { json?: boolean }) => string;
  readDiagnostics: (
    userDataDir: string,
    nowMs?: number | Date,
    options?: { dir?: string; tail?: number },
  ) => DiagnosticsInfo;
  formatBytes: (bytes: number) => string;
  parseCliArgs: (argv: string[]) => ParsedCliArgs;
  runCli: (argv: string[], io?: RunCliIo) => RunCliResult;
  isNewerVersion: (latest: string, current: string) => boolean;
  MAX_UPDATES_BYTES: number;
  LOW_DISK_BYTES: number;
  OLD_ROLLBACK_AGE_DAYS: number;
  DIAGNOSTICS_DIR_NAME: string;
  DIAGNOSTICS_TAIL_DEFAULT: number;
  DIAGNOSTICS_TAIL_MAX: number;
  MAX_DIAGNOSTICS_READ_BYTES: number;
  CLI_USAGE: string;
}

const SCRIPT_PATH = fileURLToPath(new URL('../../../scripts/diagnose-windows.mjs', import.meta.url));
const scriptSpecifier: string = pathToFileURL(SCRIPT_PATH).href;
const diagnose = (await import(/* @vite-ignore */ scriptSpecifier)) as DiagnoseModule;

const NOW = Date.UTC(2026, 11, 29, 12, 0, 0);
const DAY_MS = 86_400_000;
const REG_OUTPUT =
  '\r\nHKEY_CURRENT_USER\\Software\\Classes\\healthengine\\shell\\open\\command\r\n' +
  '    (Default)    REG_SZ    "C:\\Program Files\\Health Engine\\Health Engine.exe" "%1"\r\n\r\n';
const TASKS_OUTPUT = 'Reminder-2\r\nReminder-1\r\nReminder-1\r\n\r\n';
const VERSION_OUTPUT = '3.0.57.0\r\n';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'he-diagnose-win-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* уже удалён */
    }
  }
});

function writeFileEnsured(filePath: string, content: string | Buffer): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function writeJsonFile(filePath: string, value: unknown): void {
  writeFileEnsured(filePath, JSON.stringify(value));
}

function writeDiagnosticsFixtureFile(
  userDataDir: string,
  name: string,
  lines: string[],
): { filePath: string; content: string; bytes: number } {
  const filePath = path.join(userDataDir, 'diagnostics', name);
  const content = lines.length > 0 ? `${lines.join('\n')}\n` : '';
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return { filePath, content, bytes: Buffer.byteLength(content, 'utf8') };
}

function setMtime(filePath: string, mtimeMs: number): void {
  const date = new Date(mtimeMs);
  fs.utimesSync(filePath, date, date);
}

function getErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

interface FakeExecCall {
  file: string;
  args: string[];
  options?: Record<string, unknown>;
}

function makeFakeExec(overrides: { version?: string | Error; reg?: string | Error; tasks?: string | Error } = {}): {
  calls: FakeExecCall[];
  impl: (file: string, args: string[], options?: Record<string, unknown>) => string;
} {
  const calls: FakeExecCall[] = [];
  const impl = (file: string, args: string[], options?: Record<string, unknown>): string => {
    calls.push({ file, args, options });
    const lower = file.toLowerCase();
    if (lower.startsWith('reg')) {
      if (overrides.reg instanceof Error) throw overrides.reg;
      return overrides.reg ?? REG_OUTPUT;
    }
    if (lower.startsWith('powershell')) {
      const script = args.join(' ');
      if (script.includes('Get-ScheduledTask')) {
        if (overrides.tasks instanceof Error) throw overrides.tasks;
        return overrides.tasks ?? TASKS_OUTPUT;
      }
      if (script.includes('VersionInfo.ProductVersion')) {
        if (overrides.version instanceof Error) throw overrides.version;
        return overrides.version ?? VERSION_OUTPUT;
      }
    }
    throw new Error(`unexpected exec call: ${file} ${args.join(' ')}`);
  };
  return { calls, impl };
}

const GOOD_STATFS: FakeStatfs = { bsize: 4096, blocks: 2_000_000, bfree: 1_310_720, bavail: 1_310_720 };

interface Fixture {
  root: string;
  userDataDir: string;
  updatesDir: string;
  exePath: string;
  appAsarPath: string;
  installerPrev: string;
  installerNew: string;
  historyEvents: Array<Record<string, unknown>>;
  reminderLogEntries: Array<Record<string, unknown>>;
}

function createCleanFixture(root: string): Fixture {
  const userDataDir = path.join(root, 'Health Engine');
  const updatesDir = path.join(userDataDir, 'updates');
  const exePath = path.join(root, 'Programs', 'Health Engine', 'Health Engine.exe');
  const appAsarPath = path.join(path.dirname(exePath), 'resources', 'app.asar');

  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(updatesDir, { recursive: true });
  fs.mkdirSync(path.join(userDataDir, 'speech-tmp'), { recursive: true });
  writeFileEnsured(exePath, Buffer.alloc(4096, 7));
  setMtime(exePath, NOW - 3 * DAY_MS);
  writeFileEnsured(appAsarPath, 'asar-stub');

  writeJsonFile(path.join(userDataDir, 'update-state.json'), {
    version: 1,
    status: {
      phase: 'up-to-date',
      currentVersion: '3.0.57',
      latestVersion: '',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      error: 'secret error text',
      errorCode: '',
      releaseNotes: 'secret release notes',
      installerName: 'C:\\Users\\secret\\Downloads\\HealthEngine-Setup-3.0.57-windows-x64.exe',
      checksumVerified: true,
      signatureStatus: 'valid',
      canRestart: false,
      mandatory: true,
    },
    installerPath: 'C:\\secret\\installer.exe',
    sha256: 'a'.repeat(64),
  });

  const historyEvents = Array.from({ length: 12 }, (_, index) => ({
    at: NOW - (12 - index) * 3_600_000,
    phase: index === 11 ? 'up-to-date' : index % 2 === 0 ? 'checking' : 'downloading',
    fromVersion: '3.0.50',
    latestVersion: index === 11 ? '' : '3.0.57',
    errorCode: '',
    signatureStatus: 'valid',
    installerName: 'C:\\secret\\HealthEngine-Setup-3.0.57-windows-x64.exe',
    bytes: 123,
    message: `event ${index}`,
  }));
  writeJsonFile(path.join(userDataDir, 'update-history.json'), historyEvents);

  writeJsonFile(path.join(userDataDir, 'reminder-tasks-status.json'), {
    version: 1,
    lastSyncAt: NOW - 60_000,
    ok: true,
    skipped: false,
    expected: 3,
    registered: 3,
    missing: 0,
    error: '',
  });

  const reminderLogEntries = Array.from({ length: 7 }, (_, index) => ({
    at: NOW - (7 - index) * 60_000,
    ok: index % 2 === 0,
    skipped: false,
    expected: 2,
    registered: index % 2 === 0 ? 2 : 1,
    missing: index % 2 === 0 ? 0 : 1,
    error: index % 2 === 0 ? '' : `err ${index}`,
  }));
  writeJsonFile(path.join(userDataDir, 'reminder-tasks-log.json'), reminderLogEntries);

  const installerPrev = path.join(updatesDir, 'HealthEngine-Setup-3.0.56-windows-x64.exe');
  const installerNew = path.join(updatesDir, 'HealthEngine-Setup-3.0.57-windows-x64.exe');
  writeFileEnsured(installerPrev, Buffer.alloc(2048, 1));
  setMtime(installerPrev, NOW - 10 * DAY_MS);
  writeFileEnsured(installerNew, Buffer.alloc(4096, 2));
  setMtime(installerNew, NOW - 5 * DAY_MS);
  writeFileEnsured(path.join(updatesDir, 'notes.txt'), 'not an installer');
  setMtime(path.join(updatesDir, 'notes.txt'), NOW - DAY_MS);

  writeJsonFile(path.join(userDataDir, 'update-rollback-hold.json'), {
    reason: 'manual-check',
    fromVersion: '3.0.56',
    active: true,
    nested: { ignored: true },
    ignoredArray: [1, 2],
  });
  writeJsonFile(path.join(userDataDir, 'desktop-settings.json'), {
    version: 1,
    closeToTray: false,
    startAtLogin: true,
  });

  return {
    root,
    userDataDir,
    updatesDir,
    exePath,
    appAsarPath,
    installerPrev,
    installerNew,
    historyEvents,
    reminderLogEntries,
  };
}

function collectClean(fx: Fixture, fake = makeFakeExec(), extra: Partial<CollectOptions> = {}): DiagnoseReport {
  return diagnose.collectWindowsDiagnostics({
    userDataDir: fx.userDataDir,
    installedExePath: fx.exePath,
    platform: 'win32',
    now: NOW,
    env: { APPDATA: fx.root, LOCALAPPDATA: fx.root },
    execFileSyncImpl: fake.impl,
    statfsImpl: () => GOOD_STATFS,
    ...extra,
  });
}

function hasWarning(warnings: string[], pattern: RegExp): boolean {
  return warnings.some((warning) => pattern.test(warning));
}

interface FileSnapshot {
  size: number;
  mtimeMs: number;
  content: string;
}

function snapshotDir(root: string): Record<string, FileSnapshot> {
  const out: Record<string, FileSnapshot> = {};
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        out[`${rel}/`] = { size: 0, mtimeMs: Math.trunc(fs.statSync(full).mtimeMs), content: '' };
        walk(full);
      } else {
        const stat = fs.statSync(full);
        out[rel] = {
          size: stat.size,
          mtimeMs: Math.trunc(stat.mtimeMs),
          content: fs.readFileSync(full).toString('base64'),
        };
      }
    }
  };
  walk(root);
  return out;
}

describe('diagnose-windows: отсутствующие данные', () => {
  it('1. не бросает при отсутствии userData и exe, возвращает дефолты и предупреждения', () => {
    const root = makeTempDir();
    const missingUserData = path.join(root, 'no-such-user-data');
    const missingExe = path.join(root, 'no-such-dir', 'Health Engine.exe');

    const report = diagnose.collectWindowsDiagnostics({
      userDataDir: missingUserData,
      installedExePath: missingExe,
      platform: 'win32',
      now: NOW,
      env: { APPDATA: root, LOCALAPPDATA: root },
      checkTasks: false,
      checkRegistry: false,
      statfsImpl: () => ({ bsize: 4096, blocks: 400_000, bfree: 300_000, bavail: 300_000 }),
    });

    expect(report.app).toBe('Health Engine');
    expect(report.platform).toBe('win32');
    expect(report.generatedAt).toBe(new Date(NOW).toISOString());
    expect(report.now).toBe(NOW);
    expect(report.userData).toMatchObject({ dir: missingUserData, exists: false });
    expect(report.installed).toMatchObject({
      exePath: missingExe,
      exists: false,
      size: null,
      mtime: null,
      mtimeMs: null,
      version: null,
      versionSource: 'none',
      appAsarExists: false,
    });
    expect(report.updateState).toMatchObject({
      exists: false,
      parseError: null,
      phase: '',
      currentVersion: '',
      latestVersion: '',
      errorCode: '',
      signatureStatus: '',
      checksumVerified: false,
      installerName: '',
    });
    expect(report.updateHistory).toMatchObject({ exists: false, parseError: null, total: 0, events: [] });
    expect(report.reminderStatus).toMatchObject({
      exists: false,
      parseError: null,
      ok: false,
      expected: 0,
      registered: 0,
      missing: 0,
      error: '',
      lastSyncAt: 0,
    });
    expect(report.reminderLog).toMatchObject({ exists: false, parseError: null, total: 0, events: [] });
    expect(report.updates).toMatchObject({
      dir: path.join(missingUserData, 'updates'),
      exists: false,
      parseError: null,
      entries: [],
      totalBytes: 0,
      installerCount: 0,
      partCount: 0,
    });
    expect(report.rollbackHold).toMatchObject({ exists: false, parseError: null, value: null });
    expect(report.speechTmp).toMatchObject({ exists: false, parseError: null, fileCount: 0, totalBytes: 0 });
    expect(report.desktopSettings).toMatchObject({
      exists: false,
      parseError: null,
      closeToTray: null,
      startAtLogin: null,
    });
    expect(report.protocol).toMatchObject({ scheme: 'healthengine', registered: false, command: '', skipped: true });
    expect(report.scheduledTasks).toMatchObject({
      folder: '\\HealthEngine\\',
      tasks: null,
      tasksError: null,
      skipped: true,
    });
    expect(report.disk.freeBytes).toBe(4096 * 300_000);
    expect(hasWarning(report.warnings, /Каталог данных приложения не найден/)).toBe(true);
    expect(hasWarning(report.warnings, /Приложение не найдено/)).toBe(true);
  });

  it('2. дефолтные пути берутся из APPDATA и LOCALAPPDATA', () => {
    const root = makeTempDir();
    const appData = path.join(root, 'Roaming');
    const localAppData = path.join(root, 'Local');
    const userDataDir = path.join(appData, 'Health Engine');
    const exePath = path.join(localAppData, 'Programs', 'Health Engine', 'Health Engine.exe');
    fs.mkdirSync(userDataDir, { recursive: true });
    writeFileEnsured(exePath, 'exe-stub');

    const report = diagnose.collectWindowsDiagnostics({
      platform: 'win32',
      now: NOW,
      env: { APPDATA: appData, LOCALAPPDATA: localAppData },
      installedVersion: '3.0.57',
      checkTasks: false,
      checkRegistry: false,
      statfsImpl: () => GOOD_STATFS,
    });

    expect(report.userData.dir).toBe(userDataDir);
    expect(report.userData.exists).toBe(true);
    expect(report.installed.exePath).toBe(exePath);
    expect(report.installed.exists).toBe(true);
    expect(report.updates.dir).toBe(path.join(userDataDir, 'updates'));
  });
});

describe('diagnose-windows: полный валидный набор файлов', () => {
  it('3. читает state/history/status/log/updates/hold/speech-tmp/settings и санитизирует поля', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const fake = makeFakeExec();
    const report = collectClean(fx, fake);

    // userData и установленное приложение
    expect(report.userData).toMatchObject({ dir: fx.userDataDir, exists: true, error: null });
    expect(report.installed.exists).toBe(true);
    expect(report.installed.exePath).toBe(fx.exePath);
    expect(report.installed.size).toBe(4096);
    expect(report.installed.mtime).toBe(new Date(NOW - 3 * DAY_MS).toISOString());
    expect(report.installed.mtimeMs).toBe(Math.trunc(fs.statSync(fx.exePath).mtimeMs));
    expect(report.installed.version).toBe('3.0.57.0');
    expect(report.installed.versionSource).toBe('powershell');
    expect(report.installed.versionError).toBeNull();
    expect(report.installed.appAsarExists).toBe(true);

    // update-state: только разрешённый subset, без installerPath/sha256/error/notes
    expect(report.updateState.exists).toBe(true);
    expect(report.updateState.parseError).toBeNull();
    expect(report.updateState.phase).toBe('up-to-date');
    expect(report.updateState.currentVersion).toBe('3.0.57');
    expect(report.updateState.latestVersion).toBe('');
    expect(report.updateState.errorCode).toBe('');
    expect(report.updateState.signatureStatus).toBe('valid');
    expect(report.updateState.checksumVerified).toBe(true);
    expect(report.updateState.installerName).toBe('HealthEngine-Setup-3.0.57-windows-x64.exe');
    expect(Object.keys(report.updateState)).not.toContain('installerPath');
    expect(Object.keys(report.updateState)).not.toContain('sha256');
    expect(Object.keys(report.updateState)).not.toContain('releaseNotes');
    expect(JSON.stringify(report)).not.toContain('secret');

    // update-history: последние 10 из 12, только {at, phase, fromVersion, latestVersion, errorCode}
    expect(report.updateHistory.exists).toBe(true);
    expect(report.updateHistory.parseError).toBeNull();
    expect(report.updateHistory.total).toBe(12);
    expect(report.updateHistory.events).toHaveLength(10);
    expect(report.updateHistory.events[0]).toEqual({
      at: fx.historyEvents[2].at,
      phase: 'checking',
      fromVersion: '3.0.50',
      latestVersion: '3.0.57',
      errorCode: '',
    });
    expect(report.updateHistory.events[9]).toEqual({
      at: NOW - 3_600_000,
      phase: 'up-to-date',
      fromVersion: '3.0.50',
      latestVersion: '',
      errorCode: '',
    });
    for (const event of report.updateHistory.events) {
      expect(Object.keys(event)).toEqual(['at', 'phase', 'fromVersion', 'latestVersion', 'errorCode']);
    }

    // reminder status + журнал: последние 5 из 7
    expect(report.reminderStatus).toMatchObject({
      exists: true,
      parseError: null,
      ok: true,
      expected: 3,
      registered: 3,
      missing: 0,
      error: '',
      lastSyncAt: NOW - 60_000,
    });
    expect(report.reminderLog.exists).toBe(true);
    expect(report.reminderLog.parseError).toBeNull();
    expect(report.reminderLog.total).toBe(7);
    expect(report.reminderLog.events).toHaveLength(5);
    expect(report.reminderLog.events[0]).toEqual({
      at: NOW - 5 * 60_000,
      ok: true,
      skipped: false,
      expected: 2,
      registered: 2,
      missing: 0,
      error: '',
    });
    expect(report.reminderLog.events[4]).toEqual({
      at: NOW - 60_000,
      ok: true,
      skipped: false,
      expected: 2,
      registered: 2,
      missing: 0,
      error: '',
    });
    expect(report.reminderLog.events[1]).toMatchObject({ ok: false, registered: 1, missing: 1, error: 'err 3' });

    // updates/: только .exe/.part, заметки игнорируются, сортировка по имени
    expect(report.updates.exists).toBe(true);
    expect(report.updates.parseError).toBeNull();
    expect(report.updates.entries).toHaveLength(2);
    expect(report.updates.entries.map((entry) => entry.name)).toEqual([
      'HealthEngine-Setup-3.0.56-windows-x64.exe',
      'HealthEngine-Setup-3.0.57-windows-x64.exe',
    ]);
    expect(report.updates.installerCount).toBe(2);
    expect(report.updates.partCount).toBe(0);
    expect(report.updates.totalBytes).toBe(2048 + 4096);
    expect(report.updates.entries[0]).toMatchObject({ kind: 'exe', size: 2048 });
    expect(report.updates.entries[0].ageDays).toBeGreaterThan(9.9);
    expect(report.updates.entries[0].ageDays).toBeLessThan(10.1);
    expect(report.updates.entries[1].ageDays).toBeGreaterThan(4.9);
    expect(report.updates.entries[1].ageDays).toBeLessThan(5.1);
    expect(report.updates.entries[1].mtime).toBe(new Date(NOW - 5 * DAY_MS).toISOString());

    // rollback-hold (только примитивные поля), speech-tmp, desktop-settings
    expect(report.rollbackHold.exists).toBe(true);
    expect(report.rollbackHold.parseError).toBeNull();
    expect(report.rollbackHold.value).toEqual({ reason: 'manual-check', fromVersion: '3.0.56', active: true });
    expect(report.speechTmp).toMatchObject({ exists: true, fileCount: 0, totalBytes: 0, files: [], parseError: null });
    expect(report.desktopSettings).toMatchObject({
      exists: true,
      parseError: null,
      closeToTray: false,
      startAtLogin: true,
    });

    // протокол и Планировщик из инъекции execFileSyncImpl
    expect(report.protocol).toMatchObject({
      scheme: 'healthengine',
      registered: true,
      command: '"C:\\Program Files\\Health Engine\\Health Engine.exe" "%1"',
      skipped: false,
      error: null,
    });
    expect(report.scheduledTasks).toMatchObject({
      folder: '\\HealthEngine\\',
      tasks: ['Reminder-1', 'Reminder-2'],
      tasksError: null,
      skipped: false,
    });

    // три вызова: версия (timeout 8000), протокол (5000), задания (10000)
    expect(fake.calls).toHaveLength(3);
    const versionCall = fake.calls.find(
      (call) => call.file === 'powershell.exe' && call.args.join(' ').includes('VersionInfo.ProductVersion'),
    );
    expect(versionCall?.options?.timeout).toBe(8000);
    expect(versionCall?.options?.windowsHide).toBe(true);
    expect((versionCall?.options?.env as Record<string, string>).HE_DIAG_EXE).toBe(fx.exePath);
    expect(versionCall?.args).toContain('-NoProfile');

    const regCall = fake.calls.find((call) => call.file === 'reg.exe');
    expect(regCall?.args).toEqual(['query', 'HKCU\\Software\\Classes\\healthengine\\shell\\open\\command', '/ve']);
    expect(regCall?.options?.timeout).toBe(5000);

    const tasksCall = fake.calls.find(
      (call) => call.file === 'powershell.exe' && call.args.join(' ').includes('Get-ScheduledTask'),
    );
    expect(tasksCall?.options?.timeout).toBe(10000);

    // диск и отсутствие предупреждений на чистом наборе
    expect(report.disk.freeBytes).toBe(4096 * 1_310_720);
    expect(report.disk.totalBytes).toBe(4096 * 2_000_000);
    expect(report.warnings).toEqual([]);
  });
});

describe('diagnose-windows: предупреждения', () => {
  it('4. формирует все предупреждения по проблемным данным', () => {
    const root = makeTempDir();
    const userDataDir = path.join(root, 'Health Engine');
    const updatesDir = path.join(userDataDir, 'updates');
    const speechTmpDir = path.join(userDataDir, 'speech-tmp');
    const exePath = path.join(root, 'Health Engine.exe');
    fs.mkdirSync(updatesDir, { recursive: true });
    fs.mkdirSync(speechTmpDir, { recursive: true });
    writeFileEnsured(exePath, 'exe-stub');

    writeJsonFile(path.join(userDataDir, 'update-state.json'), {
      version: 1,
      status: {
        phase: 'error',
        currentVersion: '3.0.50',
        latestVersion: '3.0.60',
        errorCode: 'network',
        signatureStatus: 'unsigned',
        checksumVerified: false,
        installerName: '',
      },
    });
    writeJsonFile(path.join(userDataDir, 'reminder-tasks-status.json'), {
      version: 1,
      lastSyncAt: NOW - 1000,
      ok: false,
      expected: 3,
      registered: 1,
      missing: 2,
      error: 'Task Scheduler failed',
    });

    const oldInstaller = path.join(updatesDir, 'HealthEngine-Setup-3.0.49-windows-x64.exe');
    writeFileEnsured(oldInstaller, Buffer.alloc(100, 1));
    setMtime(oldInstaller, NOW - 45 * DAY_MS);
    const partFile = path.join(updatesDir, 'HealthEngine-Setup-3.0.60-windows-x64.exe.part');
    writeFileEnsured(partFile, Buffer.alloc(200, 2));
    setMtime(partFile, NOW - DAY_MS);
    // Разреженный файл: логический размер > 1,5 ГиБ без записи гигабайт на диск.
    const bigInstaller = path.join(updatesDir, 'HealthEngine-Setup-3.0.60-windows-x64.exe');
    const fd = fs.openSync(bigInstaller, 'w');
    try {
      fs.ftruncateSync(fd, diagnose.MAX_UPDATES_BYTES);
    } finally {
      fs.closeSync(fd);
    }
    setMtime(bigInstaller, NOW - 2 * DAY_MS);

    writeFileEnsured(path.join(speechTmpDir, 'dictation-1.wav'), Buffer.alloc(256, 3));
    writeFileEnsured(path.join(speechTmpDir, 'dictation-2.wav'), Buffer.alloc(128, 4));

    const report = diagnose.collectWindowsDiagnostics({
      userDataDir,
      installedExePath: exePath,
      installedVersion: '3.0.50',
      platform: 'win32',
      now: NOW,
      checkTasks: false,
      checkRegistry: false,
      execFileSyncImpl: () => {
        throw new Error('exec must not be called');
      },
      // 4096 * 100_000 = 409 600 000 Б < 2 ГиБ
      statfsImpl: () => ({ bsize: 4096, blocks: 1_000_000, bfree: 100_000, bavail: 100_000 }),
    });

    expect(report.updates.entries).toHaveLength(3);
    expect(report.updates.partCount).toBe(1);
    expect(report.updates.installerCount).toBe(2);
    expect(report.updates.totalBytes).toBe(100 + 200 + diagnose.MAX_UPDATES_BYTES);
    expect(report.speechTmp.fileCount).toBe(2);
    expect(report.speechTmp.totalBytes).toBe(384);
    expect(report.disk.freeBytes).toBe(4096 * 100_000);

    const warnings = report.warnings;
    expect(hasWarning(warnings, /Последнее обновление завершилось ошибкой \(код: network\)/)).toBe(true);
    expect(hasWarning(warnings, /без цифровой подписи Authenticode \(unsigned\)/)).toBe(true);
    expect(hasWarning(warnings, /Доступно обновление: установлена 3\.0\.50, доступна 3\.0\.60/)).toBe(true);
    expect(hasWarning(warnings, /напоминаний не удалась: зарегистрировано 1 из 3, ошибка: Task Scheduler failed/)).toBe(
      true,
    );
    expect(
      hasWarning(
        warnings,
        /незавершённые загрузки \(\.part\): 1 \(200 Б\).*HealthEngine-Setup-3\.0\.60-windows-x64\.exe\.part/,
      ),
    ).toBe(true);
    expect(hasWarning(warnings, /speech-tmp осталось файлов: 2 \(384 Б\)/)).toBe(true);
    expect(hasWarning(warnings, /старше 30 дней: HealthEngine-Setup-3\.0\.49-windows-x64\.exe \(45 дн\.\)/)).toBe(true);
    expect(hasWarning(warnings, /Папка updates занимает .* — больше 1,5 ГиБ/)).toBe(true);
    expect(hasWarning(warnings, /Мало свободного места на диске: .* \(меньше 2 ГиБ\)/)).toBe(true);
    expect(warnings.length).toBeGreaterThanOrEqual(9);
  });

  it('5. pending-обновление не считается по равным версиям (3.0.57 == 3.0.57.0)', () => {
    const root = makeTempDir();
    const userDataDir = path.join(root, 'Health Engine');
    fs.mkdirSync(userDataDir, { recursive: true });
    writeJsonFile(path.join(userDataDir, 'update-state.json'), {
      version: 1,
      status: {
        phase: 'available',
        currentVersion: '3.0.57.0',
        latestVersion: '3.0.57',
        errorCode: '',
        signatureStatus: 'valid',
        checksumVerified: false,
        installerName: '',
      },
    });
    const baseOptions: CollectOptions = {
      userDataDir,
      installedExePath: path.join(root, 'missing.exe'),
      installedVersion: '3.0.57.0',
      platform: 'win32',
      now: NOW,
      checkTasks: false,
      checkRegistry: false,
      statfsImpl: () => GOOD_STATFS,
    };
    const equalReport = diagnose.collectWindowsDiagnostics(baseOptions);
    expect(hasWarning(equalReport.warnings, /Доступно обновление/)).toBe(false);

    writeJsonFile(path.join(userDataDir, 'update-state.json'), {
      version: 1,
      status: {
        phase: 'available',
        currentVersion: '3.0.57.0',
        latestVersion: '3.0.58',
        errorCode: '',
        signatureStatus: 'valid',
        checksumVerified: false,
        installerName: '',
      },
    });
    const newerReport = diagnose.collectWindowsDiagnostics(baseOptions);
    expect(hasWarning(newerReport.warnings, /Доступно обновление: установлена 3\.0\.57\.0, доступна 3\.0\.58/)).toBe(
      true,
    );

    expect(diagnose.isNewerVersion('3.0.58', '3.0.57.0')).toBe(true);
    expect(diagnose.isNewerVersion('3.0.57', '3.0.57.0')).toBe(false);
    expect(diagnose.isNewerVersion('v3.0.60', '3.0.57')).toBe(true);
    expect(diagnose.isNewerVersion('3.0.10', '3.0.9')).toBe(true);
    expect(diagnose.isNewerVersion('3.0.57', '3.0.57')).toBe(false);
    expect(diagnose.isNewerVersion('bad', '3.0.57')).toBe(false);
    expect(diagnose.isNewerVersion('3.0.58', '')).toBe(false);
  });
});

describe('diagnose-windows: битые данные и толерантность', () => {
  it('6. битый JSON/неверные формы: не бросает, заполняет parseError и предупреждения', () => {
    const root = makeTempDir();
    const userDataDir = path.join(root, 'Health Engine');
    const exePath = path.join(root, 'Health Engine.exe');
    fs.mkdirSync(userDataDir, { recursive: true });
    writeFileEnsured(exePath, 'exe-stub');
    writeFileEnsured(path.join(userDataDir, 'update-state.json'), '{not json');
    writeFileEnsured(path.join(userDataDir, 'update-history.json'), '42');
    writeFileEnsured(path.join(userDataDir, 'reminder-tasks-status.json'), '[]');
    writeFileEnsured(path.join(userDataDir, 'reminder-tasks-log.json'), '{"a":1}');
    writeFileEnsured(path.join(userDataDir, 'desktop-settings.json'), 'null');
    writeFileEnsured(path.join(userDataDir, 'update-rollback-hold.json'), '[1,2]');
    writeFileEnsured(path.join(userDataDir, 'updates'), 'not a dir');
    writeFileEnsured(path.join(userDataDir, 'speech-tmp'), 'not a dir');

    const report = diagnose.collectWindowsDiagnostics({
      userDataDir,
      installedExePath: exePath,
      installedVersion: '3.0.57',
      platform: 'win32',
      now: NOW,
      checkTasks: false,
      checkRegistry: false,
      execFileSyncImpl: () => {
        throw new Error('exec must not be called');
      },
      statfsImpl: () => GOOD_STATFS,
    });

    expect(report.updateState.exists).toBe(true);
    expect(report.updateState.parseError).toMatch(/некорректный JSON/);
    expect(report.updateState.phase).toBe('');
    expect(report.updateHistory.exists).toBe(true);
    expect(report.updateHistory.parseError).toBe('ожидался JSON-массив событий');
    expect(report.updateHistory.events).toEqual([]);
    expect(report.reminderStatus.parseError).toBe('ожидался JSON-объект');
    expect(report.reminderStatus.ok).toBe(false);
    expect(report.reminderLog.parseError).toBe('ожидался JSON-массив записей');
    expect(report.reminderLog.events).toEqual([]);
    expect(report.desktopSettings.exists).toBe(true);
    expect(report.desktopSettings.parseError).toBe('ожидался JSON-объект');
    expect(report.desktopSettings.closeToTray).toBeNull();
    expect(report.rollbackHold.parseError).toBe('ожидался JSON-объект');
    expect(report.rollbackHold.value).toBeNull();
    expect(report.updates.exists).toBe(true);
    expect(report.updates.parseError).toBe('не каталог');
    expect(report.updates.entries).toEqual([]);
    expect(report.speechTmp.exists).toBe(true);
    expect(report.speechTmp.parseError).toBe('не каталог');
    expect(report.speechTmp.fileCount).toBe(0);

    for (const file of [
      'update-state.json',
      'update-history.json',
      'reminder-tasks-status.json',
      'reminder-tasks-log.json',
      'desktop-settings.json',
      'update-rollback-hold.json',
    ]) {
      expect(hasWarning(report.warnings, new RegExp(`Файл ${file.replace(/\./g, '\\.')} повреждён`))).toBe(true);
    }

    // userData — это файл, а не каталог: тоже не бросает
    const fileAsUserData = path.join(root, 'not-a-dir.txt');
    writeFileEnsured(fileAsUserData, 'x');
    const fileReport = diagnose.collectWindowsDiagnostics({
      userDataDir: fileAsUserData,
      installedExePath: exePath,
      installedVersion: '3.0.57',
      platform: 'win32',
      now: NOW,
      checkTasks: false,
      checkRegistry: false,
      statfsImpl: () => GOOD_STATFS,
    });
    expect(fileReport.userData.exists).toBe(false);
    expect(fileReport.userData.error).toBe('путь не является каталогом');
    expect(fileReport.updateState.exists).toBe(false);
    expect(hasWarning(fileReport.warnings, /Каталог данных приложения не найден/)).toBe(true);
  });

  it('7. мусорные типы в валидном JSON санитизируются, а не ломают отчёт', () => {
    const root = makeTempDir();
    const userDataDir = path.join(root, 'Health Engine');
    fs.mkdirSync(userDataDir, { recursive: true });
    writeJsonFile(path.join(userDataDir, 'update-state.json'), {
      status: {
        phase: 123,
        currentVersion: ['x'],
        latestVersion: null,
        errorCode: {},
        signatureStatus: 'WEIRD',
        checksumVerified: 'yes',
        installerName: '..\\..\\evil.exe',
      },
    });
    writeJsonFile(path.join(userDataDir, 'update-history.json'), [
      null,
      'x',
      { phase: '' },
      {
        at: -5,
        phase: 'error',
        fromVersion: 42,
        latestVersion: 'v3.0.58',
        errorCode: ' Bad Code! ',
        signatureStatus: 'valid',
      },
    ]);
    writeJsonFile(path.join(userDataDir, 'reminder-tasks-status.json'), {
      ok: 1,
      expected: -5,
      registered: '2',
      missing: ['Reminder-1', 'Reminder-2'],
      error: '  boom\n\t ',
      lastSyncAt: 'x',
    });
    writeJsonFile(path.join(userDataDir, 'reminder-tasks-log.json'), { not: 'array' });
    writeJsonFile(path.join(userDataDir, 'desktop-settings.json'), { closeToTray: 1, startAtLogin: 0 });

    const report = diagnose.collectWindowsDiagnostics({
      userDataDir,
      installedExePath: path.join(root, 'missing.exe'),
      installedVersion: '3.0.57',
      platform: 'win32',
      now: NOW,
      checkTasks: false,
      checkRegistry: false,
      statfsImpl: () => GOOD_STATFS,
    });

    expect(report.updateState).toMatchObject({
      exists: true,
      parseError: null,
      phase: '',
      currentVersion: '',
      latestVersion: '',
      errorCode: '',
      signatureStatus: '',
      checksumVerified: false,
      installerName: 'evil.exe',
    });
    expect(report.updateHistory.events).toEqual([
      { at: 0, phase: 'error', fromVersion: '', latestVersion: 'v3.0.58', errorCode: 'BadCode!' },
    ]);
    expect(report.updateHistory.parseError).toBeNull();
    expect(report.reminderStatus).toMatchObject({
      ok: false,
      expected: 0,
      registered: 0,
      missing: 2,
      error: 'boom',
      lastSyncAt: 0,
    });
    expect(report.reminderLog.parseError).toBe('ожидался JSON-массив записей');
    expect(report.desktopSettings).toMatchObject({ closeToTray: true, startAtLogin: false, parseError: null });
    // ok=false при существующем файле статуса даёт предупреждение
    expect(hasWarning(report.warnings, /напоминаний не удалась: зарегистрировано 0 из 0, ошибка: boom/)).toBe(true);
  });
});

describe('diagnose-windows: инъекции execFileSyncImpl и пропуск проверок', () => {
  it('8. installedVersion исключает опрос PowerShell; --no-tasks/--no-registry не вызывают exec', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    let called = 0;
    const report = diagnose.collectWindowsDiagnostics({
      userDataDir: fx.userDataDir,
      installedExePath: fx.exePath,
      installedVersion: '3.0.57',
      platform: 'win32',
      now: NOW,
      checkTasks: false,
      checkRegistry: false,
      execFileSyncImpl: () => {
        called += 1;
        throw new Error('exec must not be called');
      },
      statfsImpl: () => GOOD_STATFS,
    });

    expect(called).toBe(0);
    expect(report.installed.version).toBe('3.0.57');
    expect(report.installed.versionSource).toBe('option');
    expect(report.installed.versionError).toBeNull();
    expect(report.protocol).toMatchObject({ registered: false, skipped: true, error: null });
    expect(report.scheduledTasks).toMatchObject({ tasks: null, tasksError: null, skipped: true });
    expect(report.warnings).toEqual([]);
  });

  it('9. ошибки execFileSyncImpl терпимы: versionError, protocol.error, tasks=null + tasksError', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const boom = new Error('boom');
    const fake = makeFakeExec({ version: boom, reg: boom, tasks: boom });
    const report = diagnose.collectWindowsDiagnostics({
      userDataDir: fx.userDataDir,
      installedExePath: fx.exePath,
      platform: 'win32',
      now: NOW,
      execFileSyncImpl: fake.impl,
      statfsImpl: () => GOOD_STATFS,
    });

    expect(report.installed.exists).toBe(true);
    expect(report.installed.version).toBeNull();
    expect(report.installed.versionSource).toBe('none');
    expect(report.installed.versionError).toContain('boom');
    expect(report.protocol).toMatchObject({ registered: false, command: '', skipped: false });
    expect(report.protocol.error).toContain('boom');
    expect(report.scheduledTasks.tasks).toBeNull();
    expect(report.scheduledTasks.tasksError).toContain('boom');
    expect(report.scheduledTasks.skipped).toBe(false);
    expect(report.warnings).toEqual([]);
  });

  it('10. не-Windows платформа не вызывает PowerShell/reg', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    let called = 0;
    const report = diagnose.collectWindowsDiagnostics({
      userDataDir: fx.userDataDir,
      installedExePath: fx.exePath,
      platform: 'linux',
      now: NOW,
      execFileSyncImpl: () => {
        called += 1;
        throw new Error('exec must not be called');
      },
      statfsImpl: () => GOOD_STATFS,
    });
    expect(called).toBe(0);
    expect(report.installed.version).toBeNull();
    expect(report.protocol.skipped).toBe(true);
    expect(report.scheduledTasks.skipped).toBe(true);
  });
});

describe('diagnose-windows: форматирование и CLI', () => {
  it('11. formatWindowsDiagnostics: текст содержит все секции, JSON парсится обратно', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const report = collectClean(fx);

    const text = diagnose.formatWindowsDiagnostics(report);
    expect(text.endsWith('\n')).toBe(true);
    for (const section of [
      'Приложение',
      'Обновления',
      'Напоминания',
      'Протокол',
      'Планировщик',
      'Хранилище',
      'Предупреждения',
    ]) {
      expect(text).toContain(`== ${section} ==`);
    }
    expect(text).toContain('3.0.57.0 (PowerShell)');
    expect(text).toContain('Reminder-1, Reminder-2');
    expect(text).toContain('"C:\\Program Files\\Health Engine\\Health Engine.exe" "%1"');
    expect(text).toContain('HealthEngine-Setup-3.0.57-windows-x64.exe');
    expect(text).toContain('closeToTray=нет, startAtLogin=да');
    expect(text).toContain('update-rollback-hold.json: reason=manual-check, fromVersion=3.0.56, active=true');
    expect(text).toContain('== Предупреждения ==\nНет');

    const textExplicit = diagnose.formatWindowsDiagnostics(report, { json: false });
    expect(textExplicit).toBe(text);

    const withWarning = { ...report, warnings: ['Тестовое предупреждение'] };
    expect(diagnose.formatWindowsDiagnostics(withWarning)).toContain('- Тестовое предупреждение');

    const jsonText = diagnose.formatWindowsDiagnostics(report, { json: true });
    expect(JSON.parse(jsonText)).toEqual(report);
  });

  it('12. parseCliArgs: флаги, значения через пробел и =, ошибки BAD_ARGS', () => {
    expect(
      diagnose.parseCliArgs([
        '--json',
        '--user-data',
        'C:\\Data\\Health Engine',
        '--exe',
        'C:\\App\\Health Engine.exe',
        '--no-tasks',
        '--no-registry',
      ]),
    ).toEqual({
      json: true,
      userDataDir: 'C:\\Data\\Health Engine',
      installedExePath: 'C:\\App\\Health Engine.exe',
      checkTasks: false,
      checkRegistry: false,
      help: false,
    });
    expect(diagnose.parseCliArgs(['--user-data=C:\\x', '--exe=C:\\y.exe'])).toEqual({
      json: false,
      userDataDir: 'C:\\x',
      installedExePath: 'C:\\y.exe',
      checkTasks: true,
      checkRegistry: true,
      help: false,
    });
    expect(diagnose.parseCliArgs(['-h']).help).toBe(true);
    expect(diagnose.parseCliArgs(['--help']).help).toBe(true);

    for (const bad of [['--user-data'], ['--exe'], ['--user-data='], ['--exe='], ['--unknown'], ['positional']]) {
      expect(() => diagnose.parseCliArgs(bad)).toThrow();
    }
    try {
      diagnose.parseCliArgs(['--bogus']);
      throw new Error('expected parseCliArgs to throw');
    } catch (error) {
      expect(getErrorCode(error)).toBe('BAD_ARGS');
    }
  });

  it('13. runCli: help/ошибки аргументов/JSON-вывод через перехват stdout/stderr', () => {
    const out: string[] = [];
    const err: string[] = [];
    const io = { stdout: (text: string) => out.push(text), stderr: (text: string) => err.push(text) };

    const helpResult = diagnose.runCli(['--help'], io);
    expect(helpResult.exitCode).toBe(0);
    expect(out.join('')).toContain('Использование:');
    expect(out.join('')).toContain('--no-registry');
    expect(err).toEqual([]);

    out.length = 0;
    const badResult = diagnose.runCli(['--nope'], io);
    expect(badResult.exitCode).toBe(2);
    expect(out).toEqual([]);
    expect(err.join('')).toContain('Ошибка аргументов');
    expect(err.join('')).toContain('Использование:');

    out.length = 0;
    err.length = 0;
    const root = makeTempDir();
    const missingUserData = path.join(root, 'missing-user-data');
    const missingExe = path.join(root, 'missing.exe');
    const jsonResult = diagnose.runCli(
      ['--json', '--no-tasks', '--no-registry', '--user-data', missingUserData, '--exe', missingExe],
      io,
    );
    expect(jsonResult.exitCode).toBe(0);
    expect(jsonResult.report?.userData.dir).toBe(missingUserData);
    const parsed = JSON.parse(out.join('')) as DiagnoseReport;
    expect(parsed.userData.exists).toBe(false);
    expect(parsed.installed.exists).toBe(false);
    expect(parsed.protocol.skipped).toBe(true);
    expect(parsed.scheduledTasks.skipped).toBe(true);
    expect(err).toEqual([]);
  });

  it('14. CLI-процесс: --json --no-tasks --no-registry печатает валидный JSON; --help/плохие аргументы', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const missingExe = path.join(root, 'missing.exe');
    const before = snapshotDir(fx.root);

    const jsonRun = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--json', '--no-tasks', '--no-registry', '--user-data', fx.userDataDir, '--exe', missingExe],
      { encoding: 'utf8', timeout: 20_000 },
    );
    expect(jsonRun.status).toBe(0);
    const parsed = JSON.parse(jsonRun.stdout) as DiagnoseReport;
    expect(parsed.userData.dir).toBe(fx.userDataDir);
    expect(parsed.userData.exists).toBe(true);
    expect(parsed.installed.exists).toBe(false);
    expect(parsed.updateState.phase).toBe('up-to-date');
    expect(parsed.updateHistory.events).toHaveLength(10);
    expect(parsed.reminderStatus.ok).toBe(true);
    expect(parsed.updates.entries).toHaveLength(2);
    expect(parsed.rollbackHold.exists).toBe(true);
    expect(parsed.protocol.skipped).toBe(true);
    expect(parsed.scheduledTasks.skipped).toBe(true);
    expect(hasWarning(parsed.warnings, /Приложение не найдено/)).toBe(true);
    expect(parsed.warnings).toHaveLength(1);

    const textRun = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--no-tasks', '--no-registry', '--user-data', fx.userDataDir, '--exe', missingExe],
      { encoding: 'utf8', timeout: 20_000 },
    );
    expect(textRun.status).toBe(0);
    expect(textRun.stdout).toContain('== Приложение ==');
    expect(textRun.stdout).toContain('== Предупреждения ==');

    const badRun = spawnSync(process.execPath, [SCRIPT_PATH, '--bogus'], { encoding: 'utf8', timeout: 20_000 });
    expect(badRun.status).toBe(2);
    expect(badRun.stderr).toContain('Ошибка аргументов');

    const helpRun = spawnSync(process.execPath, [SCRIPT_PATH, '--help'], { encoding: 'utf8', timeout: 20_000 });
    expect(helpRun.status).toBe(0);
    expect(helpRun.stdout).toContain('Использование:');

    // CLI ничего не изменил в userData/exe/updates
    expect(snapshotDir(fx.root)).toEqual(before);
  });
});

describe('diagnose-windows: только чтение', () => {
  it('15. collect/format не изменяют содержимое, размеры и mtime файлов и каталогов', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const partPath = path.join(fx.updatesDir, 'HealthEngine-Setup-3.0.58-windows-x64.exe.part');
    writeFileEnsured(partPath, Buffer.alloc(123, 5));
    setMtime(partPath, NOW - DAY_MS);
    const speechFile = path.join(fx.userDataDir, 'speech-tmp', 'dictation-1.wav');
    writeFileEnsured(speechFile, Buffer.alloc(64, 6));
    setMtime(speechFile, NOW - DAY_MS);

    const before = snapshotDir(fx.root);
    const fake = makeFakeExec();
    const report = collectClean(fx, fake);
    // повторный сбор и форматирование тоже ничего не меняют
    collectClean(fx, fake);
    const text = diagnose.formatWindowsDiagnostics(report);
    const json = diagnose.formatWindowsDiagnostics(report, { json: true });
    expect(text.length).toBeGreaterThan(0);
    expect(JSON.parse(json)).toEqual(report);

    expect(snapshotDir(fx.root)).toEqual(before);
    // остатки не удаляются
    expect(fs.existsSync(partPath)).toBe(true);
    expect(fs.statSync(partPath).size).toBe(123);
    expect(fs.existsSync(speechFile)).toBe(true);
    expect(fs.statSync(speechFile).size).toBe(64);
    // предупреждения про остатки при этом есть
    expect(hasWarning(report.warnings, /незавершённые загрузки \(\.part\)/)).toBe(true);
    expect(hasWarning(report.warnings, /speech-tmp осталось файлов: 1/)).toBe(true);
  });
});

describe('diagnose-windows: журнал локальной диагностики (W5-53)', () => {
  it('16. нет каталога diagnostics: exists=false, events=[], без предупреждений и «журнал не найден» в тексте', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const expectedDir = path.join(fx.userDataDir, diagnose.DIAGNOSTICS_DIR_NAME);

    const direct = diagnose.readDiagnostics(fx.userDataDir, NOW);
    expect(direct).toMatchObject({
      dir: expectedDir,
      exists: false,
      error: null,
      fileCount: 0,
      totalBytes: 0,
      lastFile: '',
      lastFileSize: 0,
      lines: 0,
      parseErrors: 0,
      truncated: false,
      events: [],
    });

    const report = collectClean(fx);
    expect(report.diagnostics.dir).toBe(expectedDir);
    expect(report.diagnostics.exists).toBe(false);
    expect(report.diagnostics.events).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(hasWarning(report.warnings, /диагностик/i)).toBe(false);

    const text = diagnose.formatWindowsDiagnostics(report);
    expect(text).toContain('== Диагностика ==');
    expect(text).toContain(expectedDir);
    expect(text.toLowerCase()).toContain('журнал не найден');
    const parsedJson = JSON.parse(diagnose.formatWindowsDiagnostics(report, { json: true })) as DiagnoseReport;
    expect(parsedJson.diagnostics).toEqual(report.diagnostics);

    // Пустой каталог diagnostics: exists=true, файлов нет, предупреждений нет.
    fs.mkdirSync(expectedDir, { recursive: true });
    const emptyReport = collectClean(fx);
    expect(emptyReport.diagnostics).toMatchObject({
      dir: expectedDir,
      exists: true,
      error: null,
      fileCount: 0,
      totalBytes: 0,
      lastFile: '',
      lines: 0,
      parseErrors: 0,
      events: [],
    });
    expect(emptyReport.warnings).toEqual([]);
    const emptyText = diagnose.formatWindowsDiagnostics(emptyReport);
    expect(emptyText).toContain('журнал не найден (каталог пуст)');

    // diagnostics — файл, а не каталог: ошибка в поле error, без исключений.
    fs.rmdirSync(expectedDir);
    writeFileEnsured(expectedDir, 'not a dir');
    const errorReport = collectClean(fx);
    expect(errorReport.diagnostics.exists).toBe(true);
    expect(errorReport.diagnostics.error).toBe('не каталог');
    expect(errorReport.diagnostics.events).toEqual([]);
    expect(errorReport.warnings).toContain('Журнал диагностики недоступен: не каталог.');
    const errorText = diagnose.formatWindowsDiagnostics(errorReport);
    expect(errorText).toContain('Ошибка чтения: не каталог');
    expect(errorText.toLowerCase()).toContain('журнал не найден');
  });

  it('17. 30 валидных + 2 битые строки: последние 20 событий, parseErrors=2, секция и JSON', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const totalValid = 30;
    interface ExpectedEvent {
      line: string;
      iso: string;
      event: string;
      level: string;
      message: string;
    }
    const valid: ExpectedEvent[] = [];
    for (let index = 0; index < totalValid; index += 1) {
      const at = NOW - (totalValid - index) * 60_000;
      const iso = new Date(at).toISOString();
      let entry: ExpectedEvent;
      if (index % 3 === 0) {
        // Расширенный формат (level/message/meta) — тоже поддерживается.
        const level = index % 6 === 0 ? 'debug' : 'info';
        const event = `evt-${index + 1}`;
        const message = `message ${index + 1}`;
        entry = {
          line: JSON.stringify({ ts: iso, level, event, message, meta: { source: 'diag-test' } }),
          iso,
          event,
          level,
          message,
        };
      } else {
        // Реальный формат desktop/diagnostics-log.cjs: { ts, event, data }.
        const event = index % 3 === 1 ? 'deep-link' : 'unresponsive';
        const level = event === 'unresponsive' ? 'warn' : 'info';
        const message = `n=${index + 1}, ok=true`;
        entry = {
          line: JSON.stringify({ ts: iso, event, data: { n: index + 1, ok: true } }),
          iso,
          event,
          level,
          message,
        };
      }
      valid.push(entry);
    }
    const fileLines: string[] = [];
    valid.forEach((entry, index) => {
      fileLines.push(entry.line);
      if (index === 4 || index === 17) fileLines.push('{not a json line');
    });
    const file = writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', fileLines);
    expect(fileLines).toHaveLength(32);

    const report = collectClean(fx);
    const dg = report.diagnostics;
    expect(dg).toMatchObject({
      dir: path.join(fx.userDataDir, 'diagnostics'),
      exists: true,
      error: null,
      fileCount: 1,
      totalBytes: file.bytes,
      lastFile: 'app-20261229.jsonl',
      lastFileSize: file.bytes,
      lines: 32,
      parseErrors: 2,
      truncated: false,
    });
    expect(dg.events).toHaveLength(20);
    expect(dg.events[0]).toEqual({
      at: NOW - 20 * 60_000,
      level: 'info',
      event: 'deep-link',
      message: 'n=11, ok=true',
    });
    expect(dg.events[19]).toEqual({
      at: NOW - 60_000,
      level: 'warn',
      event: 'unresponsive',
      message: 'n=30, ok=true',
    });
    for (const event of dg.events) {
      expect(Object.keys(event)).toEqual(['at', 'level', 'event', 'message']);
    }

    const expectedParseWarning = 'В журнале диагностики повреждённые строки: 2 (app-20261229.jsonl).';
    expect(report.warnings).toContain(expectedParseWarning);
    expect(hasWarning(report.warnings, /журнале диагностики есть ошибки/)).toBe(false);

    const text = diagnose.formatWindowsDiagnostics(report);
    const diagnosticsIndex = text.indexOf('== Диагностика ==');
    expect(diagnosticsIndex).toBeGreaterThan(text.indexOf('== Напоминания =='));
    expect(diagnosticsIndex).toBeLessThan(text.indexOf('== Протокол =='));
    expect(text).toContain(
      `Файлов: 1 (${diagnose.formatBytes(file.bytes)}), последний: app-20261229.jsonl (${diagnose.formatBytes(file.bytes)})`,
    );
    expect(text).toContain('Строк: 32, событий в хвосте: 20, ошибок разбора: 2');
    const lastEventLine = `  - ${new Date(NOW - 60_000).toISOString()} | warn | unresponsive | n=30, ok=true`;
    expect(text).toContain(lastEventLine);
    expect(text).toContain(`- ${expectedParseWarning}`);

    const parsedJson = JSON.parse(diagnose.formatWindowsDiagnostics(report, { json: true })) as DiagnoseReport;
    expect(parsedJson.diagnostics.lastFile).toBe('app-20261229.jsonl');
    expect(parsedJson.diagnostics.events).toHaveLength(20);
    expect(parsedJson.diagnostics.parseErrors).toBe(2);
  });

  it('18. предупреждение при level:error в хвосте (и для реального формата), без ошибок — нет', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const infoIso = new Date(NOW - 5 * 60_000).toISOString();
    const errorIso = new Date(NOW - 60_000).toISOString();

    // Явное поле level:'error'
    writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', [
      JSON.stringify({ ts: infoIso, level: 'info', event: 'deep-link', message: 'ok' }),
      JSON.stringify({ ts: errorIso, level: 'error', event: 'render-process-gone', message: 'crash' }),
    ]);
    const report = collectClean(fx);
    const expectedWarning = `В журнале диагностики есть ошибки: 1 из 2 последних событий; последняя: render-process-gone (${errorIso}).`;
    expect(report.warnings).toContain(expectedWarning);
    const text = diagnose.formatWindowsDiagnostics(report);
    expect(text).toContain(`- ${expectedWarning}`);
    expect(text).toContain('render-process-gone');

    // Реальный формат desktop/main.cjs: level выводится из имени события.
    writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', [
      JSON.stringify({ ts: new Date(NOW - 2 * 60_000).toISOString(), event: 'deep-link', data: { ok: true } }),
      JSON.stringify({
        ts: errorIso,
        event: 'update-error',
        data: { errorCode: 'network', error: 'boom', latestVersion: '3.0.58' },
      }),
    ]);
    const realReport = collectClean(fx);
    expect(realReport.diagnostics.events[0]).toMatchObject({
      at: NOW - 2 * 60_000,
      level: 'info',
      event: 'deep-link',
      message: 'ok=true',
    });
    expect(realReport.diagnostics.events[1]).toMatchObject({
      at: NOW - 60_000,
      level: 'error',
      event: 'update-error',
      message: 'errorCode=network, error=boom, latestVersion=3.0.58',
    });
    expect(realReport.warnings).toContain(
      `В журнале диагностики есть ошибки: 1 из 2 последних событий; последняя: update-error (${errorIso}).`,
    );

    // Без ошибок в хвосте предупреждения нет.
    writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', [
      JSON.stringify({ ts: infoIso, event: 'deep-link', data: { ok: true } }),
      JSON.stringify({ ts: errorIso, event: 'unresponsive', data: { url: 'app://index.html' } }),
    ]);
    const okReport = collectClean(fx);
    expect(okReport.diagnostics.events.map((event) => event.level)).toEqual(['info', 'warn']);
    expect(hasWarning(okReport.warnings, /журнале диагностики есть ошибки/)).toBe(false);
    expect(okReport.warnings).toEqual([]);
  });

  it('19. diagnosticsTail ограничивает хвост и валидируется в диапазоне 1..200', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const makeLines = (count: number): string[] =>
      Array.from({ length: count }, (_, index) =>
        JSON.stringify({
          ts: new Date(NOW - (count - index) * 60_000).toISOString(),
          level: 'info',
          event: `evt-${index + 1}`,
          message: `m-${index + 1}`,
        }),
      );
    writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', makeLines(10));

    const tail3 = collectClean(fx, makeFakeExec(), { diagnosticsTail: 3 });
    expect(tail3.diagnostics.events.map((event) => event.event)).toEqual(['evt-8', 'evt-9', 'evt-10']);
    expect(tail3.diagnostics.events[0]).toEqual({
      at: NOW - 3 * 60_000,
      level: 'info',
      event: 'evt-8',
      message: 'm-8',
    });
    expect(tail3.diagnostics.lines).toBe(10);
    expect(tail3.diagnostics.events).toHaveLength(3);

    // Нижняя граница: 0 приводится к 1.
    const tailZero = collectClean(fx, makeFakeExec(), { diagnosticsTail: 0 });
    expect(tailZero.diagnostics.events.map((event) => event.event)).toEqual(['evt-10']);

    // Верхняя граница: 999 приводится к 200, по умолчанию — 20.
    writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', makeLines(210));
    const tailHigh = collectClean(fx, makeFakeExec(), { diagnosticsTail: 999 });
    expect(tailHigh.diagnostics.events).toHaveLength(diagnose.DIAGNOSTICS_TAIL_MAX);
    expect(tailHigh.diagnostics.events[0].event).toBe('evt-11');
    expect(tailHigh.diagnostics.events[199].event).toBe('evt-210');
    const tailDefault = collectClean(fx);
    expect(tailDefault.diagnostics.events).toHaveLength(diagnose.DIAGNOSTICS_TAIL_DEFAULT);
    expect(tailDefault.diagnostics.events[0].event).toBe('evt-191');
    expect(tailDefault.diagnostics.events[19].event).toBe('evt-210');
  });

  it('20. санитизация: длинные строки обрезаны, вложенные объекты не протекают', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const longMessage = 'M'.repeat(1500);
    const longEvent = `evt-${'E'.repeat(200)}`;
    writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', [
      JSON.stringify({
        ts: new Date(NOW - 2 * 60_000).toISOString(),
        level: 'warning',
        event: 'long-message',
        message: `${longMessage}\n\t`,
        nested: { secretNested: 'nested-leak' },
        meta: { secretMeta: 'meta-leak' },
      }),
      JSON.stringify({
        ts: new Date(NOW - 60_000).toISOString(),
        event: longEvent,
        data: {
          token: 'super-secret-token',
          note: 'N'.repeat(500),
          nested: { deep: 'deep-leak' },
          list: ['array-leak'],
          count: 2,
          ok: true,
        },
        extra: { unknown: 'unknown-leak' },
      }),
    ]);

    const report = collectClean(fx);
    const [first, second] = report.diagnostics.events;
    expect(Object.keys(first)).toEqual(['at', 'level', 'event', 'message']);
    expect(first.level).toBe('warn');
    expect(first.message).toBe('M'.repeat(300));
    expect(first.event).toBe('long-message');
    expect(Object.keys(second)).toEqual(['at', 'level', 'event', 'message']);
    expect(second.event).toBe(longEvent.slice(0, 80));
    expect(second.event).toHaveLength(80);
    expect(second.level).toBe('info');
    expect(second.message).toBe(`token=[redacted], note=${'N'.repeat(120)}, count=2, ok=true`);
    expect(second.message.length).toBeLessThanOrEqual(300);

    const diagnosticsJson = JSON.stringify(report.diagnostics);
    for (const leak of ['nested-leak', 'meta-leak', 'super-secret-token', 'deep-leak', 'array-leak', 'unknown-leak']) {
      expect(diagnosticsJson).not.toContain(leak);
    }

    // Валидный JSON, но не объект события / без event — считается битой строкой.
    writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', ['[1,2,3]', '{"level":"info"}', 'null']);
    const badReport = collectClean(fx);
    expect(badReport.diagnostics.events).toEqual([]);
    expect(badReport.diagnostics.parseErrors).toBe(3);
    expect(badReport.diagnostics.lines).toBe(3);
    expect(hasWarning(badReport.warnings, /повреждённые строки: 3/)).toBe(true);
  });

  it('21. гигантский файл читается только с конца (MAX_DIAGNOSTICS_READ_BYTES)', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const limit = diagnose.MAX_DIAGNOSTICS_READ_BYTES;
    const hugeLine = `{"ts":"2026-12-29T11:00:00.000Z","event":"huge","data":{"pad":"${'x'.repeat(limit + 1024)}"}}`;
    const tailLines = Array.from({ length: 25 }, (_, index) =>
      JSON.stringify({
        ts: new Date(NOW - (25 - index) * 60_000).toISOString(),
        level: 'info',
        event: `tail-${index + 1}`,
        message: `m-${index + 1}`,
      }),
    );
    const file = writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', [hugeLine, ...tailLines]);
    expect(file.bytes).toBeGreaterThan(limit);

    const report = collectClean(fx);
    expect(report.diagnostics.truncated).toBe(true);
    expect(report.diagnostics.totalBytes).toBe(file.bytes);
    expect(report.diagnostics.events).toHaveLength(20);
    expect(report.diagnostics.events[0].event).toBe('tail-6');
    expect(report.diagnostics.events[19].event).toBe('tail-25');
    expect(report.diagnostics.parseErrors).toBe(0);
    expect(report.diagnostics.lines).toBe(25);
  });

  it('22. runCli(--user-data ... --json --no-tasks --no-registry) → exitCode 0 и diagnostics в JSON', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const lines = Array.from({ length: 4 }, (_, index) =>
      JSON.stringify({
        ts: new Date(NOW - (4 - index) * 60_000).toISOString(),
        level: 'info',
        event: `cli-${index + 1}`,
        message: `m-${index + 1}`,
      }),
    );
    writeDiagnosticsFixtureFile(fx.userDataDir, 'app-20261229.jsonl', lines);
    const out: string[] = [];
    const err: string[] = [];
    const missingExe = path.join(root, 'missing.exe');
    const result = diagnose.runCli(
      ['--user-data', fx.userDataDir, '--json', '--no-tasks', '--no-registry', '--exe', missingExe],
      { stdout: (text) => out.push(text), stderr: (text) => err.push(text) },
    );

    expect(result.exitCode).toBe(0);
    expect(err).toEqual([]);
    const parsed = JSON.parse(out.join('')) as DiagnoseReport;
    expect(parsed.userData.dir).toBe(fx.userDataDir);
    expect(parsed.diagnostics.dir).toBe(path.join(fx.userDataDir, 'diagnostics'));
    expect(parsed.diagnostics.exists).toBe(true);
    expect(parsed.diagnostics.lastFile).toBe('app-20261229.jsonl');
    expect(parsed.diagnostics.events.map((event) => event.event)).toEqual(['cli-1', 'cli-2', 'cli-3', 'cli-4']);
    expect(parsed.protocol.skipped).toBe(true);
    expect(parsed.scheduledTasks.skipped).toBe(true);
  });

  it('23. diagnosticsDir переопределяет каталог; последним берётся активный файл, а не ротация', () => {
    const root = makeTempDir();
    const fx = createCleanFixture(root);
    const customDir = path.join(root, 'custom-diagnostics');
    fs.mkdirSync(customDir, { recursive: true });
    const oldContent = `${JSON.stringify({ ts: new Date(NOW - 3 * 60 * 60_000).toISOString(), event: 'old', data: {} })}\n`;
    const rotatedContent = `${JSON.stringify({ ts: new Date(NOW - 2 * 60 * 60_000).toISOString(), event: 'rotated', data: {} })}\n`;
    const activeLines = [
      JSON.stringify({ ts: new Date(NOW - 2 * 60_000).toISOString(), level: 'info', event: 'new-1', message: 'a' }),
      JSON.stringify({ ts: new Date(NOW - 60_000).toISOString(), level: 'info', event: 'new-2', message: 'b' }),
    ];
    const activeContent = `${activeLines.join('\n')}\n`;
    writeFileEnsured(path.join(customDir, 'app-20261228.jsonl'), oldContent);
    writeFileEnsured(path.join(customDir, 'app-20261229.1.jsonl'), rotatedContent);
    writeFileEnsured(path.join(customDir, 'app-20261229.jsonl'), activeContent);
    writeFileEnsured(path.join(customDir, 'notes.txt'), 'ignored');

    const report = collectClean(fx, makeFakeExec(), { diagnosticsDir: customDir, diagnosticsTail: 5 });
    const totalBytes =
      Buffer.byteLength(oldContent, 'utf8') +
      Buffer.byteLength(rotatedContent, 'utf8') +
      Buffer.byteLength(activeContent, 'utf8');
    expect(report.diagnostics).toMatchObject({
      dir: customDir,
      exists: true,
      error: null,
      fileCount: 3,
      totalBytes,
      lastFile: 'app-20261229.jsonl',
      lastFileSize: Buffer.byteLength(activeContent, 'utf8'),
      lines: 2,
      parseErrors: 0,
    });
    // Ротации и старые даты в хвост текущего файла не попадают.
    expect(report.diagnostics.events.map((event) => event.event)).toEqual(['new-1', 'new-2']);
  });
});
