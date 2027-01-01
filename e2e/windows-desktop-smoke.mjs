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
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const runId = `${Date.now()}-${process.pid}`;
const workDir = mkdtempSync(join(tmpdir(), 'he-desktop-smoke-'));
const userDataDir = join(workDir, 'user-data');
const savePath = join(workDir, 'smoke-report.txt');
// D-08: в CI скриншот и сводка кладутся в каталог артефактов
// (HE_DESKTOP_SMOKE_OUT), по умолчанию — temp, как раньше.
const smokeOutDir = process.env.HE_DESKTOP_SMOKE_OUT ? resolve(process.env.HE_DESKTOP_SMOKE_OUT) : '';
if (smokeOutDir) mkdirSync(smokeOutDir, { recursive: true });
const screenshotPath = join(smokeOutDir || tmpdir(), `he-desktop-smoke-${runId}.png`);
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

/**
 * Закрывает стартовые оверлеи оболочки: онбординг первого запуска и разовую
 * панель «Что нового». Esc внутри них = «Пропустить»/«Понятно»; после
 * закрытия онбординга в localStorage остаётся `he_desktop_onboarding_v1` с doneAt.
 */
async function dismissStartupOverlays(page) {
  await page
    .waitForFunction(
      () =>
        Boolean(
          document.querySelector('.d-onboarding') ||
          document.querySelector('.d-whatsnew') ||
          document.querySelector('.d-titlebar'),
        ),
      null,
      { timeout: 10000 },
    )
    .catch(() => {});
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => ({
    onboarding: Boolean(document.querySelector('.d-onboarding')),
    whatsNew: Boolean(document.querySelector('.d-whatsnew')),
    onboardingStep: document.querySelector('.d-onboarding')?.getAttribute('data-step') || '',
  }));
  if (before.onboarding) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.d-onboarding'), null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(150);
  }
  if (await page.evaluate(() => Boolean(document.querySelector('.d-whatsnew')))) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.d-whatsnew'), null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(150);
  }
  const after = await page.evaluate(() => {
    let onboardingStorage = null;
    try {
      onboardingStorage = JSON.parse(localStorage.getItem('he_desktop_onboarding_v1') || 'null');
    } catch {
      onboardingStorage = null;
    }
    return {
      onboarding: Boolean(document.querySelector('.d-onboarding')),
      whatsNew: Boolean(document.querySelector('.d-whatsnew')),
      onboardingStorage,
    };
  });
  return { before, after, closed: after.onboarding === false && after.whatsNew === false };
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

  // Стартовые оверлеи (онбординг первого запуска / «Что нового») закрываем до
  // первых клавиатурных проверок: иначе Escape и фокус достаются оверлею.
  const startupOverlays = await dismissStartupOverlays(window);
  const overlaysClosed = startupOverlays.closed === true;
  check(
    overlaysClosed &&
      (startupOverlays.before.onboarding === false ||
        (startupOverlays.after.onboardingStorage?.version === 1 &&
          Number.isFinite(startupOverlays.after.onboardingStorage?.doneAt))),
    `стартовые оверлеи (онбординг/что нового) закрываются (${JSON.stringify({
      onboarding: startupOverlays.before.onboarding,
      onboardingStep: startupOverlays.before.onboardingStep,
      whatsNew: startupOverlays.before.whatsNew,
      onboardingDoneAt: startupOverlays.after.onboardingStorage?.doneAt ?? null,
    })})`,
  );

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
  // иконочный рельс 56px (--d-nav-rail-w) и расширяет контент; состояние сохраняется.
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
  // Ширина сайдбара меняется CSS-переходом (0.18s): ждём завершения, чтобы
  // не замерять промежуточный кадр на загруженной машине.
  await window
    .waitForFunction(
      () => {
        const tabs = document.querySelector('.tabs');
        return Boolean(tabs) && tabs.getBoundingClientRect().width < 80;
      },
      null,
      { timeout: 6000 },
    )
    .catch(() => {});
  await window.waitForTimeout(150);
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
    `свёрнутый рельс 56px и расширение контента (${JSON.stringify(collapsed)})`,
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
  await window
    .waitForFunction(
      () => {
        const tabs = document.querySelector('.tabs');
        return Boolean(tabs) && tabs.getBoundingClientRect().width > 200;
      },
      null,
      { timeout: 6000 },
    )
    .catch(() => {});
  await window.waitForTimeout(150);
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

  // Precision Glass Workspace (§11): title bar 48px + tab rail 40px = 88px,
  // рабочее пространство вкладок, сайдбар 256px, палитра Ctrl+K v2.
  const chrome = await window.evaluate(() => {
    const titlebar = document.querySelector('.d-titlebar');
    const tb = titlebar?.getBoundingClientRect();
    const rail = document.querySelector('.d-tab-rail');
    const rb = rail?.getBoundingClientRect();
    const main = document.querySelector('main');
    return {
      hasTitlebar: Boolean(titlebar),
      titlebarH: tb ? Math.round(tb.height) : 0,
      hasTrigger: Boolean(document.querySelector('.d-command-trigger')),
      navHealth: Boolean(document.querySelector('.nav-btn[data-tab="health"]')),
      navStart: Boolean(document.querySelector('.nav-btn[data-tab="start"]')),
      groups: Array.from(document.querySelectorAll('.d-nav-group-title')).map((e) => (e.textContent || '').trim()),
      home: Boolean(document.querySelector('.d-home')),
      kpis: document.querySelectorAll('.d-kpi').length,
      mainTop: Math.round(main?.getBoundingClientRect().y || 0),
      railH: rb ? Math.round(rb.height) : 0,
      railTop: rb ? Math.round(rb.y) : 0,
      tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
      workspace: document.querySelector('.d-workspace')?.getAttribute('data-panes') || '',
      ambient: Boolean(document.querySelector('.d-ambient')),
      fab: Boolean(document.querySelector('.native-fab-wrap')),
      section: document.documentElement.getAttribute('data-desktop-section') || '',
      homeDomain: getComputedStyle(document.documentElement).getPropertyValue('--g-domain').trim(),
      vectorsDisplay: (() => {
        const el = document.querySelector('.d-ambient-vectors');
        return el ? getComputedStyle(el).display : '';
      })(),
      skipHref: document.querySelector('a.d-skip-link')?.getAttribute('href') || '',
      workspaceRoot: Boolean(document.getElementById('d-workspace')),
      stdCards: document.querySelectorAll('.d-home .d-card.d-card--standard').length,
    };
  });
  check(
    chrome.hasTitlebar &&
      chrome.titlebarH === 48 &&
      chrome.hasTrigger &&
      chrome.navHealth &&
      chrome.navStart &&
      chrome.mainTop === 88 &&
      chrome.railH === 40 &&
      chrome.railTop === 48 &&
      chrome.workspace === '1' &&
      chrome.ambient &&
      chrome.groups.join(',') === 'Обзор,Тренировки,Здоровье,Личное' &&
      chrome.home &&
      chrome.kpis === 6 &&
      chrome.fab === false,
    `Windows-оболочка: title bar 48 + tab rail 40, «Пульт» (${JSON.stringify(chrome)})`,
  );
  check(chrome.tabs === 1, `лента вкладок стартует с одной «Главной» (${chrome.tabs})`);
  check(
    chrome.section === 'home' &&
      chrome.homeDomain.length > 0 &&
      chrome.vectorsDisplay !== '' &&
      chrome.vectorsDisplay !== 'none' &&
      chrome.skipHref === '#d-workspace' &&
      chrome.workspaceRoot === true &&
      chrome.stdCards >= 1,
    `Bioforge Atlas: «Пульт» — раздел home, --g-domain, векторы, skip-link и китовые карточки (${JSON.stringify({
      section: chrome.section,
      homeDomain: chrome.homeDomain,
      vectorsDisplay: chrome.vectorsDisplay,
      skipHref: chrome.skipHref,
      workspaceRoot: chrome.workspaceRoot,
      stdCards: chrome.stdCards,
    })})`,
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
  await window.waitForTimeout(450);
  const paletteTop = await window.evaluate(
    () => document.querySelector('.d-palette-item.is-active .d-palette-item-title')?.textContent || '',
  );
  check(paletteTop === 'Анализы', `палитра: лучший результат запроса «анализ» первым (${paletteTop})`);
  await window.keyboard.press('Enter');
  await window
    .waitForFunction(() => Boolean(document.querySelector('[data-desktop-hub="labs"]')), null, { timeout: 15000 })
    .catch(() => {});
  await window.waitForTimeout(500);
  const afterPalette = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-palette')),
    active: document.querySelector('nav.tabs [data-tab][aria-current="page"]')?.getAttribute('data-tab') || '',
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
    hub: Boolean(document.querySelector('[data-desktop-hub="labs"]')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    activeTabTitle: document.querySelector('.d-tab.is-active .d-tab-title')?.textContent || '',
    backDisabled: document.querySelectorAll('.d-titlebar-left .d-titlebar-btn')[0]?.hasAttribute('disabled') === true,
  }));
  check(
    afterPalette.open === false &&
      afterPalette.active === 'labs' &&
      afterPalette.desktopTab === 'labs' &&
      afterPalette.hub === true &&
      afterPalette.tabs === 2 &&
      afterPalette.activeTabTitle === 'Анализы' &&
      afterPalette.backDisabled === true,
    `палитра: Enter открывает hub «Анализы» новой вкладкой (${JSON.stringify(afterPalette)})`,
  );

  // Command Center v3: панель превью, режимы `?` (справка), `>` (действия),
  // `/` (данные) и закрытие Escape без создания новых вкладок.
  await window.keyboard.press('Control+K');
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-palette')), null, { timeout: 5000 })
    .catch(() => {});
  await window.waitForTimeout(350);
  const paletteCenterBase = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-palette')),
    withPreview: Boolean(document.querySelector('.d-palette-with-preview')),
    previewKind: document.querySelector('.d-palette-preview')?.getAttribute('data-preview-kind') || '',
    previewText: (document.querySelector('.d-palette-preview')?.textContent || '').trim(),
    live: (document.querySelector('.d-palette-live')?.textContent || '').trim(),
  }));
  await window.keyboard.insertText('?');
  await window
    .waitForFunction(() => document.querySelectorAll('.d-palette-help-row').length >= 3, null, { timeout: 4000 })
    .catch(() => {});
  await window.waitForTimeout(200);
  const paletteHelp = await window.evaluate(() => ({
    helpRows: document.querySelectorAll('.d-palette-help-row').length,
    previewKind: document.querySelector('.d-palette-preview')?.getAttribute('data-preview-kind') || '',
  }));
  await window.keyboard.press('Control+A');
  await window.keyboard.press('Backspace');
  await window
    .waitForFunction(() => (document.querySelector('.d-palette-input')?.value || '') === '', null, { timeout: 2000 })
    .catch(() => {});
  await window.keyboard.insertText('>тем');
  await window
    .waitForFunction(
      () =>
        document.querySelector('.d-palette-preview')?.getAttribute('data-preview-kind') === 'command' ||
        Boolean(document.querySelector('.d-palette-item.is-active .d-palette-item-title')),
      null,
      { timeout: 4000 },
    )
    .catch(() => {});
  await window.waitForTimeout(250);
  const paletteActions = await window.evaluate(() => ({
    query: document.querySelector('.d-palette-input')?.value || '',
    previewKind: document.querySelector('.d-palette-preview')?.getAttribute('data-preview-kind') || '',
    previewTitle: (document.querySelector('.d-palette-preview-title')?.textContent || '').trim(),
    activeTitle: (document.querySelector('.d-palette-item.is-active .d-palette-item-title')?.textContent || '').trim(),
    dataHits: document.querySelectorAll('.d-palette-kind[data-kind]').length,
    helpRows: document.querySelectorAll('.d-palette-help-row').length,
  }));
  for (let i = 0; i < 4; i += 1) await window.keyboard.press('Backspace');
  await window.waitForTimeout(100);
  await window.keyboard.insertText('/жим');
  await window
    .waitForFunction(() => document.querySelectorAll('.d-palette-kind[data-kind]').length > 0, null, {
      timeout: 8000,
    })
    .catch(() => {});
  await window.waitForTimeout(300);
  const paletteData = await window.evaluate(() => ({
    query: document.querySelector('.d-palette-input')?.value || '',
    dataKinds: Array.from(document.querySelectorAll('.d-palette-kind[data-kind]')).map((el) => ({
      kind: el.getAttribute('data-kind') || '',
      label: (el.textContent || '').trim(),
    })),
    previewKind: document.querySelector('.d-palette-preview')?.getAttribute('data-preview-kind') || '',
    groups: Array.from(document.querySelectorAll('.d-palette-group-title')).map((el) => (el.textContent || '').trim()),
    titles: Array.from(document.querySelectorAll('.d-palette-item-title')).map((el) => (el.textContent || '').trim()),
  }));
  await window.keyboard.press('Escape');
  await window.waitForFunction(() => !document.querySelector('.d-palette'), null, { timeout: 4000 }).catch(() => {});
  await window.waitForTimeout(250);
  const paletteCenterClosed = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-palette')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  }));
  check(
    paletteCenterBase.open &&
      paletteCenterBase.withPreview &&
      paletteCenterBase.previewKind.length > 0 &&
      paletteCenterBase.previewText.length > 0 &&
      paletteCenterBase.live.length > 0 &&
      paletteHelp.helpRows >= 3 &&
      paletteHelp.previewKind === 'help' &&
      paletteActions.query === '>тем' &&
      paletteActions.previewKind === 'command' &&
      paletteActions.previewTitle.length > 0 &&
      paletteActions.activeTitle.length > 0 &&
      paletteActions.dataHits === 0 &&
      paletteActions.helpRows === 0 &&
      paletteData.query === '/жим' &&
      paletteData.dataKinds.length > 0 &&
      paletteData.dataKinds.every((item) => item.kind.length > 0) &&
      paletteData.dataKinds.some((item) => item.kind === 'exercise' && /Упражнение/i.test(item.label)) &&
      paletteData.previewKind === 'data' &&
      paletteCenterClosed.open === false &&
      paletteCenterClosed.tabs === 2 &&
      paletteCenterClosed.desktopTab === 'labs',
    `Command Center: превью, режимы ?/>//, данные /жим, Escape (${JSON.stringify({
      paletteCenterBase,
      paletteHelp,
      paletteActions,
      dataKinds: paletteData.dataKinds.slice(0, 4),
      previewKind: paletteData.previewKind,
      paletteCenterClosed,
    })})`,
  );

  // Рабочие пространства: «Сохранить раскладку» из палитры → диалог имени →
  // секция workspaces в сайдбаре → удаление, чтобы не влиять на другие шаги.
  await window.keyboard.press('Control+K');
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-palette-input')), null, { timeout: 5000 })
    .catch(() => {});
  await window.waitForTimeout(300);
  await window.keyboard.insertText('расклад');
  await window
    .waitForFunction(
      () =>
        Array.from(document.querySelectorAll('.d-palette-item-title')).some((el) =>
          /Сохранить раскладку|Save workspace/i.test(el.textContent || ''),
        ),
      null,
      { timeout: 5000 },
    )
    .catch(() => {});
  await window.waitForTimeout(250);
  const workspaceCommand = await window.evaluate(() => ({
    activeTitle: (document.querySelector('.d-palette-item.is-active .d-palette-item-title')?.textContent || '').trim(),
    titles: Array.from(document.querySelectorAll('.d-palette-item-title')).map((el) => (el.textContent || '').trim()),
  }));
  const workspaceCommandActive = /Сохранить раскладку|Save workspace/i.test(workspaceCommand.activeTitle);
  if (workspaceCommandActive) {
    await window.keyboard.press('Enter');
  } else {
    await window.evaluate(() => {
      const target = Array.from(document.querySelectorAll('.d-palette-item')).find((el) =>
        /Сохранить раскладку|Save workspace/i.test(el.textContent || ''),
      );
      if (target) target.click();
    });
  }
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-dialog-input')), null, { timeout: 5000 })
    .catch(() => {});
  await window.waitForTimeout(300);
  const saveDialogOpenState = await window.evaluate(() => ({
    dialog: Boolean(document.querySelector('.d-dialog')),
    input: Boolean(document.querySelector('.d-dialog-input')),
    paletteOpen: Boolean(document.querySelector('.d-palette')),
    title: (document.querySelector('#d-workspace-save-title')?.textContent || '').trim(),
  }));
  await window.fill('.d-dialog-input', 'E2E-раскладка');
  await window.waitForTimeout(150);
  await window.keyboard.press('Enter');
  await window
    .waitForFunction(() => !document.querySelector('.d-dialog-input'), null, { timeout: 5000 })
    .catch(() => {});
  await window
    .waitForFunction(
      () =>
        Array.from(document.querySelectorAll('[data-side-section="workspaces"] .d-workspace-item')).some((el) =>
          /E2E-раскладка/.test(el.textContent || ''),
        ),
      null,
      { timeout: 5000 },
    )
    .catch(() => {});
  await window.waitForTimeout(250);
  const workspaceSaved = await window.evaluate(() => {
    let stored = null;
    try {
      stored = JSON.parse(localStorage.getItem('he_desktop_workspaces_v1') || 'null');
    } catch {
      stored = null;
    }
    const items = Array.from(document.querySelectorAll('[data-side-section="workspaces"] .d-workspace-item')).map(
      (el) => ({
        id: el.getAttribute('data-workspace-id') || '',
        name: (el.querySelector('.d-side-link-label')?.textContent || '').trim(),
        hasDelete: Boolean(el.querySelector('.d-side-link-star')),
      }),
    );
    return {
      dialogClosed: !document.querySelector('.d-dialog-input'),
      section: Boolean(document.querySelector('[data-side-section="workspaces"]')),
      items,
      storedItems: Array.isArray(stored?.items) ? stored.items.length : -1,
    };
  });
  await window.evaluate(() => {
    const item = Array.from(document.querySelectorAll('[data-side-section="workspaces"] .d-workspace-item')).find(
      (el) => /E2E-раскладка/.test(el.textContent || ''),
    );
    const del = item?.querySelector('.d-side-link-star');
    if (del) del.click();
  });
  await window
    .waitForFunction(() => !document.querySelector('[data-side-section="workspaces"]'), null, { timeout: 5000 })
    .catch(() => {});
  await window.waitForTimeout(200);
  const workspaceDeleted = await window.evaluate(() => {
    let stored = null;
    try {
      stored = JSON.parse(localStorage.getItem('he_desktop_workspaces_v1') || 'null');
    } catch {
      stored = null;
    }
    return {
      section: Boolean(document.querySelector('[data-side-section="workspaces"]')),
      storedItems: Array.isArray(stored?.items) ? stored.items.length : -1,
      tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    };
  });
  check(
    workspaceCommand.titles.some((title) => /Сохранить раскладку|Save workspace/i.test(title)) &&
      saveDialogOpenState.dialog &&
      saveDialogOpenState.input &&
      saveDialogOpenState.paletteOpen === false &&
      saveDialogOpenState.title.length > 0 &&
      workspaceSaved.dialogClosed &&
      workspaceSaved.section &&
      workspaceSaved.items.some((item) => item.name === 'E2E-раскладка' && item.hasDelete) &&
      workspaceSaved.storedItems === 1 &&
      workspaceDeleted.section === false &&
      workspaceDeleted.storedItems === 0 &&
      workspaceDeleted.tabs === 2,
    `рабочие пространства: сохранение раскладки из палитры и удаление (${JSON.stringify({
      activeTitle: workspaceCommand.activeTitle,
      viaEnter: workspaceCommandActive,
      workspaceSaved,
      workspaceDeleted,
    })})`,
  );

  // Bioforge Atlas: хаб «Анализы» — раздел labs меняет доменный тинт, скрывает
  // доменные векторы, использует заголовок кита и не показывает ошибку при
  // живых данных.
  await window
    .waitForFunction(
      (homeDomain) => getComputedStyle(document.documentElement).getPropertyValue('--g-domain').trim() !== homeDomain,
      chrome.homeDomain,
      { timeout: 3000 },
    )
    .catch(() => {});
  const atlasLabs = await window.evaluate(() => {
    const root = document.documentElement;
    const vectors = document.querySelector('.d-ambient-vectors');
    return {
      section: root.getAttribute('data-desktop-section') || '',
      domain: getComputedStyle(root).getPropertyValue('--g-domain').trim(),
      vectorsDisplay: vectors ? getComputedStyle(vectors).display : '',
      hubHeader: Boolean(document.querySelector('[data-desktop-hub="labs"].d-hub .d-page-header')),
      errorState: Boolean(document.querySelector('.d-error-state')),
    };
  });
  check(
    atlasLabs.section === 'labs' &&
      atlasLabs.domain.length > 0 &&
      atlasLabs.domain !== chrome.homeDomain &&
      atlasLabs.vectorsDisplay === 'none' &&
      atlasLabs.hubHeader === true &&
      atlasLabs.errorState === false,
    `Bioforge Atlas: хаб «Анализы» — labs-тинт, скрытые векторы, .d-page-header и без .d-error-state (${JSON.stringify({
      ...atlasLabs,
      homeDomain: chrome.homeDomain,
    })})`,
  );

  // Bioforge Glass: density bento (12 колонок, wide + summary), входы через
  // @starting-style-переходы (stagger --enter-delay) и отсутствие переполнения.
  const bioforgeHub = await window.evaluate(() => {
    const grid = document.querySelector('[data-desktop-hub="labs"] .d-hub-grid');
    const card = document.querySelector('[data-desktop-hub="labs"] .d-hub-card');
    const cs = grid ? getComputedStyle(grid) : null;
    const cardCs = card ? getComputedStyle(card) : null;
    const items = document.querySelectorAll('[data-desktop-hub="labs"] .d-hub-grid > *');
    const second = items[1] ? getComputedStyle(items[1]) : null;
    const maxDelay = second
      ? Math.max(0, ...(second.transitionDelay || '').split(',').map((raw) => parseFloat(raw.trim()) || 0))
      : 0;
    const hub = document.querySelector('[data-desktop-hub="labs"] .d-hub');
    const pane = hub?.closest('.d-pane-screen');
    const paneRight = pane ? pane.getBoundingClientRect().right : 0;
    const cardsClipped = pane
      ? Array.from(document.querySelectorAll('[data-desktop-hub="labs"] .d-hub-grid > *')).some(
          (el) => el.getBoundingClientRect().right > paneRight + 1,
        )
      : false;
    return {
      cols: cs ? cs.gridTemplateColumns.split(' ').filter(Boolean).length : 0,
      wide: Boolean(document.querySelector('[data-desktop-hub="labs"] .d-hub-card--wide')),
      summary: Boolean(document.querySelector('[data-desktop-hub="labs"] .d-hub-card--summary')),
      summaryTitle: document.querySelector('[data-desktop-hub="labs"] .d-hub-summary-title')?.textContent || '',
      summaryData: document.querySelectorAll(
        '[data-desktop-hub="labs"] .d-hub-metric, [data-desktop-hub="labs"] .d-hub-list-row, [data-desktop-hub="labs"] .d-hub-summary-empty',
      ).length,
      animProp: cardCs ? cardCs.transitionProperty : '',
      extraDelay: maxDelay,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      hubScrollOverflow:
        (hub ? hub.scrollWidth > hub.clientWidth + 1 : false) ||
        (pane ? pane.scrollWidth > pane.clientWidth + 1 : false),
      cardsClipped,
      motion: document.documentElement.getAttribute('data-motion') || '',
    };
  });
  check(
    bioforgeHub.cols === 12 &&
      bioforgeHub.wide &&
      bioforgeHub.summary &&
      bioforgeHub.summaryTitle.length > 0 &&
      bioforgeHub.summaryData > 0 &&
      bioforgeHub.animProp.includes('translate') &&
      (bioforgeHub.motion === 'reduced' || bioforgeHub.extraDelay > 0) &&
      bioforgeHub.overflow === false &&
      bioforgeHub.hubScrollOverflow === false &&
      bioforgeHub.cardsClipped === false,
    `Bioforge Glass: bento-хаб 12 колонок, summary и enter-переход (${JSON.stringify(bioforgeHub)})`,
  );

  // История вкладки: карточка хаба → подраздел внутри вкладки → назад/вперёд.
  await window.evaluate(() => {
    const card = document.querySelector('[data-desktop-hub="labs"] .d-hub-card');
    if (card) card.click();
  });
  await window
    .waitForFunction(() => !document.querySelector('[data-desktop-hub="labs"]'), null, { timeout: 15000 })
    .catch(() => {});
  await window.waitForTimeout(900);
  const afterHubCard = await window.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('.d-titlebar-left .d-titlebar-btn'));
    return {
      hubGone: !document.querySelector('[data-desktop-hub="labs"]'),
      desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
      backDisabled: buttons[0]?.hasAttribute('disabled') === true,
      forwardDisabled: buttons[1]?.hasAttribute('disabled') === true,
      tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    };
  });
  check(
    afterHubCard.hubGone &&
      afterHubCard.desktopTab === 'labs' &&
      afterHubCard.backDisabled === false &&
      afterHubCard.forwardDisabled === true &&
      afterHubCard.tabs === 2,
    `карточка хаба открывает подраздел в той же вкладке (${JSON.stringify(afterHubCard)})`,
  );
  await window.evaluate(() => document.querySelectorAll('.d-titlebar-left .d-titlebar-btn')[0]?.click());
  await window
    .waitForFunction(() => Boolean(document.querySelector('[data-desktop-hub="labs"]')), null, { timeout: 15000 })
    .catch(() => {});
  await window.waitForTimeout(500);
  const afterBack = await window.evaluate(() => ({
    hub: Boolean(document.querySelector('[data-desktop-hub="labs"]')),
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
    forwardDisabled:
      document.querySelectorAll('.d-titlebar-left .d-titlebar-btn')[1]?.hasAttribute('disabled') === true,
  }));
  check(
    afterBack.hub && afterBack.desktopTab === 'labs' && afterBack.forwardDisabled === false,
    `история вкладки: «назад» возвращает на hub (${JSON.stringify(afterBack)})`,
  );
  await window.evaluate(() => document.querySelectorAll('.d-titlebar-left .d-titlebar-btn')[1]?.click());
  await window
    .waitForFunction(() => !document.querySelector('[data-desktop-hub="labs"]'), null, { timeout: 15000 })
    .catch(() => {});
  await window.waitForTimeout(700);
  const afterForward = await window.evaluate(
    () => document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  );
  check(afterForward === 'labs', `история вкладки: «вперёд» возвращает в подраздел (${afterForward})`);

  // Крошка раздела: в подразделе .d-titlebar-crumb-btn кликабельна и возвращает на hub.
  const crumbBefore = await window.evaluate(() => {
    const btn = document.querySelector('.d-titlebar .d-titlebar-crumb-btn');
    return {
      crumb: Boolean(btn),
      label: (btn?.textContent || '').trim(),
      sub: (document.querySelector('.d-titlebar .d-titlebar-crumb-sub')?.textContent || '').trim(),
      hub: Boolean(document.querySelector('[data-desktop-hub="labs"]')),
      tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    };
  });
  await window.evaluate(() => document.querySelector('.d-titlebar .d-titlebar-crumb-btn')?.click());
  await window
    .waitForFunction(() => Boolean(document.querySelector('[data-desktop-hub="labs"]')), null, { timeout: 15000 })
    .catch(() => {});
  await window.waitForTimeout(500);
  const crumbAfter = await window.evaluate(() => ({
    hub: Boolean(document.querySelector('[data-desktop-hub="labs"]')),
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
    crumb: Boolean(document.querySelector('.d-titlebar .d-titlebar-crumb-btn')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    crumbBefore.crumb &&
      crumbBefore.label.length > 0 &&
      crumbBefore.sub.length > 0 &&
      crumbBefore.hub === false &&
      crumbBefore.tabs === 2 &&
      crumbAfter.hub &&
      crumbAfter.desktopTab === 'labs' &&
      crumbAfter.crumb === false &&
      crumbAfter.tabs === 2,
    `крошка .d-titlebar-crumb-btn в подразделе возвращает на hub (${JSON.stringify({ crumbBefore, crumbAfter })})`,
  );

  // Сайдбар: «Главная» фокусирует существующую вкладку (без дублей), затем «Анализы» — обратно.
  await window.evaluate(() => document.querySelector('.nav-btn[data-tab="home"]')?.click());
  await window.waitForTimeout(600);
  const afterHomeNav = await window.evaluate(() => ({
    active: document.querySelector('nav.tabs [data-tab][aria-current="page"]')?.getAttribute('data-tab') || '',
    home: Boolean(document.querySelector('.d-home')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    afterHomeNav.active === 'home' && afterHomeNav.home && afterHomeNav.tabs === 2,
    `сайдбар: «Главная» переключает на существующую вкладку (${JSON.stringify(afterHomeNav)})`,
  );
  await window.evaluate(() => document.querySelector('.nav-btn[data-tab="labs"]')?.click());
  await window
    .waitForFunction(() => Boolean(document.querySelector('[data-desktop-hub="labs"]')), null, { timeout: 15000 })
    .catch(() => {});
  await window.waitForTimeout(400);
  const afterLabsFocus = await window.evaluate(() => ({
    hub: Boolean(document.querySelector('[data-desktop-hub="labs"]')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    afterLabsFocus.hub && afterLabsFocus.tabs === 2,
    `сайдбар: раздел фокусируется без дублей (${JSON.stringify(afterLabsFocus)})`,
  );

  await window.keyboard.press('Control+1');
  await window.waitForTimeout(800);
  const afterHotkey = await window.evaluate(() => ({
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
    home: Boolean(document.querySelector('.d-home')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    afterHotkey.desktopTab === 'home' && afterHotkey.home && afterHotkey.tabs === 2,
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

  // Bioforge Atlas: лист настроек (Ctrl+,) — 8 разделов и сегменты внешнего
  // вида: тема (включая «Системная»), масштаб интерфейса (data-seg="uiScale") и
  // язык (data-seg="language").
  await window.keyboard.press('Control+Comma');
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-settings-sheet')), null, { timeout: 8000 })
    .catch(() => {});
  await window.waitForTimeout(350);
  const settingsSheet = await window.evaluate(() => {
    const segButtons = (name) =>
      Array.from(document.querySelectorAll(`.d-settings-sheet [data-seg="${name}"] .d-seg-btn`));
    const segLabels = (name) => segButtons(name).map((b) => (b.textContent || '').trim());
    const themeLabels = segLabels('theme');
    const uiScaleLabels = segLabels('uiScale');
    const languageLabels = segLabels('language');
    return {
      open: Boolean(document.querySelector('.d-settings-sheet')),
      navItems: document.querySelectorAll('.d-settings-sheet .d-sheet-nav-item').length,
      panel: Boolean(document.querySelector('#d-settings-panel')),
      theme: {
        exists: Boolean(document.querySelector('.d-settings-sheet [data-seg="theme"]')),
        count: themeLabels.length,
        labels: themeLabels,
        hasSystem: themeLabels.some((label) => /Системная|System/i.test(label)),
      },
      uiScale: {
        exists: Boolean(document.querySelector('.d-settings-sheet [data-seg="uiScale"]')),
        count: uiScaleLabels.length,
        labels: uiScaleLabels,
      },
      language: {
        exists: Boolean(document.querySelector('.d-settings-sheet [data-seg="language"]')),
        count: languageLabels.length,
        labels: languageLabels,
      },
      rows: {
        uiScale: Boolean(document.querySelector('.d-settings-sheet [data-settings-row="uiScale"]')),
        language: Boolean(document.querySelector('.d-settings-sheet [data-settings-row="language"]')),
      },
    };
  });
  check(
    settingsSheet.open &&
      settingsSheet.navItems === 8 &&
      settingsSheet.panel &&
      settingsSheet.theme.exists &&
      settingsSheet.theme.count === 4 &&
      settingsSheet.theme.hasSystem &&
      settingsSheet.uiScale.exists &&
      settingsSheet.uiScale.count === 5 &&
      settingsSheet.uiScale.labels.some((label) => label.includes('100%')) &&
      settingsSheet.uiScale.labels.some((label) => label.includes('200%')) &&
      settingsSheet.language.exists &&
      settingsSheet.language.count === 2 &&
      settingsSheet.rows.uiScale &&
      settingsSheet.rows.language,
    `лист настроек Ctrl+,: 8 разделов и сегменты темы/масштаба/языка (${JSON.stringify(settingsSheet)})`,
  );

  // Раздел «Клавиши»: переназначаемые сочетания (data-keybinding-key).
  const keysTab = await window.evaluate(() => {
    const tab = document.getElementById('d-settings-tab-keys');
    const label = (tab?.textContent || '').trim();
    if (tab) tab.click();
    return { found: Boolean(tab), label };
  });
  await window
    .waitForFunction(
      () => Boolean(document.querySelector('.d-settings-section[data-settings-section="keys"] .d-keybinding-key')),
      null,
      { timeout: 4000 },
    )
    .catch(() => {});
  await window.waitForTimeout(200);
  const keysSection = await window.evaluate(() => ({
    section: Boolean(document.querySelector('.d-settings-section[data-settings-section="keys"]')),
    keys: document.querySelectorAll('.d-settings-section[data-settings-section="keys"] .d-keybinding-key').length,
    groups: document.querySelectorAll('.d-settings-section[data-settings-section="keys"] .d-keybinding-group').length,
    resetAll: Boolean(document.querySelector('[data-keybinding-reset-all]')),
  }));
  check(
    keysTab.found &&
      /Клавиши|Shortcuts/i.test(keysTab.label) &&
      keysSection.section &&
      keysSection.keys >= 5 &&
      keysSection.groups >= 1 &&
      keysSection.resetAll,
    `лист настроек → «Клавиши»: строки переназначения (${JSON.stringify({ keysTab, keysSection })})`,
  );

  await window.keyboard.press('Escape');
  await window.waitForTimeout(300);
  const settingsClosed = await window.evaluate(() => Boolean(document.querySelector('.d-settings-sheet')));
  check(settingsClosed === false, 'Escape закрывает лист настроек');

  // Quick Capture (Ctrl+Shift+N): панель .d-qc-panel, разбор «вес 82,5» →
  // чип «Вес» и непустое превью, Esc закрывает и не создаёт вкладок.
  await window.keyboard.press('Control+Shift+N');
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-qc-panel')), null, { timeout: 5000 })
    .catch(() => {});
  await window.waitForTimeout(300);
  const quickOpen = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-qc-panel')),
    input: Boolean(document.querySelector('.d-qc-input')),
    focused: document.activeElement?.classList.contains('d-qc-input') === true,
  }));
  await window.keyboard.insertText('вес 82,5');
  await window
    .waitForFunction(
      () => Boolean(document.querySelector('.d-qc-chip')) && Boolean(document.querySelector('.d-qc-preview')),
      null,
      { timeout: 4000 },
    )
    .catch(() => {});
  await window.waitForTimeout(250);
  const quickParsed = await window.evaluate(() => ({
    value: document.querySelector('.d-qc-input')?.value || '',
    chip: (document.querySelector('.d-qc-chip')?.textContent || '').trim(),
    preview: (document.querySelector('.d-qc-preview')?.textContent || '').trim(),
    error: Boolean(document.querySelector('.d-qc-error')),
  }));
  await window.keyboard.press('Escape');
  await window.waitForFunction(() => !document.querySelector('.d-qc-panel'), null, { timeout: 4000 }).catch(() => {});
  await window.waitForTimeout(200);
  const quickClosed = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-qc-panel')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    quickOpen.open &&
      quickOpen.input &&
      quickOpen.focused &&
      quickParsed.value === 'вес 82,5' &&
      /Вес/i.test(quickParsed.chip) &&
      quickParsed.preview.length > 0 &&
      /82,5/.test(quickParsed.preview) &&
      quickParsed.error === false &&
      quickClosed.open === false &&
      quickClosed.tabs === 2,
    `Quick Capture Ctrl+Shift+N: панель, разбор «вес 82,5», Esc (${JSON.stringify({ quickOpen, quickParsed, quickClosed })})`,
  );

  // ── Precision Glass Workspace: вкладки, Ctrl+T/W/Shift+T, сплит, switcher ──
  await window.keyboard.press('Control+T');
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-start')), null, { timeout: 15000 })
    .catch(() => {});
  await window.waitForTimeout(450);
  const startTab = await window.evaluate(() => ({
    start: Boolean(document.querySelector('.d-start')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    activeTitle: document.querySelector('.d-tab.is-active .d-tab-title')?.textContent || '',
    recent: document.querySelectorAll('.d-start-recent').length,
  }));
  check(
    startTab.start && startTab.tabs === 3 && startTab.activeTitle === 'Старт' && startTab.recent >= 2,
    `Ctrl+T открывает вкладку «Старт» (${JSON.stringify(startTab)})`,
  );
  const startLayout = await window.evaluate(() => {
    const start = document.querySelector('.d-start');
    const pane = start?.closest('.d-pane-screen');
    const paneRight = pane ? pane.getBoundingClientRect().right : 0;
    return {
      grid: Boolean(document.querySelector('.d-start-grid')),
      cols: document.querySelectorAll('.d-start-grid > .d-start-col').length,
      chips: document.querySelectorAll('.d-start-hero-meta .d-chip').length,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      startScrollOverflow:
        (start ? start.scrollWidth > start.clientWidth + 1 : false) ||
        (pane ? pane.scrollWidth > pane.clientWidth + 1 : false),
      colsClipped: pane
        ? Array.from(document.querySelectorAll('.d-start-grid > *')).some(
            (el) => el.getBoundingClientRect().right > paneRight + 1,
          )
        : false,
    };
  });
  check(
    startLayout.grid &&
      startLayout.cols === 2 &&
      startLayout.chips >= 1 &&
      startLayout.overflow === false &&
      startLayout.startScrollOverflow === false &&
      startLayout.colsClipped === false,
    `«Старт»: плотная 2-колоночная раскладка и мета-чипы (${JSON.stringify(startLayout)})`,
  );

  await window.keyboard.press('Control+W');
  await window.waitForTimeout(600);
  const afterClose = await window.evaluate(() => ({
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    activeTitle: document.querySelector('.d-tab.is-active .d-tab-title')?.textContent || '',
  }));
  check(afterClose.tabs === 2, `Ctrl+W закрывает вкладку (${JSON.stringify(afterClose)})`);

  await window.keyboard.press('Control+Shift+T');
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-start')), null, { timeout: 15000 })
    .catch(() => {});
  await window.waitForTimeout(450);
  const afterReopen = await window.evaluate(() => ({
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    start: Boolean(document.querySelector('.d-start')),
  }));
  check(
    afterReopen.tabs === 3 && afterReopen.start,
    `Ctrl+Shift+T возвращает закрытую вкладку (${JSON.stringify(afterReopen)})`,
  );
  await window.keyboard.press('Control+W');
  await window.waitForTimeout(500);

  // Сплит: Ctrl+\ — две панели, разделитель меняет долю стрелкой, закрытие второй панели.
  await window.keyboard.press('Control+Backslash');
  await window.waitForTimeout(900);
  const splitOn = await window.evaluate(() => ({
    panes: document.querySelector('.d-workspace')?.getAttribute('data-panes') || '',
    panesDom: document.querySelectorAll('.d-pane').length,
    separator: Boolean(document.querySelector('.d-split-divider[role="separator"]')),
    value: document.querySelector('.d-split-divider')?.getAttribute('aria-valuenow') || '',
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    splitOn.panes === '2' &&
      splitOn.panesDom === 2 &&
      splitOn.separator &&
      splitOn.value === '50' &&
      splitOn.tabs === 3,
    `Ctrl+\\ включает сплит из двух панелей (${JSON.stringify(splitOn)})`,
  );
  await window.evaluate(() => document.querySelector('.d-split-divider')?.focus());
  await window.keyboard.press('ArrowRight');
  await window.waitForTimeout(300);
  const splitResized = await window.evaluate(
    () => document.querySelector('.d-split-divider')?.getAttribute('aria-valuenow') || '',
  );
  check(splitResized === '52', `разделитель сплита меняет долю стрелкой (${splitResized})`);
  await window.keyboard.press('Control+Shift+W');
  await window.waitForTimeout(700);
  const splitOff = await window.evaluate(() => ({
    panes: document.querySelector('.d-workspace')?.getAttribute('data-panes') || '',
    separator: Boolean(document.querySelector('.d-split-divider')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    splitOff.panes === '1' && splitOff.separator === false && splitOff.tabs === 3,
    `Ctrl+Shift+W закрывает вторую панель (${JSON.stringify(splitOff)})`,
  );
  await window.keyboard.press('Control+W');
  await window.waitForTimeout(500);
  const backToTwo = await window.evaluate(() => ({
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    activeTitle: document.querySelector('.d-tab.is-active .d-tab-title')?.textContent || '',
  }));
  check(backToTwo.tabs === 2, `после сплита остались две вкладки (${JSON.stringify(backToTwo)})`);

  // Ctrl+Tab switcher: удержание Ctrl показывает оверлей, отпускание активирует.
  // Счётчик keydown (для диагностики повторной доставки события на CI).
  await window.evaluate(() => {
    const w = window;
    w.__heTabKeydowns = 0;
    w.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Tab' && (e.ctrlKey || e.metaKey)) w.__heTabKeydowns += 1;
      },
      true,
    );
  });
  await window.keyboard.down('Control');
  await window.keyboard.press('Tab');
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-switcher')), null, { timeout: 5000 })
    .catch(() => {});
  await window.waitForTimeout(300);
  const switcherOpen = await window.evaluate(() => {
    let ws = null;
    try {
      ws = JSON.parse(localStorage.getItem('he_desktop_workspace_v1') || 'null');
    } catch {
      ws = null;
    }
    const tabIds = ws && ws.panes && ws.panes.p1 ? ws.panes.p1.tabIds : [];
    return {
      open: Boolean(document.querySelector('.d-switcher')),
      cards: document.querySelectorAll('.d-switcher-card').length,
      activeName: document.querySelector('.d-switcher-card.is-active .d-switcher-name')?.textContent || '',
      activeCardIndex: Array.from(document.querySelectorAll('.d-switcher-card')).findIndex((el) =>
        el.classList.contains('is-active'),
      ),
      tabKeydowns: Number(window.__heTabKeydowns || 0),
      p1: tabIds,
      p1Routes: tabIds.map((id) => (ws && ws.tabs && ws.tabs[id] ? ws.tabs[id].route.tab : '?')),
      p1Active: ws && ws.panes && ws.panes.p1 ? ws.panes.p1.activeTabId : null,
      activePane: ws ? ws.activePane : null,
    };
  });
  await window.keyboard.up('Control');
  await window.waitForTimeout(700);
  const switcherAfter = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-switcher')),
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  }));
  check(
    switcherOpen.open &&
      switcherOpen.cards === 2 &&
      switcherOpen.activeName === 'Главная' &&
      switcherAfter.open === false &&
      switcherAfter.desktopTab === 'home',
    `Ctrl+Tab: switcher и переключение на «Главную» (${JSON.stringify({ switcherOpen, switcherAfter })})`,
  );

  // Персистентность: состояние вкладок сохраняется и восстанавливается после reload.
  await window.waitForTimeout(500);
  const persisted = await window.evaluate(() => {
    try {
      const raw = localStorage.getItem('he_desktop_workspace_v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        version: parsed?.version || 0,
        tabs: Array.isArray(parsed?.panes?.p1?.tabIds) ? parsed.panes.p1.tabIds.length : 0,
        activeTab: parsed?.tabs?.[parsed?.panes?.p1?.activeTabId]?.route?.tab || '',
      };
    } catch {
      return { version: 0, tabs: 0, activeTab: '' };
    }
  });
  check(
    persisted.version === 1 && persisted.tabs === 2 && persisted.activeTab === 'home',
    `workspace сохранён в he_desktop_workspace_v1 (${JSON.stringify(persisted)})`,
  );
  await window.reload({ waitUntil: 'domcontentloaded' });
  await window.waitForTimeout(600);
  await window
    .waitForFunction(
      () => Boolean(document.querySelector('.d-workspace')) && Boolean(document.querySelector('.d-tab-rail')),
      null,
      { timeout: 60000 },
    )
    .catch(() => {});
  await window.waitForTimeout(1200);
  const restored = await window.evaluate(() => ({
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
    activeTitle: document.querySelector('.d-tab.is-active .d-tab-title')?.textContent || '',
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  }));
  check(
    restored.tabs === 2 && restored.desktopTab === 'home' && restored.activeTitle === 'Главная',
    `workspace восстановлен после reload (${JSON.stringify(restored)})`,
  );

  // После reload онбординг уже пройден, а разовая панель «Что нового» на
  // текущую версию показывается один раз — закрываем её до клавиатурных проб.
  const reloadOverlays = await dismissStartupOverlays(window);
  check(
    reloadOverlays.closed === true,
    `после reload стартовые оверлеи закрыты (${JSON.stringify({
      onboarding: reloadOverlays.before.onboarding,
      whatsNew: reloadOverlays.before.whatsNew,
      onboardingDoneAt: reloadOverlays.after.onboardingStorage?.doneAt ?? null,
    })})`,
  );

  // Стекло: выключение data-glass=off даёт непрозрачный хром без blur.
  const glassOff = await window.evaluate(() => {
    const root = document.documentElement;
    const before = root.getAttribute('data-glass');
    root.setAttribute('data-glass', 'off');
    const cs = getComputedStyle(document.querySelector('.d-titlebar'));
    const off = { bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter };
    root.setAttribute('data-glass', 'on');
    const csOn = getComputedStyle(document.querySelector('.d-titlebar'));
    const on = { bg: csOn.backgroundColor };
    root.setAttribute('data-glass', before || 'on');
    return {
      before,
      off,
      on,
      opaque: off.bg.startsWith('rgb('),
      density: root.getAttribute('data-density'),
      motion: root.getAttribute('data-motion'),
    };
  });
  check(
    (glassOff.before === 'on' || glassOff.before === 'off') &&
      (glassOff.off.blur === 'none' || glassOff.off.blur === '') &&
      glassOff.opaque === true &&
      glassOff.on.bg !== glassOff.off.bg &&
      Boolean(glassOff.density) &&
      Boolean(glassOff.motion),
    `стекло выключается (data-glass=off → непрозрачный хром) (${JSON.stringify(glassOff)})`,
  );

  // Bioforge Glass: «Пульт» — статус-чипы, KPI-метры, иконки, переходы входа
  // через @starting-style, анатомический SVG-фон.
  const bioforgeHome = await window.evaluate(() => {
    const status = document.querySelectorAll('.d-home-status .d-chip').length;
    const meters = document.querySelectorAll('.d-home-kpis .d-kpi-meter-fill').length;
    const kpis = document.querySelectorAll('.d-home-kpis .d-kpi').length;
    const tiles = document.querySelectorAll('.d-quick-btn .d-quick-icon').length;
    const headIcons = document.querySelectorAll('.d-home .d-card-icon').length;
    const grid = document.querySelector('.d-home-grid');
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
    const card = document.querySelector('.d-home-grid .d-card');
    const screen = document.querySelector('.d-pane-screen');
    const csCard = card ? getComputedStyle(card) : null;
    const csScreen = screen ? getComputedStyle(screen) : null;
    const home = document.querySelector('.d-home');
    const pane = home?.closest('.d-pane-screen');
    const paneRight = pane ? pane.getBoundingClientRect().right : 0;
    const cardsClipped = pane
      ? Array.from(document.querySelectorAll('.d-home-grid > *')).some(
          (el) => el.getBoundingClientRect().right > paneRight + 1,
        )
      : false;
    return {
      status,
      meters,
      kpis,
      tiles,
      headIcons,
      cols,
      cardAnim: csCard ? csCard.transitionProperty : '',
      screenAnim: csScreen ? csScreen.transitionProperty : '',
      art: Boolean(document.querySelector('.d-ambient svg.d-ambient-art')),
      artPaths: document.querySelectorAll(
        '.d-ambient-art path, .d-ambient-art ellipse, .d-ambient-art circle, .d-ambient-art line',
      ).length,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      homeScrollOverflow:
        (home ? home.scrollWidth > home.clientWidth + 1 : false) ||
        (pane ? pane.scrollWidth > pane.clientWidth + 1 : false),
      cardsClipped,
    };
  });
  check(
    bioforgeHome.status === 4 &&
      bioforgeHome.meters >= 4 &&
      bioforgeHome.kpis === 6 &&
      bioforgeHome.tiles === 8 &&
      bioforgeHome.headIcons >= 5 &&
      bioforgeHome.cols === 12 &&
      bioforgeHome.cardAnim.includes('translate') &&
      bioforgeHome.screenAnim.includes('opacity') &&
      bioforgeHome.art &&
      bioforgeHome.artPaths >= 60 &&
      bioforgeHome.overflow === false &&
      bioforgeHome.homeScrollOverflow === false &&
      bioforgeHome.cardsClipped === false,
    `Bioforge Glass: «Пульт» (статус-чипы, KPI-метры, иконки, анимации, фон) (${JSON.stringify(bioforgeHome)})`,
  );

  // История на вкладку: Alt+← на «Главной» не меняет корневую вкладку, а на
  // «Анализах» возвращает с подраздела на hub, не затрагивая другие вкладки.
  await window.keyboard.press('Alt+ArrowLeft');
  await window.waitForTimeout(500);
  const homeBack = await window.evaluate(() => ({
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
    home: Boolean(document.querySelector('.d-home')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    homeBack.desktopTab === 'home' && homeBack.home && homeBack.tabs === 2,
    `Alt+← на Главной не меняет корневую вкладку (${JSON.stringify(homeBack)})`,
  );
  await window.evaluate(() => {
    const tab = Array.from(document.querySelectorAll('.d-tab-rail .d-tab')).find(
      (el) => el.getAttribute('data-section') === 'labs',
    );
    if (tab) tab.click();
  });
  await window.waitForTimeout(700);
  const labsBefore = await window.evaluate(() => ({
    hub: Boolean(document.querySelector('[data-desktop-hub="labs"]')),
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  }));
  await window.keyboard.press('Alt+ArrowLeft');
  await window.waitForTimeout(600);
  const labsBack = await window.evaluate(() => ({
    hub: Boolean(document.querySelector('[data-desktop-hub="labs"]')),
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
    home: Boolean(document.querySelector('.d-home')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  await window.keyboard.press('Alt+ArrowRight');
  await window.waitForTimeout(600);
  const labsForward = await window.evaluate(() => ({
    hub: Boolean(document.querySelector('[data-desktop-hub="labs"]')),
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
  }));
  check(
    labsBefore.hub &&
      labsBefore.desktopTab === 'labs' &&
      labsBack.hub === false &&
      labsBack.desktopTab === 'labs' &&
      labsBack.home === false &&
      labsBack.tabs === 2 &&
      labsForward.hub &&
      labsForward.desktopTab === 'labs',
    `история на вкладку: Alt+←/→ в «Анализах» не трогают другую вкладку (${JSON.stringify({ labsBefore, labsBack, labsForward })})`,
  );

  // Персист сплита: включить, reload, проверить восстановление, закрыть.
  await window.keyboard.press('Control+Backslash');
  await window.waitForTimeout(700);
  await window.reload({ waitUntil: 'domcontentloaded' });
  await window.waitForTimeout(600);
  await window
    .waitForFunction(
      () => Boolean(document.querySelector('.d-workspace')) && Boolean(document.querySelector('.d-tab-rail')),
      null,
      { timeout: 60000 },
    )
    .catch(() => {});
  await window.waitForTimeout(1000);
  const splitRestored = await window.evaluate(() => ({
    panes: document.querySelector('.d-workspace')?.getAttribute('data-panes') || '',
    separator: Boolean(document.querySelector('.d-split-divider[role="separator"]')),
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    splitRestored.panes === '2' && splitRestored.separator === true,
    `сплит восстанавливается после reload (${JSON.stringify(splitRestored)})`,
  );
  const splitReloadOverlays = await dismissStartupOverlays(window);
  check(
    splitReloadOverlays.closed === true,
    `после reload со сплитом стартовые оверлеи не мешают (${JSON.stringify({
      onboarding: splitReloadOverlays.before.onboarding,
      whatsNew: splitReloadOverlays.before.whatsNew,
    })})`,
  );
  await window.keyboard.press('Control+Shift+W');
  await window.waitForTimeout(600);

  // Reduced-motion: data-motion=reduced отключает переходы (≈0с).
  const reducedMotion = await window.evaluate(() => {
    const root = document.documentElement;
    const before = root.getAttribute('data-motion');
    const tab = document.querySelector('.d-tab');
    const parse = (el) => {
      if (!el) return 1;
      const raw = (getComputedStyle(el).transitionDuration || '0s').split(',')[0].trim();
      return raw.endsWith('ms') ? parseFloat(raw) / 1000 : parseFloat(raw);
    };
    const parseAnim = (el) => {
      if (!el) return 1;
      const raw = (getComputedStyle(el).transitionDuration || '0s').split(',')[0].trim();
      return raw.endsWith('ms') ? parseFloat(raw) / 1000 : parseFloat(raw);
    };
    const animEl = document.querySelector('.d-pane-screen');
    root.setAttribute('data-motion', 'reduced');
    const reduced = parse(tab);
    const reducedAnim = parseAnim(animEl);
    root.setAttribute('data-motion', before || 'full');
    const normal = parse(tab);
    return { before, reduced, normal, reducedAnim };
  });
  check(
    (reducedMotion.before === 'full' || reducedMotion.before === 'reduced') &&
      reducedMotion.reduced <= 0.001 &&
      reducedMotion.reducedAnim <= 0.001 &&
      reducedMotion.normal > 0.01,
    `reduced-motion отключает переходы (${JSON.stringify(reducedMotion)})`,
  );

  // Поиск по данным в палитре: продукт из FOOD_DB находится с бейджем типа и
  // открывает «Питание» (маршрут из desktop-data-search).
  await window.keyboard.press('Control+K');
  await window.waitForTimeout(400);
  await window.keyboard.insertText('налим');
  await window
    .waitForFunction(() => Boolean(document.querySelector('.d-palette-kind')), null, { timeout: 8000 })
    .catch(() => {});
  await window.waitForTimeout(500);
  const dataSearch = await window.evaluate(() => ({
    kinds: Array.from(document.querySelectorAll('.d-palette-kind')).map((e) => (e.textContent || '').trim()),
    rows: Array.from(document.querySelectorAll('.d-palette-item-title')).map((e) => (e.textContent || '').trim()),
    active: document.querySelector('.d-palette-item.is-active .d-palette-item-title')?.textContent || '',
  }));
  check(
    dataSearch.kinds.length > 0 && dataSearch.rows.some((row) => /налим/i.test(row)) && dataSearch.active.length > 0,
    `палитра ищет по данным (${JSON.stringify(dataSearch)})`,
  );
  await window.keyboard.press('Enter');
  await window.waitForTimeout(1100);
  const afterDataHit = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-palette')),
    desktopTab: document.querySelector('main')?.getAttribute('data-desktop-tab') || '',
    tabs: document.querySelectorAll('.d-tab-rail .d-tab').length,
  }));
  check(
    afterDataHit.open === false && afterDataHit.desktopTab === 'nutrition',
    `выбор найденного продукта открывает «Питание» (${JSON.stringify(afterDataHit)})`,
  );

  // Ctrl+F: панель поиска по странице (Electron findInPage через IPC).
  await window.keyboard.press('Control+F');
  await window.waitForTimeout(500);
  const findBar = await window.evaluate(() => ({
    open: Boolean(document.querySelector('.d-findbar')),
    api: typeof window.heDesktop?.findInPage === 'function',
    focused: document.activeElement?.classList.contains('d-findbar-input') === true,
  }));
  await window.keyboard.press('Escape');
  await window.waitForTimeout(300);
  const findClosed = await window.evaluate(() => Boolean(document.querySelector('.d-findbar')));
  check(
    findBar.open && findBar.api && findBar.focused && findClosed === false,
    `Ctrl+F: панель поиска по странице (${JSON.stringify({ findBar, findClosed })})`,
  );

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
    // Запас на холодный старт Electron под нагрузкой (на свободной машине
    // headless-выход ~5–8 с; 25 с иногда не хватало при параллельных прогонах).
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      resolve({ code: null, timedOut: true });
    }, 45000);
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

if (smokeOutDir) {
  try {
    const summaryPath = join(smokeOutDir, 'smoke-summary.json');
    writeFileSync(
      summaryPath,
      JSON.stringify(
        {
          ok: failures.length === 0,
          runId,
          failures,
          consoleErrors: consoleErrors.slice(0, 50),
          pageErrors: pageErrors.slice(0, 50),
          screenshot: screenshotPath,
          finishedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      'utf8',
    );
    console.log(`[windows-desktop-smoke] summary: ${summaryPath}`);
  } catch (error) {
    console.error('[windows-desktop-smoke] не удалось записать smoke-summary.json:', error);
  }
}

if (failures.length > 0) {
  console.error(`[windows-desktop-smoke] FAIL (${failures.length}):`);
  for (const f of failures) console.error('  -', f);
  process.exit(1);
}
console.log('[windows-desktop-smoke] PASS');
