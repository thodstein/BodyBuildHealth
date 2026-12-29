/**
 * desktop-speech-caps.test.ts — диктовка Windows-версии (desktop/speech-caps.cjs):
 * разбор списка распознавателей System.Speech, сборка PowerShell-скриптов,
 * распознавание WAV через внедряемый spawnImpl (без реального PowerShell).
 */
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

interface FakeChild extends EventEmitter {
  stdout: EventEmitter;
  stderr: EventEmitter;
  kill: ReturnType<typeof vi.fn>;
}

type SpawnImpl = (exe: string, args: string[], options: Record<string, unknown>) => FakeChild;

interface SpeechCapsModule {
  CULTURE_RE: RegExp;
  MAX_RECOGNIZERS: number;
  MAX_TEXT_LENGTH: number;
  buildQueryScript: () => string;
  buildRecognizeScript: (request: { path: string; culture: string }) => string;
  normalizeCulture: (value: unknown) => string;
  parseRecognizerLines: (stdout: unknown) => Array<{ culture: string; name: string }>;
  parseRecognitionOutput: (stdout: unknown) => string;
  runPowerShell: (
    script: string,
    options?: { timeoutMs?: number; spawnImpl?: SpawnImpl; powershellExe?: string },
  ) => Promise<{ code: number; stdout: string; stderr: string; timedOut: boolean }>;
  querySpeechRecognizers: (options?: {
    platform?: string;
    spawnImpl?: SpawnImpl;
    timeoutMs?: number;
  }) => Promise<{ ok: boolean; recognizers: Array<{ culture: string; name: string }>; error: string }>;
  recognizeWavFile: (
    request: { filePath?: string; culture?: string },
    options?: { platform?: string; spawnImpl?: SpawnImpl; timeoutMs?: number },
  ) => Promise<{ ok: boolean; text: string; error: string }>;
}

const speech = require('../../../desktop/speech-caps.cjs') as SpeechCapsModule;

function fakeChild(): FakeChild & { close: (code: number) => void } {
  const child = new EventEmitter() as FakeChild & { close: (code: number) => void };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = vi.fn();
  child.close = (code: number) => child.emit('close', code);
  return child;
}

function spawnWith(stdout: string, stderr = '', code = 0): { spawnImpl: SpawnImpl; calls: string[][] } {
  const calls: string[][] = [];
  const spawnImpl: SpawnImpl = (_exe, args) => {
    calls.push(args);
    const child = fakeChild();
    setTimeout(() => {
      if (stdout) child.stdout.emit('data', Buffer.from(stdout, 'utf8'));
      if (stderr) child.stderr.emit('data', Buffer.from(stderr, 'utf8'));
      child.close(code);
    }, 0);
    return child;
  };
  return { spawnImpl, calls };
}

describe('desktop/speech-caps.cjs — разбор вывода и скрипты', () => {
  it('parseRecognizerLines: culture|name, мусор/дубли/длина отбрасываются', () => {
    const list = speech.parseRecognizerLines(
      '\uFEFFru-RU|Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)\r\n' +
        'garbage line\n' +
        '|NoCulture\n' +
        'ru-RU|Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)\n' +
        'en-US|Microsoft Speech Recognizer 8.0 for Windows (English - US)\n' +
        'not a culture|Bad\n',
    );
    expect(list).toEqual([
      { culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' },
      { culture: 'en-US', name: 'Microsoft Speech Recognizer 8.0 for Windows (English - US)' },
    ]);
    expect(speech.parseRecognizerLines(null)).toEqual([]);
    expect(speech.parseRecognizerLines(42)).toEqual([]);
  });

  it('parseRecognizerLines: ограничивает количество и длину имени', () => {
    const lines = Array.from(
      { length: speech.MAX_RECOGNIZERS + 5 },
      (_, i) => `en-US|Rec ${i} ${'x'.repeat(300)}`,
    ).join('\n');
    const list = speech.parseRecognizerLines(lines);
    expect(list).toHaveLength(speech.MAX_RECOGNIZERS);
    expect(list[0].name.length).toBeLessThanOrEqual(120);
  });

  it('parseRecognitionOutput: склеивает строки, обрезает длину', () => {
    expect(speech.parseRecognitionOutput('\uFEFF  привет \r\n\r\n мир  \n')).toBe('привет мир');
    expect(speech.parseRecognitionOutput(undefined)).toBe('');
    expect(speech.parseRecognitionOutput('a'.repeat(speech.MAX_TEXT_LENGTH + 50)).length).toBe(speech.MAX_TEXT_LENGTH);
  });

  it('normalizeCulture: только валидные культуры', () => {
    expect(speech.normalizeCulture('ru-RU')).toBe('ru-RU');
    expect(speech.normalizeCulture('en')).toBe('en');
    expect(speech.normalizeCulture('ru-RU; Remove-Item')).toBe('');
    expect(speech.normalizeCulture(null)).toBe('');
  });

  it('buildQueryScript: ASCII-safe и вызывает InstalledRecognizers', () => {
    const script = speech.buildQueryScript();
    expect(script).toContain('System.Speech');
    expect(script).toContain('InstalledRecognizers');
    expect(/^[\x09\x0A\x0D\x20-\x7E]*$/.test(script)).toBe(true);
  });

  it('buildRecognizeScript: путь и культура только внутри base64 JSON', () => {
    const script = speech.buildRecognizeScript({ path: "C:\\Users\\Иван\\wav 't'.wav", culture: 'ru-RU' });
    expect(script).toContain('SetInputToWaveFile');
    expect(script).toContain('DictationGrammar');
    expect(script).not.toContain('Иван');
    const match = /FromBase64String\('([A-Za-z0-9+/=]+)'\)/.exec(script);
    expect(match).not.toBeNull();
    const decoded = JSON.parse(Buffer.from(match![1], 'base64').toString('utf8'));
    expect(decoded).toEqual({ path: "C:\\Users\\Иван\\wav 't'.wav", culture: 'ru-RU' });
    expect(/^[\x09\x0A\x0D\x20-\x7E]*$/.test(script)).toBe(true);
  });
});

describe('desktop/speech-caps.cjs — запуск PowerShell', () => {
  it('querySpeechRecognizers: вне Windows — честный отказ без запуска', async () => {
    const spawnImpl = vi.fn();
    const res = await speech.querySpeechRecognizers({ platform: 'linux', spawnImpl });
    expect(res).toEqual({ ok: false, recognizers: [], error: 'only-windows' });
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it('querySpeechRecognizers: 0 распознавателей — ok:true, пустой список', async () => {
    const { spawnImpl, calls } = spawnWith('', '', 0);
    const res = await speech.querySpeechRecognizers({ platform: 'win32', spawnImpl });
    expect(res).toEqual({ ok: true, recognizers: [], error: '' });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('-NoProfile');
    expect(calls[0].join(' ')).toContain('InstalledRecognizers');
  });

  it('querySpeechRecognizers: возвращает установленные распознаватели', async () => {
    const { spawnImpl } = spawnWith('ru-RU|Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)\n', '', 0);
    const res = await speech.querySpeechRecognizers({ platform: 'win32', spawnImpl });
    expect(res.ok).toBe(true);
    expect(res.recognizers).toHaveLength(1);
    expect(res.recognizers[0].culture).toBe('ru-RU');
  });

  it('querySpeechRecognizers: ошибка PowerShell — ok:false с текстом', async () => {
    const { spawnImpl } = spawnWith('', 'Add-Type : cannot load System.Speech', 1);
    const res = await speech.querySpeechRecognizers({ platform: 'win32', spawnImpl });
    expect(res.ok).toBe(false);
    expect(res.recognizers).toEqual([]);
    expect(res.error).toContain('System.Speech');
  });

  it('recognizeWavFile: требует путь и Windows', async () => {
    const spawnImpl = vi.fn();
    expect(await speech.recognizeWavFile({ filePath: '' }, { platform: 'win32', spawnImpl })).toEqual({
      ok: false,
      text: '',
      error: 'missing-path',
    });
    expect(await speech.recognizeWavFile({ filePath: 'a.wav' }, { platform: 'linux', spawnImpl })).toEqual({
      ok: false,
      text: '',
      error: 'only-windows',
    });
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it('recognizeWavFile: возвращает распознанный текст', async () => {
    const { spawnImpl, calls } = spawnWith('привет мир\n', '', 0);
    const res = await speech.recognizeWavFile(
      { filePath: 'C:\\tmp\\a.wav', culture: 'ru-RU' },
      { platform: 'win32', spawnImpl },
    );
    expect(res).toEqual({ ok: true, text: 'привет мир', error: '' });
    expect(calls[0].join(' ')).toContain('SetInputToWaveFile');
  });

  it('recognizeWavFile: ошибка движка — ok:false', async () => {
    const { spawnImpl } = spawnWith('', 'No recognizer is installed', 1);
    const res = await speech.recognizeWavFile({ filePath: 'C:\\tmp\\a.wav' }, { platform: 'win32', spawnImpl });
    expect(res.ok).toBe(false);
    expect(res.text).toBe('');
    expect(res.error).toContain('No recognizer');
  });

  it('runPowerShell: таймаут убивает процесс и возвращает timedOut', async () => {
    const spawnImpl: SpawnImpl = () => fakeChild();
    const res = await speech.runPowerShell('echo 1', { spawnImpl, timeoutMs: 10 });
    expect(res.timedOut).toBe(true);
    expect(res.code).toBe(-1);
  });
});
