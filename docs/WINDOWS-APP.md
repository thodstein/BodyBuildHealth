# Windows (10/11 x64) — отдельная сборка Health Engine

Тот же `src/` и тот же web-билд `dist/`, что у Telegram Mini App, APK и IPA.
Четвёртый артефакт — нативное приложение Windows в Electron-оболочке `desktop/`
с NSIS-установщиком и portable ZIP. Собирается отдельно (`npm run build:windows`
и workflow `windows-build`) и не меняет Android/iOS/web.

| Что | Где |
|---|---|
| Electron-оболочка | `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/schedule.cjs` |
| Иконка | `desktop/build/icon.ico`, `desktop/build/icon.png` (генерит `scripts/build-windows-icon.mjs`) |
| Конфиг упаковки | `electron-builder.cjs` |
| Скрипт сборки | `scripts/build-windows.mjs` (`npm run build:windows`) |
| Workflow | `.github/workflows/windows-build.yml` (windows-latest) |
| Платформа в коде | `AppPlatform = 'desktop'` (`src/core/app-platform.ts`, `isDesktopApp()`) |
| Мост нативных возможностей | `window.heDesktop` (`src/core/desktop-bridge.ts`, preload) |
| Обновления | `src/ui/native/DesktopUpdateBanner.tsx` + `src/core/app-updater.ts` (`windowsUrl`, `pickWindowsAsset`) |
| E2E-смоук | `e2e/windows-desktop-smoke.mjs` (`npm run e2e:windows`) |
| Guard | `npm run verify:windows-ci` (`he-verify windows-ci`, Rust) |
| App id | `com.healthengine.app`, productName `Health Engine` |
| Минимальная ОС | Windows 10/11 x64 |

## 1. Собрать локально (Windows)

```powershell
npm ci
npm run build:windows
```

`scripts/build-windows.mjs`:
1. генерирует `desktop/build/icon.ico` (7 размеров) и `icon.png` (512×512);
2. запускает `npm run build` с `VITE_APP_DESKTOP=1` и `VITE_APP_PLATFORM=desktop`
   — Vite вырезает внешний `telegram-web-app.js` и не регистрирует PWA/SW;
3. запускает electron-builder: **NSIS-установщик + portable ZIP (x64)** в `dist-windows/`.

Артефакты:

- `dist-windows/HealthEngine-Setup-<версия>-windows-x64.exe` — установщик
  (выбор папки, ярлыки на рабочем столе и в меню «Пуск», деинсталлятор,
  данные в `%APPDATA%\Health Engine` при удалении не стираются);
- `dist-windows/HealthEngine-<версия>-windows-x64.zip` — portable-архив;
- `dist-windows/win-unpacked/` — распакованное приложение (для отладки/смоука).

Флаги: `--skip-web` (не пересобирать `dist`, использовать готовый),
`--dir` (только `win-unpacked`), `--publish` (разрешить публикацию из
electron-builder; в CI публикует workflow, по умолчанию `--publish never`).

### Выбор стека

`desktop/` — **Electron 45 + electron-builder 26**: Chromium того же порядка,
что WebView на Android/iOS, поэтому `dist/` c IndexedDB, Tesseract OCR, MediaPipe,
WebGL/Three.js, PDF.js и локальными ассетами работает без переписывания кода.
`@capacitor-community/electron` не используется: его версия 5.x ориентирована
на старые Capacitor и не покрывает Capacitor 8 плагины. Tauri потребовал бы
Rust-тулчейн и другой WebView (WebView2) с иным поведением worker'ов/WASM и
переписывания нативного слоя. Capacitor-код (Android/iOS) не затронут:
Windows — отдельная платформа `desktop`.

## 2. Как устроена оболочка

- **Протокол `app://healthengine.local`** (зарегистрирован как `standard`,
  `secure`, `supportFetchAPI`, `corsEnabled`, `stream`): отдаёт файлы из `dist/`
  с MIME, `Accept-Ranges` (видео/аудио), SPA-фолбэком на `index.html` и защитой
  от path traversal. `file://` намеренно не используется — иначе приложение
  приняло бы себя за Capacitor WebView (`isCapacitorNative()` проверяет
  `file:`-протокол).
- **CSP** на HTML-ответах: `default-src 'self' app: data: blob: https:`, worker'ы
  и WASM разрешены (`'unsafe-eval'`, `blob:`, `data:`), сеть — только https/http
  для API (Supabase/Vercel/GitHub) и ws/wss для realtime.
- **Изоляция renderer'а**: `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: true`, `webSecurity: true`; внешние ссылки и `window.open` на
  http(s) уходят в системный браузер, внутренние `about:blank`-попапы (печать)
  разрешены в отдельном окне без preload/Node. `<webview>` запрещён.
- **Мост `window.heDesktop`** (`desktop/preload.cjs`, через `contextBridge`):
  - `getInfo()` — версия приложения/Electron/Chromium, ОС, путь данных;
  - `saveTextFile` / `saveBinaryFile` — системный диалог «Сохранить как»
    (используется в `apk-share.ts` для CSV/JSON/HTML/PNG/PDF-отчётов и в
    `native-bridge.saveTextFile`), запись в выбранный путь;
  - `writeAppDataFile` / `readAppDataFile` — JSON-бэкапы в
    `%APPDATA%\Health Engine\backups`;
  - `notify`, `scheduleNotification`, `scheduleRecurringNotification`,
    `cancelNotifications` — нативные уведомления Windows и планировщик в
    main-процессе (разовые, ежедневные, еженедельные; id-диапазоны те же, что
    у Capacitor LocalNotifications);
  - `printHtml` — печать/PDF через системный диалог печати (скрытое окно);
  - `openExternal`, `openDataFolder`, `downloadAndInstallUpdate`,
    `onUpdateProgress`, `onCheckUpdates`.
  - Renderer не получает Node API; IPC валидирует аргументы, схемы URL и имена
    файлов (`safeFileName`, только `https` для обновлений, только
    `http/https/mailto/tel` для внешних ссылок).
- **Платформа**: `detectAppPlatform()` возвращает `desktop` при наличии
  `window.heDesktop` (или `VITE_APP_PLATFORM=desktop`), класс на `<html>` —
  `app-desktop`; `isNativeApp()` остаётся только для APK/iOS (стили и гейты
  Capacitor-плагинов не включаются). `AppConfig('desktop')` — локальный
  профиль, `device-local` синк, полный набор фич. Service Worker и PWA-баннер в
  desktop не регистрируются, старые SW чистятся.
- **Меню**: Файл (открыть папку данных, выход), Правка, Вид (обновить,
  масштаб, полный экран; DevTools только в dev-режиме), Справка (проверить
  обновления, о программе). Один экземпляр приложения; состояние и размер окна
  сохраняются в `%APPDATA%\Health Engine\window-state.json`.

### 2.1. Оптимизация экранов под Windows (отдельно от APK/iOS)

`src/styles-desktop.css` подключается динамически из `src/main.tsx` **только**
при `platform === 'desktop'` (отдельный CSS-чанк Vite; APK/iOS/web его не
загружают). Все селекторы обязаны начинаться с `html.app-desktop` — это
проверяет `npm run verify:windows-ci` (Rust guard: нет нескоупленных правил,
нет статического импорта в `main.tsx`, нет сырых accent-hex).

Что меняется только в Windows-версии (при ширине окна ≥ 900px):

- **Боковая навигация** 224px (240px на ≥ 1500px) вместо нижнего мобильного
  дока: вертикальный список вкладок с брендом `HEALTH ENGINE` и подписью
  `Windows desktop`, hover/active-состояния, бейджи; `main` получает
  `transform: translateZ(0)`, поэтому все внутренние `position: fixed`
  экраны/оверлеи приложения автоматически живут в контентной области справа
  от сайдбара, а не перекрывают его.
- **Сворачиваемая навигация (только Windows)**: кнопка `.desktop-nav-toggle`
  вверху справа (или «Вид → Свернуть / развернуть навигацию», `Ctrl+B`)
  сжимает сайдбар в иконочный рельс 64px — контентная область сразу
  расширяется на +160px (при 1440px: 1216 → 1376px), подписи скрываются,
  остаются иконки с `title`/`aria-label`, бейдж-точки; повторный клик/`Ctrl+B`
  возвращает панель. Выбор запоминается в `localStorage`
  (`he_desktop_nav_collapsed_v1`). Логика — в отдельном desktop-only чанке
  `src/core/desktop-shell.ts` (динамический импорт из `main.tsx` только при
  `platform === 'desktop'`), кнопка создаётся вне React-дерева; пункт меню
  шлёт IPC `he:toggle-nav` через `window.heDesktop.onToggleNav`. При ширине
  окна < 900px кнопка скрыта, работает штатный мобильный нижний док.
- **Hero-экраны всех разделов** (Тренинг, Питание, Лаборатория, Риски,
  Фарма, Поддержка, Главная, Профиль): полноразмерный постер вынесен
  отдельным слоем справа (`object-fit: contain`, высота `calc(100% - 32px)`,
  ничего не обрезается — портретные 9:16 и квадрат видны целиком),
  а левая часть страницы под контентом заполняется размытой копией того же
  постера (`::before`, `background-size: cover`, blur 46px, затемняющий
  градиент слева) — фон в тон каждому разделу, без пустого чёрного поля;
  контент выровнен по верху (не «висит посередине»);
  карточки разделов — сетка 2×N, крупная типографика `clamp(32–44px)`,
  читаемые описания без обрезки clamp'ом, hover карточек. На главной русский
  заголовок/подзаголовок скрыт: как в APK, заголовок — английский
  `Anabolic Insight / More information. Fewer mistakes.` с самого постера
  (`hero-main.webp`), плюс быстрый доступ.
- **Контентные экраны**: ограничена ширина контента (1320–1400px) и заданы
  отступы 28/32/40px; увеличены заголовки/микро-лейблы; подняты шрифты
  полей ввода; тонкие скроллбары; обновлены `.labs-bottomtabs` (плавающий
  док), верхние панели разделов (резерв справа под Sync/EN), `pharma-head`,
  `nutrition-tabs-head/body`, `labs-body`, `risk-body`, support- и
  training-контент, статьи.
- **Нативное меню/хоткеи** (`Ctrl+C/V`, масштаб, полный экран, F5) остаются
  из Electron; при сужении окна < 900px включается штатная мобильная
  web-раскладка, чтобы окно можно было использовать и в узком виде.
- **APK и iOS не затронуты**: их разметка/контент не менялись, мобильные
  стили (`styles-native*.css`) не переопределяются — desktop-правила не
  попадают в их бандлы и не матчятся без класса `html.app-desktop`.

## 3. Паритет с Android/iOS и честные ограничения

Работает на Windows так же, как в web/APK (тот же `dist/`):

- локальные данные (IndexedDB/localStorage) в `%APPDATA%\Health Engine`,
  облачный синк устройства (`dev_<uuid>`, те же `VITE_SUPABASE_*` секреты на
  сборке), офлайн-ассеты (OCR-модели, MediaPipe, 3D, каталог медиа);
- импорт CSV/XLSX/JSON/PDF/фото (системные файловые диалоги Chromium),
  экспорт CSV/JSON/HTML/PNG/PDF (CSV/JSON/HTML/PNG — через диалог сохранения
  или загрузку Chromium; HTML-печать/PDF — системный диалог печати);
- OCR (Tesseract WASM локально), фото/этикетки/штрихкоды по изображению,
  лабораторные бланки, 3D/WebGL (Three.js), биомеханика, все планировщики;
- уведомления и напоминания (заметки/задачи/тренер, ежедневные/еженедельные)
  через main-процесс — работают, **пока приложение запущено** (в том числе
  свёрнуто на панель задач; `backgroundThrottling: false`);
- обновления: при старте (раз в сутки) и по «Справка → Проверить обновления»
  приложение смотрит GitHub Releases, берёт ассет `windowsUrl`
  (`HealthEngine-Setup-*-windows-x64.exe`), скачивает установщик с прогрессом
  в `%TEMP%\HealthEngine-Update`, запускает его и закрывается.

Осознанные ограничения (не баги сборки):

- **Фон после закрытия приложения.** В отличие от Android/iOS (системный
  планировщик), на Windows напоминания не сработают, если приложение полностью
  закрыто; для фоновых напоминаний окно должно быть запущено (можно свернуть).
- **Мобильные интеграции.** Health Connect/HealthKit (`@capgo/capacitor-health`),
  нативный MLKit-сканер, виджеты рабочего стола, `LiveUpdate` OTA-бандлы и
  пуш-токены — только мобильные платформы. На Windows остаются веб-сценарии:
  выбор фото/файла, ручной ввод/поиск штрихкода, синк и установщик обновлений.
- **Часть каналов напоминаний.** Ядро уведомлений (заметки/задачи/тренер,
  параметры, курс) и расписания `native-bridge` работают через планировщик
  main-процесса; мобильные движки ББ-авто/TA/единоборств и дневника поддержки,
  завязанные на Capacitor LocalNotifications напрямую, на Windows ведут себя
  как web-превью (честный статус в UI, без фоновой доставки).
- **Блокировка входа и биометрия.** Экран блокировки (`NativeAppLock`) и
  карточка биометрии включаются только в APK (`isNativeApp()`), на Windows они
  не активны. WebAuthn-фолбэк есть в `native-bridge`, но для `app://`-origin
  Windows Hello не гарантирован.
- **Только мобильные функции (на Windows отключены/ведут себя как web).**
  Health Connect/HealthKit (`@capgo/capacitor-health`), импорт веса в
  здоровье, виджеты рабочего стола и их синк, FCM-пуш-токены, нативный
  MLKit-сканер штрихкодов, нативная запись видео подхода, нативный
  оффлайн-диктофон HeSpeech (остаётся Web Speech API, если доступен),
  тактильная отдача, аппаратная кнопка «Назад» и свайпы вкладок,
  `LiveUpdate` OTA и Service Worker/PWA-установка (Electron обновляется
  установщиком); каналы напоминаний ББ-авто/силовых/единоборств и дневника
  поддержки на Capacitor LocalNotifications работают как web-превью.
- **Wake Lock.** Экран во время тренировки не блокируется от засыпания
  (`useWakeLock` — только Capacitor).
- **Камера.** Съёмка идёт через системный файловый диалог (`<input type=file>`);
  отдельного окна веб-камеры для записи видео подхода нет.
- **Видео/PDF-ссылки** открываются в системном браузере; встроенные
  PDF-просмотрщики продолжают работать локально.

## 4. Подпись Windows (Authenticode)

### 4.0. Бесплатный вариант для личного ПК (без сертификата)

Сертификат УЦ для личного использования не обязателен — Windows позволяет
запускать приложение без подписи:

- **Локальная сборка:** `npm run build:windows` → `dist-windows\win-unpacked\Health Engine.exe`
  или установщик `dist-windows\HealthEngine-Setup-<версия>-windows-x64.exe`.
  Файлы созданы на этом ПК (без Mark-of-the-Web) — SmartScreen не мешает;
  можно установить: `dist-windows\HealthEngine-Setup-<версия>-windows-x64.exe /S`.
- **Скачанный CI-артефакт/релиз:** снимите блокировку Интернета и запустите:
  ```powershell
  Get-ChildItem .\dist-windows -Recurse -File | Unblock-File
  .\dist-windows\win-unpacked\Health Engine.exe
  ```
  Или один раз «Подробнее → Выполнить в любом случае» в окне SmartScreen.
- **CI:** без секретов `WINDOWS_CERTIFICATE_*` workflow `windows-build.yml` уже
  собирает и публикует неподписанный установщик + portable ZIP (в Release notes
  явно пишется, что подпись отсутствует). Для работы ничего добавлять не нужно.
- **iOS без Apple Developer:** PWA (Safari → «Поделиться» → «На экран “Домой”»)
  или Sideloadly/AltStore с бесплатным Apple ID для unsigned IPA (см.
  [IOS-APP.md](IOS-APP.md) §2).

### 4.1. Платная доверенная подпись (если понадобится для других ПК/релиза)

Нужен сертификат подписи кода (Code Signing, обычно EV/OV от доверенного УЦ)
в формате `.pfx` с приватным ключом. Секреты GitHub (Settings → Secrets and
variables → Actions):

| Секрет | Что это |
|---|---|
| `WINDOWS_CERTIFICATE_BASE64` | `.pfx` в base64 (одна строка) |
| `WINDOWS_CERTIFICATE_PASSWORD` | пароль `.pfx` |

Получить base64 (PowerShell):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\keys\codesign.pfx")) | Set-Clipboard
```

Что делает workflow (`windows-build.yml`):

- `Guard Windows signing secrets` — секреты только парой; частично заданные
  падают с понятной ошибкой;
- `Prepare signing certificate` — декодирует `.pfx` во временный файл
  `%RUNNER_TEMP%\he-windows-signing.pfx`, выставляет `WINDOWS_SIGNING=true`;
- сборка с `if: steps.signing.outputs.signed == 'true'` получает
  `WIN_CSC_LINK` и `WIN_CSC_KEY_PASSWORD`; electron-builder подписывает
  `Health Engine.exe` и NSIS-установщик через signtool: SHA-256 + RFC3161
  timestamp (`http://timestamp.digicert.com`);
- `Verify Windows artifacts and Authenticode signature` проверяет
  `Get-AuthenticodeSignature`: при включённой подписи статус обязан быть
  `Valid` (иначе job падает), иначе сборка неподписанная и это явно пишется в
  лог/Summary; считает SHA-256 (`SHA256SUMS-windows.txt`);
- публикация (`publish: true`/тег `v*`) прикладывает установщик, ZIP и
  контрольные суммы к GitHub Release (ждёт до 6 минут релиз от `android-apk`,
  чтобы не создавать гонку; если релиза нет — создаёт с `--target "$GITHUB_SHA"`).
  В notes релиза указывается, подписан установщик или нет.

Локальная подпись (если сертификат есть на машине):

```powershell
$env:WIN_CSC_LINK = "C:\keys\codesign.pfx"
$env:WIN_CSC_KEY_PASSWORD = "пароль"
npm run build:windows
Get-AuthenticodeSignature dist-windows\HealthEngine-Setup-*-windows-x64.exe | Format-List Status, SignerCertificate
```

Проверка статуса локально: `Status` должен быть `Valid` у подписанного
сертификатом доверенного УЦ. Самоподписанный сертификат (`New-SelfSignedCertificate
-Type CodeSigningCert`) годится только для проверки механики подписи — Windows
не доверяет ему без ручного импорта в «Доверенные корневые центры», а CI-гейт
`Valid` намеренно не пропустит такой релиз.

**Где взять и как загрузить без ручной возни:** `scripts\signing-setup.cmd`
(интерактивное меню) или `powershell -ExecutionPolicy Bypass -File
scripts\signing-setup.ps1 -Action status|ios-csr|ios-p12|upload`. Скрипт кладёт
файлы в `.signing-local/` (в `.gitignore`), через OpenSSL из Git for Windows
генерирует ключ и CSR для Apple (Mac не нужен), собирает `ios-cert.p12` из
`distribution.cer`, проверяет `.pfx`/`.p12`, bundle id/team/HealthKit в
профиле, загружает секреты в GitHub (`gh secret set`) и по желанию запускает
общий релиз (`android-apk` + `ios-build` + `windows-build` с `publish=true`).
Windows-сертификат покупается у УЦ (Certum, SSL.com, DigiCert, Sectigo и др.)
или в Microsoft Azure Trusted Signing; нужен экспортируемый `.pfx` (новые
сертификаты с 2023 года часто выдают на токене/в облаке — тогда нужна
облачная подпись, а не `WIN_CSC_LINK`).

**Внешний блокер (честно):** в репозитории и в текущих секретах GitHub
сертификата Windows нет, поэтому прямо сейчас workflow собирает и публикует
**неподписанный** установщик (SmartScreen покажет предупреждение). Чтобы
получать подписанный exe, достаточно добавить два секрета выше — код и
пайплайн уже готовы, менять ничего не нужно.

## 5. Подпись iOS

Подробно — в [IOS-APP.md](IOS-APP.md) §3. Кратко: секреты
`IOS_CERTIFICATE_BASE64`, `IOS_CERTIFICATE_PASSWORD`,
`IOS_PROVISIONING_PROFILE_BASE64`, `IOS_TEAM_ID` (+ опционально
`IOS_KEYCHAIN_PASSWORD`, для TestFlight — `ASC_KEY_ID`/`ASC_ISSUER_ID`/
`ASC_KEY_BASE64`). Workflow проверяет полноту секретов, соответствие профиля
bundle id/team, наличие HealthKit-entitlement и подпись IPA
(`codesign --verify --deep --strict`, authority, team, embedded-профиль) до
публикации. Внешний блокер тот же: без секретов Apple (и профиля с включённым
HealthKit capability) реальный подписанный IPA не собрать — публикуется
неподписанный `.ipa` для Sideloadly/AltStore.

## 6. Проверки

```powershell
npm run type-check
node --max-old-space-size=4096 ./node_modules/vitest/vitest.mjs run `
  src/core/__tests__/app-platform.test.ts `
  src/core/__tests__/desktop-bridge.test.ts `
  src/core/__tests__/native-bridge-desktop.test.ts `
  src/core/__tests__/desktop-schedule.test.ts `
  src/core/__tests__/app-updater.test.ts `
  src/ui/__tests__/desktop-update-banner.test.tsx
npm run verify:windows-ci
npm run verify:ios-ci
npm run build:windows              # web-билд + NSIS/portable ZIP в dist-windows/
npm run e2e:windows                # Playwright Electron smoke: мост, диалоги, планировщик
cargo test --manifest-path tools/he-verify/Cargo.toml
npx prettier --check desktop/*.cjs electron-builder.cjs scripts/build-windows*.mjs e2e/windows-desktop-smoke.mjs
```

`e2e/windows-desktop-smoke.mjs` запускает реальный Electron на собранном
`dist/` (или упакованный exe через `HE_DESKTOP_EXECUTABLE=...`), проверяет
`data-platform=desktop`, `window.heDesktop`, сохранение файла через подменённый
системный диалог, backup-хранилище, планировщик уведомлений, отклонение
file:// в `openExternal` и отсутствие `pageerror`; делает скриншот окна в temp.

## 7. Версии и релиз

- Источник версии — `package.json` (и `android/app/build.gradle` синхронно);
  workflow использует `scripts/apk-version.mjs resolve/apply`, как APK/iOS.
  Electron берёт версию из `package.json` (`app.getVersion()`), имя установщика
  — `HealthEngine-Setup-<version>-windows-x64.exe`.
- Тег `vX.Y.Z` запускает `android-apk`, `ios-build` и `windows-build`; все три
  прикладывают артефакты к одному GitHub Release. Ручной запуск:
  Actions → `windows-build` → Run workflow (`version`, `publish`); публикация
  ручной сборки разрешена только с `main` (проверка в `apk-version.mjs`).
- CI (`ci.yml`) дополнительно гоняет `verify:windows-ci` и `verify:ios-ci`.

## 8. Файлы этой волны

- `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/schedule.cjs`, `desktop/build/icon.{ico,png}`;
- `src/styles-desktop.css` (desktop-only чанк), `src/core/desktop-shell.ts`
  (desktop-only чанк сворачиваемой навигации), правки `src/main.tsx`
  (динамические импорты только для `platform === 'desktop'`);
- `electron-builder.cjs`, `scripts/build-windows.mjs`, `scripts/build-windows-icon.mjs`;
- `.github/workflows/windows-build.yml`; правки `.github/workflows/ios-build.yml`,
  `.github/workflows/ci.yml`;
- `src/core/desktop-bridge.ts`, `src/core/app-platform.ts`, `src/core/app-config.ts`,
  `src/core/native-bridge.ts`, `src/core/apk-share.ts`, `src/core/notifications.ts`,
  `src/core/app-updater.ts`, `src/core/pwa-manager.ts`, `src/core/service-worker.ts`,
  `src/main.tsx`, `vite.config.ts`, `src/ui/native/DesktopUpdateBanner.tsx`,
  `src/styles*` не менялись (desktop использует web-тему);
- тесты: `src/core/__tests__/desktop-bridge.test.ts`,
  `src/core/__tests__/desktop-shell.test.ts`,
  `src/core/__tests__/native-bridge-desktop.test.ts`,
  `src/ui/__tests__/desktop-update-banner.test.tsx`, дополнения в
  `app-platform.test.ts` и `app-updater.test.ts`;
- `e2e/windows-desktop-smoke.mjs`;
- `ios/App/App/App.entitlements`, `ios/App/App/Info.plist`,
  `ios/App/App.xcodeproj/project.pbxproj`, `docs/IOS-APP.md`;
- `tools/he-verify/src/desktop_ci.rs`, `tools/he-verify/src/main.rs`,
  `package.json`, `package-lock.json`, `.gitignore`, `docs/WINDOWS-APP.md`.
