'use strict';

/**
 * desktop-hardening-guard.test.cjs — регрессионные guard-проверки исходников
 * desktop-оболочки по D-09/D-10/D-11/D-13/D-14/D-15/D-16/D-17/D-18/D-19/D-20/D-21
 * и сохранности guard-needle'ов tools/he-verify/src/desktop_ci.rs.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const mainSrc = read('desktop/main.cjs');
const preloadSrc = read('desktop/preload.cjs');
const updaterSrc = read('desktop/updater.cjs');
const builderSrc = read('electron-builder.cjs');
const nsisSrc = read('desktop/nsis-uninstall.nsh');
const bridgeSrc = read('src/core/desktop-bridge.ts');

describe('desktop hardening guard: D-15/D-04 (IPC)', () => {
  it('все ipcMain.handle идут через createIpcGate/handle; сырой только he:get-info-sync', () => {
    expect(mainSrc).toContain('ipcValidators.createIpcGate');
    expect(mainSrc).not.toMatch(/ipcMain\.handle\(/);
    expect(mainSrc).toMatch(/ipcMain\.on\('he:get-info-sync'/);
    expect(mainSrc).toContain('const handleTrusted = ipcGate.handle;');
    expect(mainSrc).toMatch(/handleTrusted\(\s*'he:save-file'/);
    expect(mainSrc).toMatch(/handleTrusted\(\s*'he:app-data-write'/);
    expect(mainSrc).toMatch(/handleTrusted\(\s*'he:print-html'/);
    expect(mainSrc).toMatch(/handleTrusted\(\s*'he:install-update'/);
    expect(mainSrc).toMatch(/handleTrusted\(\s*'he:speech-recognize'/);
  });

  it('дублирующий канал he:set-global-shortcut удалён (D-21) из main/preload/bridge целиком', () => {
    expect(mainSrc).not.toMatch(/(?:ipcMain\.handle|handleTrusted|\bhandle)\(\s*'he:set-global-shortcut'/);
    expect(mainSrc).not.toContain('he:set-global-shortcut');
    expect(mainSrc).toContain('he:set-ui-zoom');
    expect(preloadSrc).not.toContain('setGlobalShortcut');
    expect(preloadSrc).not.toContain('he:set-global-shortcut');
    expect(bridgeSrc).not.toContain('setGlobalShortcut');
    expect(bridgeSrc).not.toContain('export async function desktopSetGlobalShortcut');
    expect(bridgeSrc).not.toContain('export async function desktopSetUiZoom');
    expect(bridgeSrc).not.toContain('export const setUiZoom');
  });
});

describe('desktop hardening guard: D-16 (CSP)', () => {
  it('CSP строится с hash инлайн-скриптов, без eval/unsafe-inline в script-src и без широких схем в connect-src', () => {
    expect(mainSrc).toContain('CONTENT_SECURITY_POLICY');
    expect(mainSrc).toContain('extractInlineScriptHashes');
    expect(mainSrc).toContain('buildContentSecurityPolicy');
    expect(mainSrc).toContain('STATIC_ASSET_CSP');
    expect(mainSrc).not.toContain('unsafe-eval');
    expect(mainSrc).not.toContain('https: http: ws: wss:');
    expect(mainSrc).not.toContain('https://telegram.org');
    expect(mainSrc).toContain('STATIC_CSP_EXTENSIONS');
  });
});

describe('desktop hardening guard: D-14 (popup)', () => {
  it('setWindowOpenHandler всегда deny, без overrideBrowserWindowOptions', () => {
    expect(mainSrc).toContain('setWindowOpenHandler');
    expect(mainSrc).toContain('classifyWindowOpen');
    expect(mainSrc).not.toContain('overrideBrowserWindowOptions');
    expect(mainSrc).not.toContain("action: 'allow'");
  });
});

describe('desktop hardening guard: D-13/D-20 (мультиокно, тема, nativeTheme)', () => {
  it('события lock/visibility/update/desktop-command рассылаются во все окна', () => {
    expect(mainSrc).toContain("broadcastToWindows(mainWindow, contentWindows, 'he:lock-now')");
    expect(mainSrc).toContain("broadcastToWindows(mainWindow, contentWindows, 'he:system-lock')");
    expect(mainSrc).toContain("broadcastToWindows(mainWindow, contentWindows, 'he:update-status'");
    expect(mainSrc).toContain("broadcastToWindows(mainWindow, contentWindows, 'he:desktop-command'");
    expect(mainSrc).not.toContain("mainWindow.webContents.send('he:lock-now')");
    expect(mainSrc).not.toContain("mainWindow.webContents.send('he:update-status'");
    expect(mainSrc).not.toContain("mainWindow.webContents.send('he:system-lock')");
    expect(mainSrc).not.toContain("mainWindow.webContents.send('he:desktop-command'");
    expect(mainSrc).toContain('saveContentWindowState');
    expect(mainSrc).toContain('loadContentWindowState');
    expect(mainSrc).toMatch(/win\.on\('hide', \(\) => notifyWindowVisibility\(win, 'hidden'\)\)/);
  });

  it('тема overlay/фона применяется ко всем окнам и синхронизируется с nativeTheme', () => {
    expect(mainSrc).toContain('applyTitleBarThemeToWindow');
    expect(mainSrc).toContain('setTitleBarOverlay');
    expect(mainSrc).toContain('windowBackgroundForTheme');
    expect(mainSrc).toContain("nativeTheme.on('updated'");
    expect(mainSrc).toContain('refreshSystemThemeWindows');
    expect(mainSrc).toContain('resolveSystemWindowTheme');
  });
});

describe('desktop hardening guard: D-10/D-11 (обновления и откат)', () => {
  it('скачивание и откат используют политику издателя и sidecar SHA/подписи', () => {
    expect(mainSrc).toContain('evaluatePublisherPolicy');
    expect(mainSrc).toContain('writeInstallerMeta');
    expect(mainSrc).toContain('verifyRollbackInstaller');
    expect(mainSrc).toContain("diagLog('rollback-rejected'");
    expect(mainSrc).toContain('checksumVerified === true');
    expect(updaterSrc).toContain('443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B');
    expect(updaterSrc).toContain('HE_DESKTOP_REQUIRE_SIGNED');
  });
});

describe('desktop hardening guard: D-17/D-09 (деинсталляция и Планировщик)', () => {
  it('main использует unregisterAllReminderTasks/planRestoreReminderScheduler', () => {
    expect(mainSrc).toContain('unregisterAllReminderTasks');
    expect(mainSrc).toContain('planRestoreReminderScheduler');
  });

  it('electron-builder подключает NSIS uninstall-hook и не хранит пароль сертификата', () => {
    expect(builderSrc).toContain("include: 'desktop/nsis-uninstall.nsh'");
    expect(builderSrc).toContain('desktop/ipc-validators.cjs');
    expect(builderSrc).not.toContain('certificatePassword:');
    expect(builderSrc).not.toContain('certificatePassword =');
  });

  it('NSIS hook чистит протокол, Run-запись и задачи Планировщика, но не данные APPDATA', () => {
    expect(nsisSrc).toContain('!macro customUnInstall');
    expect(nsisSrc).toContain('DeleteRegKey HKCU "Software\\Classes\\healthengine"');
    expect(nsisSrc).toContain('Software\\Microsoft\\Windows\\CurrentVersion\\Run');
    expect(nsisSrc).toContain('"Health Engine"');
    expect(nsisSrc).toContain('Get-ScheduledTask');
    expect(nsisSrc).toContain('Unregister-ScheduledTask');
    expect(nsisSrc).not.toContain('RMDir /r "$APPDATA"');
    expect(nsisSrc).not.toContain('Delete "$APPDATA');
  });
});

describe('desktop hardening guard: D-18 (crashReporter и диагностика)', () => {
  it('crashReporter запускается локально до ready, дампы в userData/crashes, диалог перезагрузки подключён', () => {
    expect(mainSrc).toContain('crashReporter.start(');
    expect(mainSrc).toContain('uploadToServer: false');
    expect(mainSrc).toContain("app.setPath('crashDumps'");
    expect(mainSrc).toContain('buildCrashDialogContent');
    expect(mainSrc).toContain('listCrashDumps');
    expect(mainSrc).toContain('webContents.reload()');
    expect(mainSrc).toContain('unresponsive');
  });
});

describe('desktop hardening guard: D-19/D-21 (старт, печать, zoom, атомарная запись)', () => {
  it('window-state и печать: атомарная запись, randomUUID, лимит HTML, zoom вторичных окон', () => {
    expect(mainSrc).toContain('writeFileAtomicSync');
    expect(mainSrc).toContain('crypto.randomUUID()');
    expect(mainSrc).not.toMatch(/he-print-\$\{Date\.now\(\)\}-\$\{Math\.random/);
    expect(mainSrc).toContain('MAX_PRINT_HTML_BYTES');
    expect(mainSrc).toContain('currentUiZoomPercent');
    expect(mainSrc).toContain('setZoomFactor(currentUiZoomPercent / 100)');
    expect(mainSrc).toContain('backgroundThrottling: true');
    expect(mainSrc).toContain('isInstallerMetaFresh');
    expect(mainSrc).toContain('verifyCachedOrFreshInstaller');
  });
});

describe("desktop hardening guard: guard-needle'ы tools/he-verify/src/desktop_ci.rs", () => {
  const mainNeedles = [
    'protocol.registerSchemesAsPrivileged',
    'protocol.handle',
    'contextIsolation: true',
    'nodeIntegration: false',
    'sandbox: true',
    'setWindowOpenHandler',
    'he:save-file',
    'he:schedule-notification',
    'he:schedule-recurring-notification',
    'he:print-html',
    'he:get-update-state',
    'he:get-update-history',
    'he:check-update',
    'he:install-update',
    'he:get-update-rollback',
    'he:install-rollback',
    'he:update-status',
    'he:get-reminder-task-status',
    'he:sync-reminder-tasks',
    'he:speech-caps',
    'he:speech-recognize',
    'he:consume-deep-link',
    'he:deep-link',
    'setAsDefaultProtocolClient',
    'he:get-idle-seconds',
    'he:system-lock',
    'he:lock-now',
    'he:toggle-nav',
    'he:find-in-page',
    'he:stop-find-in-page',
    'found-in-page',
    'findInPage',
    'stopFindInPage',
    'CmdOrCtrl+B',
    'he:get-desktop-settings',
    'he:set-desktop-settings',
    'he:set-wake-lock',
    'he:set-titlebar-theme',
    'he:window-visibility',
    'windows-shell.cjs',
    "titleBarStyle: 'hidden'",
    'titleBarOverlay',
    'setTitleBarOverlay',
    'applyJumpList',
    'applyTaskbarProgress',
    'reminder-store.cjs',
    'reminder-tasks.cjs',
    'reminder-sync-log.cjs',
    'updater.cjs',
    'notification-actions.cjs',
    'update-history.cjs',
    'speech-caps.cjs',
    'deep-links.cjs',
    'desktop-settings.cjs',
    'scheduled-notifications.json',
    'update-history.json',
    'update-rollback-hold.json',
    'estimateRequiredDiskBytes',
    'checkDiskSpace',
    'powerSaveBlocker',
    'setLoginItemSettings',
    'new Tray',
    'setPermissionRequestHandler',
    'verifyAuthenticode',
    'fetchChecksum',
    'he:set-ui-zoom',
    'he:diag-bundle',
    'he:diag-open-folder',
    'he:hello-availability',
    'he:hello-verify',
    'he:open-new-window',
    'he:window-route',
    'he:desktop-command',
    'applyThumbarButtons',
    'applyOverlayIcon',
  ];

  it("desktop/main.cjs сохраняет все guard-needle'ы", () => {
    for (const needle of mainNeedles) {
      expect(mainSrc, `main.cjs: нет «${needle}»`).toContain(needle);
    }
    expect(mainSrc).toContain('CONTENT_SECURITY_POLICY');
  });

  it("desktop/updater.cjs сохраняет guard-needle'ы", () => {
    for (const needle of [
      'sha256File',
      'verifyChecksum',
      'verifyAuthenticode',
      'installerArgs',
      'isAllowedInstallerUrl',
      'isAllowedDownloadFinalUrl',
      'fetchChecksum',
      'downloadInstaller',
      'fetchReleaseFeed',
      'blockmap.cjs',
      'isAllowedBlockmapUrl',
      'estimateRequiredDiskBytes',
      'checkDiskSpace',
      'disk-space',
      '--updated',
      '/S',
    ]) {
      expect(updaterSrc, `updater.cjs: нет «${needle}»`).toContain(needle);
    }
    expect(updaterSrc).not.toContain('rejectUnauthorized: false');
  });

  it("desktop/preload.cjs сохраняет guard-needle'ы, без мёртвого setGlobalShortcut и без Node API", () => {
    expect(preloadSrc).toContain('setUiZoom');
    expect(preloadSrc).not.toContain('setGlobalShortcut');
    expect(preloadSrc).not.toContain("require('node:fs')");
  });
});
