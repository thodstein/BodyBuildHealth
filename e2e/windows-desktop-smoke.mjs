#!/usr/bin/env node
/**
 * windows-desktop-smoke.mjs — e2e-смоук Windows-версии (Electron) без ручного
 * запуска: стартует desktop/main.cjs на собранном dist/, проверяет загрузку
 * приложения, платформу desktop, мост window.heDesktop (сохранение файла
 * через системный диалог, backup-хранилище, планировщик уведомлений) и
 * отсутствие pageerror/критичных console-ошибок. Делает скриншот в temp.
 *
 * Запуск: npm run e2e:windows (нужен собранный dist/; в CI — после build).
 * Для упакованного exe: HE_DESKTOP_EXECUTABLE=<path> npm run e2e:windows.
 */
import { _electron as electron } from 'playwright';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const runId = `${Date.now()}-${process.pid}`;
const workDir = mkdtempSync(join(tmpdir(), 'he-desktop-smoke-'));
const userDataDir = join(workDir, 'user-data');
const savePath = join(workDir, 'smoke-report.txt');
const screenshotPath = join(tmpdir(), `he-desktop-smoke-${runId}.png`);
const failures = [];
const consoleErrors = [];
const pageErrors = [];

function check(condition, message) {
  if (condition) {
    console.log(`  ok: ${message}`);
  } else {
    failures.push(message);
    console.error(`  FAIL: ${message}`);
  }
}

const executablePath = process.env.HE_DESKTOP_EXECUTABLE || undefined;
if (!executablePath && !existsSync(join(root, 'dist', 'index.html'))) {
  console.error('[windows-desktop-smoke] нет dist/index.html — сначала выполните npm run build');
  process.exit(1);
}

// Локальный фид обновлений для e2e: release 9.9.9 + установщик (3 блока по
// 100 КиБ) + blockmap v2 + старый установщик текущей версии в userData/updates.
// Приложение в тестовом профиле качает обновление автоматически и переиспользует
// совпавшие блоки старого установщика (дифференциальная загрузка через Range);
// установка — dry-run.
const oldInstallerName = `HealthEngine-Setup-${pkg.version}-windows-x64.exe`;
const newInstallerName = 'HealthEngine-Setup-9.9.9-windows-x64.exe';
const blockSize = 100 * 1024;
const blockA = Buffer.alloc(blockSize, 0x41);
const blockB = Buffer.alloc(blockSize, 0x42);
const blockC = Buffer.alloc(blockSize, 0x43);
const oldFixtureInstaller = Buffer.concat([blockA, blockB]);
const fixtureInstaller = Buffer.concat([blockA, blockC, blockB]);
const fixtureSha = createHash('sha256').update(fixtureInstaller).digest('hex');
const makeBlockmap = (checksums, sizes) =>
  gzipSync(Buffer.from(JSON.stringify({ version: '2', files: [{ name: 'file', offset: 0, checksums, sizes }] })));
const oldBlockmap = makeBlockmap(['old-A', 'old-B'], [blockSize, blockSize]);
const newBlockmap = makeBlockmap(['old-A', 'new-C', 'old-B'], [blockSize, blockSize, blockSize]);
const updateServerStats = { rangeRequests: 0, rangeBytes: 0, fullInstallerGets: 0, blockmapGets: 0 };
const updateServer = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/releases') {
    const base = `http://127.0.0.1:${updateServer.address().port}`;
    const payload = [
      {
        tag_name: 'v9.9.9',
        body: 'Smoke update fixture',
        published_at: '2026-12-29T00:00:00Z',
        prerelease: false,
        draft: false,
        assets: [
          {
            name: newInstallerName,
            size: fixtureInstaller.length,
            digest: `sha256:${fixtureSha}`,
            browser_download_url: `${base}/${newInstallerName}`,
          },
          {
            name: 'SHA256SUMS-windows.txt',
            size: 120,
            browser_download_url: `${base}/SHA256SUMS-windows.txt`,
          },
          {
            name: `${newInstallerName}.blockmap`,
            size: newBlockmap.length,
            browser_download_url: `${base}/${newInstallerName}.blockmap`,
          },
        ],
      },
    ];
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
    return;
  }
  if (url.pathname === '/SHA256SUMS-windows.txt') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`${fixtureSha}  ${newInstallerName}\n`);
    return;
  }
  if (url.pathname.endsWith('.exe.blockmap')) {
    updateServerStats.blockmapGets += 1;
    const body =
      url.pathname === `/${newInstallerName}.blockmap`
        ? newBlockmap
        : url.pathname === `/${oldInstallerName}.blockmap`
          ? oldBlockmap
          : null;
    if (!body) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length });
    res.end(body);
    return;
  }
  if (url.pathname === `/${newInstallerName}`) {
    const rangeHeader = req.headers.range;
    const match = typeof rangeHeader === 'string' ? /^bytes=(\d+)-(\d+)$/.exec(rangeHeader.trim()) : null;
    if (match) {
      const start = Number(match[1]);
      const end = Number(match[2]);
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start ||
        end >= fixtureInstaller.length
      ) {
        res.writeHead(416);
        res.end();
        return;
      }
      const chunk = fixtureInstaller.subarray(start, end + 1);
      updateServerStats.rangeRequests += 1;
      updateServerStats.rangeBytes += chunk.length;
      res.writeHead(206, {
        'content-type': 'application/octet-stream',
        'content-length': chunk.length,
        'content-range': `bytes ${start}-${end}/${fixtureInstaller.length}`,
        'accept-ranges': 'bytes',
      });
      res.end(chunk);
      return;
    }
    updateServerStats.fullInstallerGets += 1;
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': fixtureInstaller.length,
      'accept-ranges': 'bytes',
    });
    res.end(fixtureInstaller);
    return;
  }
  res.writeHead(404);
  res.end('not found');
});
await new Promise((resolve) => updateServer.listen(0, '127.0.0.1', resolve));
const updateFeedUrl = `http://127.0.0.1:${updateServer.address().port}/releases`;
// Установщик текущей версии уже лежит в updates (как после прошлого обновления):
// из него дифференциальная загрузка копирует совпавшие блоки.
mkdirSync(join(userDataDir, 'updates'), { recursive: true });
writeFileSync(join(userDataDir, 'updates', oldInstallerName), oldFixtureInstaller);

let app;
try {
  console.log('[windows-desktop-smoke] launch', executablePath || 'electron .');
  app = await electron.launch({
    ...(executablePath ? { executablePath } : {}),
    args: executablePath ? [] : ['.'],
    cwd: root,
    env: {
      ...process.env,
      HE_DESKTOP_USER_DATA: userDataDir,
      HE_DESKTOP_UPDATE_FEED: updateFeedUrl,
      HE_DESKTOP_UPDATE_DRY_RUN: '1',
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
      NODE_ENV: 'production',
    },
    timeout: 60000,
  });
  app.process().stderr?.on('data', (chunk) => {
    const text = String(chunk).trim();
    if (text) console.log('[electron stderr]', text);
  });

  const window = await app.firstWindow({ timeout: 60000 });
  window.on('pageerror', (error) => pageErrors.push(String(error?.message || error)));
  window.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  // Даём приложению bootstrap (auth/DB/первый рендер) с запасом: ждём, пока
  // уйдёт стартовый loading-screen и отрисуется реальный экран (not just loader).
  await window.waitForFunction(
    () => {
      const app = document.getElementById('app');
      if (!app) return false;
      if (document.querySelector('.loading-screen')) return false;
      return app.innerText.trim().length > 10;
    },
    null,
    { timeout: 60000 },
  );
  await window.waitForTimeout(1500);

  const meta = await window.evaluate(() => ({
    platform: document.documentElement.dataset.platform,
    htmlClass: document.documentElement.className,
    hasDesktopBridge: Boolean(window.heDesktop?.isDesktop),
    desktopVersion: String(window.heDesktop?.version || ''),
    desktopPlatform: String(window.heDesktop?.platform || ''),
    title: document.title,
    bodyTextLength: document.body.innerText.trim().length,
    appChildCount: document.getElementById('app')?.childElementCount || 0,
  }));
  console.log('[windows-desktop-smoke] meta', JSON.stringify(meta));
  check(meta.hasDesktopBridge === true, 'preload выставил window.heDesktop.isDesktop');
  check(meta.desktopPlatform === 'win32' || meta.desktopPlatform === process.platform, 'desktop platform = win32');
  check(meta.desktopVersion === pkg.version, `версия desktop = package.json (${pkg.version})`);
  check(meta.platform === 'desktop', 'data-platform=desktop');
  check(meta.htmlClass.includes('app-desktop'), 'html.app-desktop выставлен');
  check(!meta.htmlClass.includes('app-native'), 'Windows-версия не притворяется Capacitor-нативом');
  check(meta.bodyTextLength > 10 && meta.appChildCount > 0, 'React-приложение отрендерилось');

  const info = await window.evaluate(() => window.heDesktop.getInfo());
  check(Boolean(info?.electron) && Boolean(info?.chrome), 'getInfo возвращает версии Electron/Chromium');

  // Desktop-раскладка: отдельный styles-desktop.css загружен только для desktop,
  // сайдбар слева, контент справа, без горизонтального переполнения.
  const layout = await window.evaluate(() => {
    const tabs = document.querySelector('.tabs');
    const main = document.querySelector('main');
    if (!tabs || !main) return null;
    const ts = getComputedStyle(tabs);
    const tb = tabs.getBoundingClientRect();
    const mb = main.getBoundingClientRect();
    return {
      sidebarW: Math.round(tb.width),
      sidebarX: Math.round(tb.x),
      sidebarPos: ts.position,
      sidebarDir: ts.flexDirection,
      mainX: Math.round(mb.x),
      mainW: Math.round(mb.width),
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  check(
    layout?.sidebarPos === 'fixed' &&
      layout?.sidebarDir === 'column' &&
      layout?.sidebarX === 0 &&
      layout?.sidebarW >= 220 &&
      layout?.mainX >= 220 &&
      layout?.mainW > 600,
    `desktop-сайдбар и контентная область (${JSON.stringify(layout)})`,
  );
  check(layout?.overflow === false, 'нет горизонтального переполнения окна');

  // Сворачиваемая навигация: кнопка .desktop-nav-toggle сжимает сайдбар в
  // иконочный рельс 64px и расширяет контент; состояние сохраняется.
  const toggled = await window.evaluate(() => {
    const btn = document.querySelector('.desktop-nav-toggle');
    if (!btn) return null;
    const main = document.querySelector('main');
    const tabs = document.querySelector('.tabs');
    const before = {
      sidebarW: Math.round(tabs.getBoundingClientRect().width),
      mainW: Math.round(main.getBoundingClientRect().width),
      expanded: btn.getAttribute('aria-expanded'),
      controls: btn.getAttribute('aria-controls'),
      navId: document.querySelector('nav.tabs')?.id || '',
      titles: Array.from(document.querySelectorAll('.nav-btn')).every((b) => Boolean(b.getAttribute('title'))),
    };
    btn.click();
    return before;
  });
  await window.waitForTimeout(350);
  const collapsed = await window.evaluate(() => {
    const btn = document.querySelector('.desktop-nav-toggle');
    const main = document.querySelector('main');
    const tabs = document.querySelector('.tabs');
    const span = document.querySelector('.tabs .nav-btn span');
    return {
      sidebarW: Math.round(tabs.getBoundingClientRect().width),
      mainX: Math.round(main.getBoundingClientRect().x),
      mainW: Math.round(main.getBoundingClientRect().width),
      expanded: btn?.getAttribute('aria-expanded'),
      classOn: document.documentElement.classList.contains('app-desktop-nav-collapsed'),
      stored: localStorage.getItem('he_desktop_nav_collapsed_v1'),
      spanDisplay: span ? getComputedStyle(span).display : '',
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  check(
    toggled?.expanded === 'true' &&
      toggled?.controls === 'desktop-global-nav' &&
      toggled?.navId === 'desktop-global-nav' &&
      toggled?.titles === true,
    `кнопка сворачивания навигации и aria/title (${JSON.stringify(toggled)})`,
  );
  check(
    collapsed.sidebarW >= 56 &&
      collapsed.sidebarW <= 72 &&
      Math.abs(collapsed.mainX - collapsed.sidebarW) <= 2 &&
      collapsed.mainW > (toggled?.mainW ?? 0) &&
      collapsed.expanded === 'false' &&
      collapsed.classOn === true &&
      collapsed.stored === '1' &&
      collapsed.spanDisplay === 'none' &&
      collapsed.overflow === false,
    `свёрнутый рельс 64px и расширение контента (${JSON.stringify(collapsed)})`,
  );
  // Нативное меню «Вид → Свернуть/развернуть навигацию» (Ctrl+B) шлёт he:toggle-nav.
  const menuToggled = await app.evaluate(({ Menu }) => {
    const menu = Menu.getApplicationMenu();
    if (!menu) return false;
    for (const top of menu.items) {
      const item = top.submenu?.items.find((i) => /навигац|navigation/i.test(i.label || ''));
      if (item) {
        item.click();
        return true;
      }
    }
    return false;
  });
  await window.waitForTimeout(350);
  const afterMenu = await window.evaluate(() => ({
    sidebarW: Math.round(document.querySelector('.tabs')?.getBoundingClientRect().width || 0),
    expanded: document.querySelector('.desktop-nav-toggle')?.getAttribute('aria-expanded'),
    stored: localStorage.getItem('he_desktop_nav_collapsed_v1'),
  }));
  check(
    menuToggled === true &&
      afterMenu.sidebarW >= (toggled?.sidebarW ?? 220) - 1 &&
      afterMenu.expanded === 'true' &&
      afterMenu.stored === '0',
    `меню «Вид» переключает навигацию (${JSON.stringify(afterMenu)})`,
  );

  // Precision Console: собственная строка заголовка 48px, сгруппированный
  // сайдбар, новый «Пульт» на Главной, командная палитра Ctrl+K, горячие
  // клавиши и история «назад/вперёд».
  const chrome = await window.evaluate(() => {
    const titlebar = document.querySelector('.d-titlebar');
    const tb = titlebar?.getBoundingClientRect();
    const main = document.querySelector('main');
    return {
      hasTitlebar: Boolean(titlebar),
      titlebarH: tb ? Math.round(tb.height) : 0,
      hasTrigger: Boolean(document.querySelector('.d-command-trigger')),
      groups: Array.from(document.querySelectorAll('.d-nav-group-title')).map((e) => (e.textContent || '').trim()),
      home: Boolean(document.querySelector('.d-home')),
      kpis: document.querySelectorAll('.d-kpi').length,
      mainTop: Math.round(main?.getBoundingClientRect().y || 0),
      fab: Boolean(document.querySelector('.native-fab-wrap')),
    };
  });
  check(
    chrome.hasTitlebar &&
      chrome.titlebarH === 48 &&
      chrome.hasTrigger &&
      chrome.mainTop === 48 &&
      chrome.groups.join(',') === 'Обзор,Тренировки,Здоровье,Личное' &&
      chrome.home &&
      chrome.kpis === 6 &&
      chrome.fab === false,
    `Windows-оболочка: title bar 48px, группы сайдбара, «Пульт» (${JSON.stringify(chrome)})`,
  );

  await window.keyboard.press('Control+K');
  await window.waitForTimeout(450);
  const paletteOpen = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-palette')),
    focused: Boolean(document.activeElement && document.activeElement.classList.contains('d-palette-input')),
  }));
  check(
    paletteOpen.open && paletteOpen.focused,
    `палитра команд открывается по Ctrl+K (${JSON.stringify(paletteOpen)})`,
  );
  await window.keyboard.insertText('анализ');
  await window.waitForTimeout(350);
  const paletteTop = await window.evaluate(
    () => document.querySelector('.d-palette-item.is-active .d-palette-item-title')?.textContent || '',
  );
  check(paletteTop === 'Анализы', `палитра: лучший результат запроса «анализ» первым (${paletteTop})`);
  await window.keyboard.press('Enter');
  await window.waitForTimeout(1100);
  const afterPalette = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-palette')),
    active: document.querySelector('nav.tabs [data-tab][aria-current="page"]')?.getAttribute('data-tab') || '',
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  }));
  check(
    afterPalette.open === false && afterPalette.active === 'labs' && afterPalette.desktopTab === 'labs',
    `палитра: Enter открывает «Анализы» (${JSON.stringify(afterPalette)})`,
  );

  // История: назад → Главная, вперёд → Анализы, затем Ctrl+1 возвращает домой.
  const historyButtons = await window.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('.d-titlebar-left .d-titlebar-btn'));
    return {
      count: buttons.length,
      backDisabled: buttons[0]?.hasAttribute('disabled') === true,
      forwardDisabled: buttons[1]?.hasAttribute('disabled') === true,
    };
  });
  check(
    historyButtons.count === 2 && historyButtons.backDisabled === false && historyButtons.forwardDisabled === true,
    `история: кнопка «назад» активна после перехода (${JSON.stringify(historyButtons)})`,
  );
  await window.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('.d-titlebar-left .d-titlebar-btn'));
    buttons[0]?.click();
  });
  await window.waitForTimeout(900);
  const afterBack = await window.evaluate(() => ({
    home: Boolean(document.querySelector('.d-home')),
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  }));
  check(
    afterBack.home && afterBack.desktopTab === 'home',
    `история: «назад» возвращает на Главную (${JSON.stringify(afterBack)})`,
  );
  await window.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('.d-titlebar-left .d-titlebar-btn'));
    buttons[1]?.click();
  });
  await window.waitForTimeout(900);
  const afterForward = await window.evaluate(
    () => document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  );
  check(afterForward === 'labs', `история: «вперёд» возвращает в Анализы (${afterForward})`);

  await window.keyboard.press('Control+1');
  await window.waitForTimeout(900);
  const afterHotkey = await window.evaluate(() => ({
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
    home: Boolean(document.querySelector('.d-home')),
  }));
  check(
    afterHotkey.desktopTab === 'home' && afterHotkey.home,
    `Ctrl+1 открывает Главную (${JSON.stringify(afterHotkey)})`,
  );

  await window.keyboard.press('F1');
  await window.waitForTimeout(450);
  const shortcutsOpen = await window.evaluate(() => ({
    dialog: Boolean(document.querySelector('.d-dialog')),
    title: document.querySelector('#d-shortcuts-title')?.textContent || '',
  }));
  check(
    shortcutsOpen.dialog && /Горячие клавиши/i.test(shortcutsOpen.title),
    `F1 открывает диалог горячих клавиш (${JSON.stringify(shortcutsOpen)})`,
  );
  await window.keyboard.press('Escape');
  await window.waitForTimeout(350);
  const shortcutsClosed = await window.evaluate(() => Boolean(document.querySelector('.d-dialog')));
  check(shortcutsClosed === false, 'Escape закрывает диалог горячих клавиш');

  // Цвета кнопок окна (titleBarOverlay) синхронизируются с темой; неизвестная
  // тема отклоняется, а не ломает overlay.
  const titleBarTheme = await window.evaluate(async () => {
    const light = await window.heDesktop.setTitleBarTheme('light');
    const dark = await window.heDesktop.setTitleBarTheme('dark');
    const bogus = await window.heDesktop.setTitleBarTheme('neon');
    return { light, dark, bogus };
  });
  check(
    titleBarTheme.light === true && titleBarTheme.dark === true && titleBarTheme.bogus === false,
    `title bar: тема переключается, мусор отклоняется (${JSON.stringify(titleBarTheme)})`,
  );

  // Настройки Windows-оболочки: трей и автозапуск (в тестовом профиле main не пишет реестр).
  const settingsRoundTrip = await window.evaluate(async () => {
    const initial = await window.heDesktop.getDesktopSettings();
    const off = await window.heDesktop.setDesktopSettings({ closeToTray: false });
    const on = await window.heDesktop.setDesktopSettings({ closeToTray: true });
    const loginOn = await window.heDesktop.setDesktopSettings({ startAtLogin: true });
    const loginOff = await window.heDesktop.setDesktopSettings({ startAtLogin: false });
    const after = await window.heDesktop.getDesktopSettings();
    return { initial, off, on, loginOn, loginOff, after };
  });
  let settingsDisk = null;
  try {
    settingsDisk = JSON.parse(readFileSync(join(userDataDir, 'desktop-settings.json'), 'utf8'));
  } catch {
    /* файл мог не записаться — проверит check ниже */
  }
  check(
    settingsRoundTrip.initial?.closeToTray === true &&
      settingsRoundTrip.initial?.startAtLogin === false &&
      settingsRoundTrip.off?.closeToTray === false &&
      settingsRoundTrip.on?.closeToTray === true &&
      settingsRoundTrip.loginOn?.startAtLogin === true &&
      settingsRoundTrip.loginOff?.startAtLogin === false &&
      settingsRoundTrip.after?.closeToTray === true &&
      settingsRoundTrip.after?.startAtLogin === false &&
      settingsDisk?.version === 1 &&
      settingsDisk?.closeToTray === true &&
      settingsDisk?.startAtLogin === false,
    `настройки трея/автозапуска и desktop-settings.json (${JSON.stringify(settingsDisk)})`,
  );

  // Закрытие окна при closeToTray=true прячет окно в трей, процесс живёт.
  const closedToTray = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return null;
    win.close();
    await new Promise((resolve) => setTimeout(resolve, 300));
    return {
      count: BrowserWindow.getAllWindows().length,
      visible: win.isVisible(),
      destroyed: win.isDestroyed(),
    };
  });
  check(
    closedToTray?.count === 1 && closedToTray.destroyed === false && closedToTray.visible === false,
    `закрытие окна сворачивает в трей (${JSON.stringify(closedToTray)})`,
  );
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      win.show();
      win.focus();
    }
  });
  await window.waitForTimeout(250);
  const shownAgain = await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    return { visible: win ? win.isVisible() : false };
  });
  check(shownAgain.visible === true, 'окно из трея показывается снова');

  // Wake Lock (powerSaveBlocker): включение/идемпотентность/выключение.
  const wake = await window.evaluate(async () => {
    const a = await window.heDesktop.setWakeLock(true);
    const b = await window.heDesktop.setWakeLock(true);
    const c = await window.heDesktop.setWakeLock(false);
    return { a, b, c };
  });
  check(wake.a === true && wake.b === true && wake.c === false, `powerSaveBlocker wake lock (${JSON.stringify(wake)})`);

  // Сохранение текста через системный диалог (showSaveDialog подменяем в main).
  await app.evaluate(({ dialog }, targetPath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: targetPath });
  }, savePath);
  const saved = await window.evaluate(() => window.heDesktop.saveTextFile('smoke-report.txt', 'he-desktop-smoke-ok'));
  check(saved?.saved === true && saved?.path === savePath, 'saveTextFile: диалог/запись вернули saved=true');
  check(
    existsSync(savePath) && readFileSync(savePath, 'utf8') === 'he-desktop-smoke-ok',
    'saveTextFile: файл реально записан',
  );

  await app.evaluate(({ dialog }) => {
    dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' });
  });
  const canceled = await window.evaluate(() => window.heDesktop.saveTextFile('cancel.txt', 'x'));
  check(canceled?.saved === false && canceled?.canceled === true, 'saveTextFile: отмена диалога → canceled=true');

  const backupRoundTrip = await window.evaluate(async () => {
    const ok = await window.heDesktop.writeAppDataFile('smoke-backup.json', '{"ok":true}');
    const text = await window.heDesktop.readAppDataFile('smoke-backup.json');
    return { ok, text };
  });
  check(backupRoundTrip.ok === true && backupRoundTrip.text === '{"ok":true}', 'backup-хранилище write/read');

  const scheduled = await window.evaluate(async () => {
    const once = await window.heDesktop.scheduleNotification(4242, 'Smoke', 'Once', Date.now() + 30000);
    const daily = await window.heDesktop.scheduleRecurringNotification({
      id: 4243,
      title: 'Smoke',
      body: 'Daily',
      repeat: 'daily',
      hour: 9,
      minute: 30,
    });
    const weekly = await window.heDesktop.scheduleRecurringNotification({
      id: 4244,
      title: 'Smoke',
      body: 'Weekly',
      repeat: 'weekly',
      hour: 9,
      minute: 30,
      weekday: 2,
    });
    const past = await window.heDesktop.scheduleNotification(4245, 'Smoke', 'Past', Date.now() - 1000);
    return { once, daily, weekly, past };
  });
  check(
    scheduled.once === true && scheduled.daily === true && scheduled.weekly === true,
    'планировщик: разовые/ежедневные/еженедельные',
  );
  check(scheduled.past === false, 'планировщик: отказ для прошлого времени');
  let remindersDisk = null;
  try {
    remindersDisk = JSON.parse(readFileSync(join(userDataDir, 'scheduled-notifications.json'), 'utf8'));
  } catch {
    /* отсутствие файла поймает check ниже */
  }
  const reminderItems = Array.isArray(remindersDisk?.items) ? remindersDisk.items : [];
  check(
    reminderItems.length === 3 &&
      reminderItems.some((i) => i.id === 4242 && i.kind === 'once' && i.title === 'Smoke' && Number.isFinite(i.atMs)) &&
      reminderItems.some(
        (i) => i.id === 4243 && i.kind === 'recurring' && i.repeat === 'daily' && i.hour === 9 && i.minute === 30,
      ) &&
      reminderItems.some(
        (i) => i.id === 4244 && i.kind === 'recurring' && i.repeat === 'weekly' && i.weekday === 2 && i.minute === 30,
      ),
    `напоминания сохранены в scheduled-notifications.json (${reminderItems.length})`,
  );
  // Второй экземпляр с `--fire-reminder` (как запускает Планировщик Windows):
  // пока приложение запущено, main получает second-instance и снимает разовую запись.
  const secondInstanceExit = await new Promise((resolve) => {
    const child = spawn(
      executablePath || electronBinary,
      executablePath ? ['--fire-reminder', '4242'] : ['.', '--fire-reminder', '4242'],
      {
        cwd: root,
        env: {
          ...process.env,
          HE_DESKTOP_USER_DATA: userDataDir,
          HE_DESKTOP_UPDATE_FEED: updateFeedUrl,
          HE_DESKTOP_UPDATE_DRY_RUN: '1',
          ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
          NODE_ENV: 'production',
        },
        stdio: 'ignore',
        windowsHide: true,
      },
    );
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      resolve({ code: null, timedOut: true });
    }, 20000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, timedOut: false });
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ code: null, timedOut: false, error: true });
    });
  });
  await window.waitForTimeout(1200);
  let remindersAfterSecond = null;
  try {
    remindersAfterSecond = JSON.parse(readFileSync(join(userDataDir, 'scheduled-notifications.json'), 'utf8'));
  } catch {
    /* отсутствие файла поймает check ниже */
  }
  const afterSecondItems = Array.isArray(remindersAfterSecond?.items) ? remindersAfterSecond.items : [];
  check(
    secondInstanceExit.code === 0 &&
      afterSecondItems.length === 2 &&
      !afterSecondItems.some((i) => i.id === 4242) &&
      afterSecondItems.some((i) => i.id === 4243) &&
      afterSecondItems.some((i) => i.id === 4244),
    `второй экземпляр --fire-reminder (second-instance) снимает разовое напоминание (${JSON.stringify({
      exit: secondInstanceExit,
      ids: afterSecondItems.map((i) => i.id),
    })})`,
  );
  const cancelledReminders = await window.evaluate(() => window.heDesktop.cancelNotifications([4243, 4244]));
  let remindersAfterCancel = null;
  try {
    remindersAfterCancel = JSON.parse(readFileSync(join(userDataDir, 'scheduled-notifications.json'), 'utf8'));
  } catch {
    /* отсутствие файла поймает check ниже */
  }
  const remainingReminders = Array.isArray(remindersAfterCancel?.items) ? remindersAfterCancel.items.length : -1;
  check(
    cancelledReminders === true && remainingReminders === 0,
    `отмена напоминаний очищает файл (${remainingReminders})`,
  );
  const reminderTaskStatus = await window.evaluate(() => window.heDesktop.getReminderTaskStatus());
  check(
    Boolean(reminderTaskStatus) &&
      typeof reminderTaskStatus.enabled === 'boolean' &&
      Boolean(reminderTaskStatus.status) &&
      typeof reminderTaskStatus.status.ok === 'boolean' &&
      typeof reminderTaskStatus.status.registered === 'number',
    `статус фоновых задач напоминаний (${JSON.stringify({ enabled: reminderTaskStatus?.enabled, ok: reminderTaskStatus?.status?.ok })})`,
  );
  const syncedReminders = await window.evaluate(() => window.heDesktop.syncReminderTasks());
  check(
    Boolean(syncedReminders) &&
      typeof syncedReminders.enabled === 'boolean' &&
      Boolean(syncedReminders.status) &&
      typeof syncedReminders.status.ok === 'boolean' &&
      typeof syncedReminders.status.registered === 'number',
    `ручная пересинхронизация напоминаний (${JSON.stringify({ enabled: syncedReminders?.enabled, ok: syncedReminders?.status?.ok })})`,
  );

  // Deep link `healthengine://` через второй экземпляр (как клик по ярлыку/ссылке):
  // main разбирает URL и шлёт `he:deep-link` в открытое окно.
  await window.evaluate(() => {
    window.__heDeepLinks = [];
    if (typeof window.heDesktop.onDeepLink === 'function') {
      window.heDesktop.onDeepLink((launch) => window.__heDeepLinks.push(launch));
    }
  });
  const deepLinkExit = await new Promise((resolve) => {
    const child = spawn(
      executablePath || electronBinary,
      executablePath ? ['healthengine://open?target=notes&day=1'] : ['.', 'healthengine://open?target=notes&day=1'],
      {
        cwd: root,
        env: {
          ...process.env,
          HE_DESKTOP_USER_DATA: userDataDir,
          HE_DESKTOP_UPDATE_FEED: updateFeedUrl,
          HE_DESKTOP_UPDATE_DRY_RUN: '1',
          ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
          NODE_ENV: 'production',
        },
        stdio: 'ignore',
        windowsHide: true,
      },
    );
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      resolve({ code: null, timedOut: true });
    }, 20000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, timedOut: false });
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ code: null, timedOut: false, error: true });
    });
  });
  await window.waitForTimeout(1200);
  const deepLinks = await window.evaluate(() => window.__heDeepLinks || []);
  check(
    deepLinkExit.code === 0 &&
      Array.isArray(deepLinks) &&
      deepLinks.some((l) => l && l.target === 'notes' && l.dayIndex === 1),
    `deep link healthengine://open?target=notes&day=1 доставлен в окно (${JSON.stringify({
      exit: deepLinkExit.code,
      links: deepLinks,
    })})`,
  );

  const openExtRejected = await window.evaluate(() => window.heDesktop.openExternal('file:///C:/Windows/win.ini'));
  check(openExtRejected === false, 'openExternal отклоняет не-http(s) схемы');

  // Автообновления: main сам проверяет фид, качает установщик, проверяет SHA-256
  // и подпись, затем ждёт установки при выходе/перезапуска (в e2e — dry-run).
  const updateState = await window.evaluate(async () => {
    const started = Date.now();
    let state = null;
    while (Date.now() - started < 30000) {
      state = await window.heDesktop.getUpdateState();
      if (state && (state.phase === 'ready' || state.phase === 'error')) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return state;
  });
  check(
    updateState?.phase === 'ready' &&
      updateState?.latestVersion === '9.9.9' &&
      updateState?.checksumVerified === true &&
      updateState?.canRestart === true &&
      updateState?.mandatory === true &&
      ['valid', 'unsigned', 'unknown'].includes(updateState?.signatureStatus),
    `автообновление: фид → загрузка → SHA-256 → готово (${JSON.stringify({
      phase: updateState?.phase,
      latest: updateState?.latestVersion,
      checksum: updateState?.checksumVerified,
      sig: updateState?.signatureStatus,
      err: updateState?.errorCode,
    })})`,
  );
  let updateInstallerOnDisk = false;
  try {
    const installerPath = join(userDataDir, 'updates', 'HealthEngine-Setup-9.9.9-windows-x64.exe');
    updateInstallerOnDisk =
      existsSync(installerPath) &&
      createHash('sha256').update(readFileSync(installerPath)).digest('hex') === fixtureSha;
  } catch {
    /* проверит check ниже */
  }
  check(updateInstallerOnDisk === true, 'автообновление: установщик сохранён в userData/updates и совпал по SHA-256');
  check(
    updateServerStats.rangeRequests >= 1 &&
      updateServerStats.rangeBytes === blockSize &&
      updateServerStats.fullInstallerGets === 0 &&
      updateServerStats.blockmapGets >= 2,
    `автообновление: дифференциальная загрузка — Range ${updateServerStats.rangeRequests} запрос(ов), ${updateServerStats.rangeBytes} Б из ${fixtureInstaller.length} Б (${JSON.stringify(updateServerStats)})`,
  );
  const updateActions = await window.evaluate(async () => {
    const recheck = await window.heDesktop.checkUpdate();
    const install = await window.heDesktop.installUpdate();
    return { recheckPhase: recheck?.phase, install };
  });
  check(
    updateActions.recheckPhase === 'ready' &&
      updateActions.install?.ok === true &&
      updateActions.install?.dryRun === true,
    `автообновление: повторная проверка не сбрасывает готовность, install dry-run (${JSON.stringify(updateActions)})`,
  );
  const updateHistory = await window.evaluate(() => window.heDesktop.getUpdateHistory());
  check(
    Array.isArray(updateHistory) &&
      updateHistory.some(
        (e) => e && e.phase === 'ready' && e.latestVersion === '9.9.9' && e.fromVersion === pkg.version,
      ) &&
      updateHistory.some((e) => e && e.phase === 'downloading' && e.latestVersion === '9.9.9'),
    `автообновление: история событий записана (${Array.isArray(updateHistory) ? updateHistory.length : 'n/a'})`,
  );
  check(
    Array.isArray(updateHistory) &&
      updateHistory.some((e) => e && e.phase === 'info' && /Дифференциальная загрузка/.test(String(e.message || ''))),
    'автообновление: история отметила дифференциальную загрузку',
  );
  const rollbackState = await window.evaluate(() => window.heDesktop.getUpdateRollback());
  check(
    Boolean(rollbackState) &&
      typeof rollbackState.heldVersion === 'string' &&
      (rollbackState.rollback === null ||
        (typeof rollbackState.rollback?.version === 'string' &&
          typeof rollbackState.rollback?.installerName === 'string')),
    `откат на предыдущий установщик доступен (${JSON.stringify(rollbackState)})`,
  );
  const idleSeconds = await window.evaluate(() => window.heDesktop.getIdleSeconds());
  check(
    typeof idleSeconds === 'number' && Number.isFinite(idleSeconds) && idleSeconds >= 0,
    `idle seconds для автоблокировки (${idleSeconds})`,
  );

  // Скриншот окна для визуального QA.
  await window.screenshot({ path: screenshotPath });
  console.log(`[windows-desktop-smoke] screenshot: ${screenshotPath}`);

  const size = await window.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  check(size.w >= 400 && size.h >= 500, `окно отрисовано (${size.w}x${size.h})`);

  // Runtime-пробы Windows-возможностей: WebAuthn/Windows Hello и Windows-голоса TTS.
  const platformProbe = await window.evaluate(async () => {
    let helloAvailable = false;
    try {
      const pk = window.PublicKeyCredential;
      if (pk && typeof pk.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
        helloAvailable = (await pk.isUserVerifyingPlatformAuthenticatorAvailable()) === true;
      }
    } catch {
      helloAvailable = false;
    }
    let synth = false;
    let voices = 0;
    try {
      synth = typeof window.speechSynthesis !== 'undefined';
      voices = synth ? window.speechSynthesis.getVoices().length : 0;
    } catch {
      synth = false;
      voices = 0;
    }
    return { helloAvailable, synth, voices };
  });
  console.log('[windows-desktop-smoke] platform probe', JSON.stringify(platformProbe));
  const speechCaps = await window.evaluate(() => window.heDesktop.getSpeechCapabilities());
  check(
    Boolean(speechCaps) &&
      typeof speechCaps.ok === 'boolean' &&
      Array.isArray(speechCaps.recognizers) &&
      speechCaps.recognizers.every((r) => typeof r?.culture === 'string' && typeof r?.name === 'string'),
    `диктовка: статус распознавателей Windows (${JSON.stringify(speechCaps)})`,
  );
  // Встроенный офлайн-движок tinyasr (WASM + модель en-ru-uk + VAD + воркер):
  // ассеты обязаны отдаваться приложением (app://), иначе диктовка на Windows
  // без языкового пакета «Речь Windows» не заработает.
  const tinyAsrAssets = await window.evaluate(async () => {
    const head = async (assetPath) => {
      try {
        const res = await fetch(assetPath);
        if (!res.ok) return 0;
        return (await res.arrayBuffer()).byteLength;
      } catch {
        return 0;
      }
    };
    return {
      worker: await head('tinyasr/tinyasr-worker.js'),
      wasm: await head('tinyasr/tinyasr.wasm'),
      model: await head('tinyasr/en-ru-uk.tzf.gz'),
      vad: await head('tinyasr/silero_vad.onnx.gz'),
    };
  });
  check(
    tinyAsrAssets.worker > 1000 &&
      tinyAsrAssets.wasm > 100000 &&
      tinyAsrAssets.model > 30000000 &&
      tinyAsrAssets.vad > 1000000,
    `диктовка: офлайн-ассеты tinyasr (${JSON.stringify(tinyAsrAssets)})`,
  );
  // Реальный прогон tinyasr внутри Electron: CSP (WebAssembly), blob-Worker,
  // DecompressionStream, загрузка модели en-ru-uk и инференс 1 с тишины.
  const tinyAsrRuntime = await window.evaluate(async () => {
    const fetchBuf = async (p) => {
      const r = await fetch(p);
      if (!r.ok) throw new Error(`${p}: ${r.status}`);
      return r.arrayBuffer();
    };
    const gunzip = async (ab) =>
      new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    try {
      const workerSrc = await (await fetch('tinyasr/tinyasr-worker.js')).text();
      const workerUrl = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }));
      const worker = new Worker(workerUrl);
      const waitFor = (type, id) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`timeout ${type}`)), 90000);
          const onMsg = (ev) => {
            const d = ev.data || {};
            if (d.type === 'error') {
              clearTimeout(timer);
              worker.removeEventListener('message', onMsg);
              reject(new Error(String(d.text || 'worker error')));
              return;
            }
            if (d.type === type && (id === undefined || d.id === id)) {
              clearTimeout(timer);
              worker.removeEventListener('message', onMsg);
              resolve(d);
            }
          };
          worker.addEventListener('message', onMsg);
        });
      try {
        const wasmAb = await fetchBuf('tinyasr/tinyasr.wasm');
        const vad = await gunzip(await fetchBuf('tinyasr/silero_vad.onnx.gz'));
        const model = await gunzip(await fetchBuf('tinyasr/en-ru-uk.tzf.gz'));
        const ready = waitFor('ready');
        worker.postMessage({ type: 'init', wasm: wasmAb, vad }, [wasmAb, vad]);
        await ready;
        const loaded = waitFor('loaded');
        worker.postMessage({ type: 'model', buf: model }, [model]);
        await loaded;
        const started = performance.now();
        const result = waitFor('result', 1);
        const pcm = new Float32Array(16000);
        worker.postMessage({ type: 'transcribe', id: 1, pcm, lang: 'ru' }, [pcm.buffer]);
        const res = await result;
        return {
          ok: true,
          events: Array.isArray(res.events) ? res.events.length : -1,
          ms: Math.round(performance.now() - started),
        };
      } finally {
        worker.terminate();
        URL.revokeObjectURL(workerUrl);
      }
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  });
  check(
    tinyAsrRuntime.ok === true && tinyAsrRuntime.events >= 0,
    `диктовка: tinyasr работает в Electron (${JSON.stringify(tinyAsrRuntime)})`,
  );

  // Блокировка Windows: seed localStorage с PBKDF2-хэшем PIN → reload → замок → неверный/верный PIN.
  await window.evaluate(async () => {
    const pin = '2468';
    const salt = '00112233445566778899aabbccddeeff';
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' },
      key,
      256,
    );
    const hash = Array.from(new Uint8Array(bits))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    localStorage.setItem(
      'he_desktop_lock_v1',
      JSON.stringify({
        version: 1,
        enabled: true,
        pin: { salt, hash, iterations: 100000, algo: 'PBKDF2-SHA256' },
        hello: false,
        autoLockMinutes: 15,
        updatedAt: new Date().toISOString(),
      }),
    );
  });
  await window.reload({ waitUntil: 'domcontentloaded' });
  await window
    .waitForFunction(() => Boolean(document.querySelector('[data-desktop="app-lock"]')), null, { timeout: 60000 })
    .catch(() => {});
  const lockState = await window.evaluate(() => ({
    visible: Boolean(document.querySelector('[data-desktop="app-lock"]')),
    input: Boolean(document.querySelector('[data-desktop="lock-pin"]')),
    hello: Boolean(document.querySelector('[data-desktop="lock-hello"]')),
  }));
  check(
    lockState.visible === true && lockState.input === true && lockState.hello === false,
    `замок Windows показан при старте (${JSON.stringify(lockState)})`,
  );
  if (lockState.visible && lockState.input) {
    await window.fill('[data-desktop="lock-pin"]', '0000');
    await window.click('[data-desktop="lock-submit"]');
    await window.waitForTimeout(400);
    const wrongMsg = await window.evaluate(
      () => document.querySelector('[data-desktop="lock-message"]')?.textContent || '',
    );
    check(/Неверный PIN/.test(wrongMsg), `неверный PIN отклонён (${wrongMsg.slice(0, 80)})`);
    await window.fill('[data-desktop="lock-pin"]', '2468');
    await window.click('[data-desktop="lock-submit"]');
    await window
      .waitForFunction(() => !document.querySelector('[data-desktop="app-lock"]'), null, { timeout: 15000 })
      .catch(() => {});
    const unlocked = await window.evaluate(() => ({
      locked: Boolean(document.querySelector('[data-desktop="app-lock"]')),
    }));
    check(unlocked.locked === false, 'верный PIN разблокирует приложение');
    // Скрытие/возврат окна (трей/сворачивание) снова включает замок: в Electron с
    // backgroundThrottling:false visibilitychange не срабатывает — шлём событие из main.
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win) win.hide();
    });
    await window.waitForTimeout(300);
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win) {
        win.show();
        win.focus();
      }
    });
    await window
      .waitForFunction(() => Boolean(document.querySelector('[data-desktop="app-lock"]')), null, { timeout: 15000 })
      .catch(() => {});
    const reLocked = await window.evaluate(() => ({
      locked: Boolean(document.querySelector('[data-desktop="app-lock"]')),
    }));
    check(reLocked.locked === true, 'замок повторно включается после скрытия/возврата окна');
    if (reLocked.locked) {
      await window.fill('[data-desktop="lock-pin"]', '2468');
      await window.click('[data-desktop="lock-submit"]');
      await window
        .waitForFunction(() => !document.querySelector('[data-desktop="app-lock"]'), null, { timeout: 15000 })
        .catch(() => {});
    }
    await window.evaluate(() => localStorage.removeItem('he_desktop_lock_v1'));
  }

  console.log('[windows-desktop-smoke] console errors:', consoleErrors.length);
  for (const line of consoleErrors.slice(0, 20)) console.log('  console.error:', line.slice(0, 300));
  console.log('[windows-desktop-smoke] page errors:', pageErrors.length);
  for (const line of pageErrors.slice(0, 20)) console.log('  pageerror:', line.slice(0, 300));

  if (pageErrors.length > 0) failures.push(`pageerror: ${pageErrors.join(' | ')}`);
  const criticalConsole = consoleErrors.filter(
    (line) =>
      !/Failed to load resource|net::ERR_|ERR_NAME_NOT_RESOLVED|telegram-web-app|WebSocket connection to .*supabase|Realtime/i.test(
        line,
      ),
  );
  if (criticalConsole.length > 0) failures.push(`console.error: ${criticalConsole.slice(0, 5).join(' | ')}`);

  // Фоновое напоминание при полностью закрытом приложении: headless-запуск
  // `<exe> --fire-reminder 777` показывает уведомление, снимает разовую запись и выходит.
  await app.close();
  app = null;
  await new Promise((resolve) => setTimeout(resolve, 600));
  const reminderStorePath = join(userDataDir, 'scheduled-notifications.json');
  writeFileSync(
    reminderStorePath,
    JSON.stringify({
      version: 1,
      items: [
        {
          id: 777,
          kind: 'once',
          title: 'Smoke',
          body: 'Headless reminder',
          atMs: Date.now() - 1000,
          createdAt: Date.now() - 2000,
        },
      ],
    }),
    'utf8',
  );
  const headlessResult = await new Promise((resolve) => {
    const child = spawn(
      executablePath || electronBinary,
      executablePath ? ['--fire-reminder', '777'] : ['.', '--fire-reminder', '777'],
      {
        cwd: root,
        env: {
          ...process.env,
          HE_DESKTOP_USER_DATA: userDataDir,
          HE_DESKTOP_UPDATE_FEED: updateFeedUrl,
          HE_DESKTOP_UPDATE_DRY_RUN: '1',
          ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
          NODE_ENV: 'production',
        },
        stdio: 'ignore',
        windowsHide: true,
      },
    );
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      resolve({ code: null, timedOut: true });
    }, 25000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, timedOut: false });
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ code: null, timedOut: false, error: true });
    });
  });
  let reminderItemsAfterHeadless = -1;
  try {
    const parsed = JSON.parse(readFileSync(reminderStorePath, 'utf8'));
    reminderItemsAfterHeadless = Array.isArray(parsed?.items) ? parsed.items.length : -1;
  } catch {
    /* проверит check ниже */
  }
  console.log(
    '[windows-desktop-smoke] headless reminder',
    JSON.stringify({ headlessResult, reminderItemsAfterHeadless }),
  );
  let firedCacheIds = [];
  try {
    const firedCache = JSON.parse(readFileSync(join(userDataDir, 'fired-reminders.json'), 'utf8'));
    firedCacheIds = Array.isArray(firedCache?.items) ? firedCache.items.map((i) => i.id) : [];
  } catch {
    /* проверит check ниже */
  }
  check(
    firedCacheIds.includes(777),
    `кэш сработавших напоминаний сохранён для «Отложить» (${JSON.stringify(firedCacheIds)})`,
  );
  check(
    headlessResult.code === 0 && reminderItemsAfterHeadless === 0,
    `фоновое напоминание при закрытом приложении (--fire-reminder) сняло запись (${JSON.stringify(headlessResult)})`,
  );
} catch (error) {
  failures.push(`исключение смоука: ${String(error?.stack || error)}`);
  console.error(error);
} finally {
  try {
    await app?.close();
  } catch {
    /* ignore */
  }
  try {
    await new Promise((resolve) => updateServer.close(resolve));
  } catch {
    /* ignore */
  }
  try {
    rmSync(workDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

if (failures.length > 0) {
  console.error(`[windows-desktop-smoke] FAIL (${failures.length}):`);
  for (const f of failures) console.error('  -', f);
  process.exit(1);
}
console.log('[windows-desktop-smoke] PASS');
