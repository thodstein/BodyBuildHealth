/**
 * desktop-stores.test.ts — чистые хранилища Windows-версии:
 *  • desktop/reminder-store.cjs — нормализация, атомарное сохранение, план восстановления;
 *  • desktop/desktop-settings.cjs — дефолты, слияние патча, атомарная запись.
 * Временные файлы — в os.tmpdir(), после каждого теста удаляются.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

interface OnceEntry {
  id: number;
  kind: 'once';
  title: string;
  body: string;
  createdAt: number;
  atMs: number;
  lastFiredAt?: number;
}

interface RecurringEntry {
  id: number;
  kind: 'recurring';
  title: string;
  body: string;
  createdAt: number;
  repeat: 'daily' | 'weekly';
  hour: number;
  minute: number;
  weekday?: number;
  lastFiredAt?: number;
}

type ReminderEntry = OnceEntry | RecurringEntry;

interface SettingsValues {
  closeToTray: boolean;
  startAtLogin: boolean;
  quickCaptureHotkey: boolean;
  betaChannel: boolean;
}

const reminderStore = require('../../../desktop/reminder-store.cjs') as {
  MAX_ENTRIES: number;
  MAX_FILE_BYTES: number;
  normalizeEntry: (raw: unknown) => ReminderEntry | null;
  loadEntries: (filePath: string) => ReminderEntry[];
  saveEntries: (filePath: string, entries: unknown) => boolean;
  planRestore: (
    entries: unknown,
    nowMs: number,
    nextOccurrence: (nowMs: number, spec: Record<string, unknown>) => number | null,
  ) => {
    once: Array<OnceEntry & { fireAt: number }>;
    recurring: Array<RecurringEntry & { nextAt: number }>;
  };
};

const settingsStore = require('../../../desktop/desktop-settings.cjs') as {
  DEFAULT_SETTINGS: SettingsValues;
  AUTOSTART_FLAG: string;
  normalizeSettings: (raw: unknown) => SettingsValues;
  loadSettings: (filePath: string) => SettingsValues;
  saveSettings: (filePath: string, patch: unknown) => SettingsValues;
};

const { MAX_ENTRIES, MAX_FILE_BYTES, normalizeEntry, loadEntries, saveEntries, planRestore } = reminderStore;
const { DEFAULT_SETTINGS, AUTOSTART_FLAG, normalizeSettings, loadSettings, saveSettings } = settingsStore;

let tmpDir = '';

const onceEntry: OnceEntry = {
  id: 7,
  kind: 'once',
  title: 'Тренировка',
  body: 'Пора на тренировку',
  createdAt: 1_700_000_000_000,
  atMs: 1_800_000_000_000,
};

const dailyEntry: RecurringEntry = {
  id: 8,
  kind: 'recurring',
  title: 'Вода',
  body: 'Выпить воду',
  createdAt: 1_700_000_000_100,
  repeat: 'daily',
  hour: 9,
  minute: 30,
};

const weeklyEntry: RecurringEntry = {
  id: 9,
  kind: 'recurring',
  title: 'Взвешивание',
  body: 'Утреннее взвешивание',
  createdAt: 1_700_000_000_200,
  repeat: 'weekly',
  hour: 8,
  minute: 15,
  weekday: 2,
};

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'he-desktop-stores-'));
});

afterEach(() => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

describe('desktop reminder-store', () => {
  it('1. normalizeEntry: once/recurring, лимиты строк и отсев невалидных записей', () => {
    expect(normalizeEntry(onceEntry)).toEqual(onceEntry);
    expect(normalizeEntry(dailyEntry)).toEqual(dailyEntry);
    expect(normalizeEntry(weeklyEntry)).toEqual(weeklyEntry);

    const longOnce = normalizeEntry({ ...onceEntry, title: 'T'.repeat(250), body: 'B'.repeat(1200) });
    expect(longOnce?.title.length).toBe(200);
    expect(longOnce?.body.length).toBe(1000);

    // once: atMs обязателен и конечен
    expect(normalizeEntry({ ...onceEntry, atMs: undefined })).toBeNull();
    expect(normalizeEntry({ ...onceEntry, atMs: Number.NaN })).toBeNull();
    expect(normalizeEntry({ ...onceEntry, atMs: 'later' })).toBeNull();
    // id: целое >= 0; kind только once/recurring
    expect(normalizeEntry({ ...onceEntry, id: -1 })).toBeNull();
    expect(normalizeEntry({ ...onceEntry, id: 1.5 })).toBeNull();
    expect(normalizeEntry({ ...onceEntry, id: '7' })).toBeNull();
    expect(normalizeEntry({ ...onceEntry, kind: 'daily' })).toBeNull();
    expect(normalizeEntry(null)).toBeNull();
    expect(normalizeEntry([])).toBeNull();
    expect(normalizeEntry('nope')).toBeNull();

    // recurring: repeat/hour/minute/weekday
    expect(normalizeEntry({ ...dailyEntry, repeat: 'monthly' })).toBeNull();
    expect(normalizeEntry({ ...dailyEntry, hour: 24 })).toBeNull();
    expect(normalizeEntry({ ...dailyEntry, hour: -1 })).toBeNull();
    expect(normalizeEntry({ ...dailyEntry, minute: 60 })).toBeNull();
    expect(normalizeEntry({ ...dailyEntry, repeat: 'weekly' })).toBeNull();
    expect(normalizeEntry({ ...weeklyEntry, weekday: 0 })).toBeNull();
    expect(normalizeEntry({ ...weeklyEntry, weekday: 8 })).toBeNull();

    // exclusivity: once не тащит поля повтора, recurring — atMs
    const onceWithExtra = normalizeEntry({ ...onceEntry, repeat: 'daily', hour: 1, minute: 2 });
    expect(onceWithExtra).toEqual(onceEntry);
    expect('repeat' in (onceWithExtra ?? {})).toBe(false);
    const recurringWithExtra = normalizeEntry({ ...dailyEntry, atMs: onceEntry.atMs });
    expect(recurringWithExtra).toEqual(dailyEntry);
    expect('atMs' in (recurringWithExtra ?? {})).toBe(false);
  });

  it('2. saveEntries/loadEntries: roundtrip, mkdir, формат {version:1, items} и отсутствие tmp-хвостов', () => {
    const file = path.join(tmpDir, 'nested', 'deep', 'reminders.json');
    const entries = [onceEntry, dailyEntry, weeklyEntry];
    expect(saveEntries(file, entries)).toBe(true);
    expect(fs.existsSync(file)).toBe(true);

    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(raw).toEqual({ version: 1, items: entries });
    expect(loadEntries(file)).toEqual(entries);
    expect(fs.readdirSync(path.dirname(file))).toEqual(['reminders.json']);

    // невалидные записи отбрасываются при сохранении, массив не раздувается
    expect(saveEntries(file, [onceEntry, { id: -5, kind: 'once' }, { ...onceEntry, atMs: undefined }])).toBe(true);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).items).toEqual([onceEntry]);
  });

  it('3. loadEntries: отсутствующий/битый/огромный файл → [] и никогда не бросает', () => {
    expect(loadEntries(path.join(tmpDir, 'missing.json'))).toEqual([]);
    expect(loadEntries(tmpDir)).toEqual([]);
    expect(loadEntries('')).toEqual([]);

    const file = path.join(tmpDir, 'broken.json');
    fs.writeFileSync(file, '{oops', 'utf8');
    expect(loadEntries(file)).toEqual([]);
    fs.writeFileSync(file, JSON.stringify([onceEntry]), 'utf8');
    expect(loadEntries(file)).toEqual([]);
    fs.writeFileSync(file, JSON.stringify({ version: 2, items: [onceEntry] }), 'utf8');
    expect(loadEntries(file)).toEqual([]);
    fs.writeFileSync(file, JSON.stringify({ version: 1, items: 'nope' }), 'utf8');
    expect(loadEntries(file)).toEqual([]);
    fs.writeFileSync(file, JSON.stringify({ version: 1, items: [null, 42, { ...onceEntry, id: -1 }] }), 'utf8');
    expect(loadEntries(file)).toEqual([]);

    const huge = path.join(tmpDir, 'huge.json');
    fs.writeFileSync(huge, Buffer.alloc(MAX_FILE_BYTES + 1, 0x20));
    expect(loadEntries(huge)).toEqual([]);
  });

  it('4. лимит MAX_ENTRIES: save и load обрезают до 1000 записей', () => {
    expect(MAX_ENTRIES).toBe(1000);
    const file = path.join(tmpDir, 'many.json');
    const many: OnceEntry[] = Array.from({ length: MAX_ENTRIES + 25 }, (_, i) => ({
      id: i,
      kind: 'once',
      title: `T${i}`,
      body: '',
      createdAt: i,
      atMs: 10_000 + i,
    }));
    expect(saveEntries(file, many)).toBe(true);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).items.length).toBe(MAX_ENTRIES);
    expect(loadEntries(file).length).toBe(MAX_ENTRIES);

    // файл с лишними и мусорными записями тоже обрезается
    const items = [...Array.from({ length: 20 }, () => ({ id: -1, kind: 'once' })), ...many];
    fs.writeFileSync(file, JSON.stringify({ version: 1, items }), 'utf8');
    const loaded = loadEntries(file);
    expect(loaded.length).toBe(MAX_ENTRIES);
    expect(loaded[0].id).toBe(0);
    expect(loaded[MAX_ENTRIES - 1].id).toBe(MAX_ENTRIES - 1);
  });

  it('5. exclusivity: once без atMs и recurring с невалидным repeat отбрасываются при записи и чтении', () => {
    const file = path.join(tmpDir, 'exclusive.json');
    const noAtMs = { ...onceEntry, id: 2, atMs: undefined };
    const badRepeat = {
      id: 3,
      kind: 'recurring',
      title: 'C',
      body: 'D',
      createdAt: 11,
      repeat: 'monthly',
      hour: 9,
      minute: 0,
    };
    const weeklyNoDay = { ...weeklyEntry, id: 5, weekday: undefined };
    expect(saveEntries(file, [onceEntry, noAtMs, badRepeat, weeklyEntry, weeklyNoDay])).toBe(true);
    const items = JSON.parse(fs.readFileSync(file, 'utf8')).items;
    expect(items.map((e: { id: number }) => e.id)).toEqual([onceEntry.id, weeklyEntry.id]);
    expect('repeat' in items[0]).toBe(false);
    expect('atMs' in items[1]).toBe(false);

    fs.writeFileSync(file, JSON.stringify({ version: 1, items: [noAtMs, badRepeat, weeklyEntry, onceEntry] }), 'utf8');
    expect(loadEntries(file)).toEqual([weeklyEntry, onceEntry]);
  });

  it('6. planRestore: только будущие once и recurring через nextOccurrence, null/прошлое пропускаются', () => {
    const now = 1_700_000_000_000;
    const futureOnce: OnceEntry = { ...onceEntry, id: 11, atMs: now + 60_000 };
    const pastOnce: OnceEntry = { ...onceEntry, id: 12, atMs: now };
    const oldOnce: OnceEntry = { ...onceEntry, id: 13, atMs: now - 1 };
    const badRecurring = { ...dailyEntry, id: 14, repeat: 'monthly' };
    const nextOccurrence = vi.fn((nowMs: number, spec: Record<string, unknown>) => {
      if (spec.repeat === 'daily') return nowMs + 1_234;
      if (spec.repeat === 'weekly') return nowMs + 5_678;
      return null;
    });

    const plan = planRestore(
      [weeklyEntry, pastOnce, badRecurring, dailyEntry, futureOnce, oldOnce, null],
      now,
      nextOccurrence,
    );
    expect(plan.once).toEqual([{ ...futureOnce, fireAt: futureOnce.atMs }]);
    expect(plan.recurring).toEqual([
      { ...weeklyEntry, nextAt: now + 5_678 },
      { ...dailyEntry, nextAt: now + 1_234 },
    ]);
    expect(nextOccurrence).toHaveBeenCalledWith(now, {
      repeat: 'weekly',
      hour: weeklyEntry.hour,
      minute: weeklyEntry.minute,
      weekday: weeklyEntry.weekday,
    });
    expect(nextOccurrence).toHaveBeenCalledWith(now, {
      repeat: 'daily',
      hour: dailyEntry.hour,
      minute: dailyEntry.minute,
    });
    expect(nextOccurrence).toHaveBeenCalledTimes(2);
  });

  it('7. planRestore: null/исключение nextOccurrence и пустой вход — безопасный пустой план', () => {
    const now = 1_700_000_000_000;
    const skip = planRestore([dailyEntry, { ...onceEntry, atMs: now - 1 }], now, () => null);
    expect(skip.recurring).toEqual([]);
    expect(skip.once).toEqual([]);
    const throws = planRestore([dailyEntry], now, () => {
      throw new Error('scheduler down');
    });
    expect(throws).toEqual({ once: [], recurring: [] });
    expect(planRestore(null, now, () => 1)).toEqual({ once: [], recurring: [] });
    expect(planRestore([], now, () => 1)).toEqual({ once: [], recurring: [] });
  });

  it('8. saveEntries атомарен: нет tmp-хвостов, ошибки пути → false без исключений', () => {
    const file = path.join(tmpDir, 'atomic.json');
    expect(saveEntries(file, [onceEntry])).toBe(true);
    expect(fs.readdirSync(tmpDir)).toEqual(['atomic.json']);

    // цель — существующая папка: rename не удаётся, временный файл убирается
    const targetDir = path.join(tmpDir, 'target-dir');
    fs.mkdirSync(targetDir);
    expect(saveEntries(targetDir, [onceEntry])).toBe(false);
    expect(fs.readdirSync(tmpDir).sort()).toEqual(['atomic.json', 'target-dir'].sort());
    expect(fs.readdirSync(tmpDir).some((name) => name.includes('.tmp'))).toBe(false);

    // родитель — файл: mkdir не удаётся
    expect(saveEntries(path.join(file, 'child.json'), [onceEntry])).toBe(false);
    expect(saveEntries('', [onceEntry])).toBe(false);
    expect(saveEntries(file, 'not-an-array')).toBe(false);
  });

  it('9. lastFiredAt: roundtrip once/recurring через normalizeEntry и save/load', () => {
    const fired = 1_800_000_123_456;
    const firedOnce: OnceEntry = { ...onceEntry, lastFiredAt: fired };
    const firedDaily: RecurringEntry = { ...dailyEntry, lastFiredAt: fired };
    const firedWeekly: RecurringEntry = { ...weeklyEntry, lastFiredAt: 0 };

    expect(normalizeEntry(firedOnce)).toEqual(firedOnce);
    expect(normalizeEntry(firedDaily)).toEqual(firedDaily);
    expect(normalizeEntry(firedWeekly)).toEqual(firedWeekly);

    const file = path.join(tmpDir, 'fired.json');
    const entries = [firedOnce, firedDaily, firedWeekly];
    expect(saveEntries(file, entries)).toBe(true);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).items).toEqual(entries);
    expect(loadEntries(file)).toEqual(entries);

    // без lastFiredAt поле не появляется в сохранённом JSON
    expect(saveEntries(file, [onceEntry, dailyEntry])).toBe(true);
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect('lastFiredAt' in raw.items[0]).toBe(false);
    expect('lastFiredAt' in raw.items[1]).toBe(false);
  });

  it('10. lastFiredAt: невалидные значения отбрасываются, запись остаётся валидной', () => {
    const invalidValues: unknown[] = [-1, Number.NaN, Number.POSITIVE_INFINITY, '123', null, true, {}];
    for (const lastFiredAt of invalidValues) {
      const once = normalizeEntry({ ...onceEntry, lastFiredAt });
      expect(once).toEqual(onceEntry);
      expect('lastFiredAt' in (once ?? {})).toBe(false);

      const daily = normalizeEntry({ ...dailyEntry, lastFiredAt });
      expect(daily).toEqual(dailyEntry);
      expect('lastFiredAt' in (daily ?? {})).toBe(false);

      const weekly = normalizeEntry({ ...weeklyEntry, lastFiredAt });
      expect(weekly).toEqual(weeklyEntry);
      expect('lastFiredAt' in (weekly ?? {})).toBe(false);
    }

    const file = path.join(tmpDir, 'invalid-fired.json');
    expect(
      saveEntries(file, [
        { ...onceEntry, lastFiredAt: -5 },
        { ...dailyEntry, lastFiredAt: 'x' },
      ]),
    ).toBe(true);
    expect(loadEntries(file)).toEqual([onceEntry, dailyEntry]);
  });

  it('11. planRestore сохраняет lastFiredAt для once и recurring', () => {
    const now = 1_700_000_000_000;
    const futureOnce: OnceEntry = { ...onceEntry, id: 21, atMs: now + 60_000, lastFiredAt: now - 100_000 };
    const dailyFired: RecurringEntry = { ...dailyEntry, id: 22, lastFiredAt: now - 200_000 };
    const weeklyFired: RecurringEntry = { ...weeklyEntry, id: 23, lastFiredAt: 0 };
    const nextOccurrence = (nowMs: number) => nowMs + 1_000;

    const plan = planRestore([futureOnce, dailyFired, weeklyFired], now, nextOccurrence);
    expect(plan.once).toEqual([{ ...futureOnce, fireAt: futureOnce.atMs }]);
    expect(plan.recurring).toEqual([
      { ...dailyFired, nextAt: now + 1_000 },
      { ...weeklyFired, nextAt: now + 1_000 },
    ]);

    const noFired = planRestore([onceEntry, dailyEntry], now, nextOccurrence);
    expect('lastFiredAt' in noFired.once[0]).toBe(false);
    expect('lastFiredAt' in noFired.recurring[0]).toBe(false);
  });
});

describe('desktop desktop-settings', () => {
  it('12. DEFAULT_SETTINGS, AUTOSTART_FLAG и normalizeSettings', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      closeToTray: true,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(AUTOSTART_FLAG).toBe('--autostart');
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('bad')).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ closeToTray: false })).toEqual({
      closeToTray: false,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(normalizeSettings({ startAtLogin: true })).toEqual({
      closeToTray: true,
      startAtLogin: true,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(normalizeSettings({ closeToTray: 'no', startAtLogin: 1 })).toEqual({
      closeToTray: true,
      startAtLogin: true,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(normalizeSettings({ closeToTray: 0, startAtLogin: 'yes' })).toEqual({
      closeToTray: false,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(normalizeSettings({ quickCaptureHotkey: true })).toEqual({
      closeToTray: true,
      startAtLogin: false,
      quickCaptureHotkey: true,
      betaChannel: false,
    });
    expect(normalizeSettings({ betaChannel: true })).toEqual({
      closeToTray: true,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: true,
    });
    expect(normalizeSettings({ quickCaptureHotkey: 1 }).quickCaptureHotkey).toBe(true);
    expect(normalizeSettings({ quickCaptureHotkey: 'yes' }).quickCaptureHotkey).toBe(false);
    // betaChannel: boolean или 1/0; остальное — дефолт false
    expect(normalizeSettings({ betaChannel: 1 }).betaChannel).toBe(true);
    expect(normalizeSettings({ betaChannel: 0 }).betaChannel).toBe(false);
    expect(normalizeSettings({ betaChannel: 'yes' }).betaChannel).toBe(false);
    expect(normalizeSettings({ betaChannel: null }).betaChannel).toBe(false);
    const copy = normalizeSettings({
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: true,
      betaChannel: true,
    });
    copy.closeToTray = true;
    expect(DEFAULT_SETTINGS.closeToTray).toBe(true);
    expect(DEFAULT_SETTINGS.quickCaptureHotkey).toBe(false);
    expect(DEFAULT_SETTINGS.betaChannel).toBe(false);
  });

  it('13. loadSettings: дефолты для отсутствующего/битого/не-объекта, нормализация валидного', () => {
    const file = path.join(tmpDir, 'settings.json');
    expect(loadSettings(file)).toEqual(DEFAULT_SETTINGS);
    fs.writeFileSync(file, '{bad', 'utf8');
    expect(loadSettings(file)).toEqual(DEFAULT_SETTINGS);
    fs.writeFileSync(file, '[]', 'utf8');
    expect(loadSettings(file)).toEqual(DEFAULT_SETTINGS);
    fs.writeFileSync(file, JSON.stringify({ version: 1, startAtLogin: true }), 'utf8');
    expect(loadSettings(file)).toEqual({
      closeToTray: true,
      startAtLogin: true,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    fs.writeFileSync(file, JSON.stringify({ closeToTray: false, startAtLogin: true }), 'utf8');
    expect(loadSettings(file)).toEqual({
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    fs.writeFileSync(file, JSON.stringify({ version: 1, quickCaptureHotkey: 1 }), 'utf8');
    expect(loadSettings(file)).toEqual({
      closeToTray: true,
      startAtLogin: false,
      quickCaptureHotkey: true,
      betaChannel: false,
    });
    fs.writeFileSync(file, JSON.stringify({ version: 1, betaChannel: true }), 'utf8');
    expect(loadSettings(file)).toEqual({
      closeToTray: true,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: true,
    });
    fs.writeFileSync(file, JSON.stringify({ version: 1, betaChannel: 1 }), 'utf8');
    expect(loadSettings(file).betaChannel).toBe(true);
    fs.writeFileSync(file, JSON.stringify({ version: 1, betaChannel: 'yes' }), 'utf8');
    expect(loadSettings(file).betaChannel).toBe(false);
    expect(loadSettings(tmpDir)).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings('')).toEqual(DEFAULT_SETTINGS);
  });

  it('14. saveSettings: слияние патча с текущим, формат {version:1,...}, атомарность и отсутствие tmp', () => {
    const file = path.join(tmpDir, 'nested', 'settings.json');
    expect(saveSettings(file, { closeToTray: false })).toEqual({
      closeToTray: false,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({
      version: 1,
      closeToTray: false,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(saveSettings(file, { startAtLogin: true })).toEqual({
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({
      version: 1,
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(saveSettings(file, { quickCaptureHotkey: true })).toEqual({
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: true,
      betaChannel: false,
    });
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({
      version: 1,
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: true,
      betaChannel: false,
    });
    expect(saveSettings(file, { betaChannel: true })).toEqual({
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: true,
      betaChannel: true,
    });
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({
      version: 1,
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: true,
      betaChannel: true,
    });
    // betaChannel в патче принимается только булевым; иначе значение не меняется
    expect(saveSettings(file, { betaChannel: 'yes' }).betaChannel).toBe(true);
    expect(saveSettings(file, { betaChannel: 0 }).betaChannel).toBe(true);
    expect(saveSettings(file, { betaChannel: undefined }).betaChannel).toBe(true);
    expect(saveSettings(file, { betaChannel: false })).toEqual({
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: true,
      betaChannel: false,
    });
    // undefined в патче не сбрасывает текущее значение
    expect(saveSettings(file, { closeToTray: undefined })).toEqual({
      closeToTray: false,
      startAtLogin: true,
      quickCaptureHotkey: true,
      betaChannel: false,
    });
    expect(fs.readdirSync(path.dirname(file))).toEqual(['settings.json']);

    // битый файл → дефолты, поверх них применяется патч
    fs.writeFileSync(file, '{bad', 'utf8');
    expect(saveSettings(file, { closeToTray: false })).toEqual({
      closeToTray: false,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
  });

  it('15. saveSettings никогда не бросает: ошибка записи возвращает merged, tmp не остаётся', () => {
    const dirTarget = path.join(tmpDir, 'dir-target');
    fs.mkdirSync(dirTarget);
    expect(saveSettings(dirTarget, { startAtLogin: true })).toEqual({
      closeToTray: true,
      startAtLogin: true,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(fs.readdirSync(tmpDir).some((name) => name.includes('.tmp'))).toBe(false);
    expect(saveSettings('', { closeToTray: false })).toEqual({
      closeToTray: false,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
    expect(saveSettings(null as unknown as string, { closeToTray: false })).toEqual({
      closeToTray: false,
      startAtLogin: false,
      quickCaptureHotkey: false,
      betaChannel: false,
    });
  });

  it('16. betaChannel: дефолт false, save/load и приведение типов файла', () => {
    const file = path.join(tmpDir, 'beta-settings.json');
    expect(loadSettings(file).betaChannel).toBe(false);
    expect(saveSettings(file, { betaChannel: true }).betaChannel).toBe(true);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toMatchObject({ version: 1, betaChannel: true });
    expect(loadSettings(file)).toMatchObject({ betaChannel: true, closeToTray: true, startAtLogin: false });
    expect(saveSettings(file, { closeToTray: false }).betaChannel).toBe(true);
    expect(loadSettings(file)).toMatchObject({ betaChannel: true, closeToTray: false });
    expect(saveSettings(file, { betaChannel: false }).betaChannel).toBe(false);
    expect(loadSettings(file).betaChannel).toBe(false);

    // ручная запись в файл с приведением 1/0 и мусором
    fs.writeFileSync(file, JSON.stringify({ version: 1, betaChannel: 1 }), 'utf8');
    expect(loadSettings(file).betaChannel).toBe(true);
    fs.writeFileSync(file, JSON.stringify({ version: 1, betaChannel: 'true' }), 'utf8');
    expect(loadSettings(file).betaChannel).toBe(false);
  });
});
