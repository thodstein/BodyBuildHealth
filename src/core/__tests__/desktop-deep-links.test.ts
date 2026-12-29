/**
 * desktop-deep-links.test.ts — протокол `healthengine://` Windows-версии
 * (desktop/deep-links.cjs): поиск URL в argv и безопасный разбор в объект
 * запуска renderer'а (тот же формат, что у виджетов Android).
 */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

interface DeepLinkLaunch {
  target: string;
  dayIndex: number;
  exercise: string;
  summaryPeriod: string;
  reminderId?: number;
}

interface DeepLinksModule {
  DEEP_LINK_SCHEME: string;
  ALLOWED_TARGETS: string[];
  parseDeepLinkArg: (argv: unknown) => string | null;
  parseDeepLinkUrl: (rawUrl: unknown) => DeepLinkLaunch | null;
}

const links = require('../../../desktop/deep-links.cjs') as DeepLinksModule;

describe('desktop/deep-links.cjs — поиск в argv', () => {
  it('находит healthengine:// среди аргументов Chromium/Electron', () => {
    const argv = [
      'Health Engine.exe',
      '--allow-file-access-from-files',
      'healthengine://open?target=training_run&day=2',
      '--source-app-id',
    ];
    expect(links.parseDeepLinkArg(argv)).toBe('healthengine://open?target=training_run&day=2');
  });

  it('регистр схемы не важен; чужие схемы и мусор игнорируются', () => {
    expect(links.parseDeepLinkArg(['HEALTHENGINE://notes'])).toBe('HEALTHENGINE://notes');
    expect(links.parseDeepLinkArg(['https://example.com', '--foo', 'healthengine:not-a-url'])).toBeNull();
    expect(links.parseDeepLinkArg(null)).toBeNull();
    expect(links.parseDeepLinkArg('healthengine://notes')).toBeNull();
  });

  it('слишком длинный URL отклоняется', () => {
    expect(links.parseDeepLinkArg([`healthengine://open?target=notes&x=${'a'.repeat(3000)}`])).toBeNull();
  });
});

describe('desktop/deep-links.cjs — разбор URL', () => {
  it('open?target=… со всеми параметрами', () => {
    expect(
      links.parseDeepLinkUrl('healthengine://open?target=training_run&day=2&exercise=%D0%96%D0%B8%D0%BC&period=month'),
    ).toEqual({
      target: 'training_run',
      dayIndex: 2,
      exercise: 'Жим',
      summaryPeriod: 'month',
    });
  });

  it('короткая форма: host — сама цель', () => {
    expect(links.parseDeepLinkUrl('healthengine://notes')).toEqual({
      target: 'notes',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
    });
    expect(links.parseDeepLinkUrl('healthengine://training?day=0')).toEqual({
      target: 'training',
      dayIndex: 0,
      exercise: '',
      summaryPeriod: '',
    });
  });

  it('desktop-цели: settings и reminder (короткая форма и open?target=…)', () => {
    expect(links.parseDeepLinkUrl('healthengine://open?target=settings')).toEqual({
      target: 'settings',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
    });
    expect(links.parseDeepLinkUrl('healthengine://settings')).toEqual({
      target: 'settings',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
    });
    expect(links.parseDeepLinkUrl('healthengine://reminder?id=42')).toEqual({
      target: 'reminder',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
      reminderId: 42,
    });
    expect(links.parseDeepLinkUrl('healthengine://open?target=reminder&id=42')).toEqual({
      target: 'reminder',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
      reminderId: 42,
    });
    expect(links.parseDeepLinkUrl('healthengine://open?target=reminder')).toEqual({
      target: 'reminder',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
    });
  });

  it('id напоминания: 0 и 1e9 принимаются, битые/слишком большие игнорируются', () => {
    expect(links.parseDeepLinkUrl('healthengine://reminder?id=0')?.reminderId).toBe(0);
    expect(links.parseDeepLinkUrl('healthengine://notes?id=7')?.reminderId).toBe(7);
    expect(links.parseDeepLinkUrl('healthengine://reminder?id=1000000000')?.reminderId).toBe(1000000000);
    for (const bad of ['-1', 'abc', '1.5', '1e3', '1000000001', '12345678901', '']) {
      const parsed = links.parseDeepLinkUrl(`healthengine://reminder?id=${encodeURIComponent(bad)}`);
      expect(parsed?.target).toBe('reminder');
      expect(parsed).not.toHaveProperty('reminderId');
    }
  });

  it('open без target → home', () => {
    expect(links.parseDeepLinkUrl('healthengine://open')).toEqual({
      target: 'home',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
    });
  });

  it('алиасы периода и границы day', () => {
    expect(links.parseDeepLinkUrl('healthengine://open?target=training_summary&period=7d')?.summaryPeriod).toBe('week');
    expect(links.parseDeepLinkUrl('healthengine://open?target=training_summary&period=90d')?.summaryPeriod).toBe('all');
    expect(links.parseDeepLinkUrl('healthengine://open?target=training_summary&period=decade')?.summaryPeriod).toBe('');
    expect(links.parseDeepLinkUrl('healthengine://open?target=training&day=999')?.dayIndex).toBe(-1);
    expect(links.parseDeepLinkUrl('healthengine://open?target=training&day=-1')?.dayIndex).toBe(-1);
    expect(links.parseDeepLinkUrl('healthengine://open?target=training&day=abc')?.dayIndex).toBe(-1);
  });

  it('exercise обрезается до 120 символов', () => {
    const long = 'я'.repeat(300);
    expect(
      links.parseDeepLinkUrl(`healthengine://open?target=training&exercise=${encodeURIComponent(long)}`)?.exercise
        .length,
    ).toBe(120);
  });

  it('чужие схемы, неизвестные цели, credentials и порт отклоняются', () => {
    expect(links.parseDeepLinkUrl('https://open?target=notes')).toBeNull();
    expect(links.parseDeepLinkUrl('healthengine://evil/path')).toBeNull();
    expect(links.parseDeepLinkUrl('healthengine://open?target=admin')).toBeNull();
    expect(links.parseDeepLinkUrl('healthengine://user:pass@open?target=notes')).toBeNull();
    expect(links.parseDeepLinkUrl('healthengine://open:8080?target=notes')).toBeNull();
    expect(links.parseDeepLinkUrl('healthengine://user:pass@settings')).toBeNull();
    expect(links.parseDeepLinkUrl('healthengine://reminder:8080?id=1')).toBeNull();
    expect(links.parseDeepLinkUrl('not a url')).toBeNull();
    expect(links.parseDeepLinkUrl(null)).toBeNull();
    expect(links.parseDeepLinkUrl(42)).toBeNull();
  });

  it('список целей: виджеты Android + desktop-цели settings/reminder', () => {
    expect(links.ALLOWED_TARGETS).toEqual(
      expect.arrayContaining([
        'training',
        'training_run',
        'training_quick',
        'training_summary',
        'training_exercise',
        'nutrition',
        'nutrition_add',
        'nutrition_scan',
        'nutrition_photo',
        'nutrition_card_import',
        'support',
        'calendar',
        'notes',
        'home',
        'settings',
        'reminder',
      ]),
    );
    expect(links.DEEP_LINK_SCHEME).toBe('healthengine');
  });
});
