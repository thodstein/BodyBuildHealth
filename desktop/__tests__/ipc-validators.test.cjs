'use strict';

/**
 * ipc-validators.test.cjs — чистые валидаторы IPC/аргументов desktop-оболочки
 * (D-04/D-15/D-16/D-18): origin/доверие sender'а, gate IPC, имена файлов,
 * URL/zoom/HTML/маршруты, CSP с hash'ами инлайн-скриптов, диалог краша.
 */

const crypto = require('node:crypto');

const {
  RENDERER_CONNECT_HOSTS,
  STATIC_ASSET_CSP,
  isAppOriginUrl,
  isTrustedIpcSenderEvent,
  createIpcGate,
  safeFileName,
  backupFileName,
  validateSaveFilePayload,
  isAllowedExternalUrl,
  normalizeExternalUrl,
  isAllowedUiZoom,
  validatePrintHtmlPayload,
  normalizeWindowRoute,
  classifyWindowOpen,
  extractInlineScriptHashes,
  buildContentSecurityPolicy,
  buildCrashDialogContent,
  normalizeWindowBoundsState,
  validateFindInPagePayload,
  normalizeFindAction,
} = require('../ipc-validators.cjs');

function makeEvent(url, options = {}) {
  return {
    sender: {
      isDestroyed: () => options.destroyed === true,
      getURL: () => (options.getUrlThrows ? thrower() : url),
    },
    senderFrame: options.frameUrl === undefined ? { url } : { url: options.frameUrl },
  };
}

function thrower() {
  throw new Error('destroyed');
}

describe('ipc-validators: origin и доверие IPC', () => {
  it('isAppOriginUrl принимает только точный origin app://healthengine.local', () => {
    expect(isAppOriginUrl('app://healthengine.local/index.html')).toBe(true);
    expect(isAppOriginUrl('app://healthengine.local/')).toBe(true);
    expect(isAppOriginUrl('app://healthengine.local.evil/index.html')).toBe(false);
    expect(isAppOriginUrl('https://healthengine.local/')).toBe(false);
    expect(isAppOriginUrl('about:blank')).toBe(false);
    expect(isAppOriginUrl('')).toBe(false);
    expect(isAppOriginUrl(null)).toBe(false);
  });

  it('isTrustedIpcSenderEvent проверяет senderFrame, фолбэк на getURL и уничтоженный sender', () => {
    expect(isTrustedIpcSenderEvent(makeEvent('app://healthengine.local/a'))).toBe(true);
    expect(isTrustedIpcSenderEvent(makeEvent('app://healthengine.local/a', { frameUrl: '' }))).toBe(true);
    expect(isTrustedIpcSenderEvent(makeEvent('app://evil.local/'))).toBe(false);
    expect(isTrustedIpcSenderEvent(makeEvent('app://healthengine.local/a', { destroyed: true }))).toBe(false);
    // frame уничтожен/пуст → берём URL самого sender'а
    expect(isTrustedIpcSenderEvent(makeEvent('app://healthengine.local/a', { frameUrl: 'https://evil.test/' }))).toBe(
      false,
    );
    expect(isTrustedIpcSenderEvent(null)).toBe(false);
  });

  it('createIpcGate: доверенный проходит, чужой получает deny, on игнорирует чужих', () => {
    const handlers = new Map();
    const listeners = new Map();
    const fakeIpc = {
      handle(channel, fn) {
        handlers.set(channel, fn);
      },
      on(channel, fn) {
        listeners.set(channel, fn);
      },
    };
    const trustedUrls = new Set(['app://healthengine.local/index.html']);
    const gate = createIpcGate({
      ipcMain: fakeIpc,
      isTrusted: (event) => trustedUrls.has(event && event.sender && event.sender.getURL()),
      defaultDeny: { ok: false, error: 'forbidden' },
    });
    let calls = 0;
    gate.handle('he:test', (event, value) => {
      calls += 1;
      return { echo: value };
    });
    gate.handle('he:custom-deny', () => true, false);
    let onCalls = 0;
    gate.on('he:event', () => {
      onCalls += 1;
    });

    const trusted = { sender: { getURL: () => 'app://healthengine.local/index.html' } };
    const foreign = { sender: { getURL: () => 'https://evil.example/' } };
    expect(handlers.get('he:test')(trusted, 42)).toEqual({ echo: 42 });
    expect(handlers.get('he:test')(foreign, 42)).toEqual({ ok: false, error: 'forbidden' });
    expect(handlers.get('he:custom-deny')(foreign)).toBe(false);
    expect(calls).toBe(1);

    listeners.get('he:event')(trusted);
    listeners.get('he:event')(foreign);
    expect(onCalls).toBe(1);
  });

  it('createIpcGate требует ipcMain и валидные аргументы', () => {
    expect(() => createIpcGate({})).toThrow(TypeError);
    const fakeIpc = { handle() {}, on() {} };
    const gate = createIpcGate({ ipcMain: fakeIpc, isTrusted: () => true });
    expect(() => gate.handle('', () => {})).toThrow(TypeError);
    expect(() => gate.handle('he:x', 'not-a-function')).toThrow(TypeError);
    expect(() => gate.on('', () => {})).toThrow(TypeError);
  });
});

describe('ipc-validators: файлы, URL, zoom, печать', () => {
  it('safeFileName/backupFileName чистят путь и запрещённые символы', () => {
    expect(safeFileName('C:\\Users\\me\\report?.pdf')).toBe('report_.pdf');
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('', 'fallback.txt')).toBe('fallback.txt');
    expect(safeFileName('..', 'fb.txt')).toBe('fb.txt');
    expect(backupFileName('my backup (1).json')).toBe('my_backup_1_.json');
    expect(backupFileName('')).toBe('backup.json');
  });

  it('validateSaveFilePayload проверяет data/размер/encoding/имя', () => {
    expect(validateSaveFilePayload(null)).toEqual({ ok: false, error: 'Нет данных для сохранения' });
    expect(validateSaveFilePayload({ data: 123 })).toEqual({ ok: false, error: 'Нет данных для сохранения' });
    expect(validateSaveFilePayload({ data: '12345' }, { maxBytes: 3 })).toEqual({
      ok: false,
      error: 'Файл слишком большой',
    });
    expect(validateSaveFilePayload({ suggestedName: 'a.txt', data: 'hi' })).toEqual({
      ok: true,
      fileName: 'a.txt',
      encoding: 'utf8',
      data: 'hi',
    });
    expect(validateSaveFilePayload({ suggestedName: 'x.png', encoding: 'base64', data: 'AA==' })).toEqual({
      ok: true,
      fileName: 'x.png',
      encoding: 'base64',
      data: 'AA==',
    });
  });

  it('normalizeExternalUrl пропускает только https/mailto/tel/ms-settings', () => {
    expect(isAllowedExternalUrl('https://example.com/a')).toBe(true);
    expect(isAllowedExternalUrl('mailto:a@b.c')).toBe(true);
    expect(isAllowedExternalUrl('tel:+123')).toBe(true);
    expect(isAllowedExternalUrl('ms-settings:speech')).toBe(true);
    expect(isAllowedExternalUrl('ms-settings:speech', { allowMsSettings: false })).toBe(false);
    expect(isAllowedExternalUrl('file:///C:/Windows/win.ini')).toBe(false);
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(normalizeExternalUrl('  https://example.com  ')).toBe('https://example.com');
    expect(normalizeExternalUrl('https://example.com', { allowMsSettings: false })).toBe('https://example.com');
    expect(normalizeExternalUrl('javascript:alert(1)')).toBe('');
    expect(normalizeExternalUrl(null)).toBe('');
  });

  it('isAllowedUiZoom принимает только допустимые проценты', () => {
    expect(isAllowedUiZoom(100)).toBe(true);
    expect(isAllowedUiZoom(125)).toBe(true);
    expect(isAllowedUiZoom(133)).toBe(false);
    expect(isAllowedUiZoom('125')).toBe(false);
    expect(isAllowedUiZoom(Number.NaN)).toBe(false);
    expect(isAllowedUiZoom(120, [100, 120])).toBe(true);
  });

  it('validatePrintHtmlPayload требует HTML и соблюдает лимит', () => {
    expect(validatePrintHtmlPayload({})).toEqual({ ok: false, error: 'Нет HTML для печати' });
    expect(validatePrintHtmlPayload({ html: '' })).toEqual({ ok: false, error: 'Нет HTML для печати' });
    expect(validatePrintHtmlPayload({ html: '<p>x</p>' }, { maxBytes: 2 })).toEqual({
      ok: false,
      error: 'HTML для печати слишком большой',
    });
    expect(validatePrintHtmlPayload({ html: '<p>x</p>' })).toEqual({ ok: true, html: '<p>x</p>' });
  });
});

describe('ipc-validators: маршруты и popup-окна', () => {
  const allowedTabs = new Set(['notes', 'training']);

  it('normalizeWindowRoute валидирует tab/subTab/title', () => {
    expect(normalizeWindowRoute({ tab: 'notes', subTab: 'all', title: 'Заметки' }, { allowedTabs })).toEqual({
      tab: 'notes',
      subTab: 'all',
      title: 'Заметки',
    });
    expect(normalizeWindowRoute({ tab: 'hacked' }, { allowedTabs })).toBeNull();
    expect(normalizeWindowRoute({ tab: 'notes', subTab: 'x'.repeat(121) }, { allowedTabs })).toBeNull();
    expect(normalizeWindowRoute({ tab: 'notes', title: 'x'.repeat(81) }, { allowedTabs })).toBeNull();
    expect(normalizeWindowRoute(null, { allowedTabs })).toBeNull();
    expect(normalizeWindowRoute({ tab: 'notes', subTab: 5 }, { allowedTabs })).toBeNull();
  });

  it('classifyWindowOpen всегда запрещает popup (D-14)', () => {
    expect(classifyWindowOpen('https://example.com')).toEqual({
      action: 'deny',
      externalUrl: 'https://example.com',
      reason: 'external',
    });
    expect(classifyWindowOpen('mailto:a@b.c')).toEqual({
      action: 'deny',
      externalUrl: 'mailto:a@b.c',
      reason: 'external',
    });
    expect(classifyWindowOpen('about:blank')).toEqual({ action: 'deny', externalUrl: '', reason: 'internal' });
    expect(classifyWindowOpen('')).toEqual({ action: 'deny', externalUrl: '', reason: 'internal' });
    expect(classifyWindowOpen('app://healthengine.local/index.html')).toEqual({
      action: 'deny',
      externalUrl: '',
      reason: 'internal',
    });
    expect(classifyWindowOpen('javascript:alert(1)')).toEqual({ action: 'deny', externalUrl: '', reason: 'blocked' });
  });
});

describe('ipc-validators: CSP (D-16)', () => {
  it('extractInlineScriptHashes считает SHA-256 инлайн-скриптов и игнорирует src/json', () => {
    const inline = 'console.log("hi");';
    const html = `<html><head>
      <script>${inline}</script>
      <script src="/assets/index.js"></script>
      <script type="application/json">{"a":1}</script>
      <script>   </script>
    </head></html>`;
    const expected = `'sha256-${crypto.createHash('sha256').update(inline, 'utf8').digest('base64')}'`;
    expect(extractInlineScriptHashes(html)).toEqual([expected]);
    expect(extractInlineScriptHashes('')).toEqual([]);
    expect(extractInlineScriptHashes(null)).toEqual([]);
  });

  it('buildContentSecurityPolicy: без unsafe-eval и inline в script-src, connect-src allowlist', () => {
    const policy = buildContentSecurityPolicy({
      inlineScriptHashes: ["'sha256-AAAA='", 'bad hash', "'unsafe-inline'"],
      connectHosts: RENDERER_CONNECT_HOSTS,
    });
    expect(policy).not.toContain('unsafe-eval');
    const scriptSrc = policy.split('; ').find((part) => part.startsWith('script-src '));
    expect(scriptSrc).toBe("script-src 'self' app: 'sha256-AAAA='");
    expect(scriptSrc).not.toContain('unsafe-inline');
    expect(scriptSrc).not.toContain('telegram.org');
    const connectSrc = policy.split('; ').find((part) => part.startsWith('connect-src '));
    expect(connectSrc).toContain('https://*.supabase.co');
    expect(connectSrc).toContain('https://api.github.com');
    expect(connectSrc).toContain('https://body-build-health.vercel.app');
    expect(connectSrc).toContain('https://search.openfoodfacts.org');
    expect(connectSrc).not.toMatch(/(^|\s)https:(\s|$)/);
    expect(connectSrc).not.toMatch(/(^|\s)http:(\s|$)/);
    expect(connectSrc).not.toMatch(/(^|\s)wss?:(\s|$)/);
    expect(policy).toContain("style-src 'self' 'unsafe-inline' app:");
    expect(policy).toContain("object-src 'none'");
    expect(STATIC_ASSET_CSP).toContain("default-src 'none'");
  });
});

describe('ipc-validators: окна и краш (D-18)', () => {
  it('normalizeWindowBoundsState валидирует геометрию окна', () => {
    expect(normalizeWindowBoundsState({ width: 1280, height: 860, x: 10, y: 20, isMaximized: true })).toEqual({
      width: 1280,
      height: 860,
      x: 10,
      y: 20,
      isMaximized: true,
    });
    expect(
      normalizeWindowBoundsState({ width: 300, height: 200, x: 0, y: 0 }, { minWidth: 420, minHeight: 520 }),
    ).toBeNull();
    expect(normalizeWindowBoundsState({ width: 500, height: 600, x: Number.NaN, y: 0 })).toBeNull();
    expect(normalizeWindowBoundsState({ width: 20000, height: 600, x: 0, y: 0 })).toBeNull();
    expect(normalizeWindowBoundsState(null)).toBeNull();
  });

  it('buildCrashDialogContent: перезагрузка предлагается для crash/oom, но не для clean-exit/killed', () => {
    const crashed = buildCrashDialogContent({ reason: 'crashed', exitCode: 11 }, { locale: 'ru-RU' });
    expect(crashed.offerReload).toBe(true);
    expect(crashed.options.buttons[0]).toBe('Перезагрузить окно');
    expect(crashed.options.defaultId).toBe(0);
    expect(buildCrashDialogContent({ reason: 'oom', exitCode: 9 }, { locale: 'en-US' }).options.buttons[0]).toBe(
      'Reload window',
    );
    expect(buildCrashDialogContent({ reason: 'clean-exit' }, { locale: 'ru' }).offerReload).toBe(false);
    expect(buildCrashDialogContent({ reason: 'killed' }, { locale: 'ru' }).offerReload).toBe(false);
    expect(buildCrashDialogContent({ reason: 'crashed' }, { locale: 'ru', isQuitting: true }).offerReload).toBe(false);
    expect(buildCrashDialogContent(null, {}).exitCode).toBe(0);
  });

  it('validateFindInPagePayload/normalizeFindAction нормализуют поиск по странице', () => {
    expect(validateFindInPagePayload({ text: '  вес ' })).toEqual({
      ok: true,
      text: 'вес',
      forward: true,
      findNext: false,
    });
    expect(validateFindInPagePayload({ text: '', forward: false })).toEqual({ ok: false, text: '' });
    expect(validateFindInPagePayload({ text: 'x'.repeat(201) })).toEqual({ ok: false, text: '' });
    const allowed = new Set(['clearSelection', 'keepSelection', 'activateSelection']);
    expect(normalizeFindAction('keepSelection', allowed)).toBe('keepSelection');
    expect(normalizeFindAction('bogus', allowed)).toBe('clearSelection');
  });
});
