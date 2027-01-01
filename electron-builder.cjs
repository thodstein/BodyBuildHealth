'use strict';

/**
 * electron-builder config для Windows-версии Health Engine.
 *
 * Тот же web-билд `dist/` (офлайн-ассеты, IndexedDB, OCR, 3D), что уходят в
 * Telegram Mini App / APK / IPA, упакован в Electron-оболочку desktop/.
 * Запуск: `npm run build:windows` (scripts/build-windows.mjs).
 *
 * Артефакты (dist-windows/):
 *  • HealthEngine-Setup-<version>-windows-x64.exe — NSIS-установщик (ярлыки,
 *    деинсталлятор, выбор папки);
 *  • HealthEngine-<version>-windows-x64.zip — portable-архив.
 *
 * Подпись: WIN_CSC_LINK (путь/содержимое .pfx) + WIN_CSC_KEY_PASSWORD (или
 * CSC_LINK/CSC_KEY_PASSWORD) — electron-builder подписывает exe/установщик
 * signtool'ом (SHA-256, RFC3161 timestamp). Без переменных — неподписанная сборка.
 */
module.exports = {
  appId: 'com.healthengine.app',
  productName: 'Health Engine',
  copyright: 'Health Engine',
  directories: {
    output: 'dist-windows',
    buildResources: 'desktop/build',
  },
  files: [
    'dist/**/*',
    // W5-57: медиапак без потерь для desktop. Electron — это Chromium, он всегда
    // понимает WebP, поэтому PNG/JPG-фолбэки `<picture>` (HeroImg) в установщике
    // не нужны: остаются только .webp-версии. Ещё исключаем неиспользуемые в
    // коде арты (не ссылаются ни src/, ни ленивые чанки). Web/APK-сборка не
    // затрагивается — это только список файлов electron-builder.
    '!dist/articles-hero.png',
    '!dist/bg-profile.png',
    '!dist/hero-main.png',
    '!dist/training-hero.jpg',
    '!dist/nutrition-hero.jpg',
    '!dist/lab-hero.png',
    '!dist/pharma-hero.png',
    '!dist/profile-hero.png',
    '!dist/risk-hero.png',
    '!dist/bg-profile.jpg',
    '!dist/calc-hero.jpg',
    '!dist/calc-hero.png',
    '!dist/fertility-hero.jpg',
    '!dist/fertility-hero.png',
    '!dist/main-hero.png',
    '!dist/main-hero.webp',
    '!dist/hulk-hero.jpg',
    '!dist/hero-image.jpg',
    '!dist/support-hero.png',
    'desktop/main.cjs',
    'desktop/preload.cjs',
    'desktop/ipc-validators.cjs',
    'desktop/schedule.cjs',
    'desktop/reminder-store.cjs',
    'desktop/reminder-tasks.cjs',
    'desktop/reminder-sync-log.cjs',
    'desktop/desktop-settings.cjs',
    'desktop/updater.cjs',
    'desktop/blockmap.cjs',
    'desktop/update-history.cjs',
    'desktop/speech-caps.cjs',
    'desktop/deep-links.cjs',
    'desktop/windows-shell.cjs',
    'desktop/diagnostics-log.cjs',
    'desktop/hello-consent.cjs',
    'desktop/notification-actions.cjs',
    'desktop/build/icon.png',
    'package.json',
    '!node_modules/**/*',
  ],
  extraMetadata: {
    main: 'desktop/main.cjs',
  },
  asar: true,
  // Замер: `compression: 'maximum'` уменьшает NSIS-установщик лишь ~на 1,5%
  // (524,8 МБ против 531,0 МБ), но замедляет сборку в разы (zip 580→385 МБ —
  // вторичный артефакт). Оставляем 'normal' и обрезаем локали Electron до ru/en.
  compression: 'normal',
  electronLanguages: ['ru', 'en-US'],
  npmRebuild: false,
  nodeGypRebuild: false,
  buildDependenciesFromSource: false,
  win: {
    target: [
      { target: 'nsis', arch: ['x64'] },
      { target: 'zip', arch: ['x64'] },
    ],
    icon: 'desktop/build/icon.ico',
    artifactName: 'HealthEngine-${version}-windows-${arch}.${ext}',
    requestedExecutionLevel: 'asInvoker',
    signtoolOptions: {
      signingHashAlgorithms: ['sha256'],
      rfc3161TimeStampServer: 'http://timestamp.digicert.com',
      timeStampServer: 'http://timestamp.digicert.com',
    },
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Health Engine',
    uninstallDisplayName: 'Health Engine',
    deleteAppDataOnUninstall: false,
    runAfterFinish: true,
    // D-09/D-17: uninstall-hook чистит протокол healthengine://, задачи
    // Планировщика \HealthEngine\Reminder-* и Run-запись автозапуска
    // (данные в %APPDATA% не трогаем — deleteAppDataOnUninstall: false).
    include: 'desktop/nsis-uninstall.nsh',
    artifactName: 'HealthEngine-Setup-${version}-windows-${arch}.${ext}',
  },
};
