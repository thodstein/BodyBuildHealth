# Windows (10/11 x64) — отдельная сборка Health Engine

Тот же `src/` и тот же web-билд `dist/`, что у Telegram Mini App, APK и IPA.
Четвёртый артефакт — нативное приложение Windows в Electron-оболочке `desktop/`
с NSIS-установщиком и portable ZIP. Собирается отдельно (`npm run build:windows`
и workflow `windows-build`) и не меняет Android/iOS/web.

| Что | Где |
|---|---|
| Electron-оболочка | `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/schedule.cjs`, `desktop/updater.cjs`, `desktop/reminder-store.cjs`, `desktop/reminder-tasks.cjs`, `desktop/desktop-settings.cjs` |
| Иконка | `desktop/build/icon.ico`, `desktop/build/icon.png` (генерит `scripts/build-windows-icon.mjs`) |
| Конфиг упаковки | `electron-builder.cjs` |
| Скрипт сборки | `scripts/build-windows.mjs` (`npm run build:windows`) |
| Workflow | `.github/workflows/windows-build.yml` (windows-latest) |
| Платформа в коде | `AppPlatform = 'desktop'` (`src/core/app-platform.ts`, `isDesktopApp()`) |
| Мост нативных возможностей | `window.heDesktop` (`src/core/desktop-bridge.ts`, preload) |
| Обновления | `desktop/updater.cjs` (main: GitHub Releases → SHA-256 → Authenticode → NSIS `/S`), `src/ui/native/DesktopUpdateBanner.tsx`, `src/ui/desktop/DesktopUpdateCard.tsx`, IPC `he:get-update-state` / `he:check-update` / `he:install-update` / `he:update-status` |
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
  - `openExternal`, `openDataFolder`;
  - `getUpdateState`, `checkUpdate`, `installUpdate`, `onUpdateStatus` —
    обязательное автообновление (проверка/загрузка/установка целиком в main);
  - `getIdleSeconds` (`powerMonitor.getSystemIdleTime`), `onSystemLock`,
    `onLockNow` — автоблокировка по бездействию и блокировка из трея/меню.
  - Renderer не получает Node API; IPC валидирует аргументы, схемы URL и имена
    файлов (`safeFileName`, только `http/https/mailto/tel` для внешних ссылок,
    обновления — только `https://github.com/thodstein/BodyBuildHealth/releases/download/...`
    с именем `HealthEngine-Setup-*-windows-x64.exe` и доверенные хосты редиректов
    GitHub CDN).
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

Направление **Precision Console** (полный план — `docs/WINDOWS-APP-MASTER-PLAN.md`):
настольная оболочка вместо мобильного UI с CSS-надстройками. Windows-only
компоненты лежат в `src/ui/desktop/` и подключаются лениво только при
`platform === 'desktop'` (APK/iOS/web их не получают).

- **Своя строка заголовка 48px** (`DesktopTitleBar`, Electron 45
  `titleBarStyle: 'hidden'` + `titleBarOverlay` — нативные свернуть/развернуть/
  закрыть рисует Windows поверх нашей строки, drag-region
  `-webkit-app-region`). Слева: знак `Health Engine`, кнопки истории
  «назад/вперёд» (история вкладок в `desktop-workspace.ts`), контекст текущего раздела;
  по центру — командный триггер «Поиск и команды · Ctrl K»; справа — синк,
  переключатель языка, «+» (быстрый ввод). Цвета кнопок окна следуют теме
  (`he:set-titlebar-theme` → `win.setTitleBarOverlay`, тёмная/светлая палитра).
- **Сгруппированный сайдбар** (`DesktopSidebar`): «Обзор» (Главная),
  «Тренировки» (Тренинг, Питание), «Здоровье» (Анализы, Риски, Фарма, БАДы),
  «Личное» (Профиль, Заметки, Календарь, Журнал, AI-коуч), футер (Статьи,
  Магазин, Настройки, версия/локальность). Ширина 256px; `Ctrl+B` или кнопка
  `.desktop-nav-toggle` (меню «Вид») сжимает в иконочный рельс 56px
  (`localStorage he_desktop_nav_collapsed_v1`); `main` получает
  `margin-left`/`margin-top` + `transform: translateZ(0)`, поэтому все
  внутренние `position: fixed` экраны/оверлеи автоматически живут в
  контентной области под строкой заголовка и справа от сайдбара.
  Адаптивность по Fluent NavigationView: ≥1008px — развёрнутый, 721–1007px —
  автоматический рельс, ≤720px — горизонтальный нижний док.
- **Командная палитра `Ctrl+K`** (`DesktopCommandPalette`): 37 команд
  (`desktop-command-palette.ts`) — разделы, быстрые действия (приём пищи, вес,
  давление, сон, инъекции, кардио, симптомы, БАДы, курс, отчёты), системные
  (свернуть навигацию, тема, язык, горячие клавиши, проверка обновлений).
  Нечёткий поиск (подпоследовательность в пределах слова), группы с лучшим
  совпадением первыми, «Недавние» (localStorage `he_desktop_recent_commands_v1`),
  клавиатура ↑↓/Enter/Esc, режим быстрого действия из «+» в заголовке.
- **Горячие клавиши** (`F1` — диалог-шпаргалка): `Ctrl+1..7` — разделы,
  `Ctrl+,` — настройки, `Alt+←/→` — история, `Ctrl+B` — сайдбар,
  `Ctrl+K`/`Ctrl+P` — палитра, `F1` — список клавиш.
- **«Пульт» на Главной** (`DesktopHome`, desktop-only чанк из
  `DashboardScreen`): приветствие и дата, 6 KPI (калории, белок, вода,
  тренировки за 7 дней, приверженность, симптомы), напоминания на сегодня,
  столбчатый график питания за 7 дней, последняя тренировка, блок контроля
  (симптомы/приверженность/серия/предупреждения взаимодействий) и быстрые
  действия. Данные — `desktop-home-data.ts` (только чтение локальных
  движков, честные нули и пустые состояния).
- **Hub-страницы без постеров** (Тренинг, Питание, Анализы, Риски, Фарма,
  БАДы, Профиль): полноразмерные картинки и градиентные подложки скрыты,
  контент выровнен по верху, заголовок + подзаголовок + сетка карточек
  `repeat(auto-fit, minmax(300px, 1fr))` на всю ширину (до 1240px),
  hover-состояния, стрелки-аффордансы. Верхние панели разделов
  (`tp-head`/`nutrition-tabs-head`/`labs-topnav`/`risk-topnav`/`pharma-head`/
  `support-topbar`) — без мобильных отступов, с тонкой линией.
- **Контентные экраны**: ширина 1320px, отступы 28–36px, тонкие скроллбары,
  `labs-bottomtabs` как плавающий док, единая типографика.
- **APK и iOS не затронуты**: их разметка/контент не менялись, мобильные
  стили (`styles-native*.css`) не переопределяются — desktop-правила не
  попадают в их бандлы и не матчатся без класса `html.app-desktop`.

### 2.2. Windows-расширения (desktop-only)

- **Трей, автозапуск, сохранение напоминаний.** `desktop/main.cjs` создаёт
  `Tray` (иконка, «Открыть», «Проверить обновления», чекбоксы трея/автозапуска,
  «Выход»); крестик при `closeToTray=true` (по умолчанию) прячет окно в трей,
  приложение продолжает работать. Настройки — `userData/desktop-settings.json`
  (IPC `he:get-desktop-settings`/`he:set-desktop-settings`), карточка
  «Windows-версия» в «Профиль → Настройки → 4.4 Windows · система». Автозапуск —
  `app.setLoginItemSettings` (`--autostart` стартует свёрнутым в трей; в тестовом
  профиле `HE_DESKTOP_USER_DATA` реестр не трогается). Запланированные
  напоминания атомарно пишутся в `userData/scheduled-notifications.json`
  (разовые/ежедневные/еженедельные) и восстанавливаются при запуске
  (`desktop/reminder-store.cjs`: прошедшие разовые отбрасываются, повторяющиеся
  переносятся на следующий срок).
- **Wake Lock.** `useNativeWakeLock` на desktop через IPC `he:set-wake-lock`
  включает Electron `powerSaveBlocker` (`prevent-display-sleep`) на время
  активной тренировки/таймера и отпускает при остановке/сворачивании.
- **Камера/штрихкоды/видео.** `getUserMedia` + `MediaRecorder` для записи видео
  подхода; на desktop запись сохраняется в IndexedDB (`src/core/pl-set-video-store.ts`,
  БД `he_pl_set_video_db`, лимит 200 МиБ на запись, URI `idb:set-video/<id>` в
  `he_pl_set_video`) и переживает перезапуск приложения: `playSetVideo`/
  `resolvePlayableVideoUrl` отдают временный blob-URL (отзывается при закрытии),
  `deleteSetVideoFile` удаляет запись из IndexedDB, лишние blob-записи
  подчищаются при сохранении (`pruneSetVideoBlobs`); если IndexedDB недоступна —
  честный фолбэк на старый blob-URL с прежней пометкой «до перезапуска».
  Общий лимит хранилища видео — 600 МиБ (`PL_SET_VIDEO_TOTAL_MAX_BYTES`): при
  сохранении старые записи вытесняются (по `createdAt`), одно видео больше
  лимита отклоняется с понятной ошибкой; при заполнении >80% в кнопке записи
  показывается предупреждение. Полный сброс данных (`deleteAllDatabasesSync` в
  `src/core/db.ts`) и восстановление полного бэкапа (`handleFullImport`) на
  desktop очищают `he_pl_set_video_db`.
  `BarcodeScanner` на desktop открывается в режиме камеры, фото/файл
  штрихкода декодируется `Html5Qrcode.scanFile`; кнопка сканера в «Питании»
  доступна и на desktop. Нативный MLKit остаётся только в APK.
- **Локальный OCR.** На `app://` серверные `./api/ocr-*` не вызываются: desktop
  идёт в локальный Tesseract (`nativeLike`, `-lstm`, local-direct), таймауты
  UI — 150/160/170 с (дневник) и 200 с (лаборатория), подписи без «АПК».
  Food Vision на desktop использует абсолютный `VITE_FOOD_VISION_URL` (или
  Vercel-URL), а не относительный `/api/food-vision`.
- **Блокировка входа.** PIN 4–8 цифр хранится только как PBKDF2-SHA256 (WebCrypto,
  100k итераций, соль) в `he_desktop_lock_v1` (device-level); после 5 ошибок —
  пауза 30 с. Экран `DesktopAppLock` показывается при старте и после возврата
  окна; Windows Hello — опциональная кнопка через WebAuthn (`native-bridge`),
  сохраняется только после успешной проверки. Если `app://`/система не
  поддерживают платформенный аутентификатор, UI честно сообщает об этом, PIN
  продолжает работать. Карточка «Безопасность входа (Windows)» — там же, в
  разделе 4.4 Windows · система.
- **Обязательные автообновления (main-процесс).** `desktop/updater.cjs` +
  `desktop/main.cjs`: при старте (через 15 с; в тестовом профиле — 1,5 с), раз в
  6 часов, после выхода Windows из сна и по «Справка → Проверить обновления» /
  пункту трея main сам запрашивает `releases?per_page=20` GitHub API, выбирает
  самый новый опубликованный релиз с Windows-установщиком строже текущей версии
  (`HealthEngine-Setup-*-windows-x64.exe`) и автоматически скачивает его в
  `%APPDATA%\Health Engine\updates` (`.part` → атомарное переименование, прогресс
  в `he:update-status`). Перед установкой обязательны: проверка URL и хостов
  редиректов, SHA-256 из `SHA256SUMS-windows.txt` релиза (фолбэк — `digest`
  GitHub API; без контрольной суммы автоустановка отклоняется), потоковая
  проверка SHA-256 и проверка Authenticode через
  `Get-AuthenticodeSignature` (статус `HashMismatch`/`NotTrusted` → установщик
  удаляется; `NotSigned` допустим для неподписанной сборки и честно показывается
  в UI; `UnknownError` → `unknown`). Готовый проверенный установщик сохраняется
  в `update-state.json` и переживает перезапуск (при старте SHA-256 и подпись
  перепроверяются). Если версия уже установлена, установщик этой версии
  сохраняется в `userData/updates` как копия для отката (удаляется через 30 дней
  или при нехватке места; см. «Откат на предыдущую версию»).
  Установка: NSIS-установщик запускается скрыто с `--updated /S --no-force-run`
  при выходе из приложения (трей «Выход»/меню) или с `--updated /S --force-run`
  при «Перезапустить и обновить» в баннере/настройках/трее; приложение
  закрывается, установщик ставит новую версию поверх и (при перезапуске)
  запускает её. Пропуск версии/отказ от
  обновления не предусмотрены; при офлайне баннер/карточка показывают ошибку,
  повторная попытка — через 30 минут или вручную. В `HE_DESKTOP_USER_DATA`
  (e2e) допустим локальный фид `HE_DESKTOP_UPDATE_FEED` и dry-run установки
  `HE_DESKTOP_UPDATE_DRY_RUN=1`. Баннер `DesktopUpdateBanner` показывает
  доступное обновление/прогресс/проверку/готовность/ошибку; карточка
  «Обновления (Windows)» — в «Профиль → Настройки → 4.4 Windows · система».
  Диагностика и надёжность:
  - **История обновлений** — `userData/update-history.json` (`desktop/update-history.cjs`,
    кольцо до 100 событий: `available/downloading/verifying/ready/installing/
    installed/up-to-date/error`, версии, код ошибки, подпись, имя установщика,
    байты); IPC `he:get-update-history`, последние события видны в карточке
    «Обновления (Windows)» (блок «История обновлений»).
  - **Префлайт места на диске** (`estimateRequiredDiskBytes` = размер×1,05 + 64 МиБ,
    `checkDiskSpace` через `fs.statfs`): при нехватке места загрузка не
    начинается, ошибка `disk-space` с понятным текстом; если `statfs` недоступен —
    загрузка не блокируется.
  - **Копия предыдущего установщика и восстановление:** установщик текущей
    установленной версии сохраняется в `userData/updates` как копия для ручного
    отката (удаляется при следующей загрузке обновления); при старте с
    сохранённым состоянием `installing` (установка не завершилась) проверенный по
    SHA-256 установщик возвращается в фазу `ready` без повторной загрузки; при
    первом старте новой версии пишется событие `installed` (`from → latest`).
  - **Параллельные вызовы:** проверка и установка single-flight
    (`updateCheckPromise`/`updateInstallPromise`/`updateSpawned`); ручная проверка
    из меню/трея во время скачивания/готовности/установки показывает уведомление
    о текущем состоянии; прогресс в трее обновляется не чаще раза в секунду;
    при обрыве `.part` удаляется, ошибка сохраняется, повтор — через 30 минут или
    кнопкой «Повторить».
  - **Откат на предыдущую версию:** в `userData/updates` хранится установщик
    текущей установленной версии и (при достатнем месте: ≥ 2× размера файла)
    самая свежая предыдущая версия не старше 30 дней; карточка «Обновления
    (Windows)» показывает кнопку «Откатить к <версия>» (`he:get-update-rollback`/
    `he:install-rollback`). Перед откатом пишется `update-rollback-hold.json` —
    пауза автообновления на откатываемую версию (`skipVersion`): авто-проверки
    пропускают её, ручная проверка или выход версии новее снимают паузу
    (в карточке видно «Автообновление на X приостановлено после отката»).
  - **Дифференциальные обновления (blockmap v2):** workflow публикует
    `HealthEngine-Setup-<ver>-windows-x64.exe.blockmap` (в `SHA256SUMS-windows.txt`
    и ассетах релиза). Если локально есть установщик текущей версии и оба
    blockmap (старый — из релиза `v<текущая версия>`, новый — из выбранного
    релиза), updater сверяет контрольные суммы блоков и скачивает только
    изменившиеся диапазоны через HTTP `Range` (`desktop/blockmap.cjs`,
    `planDifferential`/`applyPlan`), копируя совпавшие блоки из старого файла;
    итоговый установщик всё равно проверяется по полному SHA-256 — при любой
    ошибке/несовпадении/отсутствии Range-поддержки автоматически выполняется
    обычная полная загрузка. Если выгода меньше 10% — полная загрузка.
  - **Authenticode-проверка:** таймаут 60 с (было 20 с) и один повтор при
    неопределённом результате (`unknown` — таймаут/сбой PowerShell); явные
    статусы `valid`/`unsigned`/`invalid` не повторяются.
- **Фоновые напоминания при закрытом приложении.** Помимо таймеров в процессе
  (`scheduled-notifications.json`), desktop-версия синхронизирует разовые,
  ежедневные и еженедельные напоминания с Планировщиком задач Windows
  (`desktop/reminder-tasks.cjs`, папка `\HealthEngine\`, задачи
  `Reminder-<id>` → `<exe> --fire-reminder <id>`). Если приложение уже
  запущено (в т.ч. в трее), второй экземпляр получает `--fire-reminder <id>`,
  сверяет срок/`lastFiredAt` и показывает уведомление без дубля; если закрыто —
  первый экземпляр стартует без окна, показывает нативное уведомление, снимает
  разовую запись/обновляет `lastFiredAt` повторяющейся, пересинхронизирует
  задания (снятая разовая запись не остаётся в Планировщике) и выходит.
  Расписание пересинхронизируется после каждого изменения/срабатывания; синки
  сериализованы (устаревший снимок не вернёт отменённое задание). Поздний
  запуск задачи после сна/гибернации (`-StartWhenAvailable`) допускается до
  30 минут опоздания (и до 2 минут раннего срабатывания); дубль с in-process
  таймером отсекается по `lastFiredAt`. Синхронизация регистрирует/заменяет
  нужные задачи (`Register-ScheduledTask -Force`) и только потом удаляет
  устаревшие в `\HealthEngine\`, затем проверяет фактическое наличие
  (`Get-ScheduledTask`) и возвращает `{ ok, expected, registered, missing, error }`;
  при ошибке/недостаче задач main сохраняет статус и журнал
  (`userData/reminder-tasks-status.json`, `userData/reminder-tasks-log.json`,
  `desktop/reminder-sync-log.cjs`) и повторяет синхронизацию с нарастающей
  паузой (1/5/15 мин, сброс при успехе), а IPC `he:get-reminder-task-status`
  показывает состояние в карточке «Windows-версия» (фоновые задачи: N /
  ошибка с фолбэком «работают, пока приложение открыто»). В карточке
  «Windows-версия» есть кнопка «Пересинхронизировать задачи» (IPC
  `he:sync-reminder-tasks`), а после 3 подряд неудачных синхронизаций
  показывается нативное уведомление о проблеме с Планировщиком (повторы
  продолжаются автоматически). В тестовом профиле задачи не создаются
  (opt-in `HE_DESKTOP_REMINDER_TASKS=1`).
- **Автоблокировка по бездействию.** В `DesktopLockSettings` добавлено
  `autoLockMinutes` (0/5/15/30/60, по умолчанию 15) — выбор в карточке
  «Блокировка приложения (Windows)». Renderer раз в 15 с сверяет
  `powerMonitor.getSystemIdleTime()` (IPC `he:get-idle-seconds`) с порогом и
  включает замок; дополнительно замок включается по системной блокировке/сну
  Windows (`powerMonitor` `lock-screen`/`suspend` → `he:system-lock`), после
  скрытия/сворачивания окна и по пункту «Заблокировать приложение» в меню
  «Файл» и трее (`he:lock-now`).
- **Речь.** Озвучка — web `speechSynthesis` (голоса Windows, если установлены).
  **Диктовка (основной путь — встроенный офлайн-движок tinyasr):** Chromium Web
  Speech Recognition в Electron не работает, поэтому в `public/tinyasr/`
  упакован открытый движок **tinyasr** (WebAssembly + квантованная модель
  `en-ru-uk` ~33 МБ gzip + Silero VAD; GPL-3.0-or-later с исключением для
  магазинов приложений, источник и SHA-256 — `public/tinyasr/NOTICE.md`).
  `src/engines/desktop-dictation.ts` пишет микрофон (16 кГц моно PCM16),
  `src/engines/tinyasr-dictation.ts` загружает wasm/модель в Web Worker
  (`public/tinyasr/tinyasr-worker.js`, file-режим со скользящим окном) и
  возвращает текст; сеть и языковой пакет «Речь Windows» не нужны. UI показывает
  «Распознавание: локальный движок tinyasr (офлайн)» (культуры ru/en/uk).
  Проверено на реальной записи (JFK 11 с → точный текст за ~2 с на этом ПК) и
  юнит/интеграционным тестом с настоящими wasm/моделью.
  **Фолбэк — системный распознаватель Windows (`System.Speech`):**
  `desktop/speech-caps.cjs` запрашивает
  `SpeechRecognitionEngine::InstalledRecognizers()` (IPC `he:speech-caps`,
  кэшируется только непустой успешный ответ), `he:speech-recognize` распознаёт
  WAV через `SpeechRecognitionEngine` (временный WAV в `speech-tmp`); если
  tinyasr не загрузился, диктовка откатывается на него. При 0 распознавателей
  (как на тестовом ПК без языкового пакета) — честный статус и кнопка «Открыть
  параметры речи Windows» (`ms-settings:speech`). `speechSupport()` отдаёт
  `engine: 'tinyasr' | 'windows'`, `cultures` и `pickDictationLang`; пустой
  результат распознавания даёт код `no-speech`.
- **Deep links `healthengine://`.** Формат
  `healthengine://open?target=<цель>&day=<n>&exercise=<имя>&period=<week|month|year|all>`
  (также короткая форма `healthengine://<цель>`); цели те же, что у виджетов
  Android (`training`, `training_run`, `training_quick`, `training_summary`,
  `training_exercise`, `nutrition`, `nutrition_add`, `nutrition_scan`,
  `nutrition_photo`, `nutrition_card_import`, `support`, `calendar`, `notes`,
  `home`, `labs`), плюс desktop-цели `settings` и `reminder`.
  `desktop/deep-links.cjs` строго валидирует URL (схема, цели, границы `day`,
  длина `exercise`, без credentials/порта); установленное приложение
  регистрирует протокол в HKCU (`app.setAsDefaultProtocolClient`), холодный
  старт (`process.argv`) и второй экземпляр (`second-instance`, с приоритетом
  `--fire-reminder`) доставляют запуск в окно (`he:consume-deep-link`/`he:deep-link`),
  а renderer (`src/core/desktop-deep-link-target.ts` + `App.tsx`) открывает тот
  же экран, что и виджет, с дедупом повторной доставки (1,5 с). Дополнительные
  desktop-цели: `settings` (`healthengine://open?target=settings` — «Профиль →
  Настройки») и `reminder` (псевдоним `notes`, необязательный `&id=<n>` передаётся
  в `reminderId` моста и кладётся в `sessionStorage['he:reminder-focus']`).
  **Действия в тостах Windows:** напоминания на Windows показываются через
  `toastXml` с кнопками «Отложить 10 мин» (создаёт разовое напоминание через
  10 минут с синтетическим id `2e9 + id`, исходное отменяется вместе с
  производным) и «Открыть» (deep link `reminder&id=…` + фокус окна);
  обрабатываются событием `action` (индекс из `event.actionIndex`/аргумента) и
  `Notification.handleActivation` (в т.ч. после перезапуска; дубль одного клика
  гасится за 1,5 с); последние сработавшие напоминания хранятся в
  `userData/fired-reminders.json` (до 50), чтобы «Отложить» после холодного
  старта сохраняло заголовок/текст. Клик по обычному уведомлению поднимает
  окно.
- **Напоминания ББ-авто / ТА / единоборств на desktop.** `src/core/desktop-reminder-driver.ts`
  направляет расписания этих движков в main-планировщик
  (`desktopScheduleNotification`/`desktopCancelNotifications`): на Windows они
  получают статус `scheduled` (а не `preview`), создают фоновые задачи
  Планировщика и переживают закрытие приложения; web остаётся превью, APK/iOS —
  прежний Capacitor-путь. `rescheduleStoredReminderAlarms` в
  `src/core/notifications.ts` включает эти шаги и на desktop (без Capacitor).
- **Интеграция с оболочкой Windows** (`desktop/windows-shell.cjs`):
  - **Jump List** (`app.setUserTasks`): правый клик по иконке в панели задач →
    «Тренировка», «Записать приём пищи», «Анализы», «Заметки»
    (`healthengine://open?target=training|nutrition_add|labs|notes`), иконка —
    exe приложения.
  - **Прогресс обновления на панели задач** (`win.setProgressBar`): фазы
    `downloading` (доля 0..1), `verifying`/`installing` (1), `ready` (пауза),
    `error` (ошибка), остальные — снятие прогресса (`-1`); обновляется из
    `setUpdateStatus` с троттлингом по фазе/проценту.
  - **Кнопки окна под тему** (`win.setTitleBarOverlay`): тёмная
    `#080d16/#e8eff8`, светлая `#f3f5f8/#1b2430`, высота 48px; IPC
    `he:set-titlebar-theme` (валидация темы по белому списку), renderer
    синхронизирует через `MutationObserver` на `data-theme`.
  - **Тема приложения**: палитра из командной палитры (`Переключить тему`)
    пишет `he_app_theme` и `data-theme` на `<html>` (тот же ключ, что у
    `ThemeToggle` тренировок), CSS-переменные `--d-*` имеют тёмную и светлую
    версии (контраст проверен: текст ≥ 4.5:1, UI ≥ 3:1).

### 2.3. Precision Glass Workspace (волна 31.12.2026, мастер-план §11)

Редизайн 2.0 Windows-оболочки: рабочее пространство вкладок, сплит, стекло
оверлеев и steam-компоненты. Всё desktop-only (`html.app-desktop`,
`isDesktopApp()`, ленивые чанки); web/APK-разметка не менялась.

- **Модель workspace** — `src/core/desktop-workspace.ts` (чистые редьюсеры:
  singleton/pinned/preview/dirty/transient-вкладки, история на вкладку,
  сплит `p1`/`p2`, `splitRatio` 0.2–0.8, `recent`/`favorites`/`closed` ≤ 20,
  лимит 20 вкладок, `serializeWorkspace`/`restoreWorkspace` с валидацией) и
  `src/core/desktop-workspace-store.ts` (external store + `useDesktopWorkspace`
  на `useSyncExternalStore`, персист `he_desktop_workspace_v1`, `initDesktopWorkspaceFromStorage`).
- **Настройки внешности** — `src/core/desktop-prefs.ts`: тема `dark/light/amoled`
  (общий ключ `he_app_theme`), плотность `comfortable/compact`
  (`he_desktop_density_v1`), стекло `on/off/auto` (`he_desktop_glass_v1`,
  `auto` = off при `prefers-reduced-transparency`), движение `full/reduced`
  (`he_desktop_motion_v1` + системный `prefers-reduced-motion`); атрибуты
  `data-theme`/`data-density`/`data-glass`/`data-motion` на `<html>`,
  `initDesktopPrefs()` вызывается из `main.tsx` под гейтом `platform === 'desktop'`.
- **Chrome v2** — `DesktopChrome.tsx`: title bar 48px (крошки «Раздел ›
  Подраздел», история активной вкладки), лента вкладок 40px
  (`DesktopTabRail.tsx`: pinned без крестика, preview курсивом, dirty-точка,
  second-pane пометка, drag-and-drop перестановка, средняя кнопка, контекстное
  меню, «⋯»-меню all-tabs/reopen/split, `role=tablist` + roving tabindex,
  Arrow/Home/End/Delete), сайдбар 256→56px (пилюля поиска Ctrl+K, избранное,
  недавние, мини-профиль), `DesktopTabSwitcher.tsx` (Ctrl+Tab: удержание Ctrl
  показывает оверлей, отпускание активирует, Esc отменяет), лист настроек
  `DesktopSettingsSheet.tsx` (Ctrl+,: внешний вид/Windows/Обновления/
  Безопасность/Данные/О приложении), `DesktopFindBar.tsx` (Ctrl+F: Electron
  `findInPage`/`stopFindInPage` через IPC `he:find-in-page`/
  `he:stop-find-in-page`, счётчик «N из M»), режим фокуса (Ctrl+Shift+F, Esc),
  подтверждение закрытия dirty-вкладки.
- **Сплит** — `DesktopSplitPane.tsx` (divider 1px + зона 9px, `role=separator`
  с `aria-valuenow`, стрелки ±2%, Home/End, Enter/двойной клик — 50/50,
  перетаскивание указателем, активная панель с accent-кромкой); на узком окне
  (< 1000px — чтобы каждой панели хватало ~360px с учётом сайдбара; следит за
  ресайзом окна) сплит не рендерится (показывается активная панель).
  `DesktopWorkspaceRoot.tsx` рендерит активные вкладки панелей (single active
  mount: неактивные вкладки размонтированы), вкладка «Старт»
  (`DesktopStart.tsx`) — лёгкий экран без тяжёлых данных; корневые вкладки
  («Главная»/«Старт») не переписываются переходами — открывается/фокусируется
  singleton-вкладка раздела.
- **Клавиатура** — `desktop-shortcuts.ts` расширен: `Ctrl+T` (новая вкладка
  «Старт»), `Ctrl+W` (закрыть, pinned/home нельзя, dirty — подтверждение),
  `Ctrl+Shift+T` (вернуть закрытую), `Ctrl+Tab`/`Ctrl+Shift+Tab` (switcher),
  `Ctrl+9` (последняя вкладка), `Ctrl+\\` (сплит), `Ctrl+Shift+W` (закрыть
  вторую панель), `F6` (панель), `Ctrl+Shift+N` (быстрый ввод), `Ctrl+Shift+F`
  (фокус), `Ctrl+F` (поиск по странице); прежние id сохранены (`Ctrl+1…7` —
  разделы, `Ctrl+K/P`, `Alt+←/→`, `Ctrl+B` — нативное меню, `F1`).
- **Компоненты и хабы** — `DesktopPageHeader`, `DesktopSegmentedTabs`,
  `DesktopUnderlineTabs`, `DesktopKpiCard`, `DesktopDrawer`, `DesktopSkeleton`,
  `DesktopEmptyState`; desktop-лендинги шести хабов
  `src/ui/desktop/screens/DesktopHub{Training,Nutrition,Labs,Risks,Pharma,Support}.tsx`
  (реальные локальные данные + честные пустые состояния; карточки открывают
  подраздел в текущей вкладке через `DesktopHubLanding.tsx`); legacy-экраны
  получили ветки `initialSubTab` для переходов из хабов
  (`TrainingScreen`, `LabsScreen`, `RiskScreen`, `PharmaScreen`, `SupportScreen`).
- **Палитра v2 и поиск по данным** — `DesktopCommandPalette.tsx` (секция
  «Открытые вкладки», Ctrl+Enter — новая вкладка, подсказки) +
  `src/core/desktop-data-search.ts` (ленивые провайдеры: упражнения каталога v2,
  продукты `FOOD_DB`, анализы дневника, заметки, задачи, статьи; лимиты ≤5/вид,
  ≤20 всего, min 2 символа, debounce 180 мс в UI, ё→е/регистр).
- **Стили** — `src/styles-desktop-workspace.css` (desktop-only чанк после
  `styles-desktop.css`): токены v2 (`--g-*`, `--elev-1…5`, `--glow-accent`,
  `--dur-1…5`, `--ease-*`, радиусы, ширины, z-index), `--d-top-h: 88px`/
  `--d-rail-h: 40px`, ambient-канва, темы dark/light/amoled (AMOLED без
  ambient), glass off / reduced transparency / reduced motion / forced-colors /
  prefers-contrast, плотность compact, blur только у оверлеев (палитра,
  switcher, drawer, sheet, dialog, context menu, findbar), фокус-кольцо,
  адаптив 1280/1100/1007–721 (авто-рельс)/≤900/≤720. Входы панелей/карточек/оверлеев и прорисовка фонового SVG — через
  `@starting-style` + `transition` (`--enter-delay` для stagger, база всегда
  видима); `@keyframes` не используются, guard запрещает `infinite` (конечные
  keyframes допускаются парсером), reduced-motion обнуляет длительности/задержки.
- **Интеграция в App** — `renderScreenFor(tab, subTab, key, desktopOpen)`:
  web/APK-ветка вызывает как раньше, desktop рендерит `DesktopWorkspaceRoot`
  (вкладки/сплит); `go()` из корневых вкладок открывает/фокусирует
  singleton-вкладку раздела, `openSection()` (сайдбар, палитра, deep links) —
  фокус существующей вкладки без дублей; `goBack()` на desktop — история
  активной вкладки; `data-desktop-tab` и `nav.tabs [data-tab][aria-current]`
  сохранены для e2e.
- **Пуск и проверки** — `tools/he-verify/src/desktop_ci.rs` расширен (22 теста
  модуля; весь крейт `he-verify` — 69 тестов: обязательные файлы, needles
  workspace CSS по CSS без комментариев, скоуп `html.app-desktop` по каждой ветке
  comma-списка, blur-бюджет по каждой ветке, запрет `infinite` (конечные
  `@keyframes` допускаются, входы — `@starting-style`), ARIA-маркеры TabRail/Switcher/SplitPane,
  динамические импорты CSS/prefs, IPC find-in-page); e2e
  `windows-desktop-smoke.mjs` проверяет title bar 48 + rail 40 (`main top = 88`),
  hub-лендинг, историю вкладок, «назад/вперёд», Ctrl+T/W/Shift+T, сплит и
  разделитель, Ctrl+Tab switcher, персист workspace и сплита после reload,
  историю на вкладку (Alt+←), reduced-motion, glass off, поиск по данным в
  палитре, Ctrl+F и слой Bioforge (SVG-фон, bento 12 колонок, summary,
  enter-переходы `@starting-style`/`--enter-delay`, отсутствие overflow и
  клиппинга карточек в pane).
- **Вне локального объёма (честно):** визуальный QA реального окна на матрице
  разрешений (1440×900/1024×768/900×700 — снят, dark/light/amoled; 768/640/420 —
  при следующем прогоне) и профилирование FPS/RAM — отдельным шагом; полноценные
  3-pane раскладки Заметок/Календаря/Журнала/Статей и редизайн их внутренних
  экранов (W4-09) вынесены в план 3.0
  (`docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`) — в этой волне они
  сохранены без изменений (desktop-полировка общими стилями), карта экранов §11.5.2
  реализована для «Пульта», 6 хабов, «Старта», настроек и сплита. API модели
  для dirty/preview/заголовка вкладки (`setTabDirty`/`setTabTitle`/`preview`)
  готов и покрыт тестами, но экраны (редактор заметок и т.п.) его пока не
  вызывают; избранное наполняется из контекстного меню вкладки (★); kit-
  компоненты W4-06 (`DesktopPageHeader`, `DesktopSegmentedTabs`,
  `DesktopUnderlineTabs`, `DesktopKpiCard`, `DesktopDrawer`, `DesktopSkeleton`,
  `DesktopEmptyState`) покрыты тестами и используют единые классы, а хабы
  свёрстаны теми же классами вручную — перевод внутренних экранов на компоненты
  следующий шаг; `useDesktopPaneActive` (контекст активной панели) используется
  в `useCountUp`: в неактивной панели сплита rAF-анимация не запускается.
  `desktop-workspace-store` — лёгкий
  core-модуль (~7 КБ gzip), читается App для маршрутизации (как и
  `desktop-bridge`/`desktop-lock`); всё desktop-UI — в lazy-чанках.

### 2.4. Bioforge Glass — визуальная доработка 2.1 (волна 31.12.2026)

Ответ на запрос «красивый фон в стиле бодибилдинг/медицина/dark, стекло и
свечение, анимации переходов и нажатий, без пустого места»:

- **Фон («анатомическая лаборатория»).** `DesktopAmbientArt.tsx` (desktop-чанк,
  `aria-hidden`, без интерактива) + слои `.d-ambient`: радиальные световые поля
  accent/cyan/red, измерительная сетка 56px + точечная матрица 14px, виньетка,
  SVG-арт — топографические «волокна» (контуры), биометрическое кольцо с
  рисками, линейка, крестики-ориентиры и ЭКГ-линия (прорисовывается один раз
  через transition `stroke-dashoffset`, без пульсаций). Токены `--g-aurora-*`,
  `--g-grid-line`, `--g-art-*`,
  `--g-vignette` имеют dark/light/amoled-значения; контентные поверхности
  (`.d-home`, `.d-hub`, `.d-start`, `.d-pane-screen`, `.screen`) прозрачны —
  фон виден за карточками и в «воздухе» между ними; glass off оставляет канву,
  reduced transparency / forced-colors скрывают арт, в AMOLED слой `.d-ambient`
  скрыт (чистая чёрная канва).
- **Стекло и свечение.** Web-слой (`styles.css`, `.app *`) глушил
  `backdrop-filter` через `!important` — в desktop-слое возвращён blur только
  оверлеям (палитра/switcher/sheet/drawer/dialog/меню/findbar: ≤3 областей,
  `prefers-reduced-transparency: no-preference` + `:not([data-glass='off'])`).
  Карточки (`.d-card`, `.d-kpi`, `.d-hub-card`, `.d-start-section`) — градиент
  поверхности, rim-light сверху, sheen-блик по hover, свечение рамки/иконок;
  primary-кнопки — объёмный градиент + glow; активные вкладки/пункты сайдбара/
  команды палитры — капсула + accent-кромка + мягкое свечение; KPI — иконки
  с тонами (`accent/info/ok/warn`) и честные шкалы-метры; тени подъёма —
  токены `--g-shadow-hover/lift/pop/hero` (dark глубокие, light мягкие);
  `ghost`/`danger`/`primary:hover` кнопки сохраняют свои варианты поверх
  стеклянной базы; summary-панели хабов не реагируют hover-подъёмом.
- **Движение.** Входы через `@starting-style` + `transition` (`--enter-delay`
  для stagger `:nth-child`): экран панели (opacity+translate), вкладки, KPI,
  карточки «Пульта», хабы, «Старт», switcher, оверлеи/панели/меню/findbar и
  прорисовка SVG-арта (`stroke-dashoffset`); база всегда видима — контент не
  «залипает» при паузе анимаций; нажатия —
  `:active` scale/brightness для кнопок, карточек, вкладок, быстрых действий и
  пунктов сайдбара; hover — подъём/сдвиг/свечение. Stagger задерживает только
  `opacity`/`translate`, поэтому hover/active `transform` срабатывает сразу.
  Reduced-motion обнуляет длительность и задержки.
- **Плотность (без пустого места).** «Пульт»: статус-чипы в шапке, 6 KPI с
  иконками/метрами, bento-сетка 12 колонок с растяжкой карточек (reminders 4 +
  week 5 + quick 3 на две строки; last 4 + control 5), пустые состояния
  растянуты и центрированы, быстрые действия — компактные строки с иконками
  (8 шт.), недельная статистика (среднее/пик/белок). Хабы: bento 12 колонок —
  главная карточка `--wide` (7) + summary-панель (5) + карточки 4/6/12; summary
  на реальных данных (последняя тренировка, «Сегодня» с кольцом-метром,
  последние отклонения, сводка риска с метром, активный курс, стек на сегодня);
  сетка растягивается на высоту панели (`grid-auto-rows: minmax(104px,1fr)`).
  «Старт»: 2 колонки (Продолжить+Избранное | Быстрые действия+Подсказки),
  мета-чипы, панели-секции, колонки выровнены по высоте. Сайдбар: пункты 32px,
  маска прокрутки, компактный футер. Настройки: плотные строки. Legacy-экраны:
  прозрачный фон, fluid-контейнеры 1560px, стеклянные `.card`.
- **Проверки.** Guard: `infinite` запрещён, парсер пропускает блоки `@keyframes`
  и вложенные `@starting-style`; новые needles — `@starting-style`,
  `--enter-delay`, `d-ambient-art`, `d-ambient-ecg`, `--g-aurora-1`,
  `d-hub-card--summary`, `d-hub-summary`, `d-hub-metric`, `d-hub-meter`,
  `d-start-grid`, `d-home-status`, `d-kpi-meter`, `d-empty-icon`, `d-card-icon`;
  `desktop-glass-tokens`
  (8 тестов, включая Bioforge-токены и stagger/reduced-motion),
  `desktop-ambient-art.test.tsx`, обновлённые тесты «Пульта» (29), «Старта» (12),
  хабов (33 + 66); e2e-проверки Bioforge; визуальный QA 1440/1024/900 в
  dark/light/amoled (Пульт, Тренинг/Анализы/Риски-хабы, «Старт», настройки,
  сплит, палитра, Заметки/дневник анализов, 1024/900).
- **Остатки и следующий шаг:** план 3.0 «Bioforge Atlas» —
  `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md` (инвентарь L01–L38, волны
  W5-xx, внешние блокеры).

### 2.5. Bioforge Atlas 3.0 (волны 1–5, 01.01.2027)

- **Визуал:** доменный тинт фона по `html[data-desktop-section]` (`@property
  --g-domain`, 400 мс), зерно/параллакс/доменные группы SVG-арта, три
  гарнитуры (Display/Body/Mono, системные), кит v3 (`DesktopToolbar/Card/
  DataTable/Inspector/Banner/ErrorState/Sparkline/useCountUp`), «Пульт 3.0»
  (Today Dial, редактируемая раскладка `he_desktop_home_layout_v1`, «Итоги
  недели», «Инсайты»), FLIP вкладок, crossfade крошек, skip-link.
- **Навигация:** Command Center v3 (режимы `> @ # / ?`, превью, live-region,
  help, реестр команд), Quick Capture (`Ctrl+Shift+N`, грамматика «вес 82,5»,
  «давление 120/80 пульс 64», «сон 7.5», «вода 300», «еда 450 ккал 40 б 20 ж
  55 у», «заметка: …», «напомнить …»; запись в существующие хранилища + undo),
  рабочие пространства (`he_desktop_workspaces_v1`), онбординг
  (`he_desktop_onboarding_v1`) и «Что нового» (`he_desktop_whats_new_seen_v1`),
  переназначение клавиш (`he_desktop_keybindings_v1`), deep links 3.0
  (все хабы + `note&id`, `quick&text`, `workspace&id`, `start`), превью
  вкладок, drag-to-split, сворачиваемые группы сайдбара
  (`he_desktop_sidebar_groups_v1`), кликабельные крошки, история/избранное/
  статус в title bar, нативное меню «Вкладки» (`he:desktop-command`).
- **Настройки:** 8 разделов (+ «Клавиши», «Диагностика»), тема «Системная»
  (`he_desktop_theme_mode_v1`), масштаб UI 100–200% (`he_desktop_ui_scale_v1`,
  IPC `he:set-ui-zoom`), язык, «Тонкий арт в AMOLED» (opt-in,
  `he_desktop_amoled_art_v1`), бета-канал (`betaChannel`), глобальный хоткей
  Quick Capture (`Ctrl+Shift+Space`, opt-in), панели «Хранилище» (localStorage,
  видео подходов, удаление/prune) и «Диагностика» (JSONL, экспорт).
- **Windows-интеграции:** thumbar (4 кнопки) и overlay icon (update ready/
  error), нативный Windows Hello (`desktop/hello-consent.cjs`, PowerShell/WinRT
  `UserConsentVerifier`, IPC `he:hello-availability`/`he:hello-verify`,
  запасной PIN/WebAuthn), мультиокно (`he:open-new-window`, ≤ 5 окон,
  `he:window-route`), локальный диагностический журнал
  `userData/diagnostics/app-*.jsonl` (ротация 2 МБ × 5, `he:diag-bundle`/
  `he:diag-open-folder`), экспорт из Command Center (бэкап JSON, тренировки
  CSV, печать сводки недели).
- **Догоняющий шаг 1:** `preview()` в контексте экранов (`markTabPreview`),
  восстановление сессии после сбоя (маркер `he_desktop_session_clean_v1`,
  диалог «Восстановить сессию?»), вертикальные вкладки opt-in
  (`he_desktop_vertical_tabs_v1`, `data-tabs-layout='vertical'`, переключатель
  в настройках), вторичное окно с той же схемой title bar, QA на
  1024/900/768/640 и zoom 125%, упакованный smoke `dist-windows/win-unpacked` —
  PASS.
- **Догоняющий шаг 2 (закрытие ограничений):**
  - **Нативные desktop-раскладки:** Заметки — 3 панели (фильтры/папки,
    виртуализированный список с порогом 120, редактор + превью Markdown + мета;
    вкладка «Покупки», deep-link `note:<id>`, корзина); Статьи — 2 панели
    (библиотека + читалка 72ch: TOC, прогресс, A−/A+, сохранённые, PDF);
    Журнал — list-detail (KPI из движка, добавление/удаление, CSV,
    виртуализация порог 120); Магазин — list-detail + сравнение до 3 товаров;
    Профиль — 2 колонки (rail 4 разделов + lazy-вкладки, deep-link `subTab`).
    У всех — «Классический вид» с легаси-экраном; общий `useVirtualWindow`
    (`src/ui/desktop/virtual-window.ts`).
  - **Хром внутренних экранов:** легаси-шапка `ToolScreenShell` внутри
    `DesktopScreenShell` скрыта (без двойного заголовка), длинные легаси-списки
    получили `content-visibility: auto`; сайдбар на ≤ 1007 px всегда рельс
    56 px — 420×720 без overflow.
  - **Quick Capture `workout`:** создаёт реальную сессию в
    `he_workout_log_v2` (движок `startSession`/`saveSessions`, `focus=<текст>`,
    нулевые тоталы) с undo.
  - **Бэкап видео подходов:** `approachVideos` (base64, лимит 24 МиБ сырых
    байт, `approachVideosOmitted`), восстановление под теми же
    `idb:set-video/<id>`; подтверждение восстановления и баннер «Хранилища»
    обновлены; `importBackup` не удаляет восстановленные видео.
  - **Диагностика:** `diagnose:windows` показывает хвост
    `diagnostics/app-YYYYMMDD.jsonl` (20 событий, санитизация, `parseErrors`,
    предупреждения об ошибках).
  - **AMOLED «тонкий арт» opt-in:** `he_desktop_amoled_art_v1` →
    `data-amoled-art='on'` (CSS §23: только тонкие линии SVG-арта на чёрном,
    без свечения/сетки/зерна; по умолчанию выкл).
  - **QA:** режимы ОС (reduced motion/transparency, forced-colors) и масштаб
    125/150/200% проверены эмуляцией со скриншотами; keyboard-only проход
    (15 остановок с видимым фокусом, Ctrl+K, F1, возврат фокуса после палитры);
    второе окно (1 title bar 48 px, маршрут «Заметки» в 3-pane, закрывается без
    выхода из приложения); фейковый микрофон (getUserMedia → MediaRecorder,
    непустой blob, ответ `getSpeechCapabilities`); 0 ошибок страницы/консоли.
  - **Медиапак (W5-57):** из desktop-пакета `electron-builder` исключены
    PNG/JPG-фолбэки `<picture>` (Chromium всегда берёт WebP) и неиспользуемые
    арты — 19 файлов, −35,7 МБ сырых; установщик NSIS и zip собраны локально
    (`build-windows.mjs --skip-web`), подпись — внешний блокер (нет
    сертификата, X1).
- **Частично / не сделано (честно):** 6 хаб-разделов (Тренировки/Питание/
  Анализы/Риски/Фарма/БАДы) и Календарь/Коуч сохраняют легаси-аналитику
  внутри desktop-оболочки (их 3-pane/2-колоночные раскладки не переписывались —
  файлы 4–9 тыс. строк с медицинскими расчётами); вынос медиапака отдельным
  архивом/докачка не делались; ручные проверки ОС (клик по кнопке тоста,
  реальный микрофон, ручной keyboard-only проход, масштаб Windows) остаются за
  пользователем; NSIS-подпись и MSIX/WNS push — внешние блокеры (X1/X2);
  шифрование хранилища и телеметрия — осознанно отложены (W5-58).
- **Проверки:** `docs/WINDOWS-APP-V3-QA-REPORT.md` §7–§8 (QA-прогон, e2e PASS
  для `dist` и упакованного exe, 78 файлов / 1390 desktop-теста, guard 71 тест,
  0 ошибок консоли/страницы; профильные наборы бэкапа/диагностики/Quick Capture —
  11 файлов / 173 теста).

## 3. Паритет с Android/iOS и честные ограничения

Работает на Windows так же, как в web/APK (тот же `dist/`):

- локальные данные (IndexedDB/localStorage) в `%APPDATA%\Health Engine`,
  облачный синк устройства (`dev_<uuid>`, те же `VITE_SUPABASE_*` секреты на
  сборке), офлайн-ассеты (OCR-модели, MediaPipe, 3D, каталог медиа);
- импорт CSV/XLSX/JSON/PDF/фото (системные файловые диалоги Chromium),
  экспорт CSV/JSON/HTML/PNG/PDF (CSV/JSON/HTML/PNG — через диалог сохранения
  или загрузку Chromium; HTML-печать/PDF — системный диалог печати);
- OCR (Tesseract WASM локально, без серверных `./api/ocr-*`), фото/этикетки/
  штрихкоды по изображению и камере, лабораторные бланки, 3D/WebGL (Three.js),
  биомеханика, все планировщики;
- уведомления и напоминания (заметки/задачи/тренер, ежедневные/еженедельные)
  через main-процесс — работают в запущенном приложении (в том числе свёрнутом
  в трей/на панель задач; `backgroundThrottling: false`), а при полностью
  закрытом приложении срабатывают через задачи Планировщика Windows
  (`\HealthEngine\Reminder-<id>` → `<exe> --fire-reminder <id>`); расписание
  хранится в `userData/scheduled-notifications.json` и переживает перезапуск;
- обновления — обязательные и автоматические: main-процесс сам проверяет
  GitHub Releases, автоматически скачивает установщик с проверкой SHA-256 и
  подписи, ставит его при выходе или по кнопке «Перезапустить и обновить»
  (подробно — §2.2).

Осознанные ограничения (не баги сборки):

- **Фон после выхода из Windows.** Задачи Планировщика Windows срабатывают для
  вошедшего пользователя (в т.ч. если приложение полностью закрыто); после
  выхода из учётной записи/выключения ПК уведомление не показывается, а
  пропущенное разовое напоминание отбрасывается при следующем запуске
  (повторяющееся переносится на следующий срок). Если задачи Планировщика
  отключены политикой/антивирусом, остаётся in-process таймер при запущенном
  приложении (в т.ч. через автозапуск `--autostart`).
- **Мобильные интеграции.** Health Connect/HealthKit (`@capgo/capacitor-health`),
  виджеты рабочего стола, `LiveUpdate` OTA-бандлы и пуш-токены — только мобильные
  платформы. На Windows остаются веб-сценарии: выбор фото/файла, камера через
  `getUserMedia`, синк и установщик обновлений.
- **Каналы напоминаний.** Ядро уведомлений (заметки/задачи/тренер, параметры,
  курс), расписания `native-bridge`, дневник поддержки, а также движки
  ББ-авто/ТА/единоборств (`desktop-reminder-driver.ts`) на Windows работают через
  планировщик main-процесса (в т.ч. фоновые задачи Планировщика Windows при
  закрытом приложении); web по-прежнему показывает превью, APK/iOS используют
  Capacitor LocalNotifications. Web-уведомления `Notification` в открытом окне
  (push-manager, дневники) остаются запасным каналом.
- **Блокировка входа.** На Windows работает desktop-замок с PIN и опциональным
  Windows Hello (WebAuthn). PIN защищает экран приложения, но не шифрует файлы на
  диске; счётчик ошибок и пауза 30 с хранятся в `he_desktop_lock_throttle_v1`
  (переживают Reload/перезапуск). При недоступности платформенного
  аутентификатора на `app://` остаётся PIN; замок перекрывает все модалки
  (портал в `body`, z-index выше приложения) и повторно включается после
  скрытия/сворачивания окна, системной блокировки/сна, из трея/меню и по
  бездействию Windows (0/5/15/30/60 мин, по умолчанию 15). APK-экран
  `NativeAppLock` и карточка биометрии APK не менялись.
- **Автообновления и SmartScreen.** Без Authenticode-сертификата установщик
  неподписан: при ручном скачивании из браузера SmartScreen покажет
  предупреждение. Автообновление всё равно проверяет целостность по SHA-256 из
  `SHA256SUMS-windows.txt` (или `digest` GitHub API) и отклоняет файл с
  повреждённой/недоверенной подписью (`HashMismatch`/`NotTrusted`); неподписанный
  установщик (`NotSigned`) допускается и явно помечается в UI. Контрольная сумма
  из того же GitHub-релиза защищает от повреждения/подмены при загрузке, но не
  заменяет собой доверенную подпись издателя: для продакшен-релиза нужен
  сертификат (§4.1). Если в релизе нет Windows-ассета или контрольной суммы,
  автообновление не устанавливает файл и показывает причину.
- **Только мобильные функции (на Windows отключены/ведут себя как web).**
  Health Connect/HealthKit (`@capgo/capacitor-health`), импорт веса в здоровье,
  виджеты рабочего стола и их синк, FCM-пуш-токены, нативный MLKit-сканер
  штрихкодов, нативный оффлайн-диктофон APK HeSpeech (на Windows — встроенный
  офлайн-движок tinyasr + фолбэк на системный распознаватель при наличии
  языкового пакета, см. §2.2),
  тактильная отдача, аппаратная кнопка «Назад» и свайпы вкладок,
  `LiveUpdate` OTA и Service Worker/PWA-установка (Electron обновляется
  установщиком). Web/TG/APK-стили (`styles.css`, `styles-native*.css` и т.д.)
  не менялись — Windows-стили живут в отдельном `styles-desktop.css`.
- **Камера и видео подхода.** На Windows работают веб-камера (`getUserMedia`) и
  запись через `MediaRecorder`; записанное видео подхода сохраняется в IndexedDB
  и переживает перезапуск (см. §2.2); в резервном режиме без IndexedDB остаётся
  blob-URL до перезапуска с честной пометкой. Резервная копия данных переносит
  видео подходов в base64 (`approachVideos`, лимит 24 МиБ сырых байт; при
  превышении — `approachVideosOmitted`) и восстанавливает их под теми же
  `idb:set-video/<id>` (см. §2.5). Фото — через файл/системный диалог; нативной системной
  камеры телефона и MLKit нет.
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
- **Локальная самоподписанная подпись (этот ПК):**
  `npm run sign:windows:local -- -Action all -Target dist-windows` (скрипт
  `scripts/sign-windows-local.ps1`, ASCII-safe PowerShell 5.1) создаёт/использует
  самоподписанный Code Signing сертификат `CN=Health Engine, O=BodyBuildHealth` в
  `Cert:\CurrentUser\My`, экспортирует локальный PFX в
  `.signing-local\health-engine-codesign.pfx` (в `.gitignore`, пароль — рядом в
  `pfx-password.txt`), импортирует сертификат в `CurrentUser\Root` и
  `TrustedPublisher` (Windows показывает диалог подтверждения — нажать Yes),
  подписывает `HealthEngine-Setup-*-windows-x64.exe` и `Health Engine.exe`
  (SHA-256) и проверяет `Get-AuthenticodeSignature` = `Valid`. Действия:
  `create | sign | verify | remove | all`; флаги: `-NoTrust` (без импорта доверия
  — подпись будет не `Valid`), `-TimestampServer <url>`, `-Subject`, `-PfxPath`,
  `-PfxPassword`. Тот же сертификат уже заведён в CI-секреты (§4.2). Сертификат
  самоподписанный: SmartScreen-репутации у него нет, «Неизвестный издатель»
  исчезает только на ПК, где установлен доверенный публичный сертификат
  (`scripts/health-engine-codesign.cer`).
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
  `%RUNNER_TEMP%\he-windows-signing.pfx`, проверяет пароль, экспортирует
  публичную часть и временно добавляет её в `LocalMachine\Root` и
  `LocalMachine\TrustedPublisher` одноразового раннера (без этого
  самоподписанный сертификат дал бы `UnknownError` на шаге проверки),
  выставляет `WINDOWS_SIGNING=true`;
- сборка с `if: steps.signing.outputs.signed == 'true'` получает
  `WIN_CSC_LINK` и `WIN_CSC_KEY_PASSWORD`; electron-builder подписывает
  `Health Engine.exe` и NSIS-установщик через signtool: SHA-256 + RFC3161
  timestamp (`http://timestamp.digicert.com`);
- `Verify Windows artifacts and Authenticode signature` проверяет
  `Get-AuthenticodeSignature`: при включённой подписи статус обязан быть
  `Valid` (иначе job падает), иначе сборка неподписанная и это явно пишется в
  лог/Summary; считает SHA-256 (`SHA256SUMS-windows.txt`);
- публикация (`publish: true`/тег `v*`) прикладывает установщик, ZIP,
  контрольные суммы, blockmap и публичный сертификат подписи
  `HealthEngine-code-signing.cer` к GitHub Release (ждёт до 6 минут релиз от
  `android-apk`, чтобы не создавать гонку; если релиза нет — создаёт с
  `--target "$GITHUB_SHA"`). В notes релиза указывается, подписан установщик или
  нет, и как установить доверие к самоподписанному сертификату.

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

### 4.2. Самоподписанный сертификат (уже добавлен в CI и релизы)

В GitHub-секретах `WINDOWS_CERTIFICATE_BASE64` / `WINDOWS_CERTIFICATE_PASSWORD`
заведён самоподписанный Code Signing сертификат (RSA 2048, SHA-256, EKU Code
Signing, срок до 2031-12-29):

- Subject: `CN=Health Engine, O=BodyBuildHealth`
- Thumbprint: `443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B`
- Публичная часть в репозитории: `scripts/health-engine-codesign.cer` (и в
  релизе как `HealthEngine-code-signing.cer`)
- Закрытый ключ: только `.signing-local\health-engine-codesign.pfx` (в
  `.gitignore`) и GitHub Secrets; в репозиторий не попадает.

Что это даёт: установщик и `Health Engine.exe` подписаны Authenticode (в
свойствах файла есть вкладка «Цифровые подписи», издатель «Health Engine»),
CI-гейт `Valid` проходит (раннер временно доверяет сертификату), автообновление
не отклоняет подпись (`UnknownError` при недоверии трактуется как `unknown`, а
не `invalid`). Чего это **не** даёт: репутации SmartScreen на чужих ПК — для
неё нужен сертификат УЦ/EV (§4.1).

**Как убрать «Неизвестный издатель» на своём ПК** (один раз, без прав
администратора; в Windows появится диалог подтверждения — Yes):

```powershell
certutil -user -addstore Root scripts\health-engine-codesign.cer
certutil -user -addstore TrustedPublisher scripts\health-engine-codesign.cer
Get-AuthenticodeSignature dist-windows\HealthEngine-Setup-*-windows-x64.exe | Format-List Status, SignerCertificate
```

После импорта `Status` = `Valid`, издатель отображается как `Health Engine`.
Удалить доверие: `certutil -user -delstore Root 443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B`
(и `-delstore TrustedPublisher` с тем же отпечатком). Заменить сертификат при
ротации: создать новый (`scripts\sign-windows-local.ps1 -Action create` с новым
`-Subject`/`-PfxPath`), обновить секреты `gh secret set
WINDOWS_CERTIFICATE_BASE64 < file.b64` и `WINDOWS_CERTIFICATE_PASSWORD`,
положить новый `.cer` в `scripts/health-engine-codesign.cer`; старый сертификат
из доверенных на ПК удалить.

**Что остаётся внешним блокером:** только сертификат УЦ (OV/EV) или Azure
Trusted Signing для доверия на чужих ПК и репутации SmartScreen. Код, workflow
и гейт для него уже готовы — достаточно заменить секреты `WINDOWS_CERTIFICATE_*`
(при сертификате УЦ временный импорт в Root на раннере безвреден).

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
  src/core/__tests__/desktop-updater.test.ts `
  src/core/__tests__/desktop-blockmap.test.ts `
  src/core/__tests__/desktop-command-palette.test.ts `
  src/core/__tests__/desktop-shortcuts.test.ts `
  src/core/__tests__/desktop-workspace.test.ts `
  src/core/__tests__/desktop-prefs.test.ts `
  src/core/__tests__/desktop-data-search.test.ts `
  src/core/__tests__/desktop-find-in-page.test.ts `
  src/core/__tests__/desktop-home-data.test.ts `
  src/core/__tests__/desktop-windows-shell.test.ts `
  src/core/__tests__/desktop-update-history.test.ts `
  src/core/__tests__/desktop-notification-actions.test.ts `
  src/core/__tests__/diagnose-windows.test.ts `
  src/core/__tests__/desktop-reminder-tasks.test.ts `
  src/core/__tests__/desktop-reminder-sync-log.test.ts `
  src/core/__tests__/desktop-deep-links.test.ts `
  src/core/__tests__/desktop-speech-caps.test.ts `
  src/core/__tests__/desktop-reminder-driver.test.ts `
  src/core/__tests__/pl-set-video-store.test.ts `
  src/core/__tests__/desktop-stores.test.ts `
  src/core/__tests__/desktop-lock.test.ts `
  src/core/__tests__/native-bridge-desktop.test.ts `
  src/core/__tests__/desktop-schedule.test.ts `
  src/core/__tests__/app-updater.test.ts `
  src/engines/__tests__/note-speech.test.ts `
  src/engines/__tests__/desktop-dictation.test.ts `
  src/engines/__tests__/tinyasr-dictation.test.ts `
  src/engines/__tests__/tinyasr-real.test.ts `
  src/ui/__tests__/desktop-update-banner.test.tsx `
  src/ui/__tests__/desktop-update-card.test.tsx `
  src/ui/__tests__/desktop-home.test.tsx `
  src/ui/__tests__/desktop-titlebar.test.tsx `
  src/ui/__tests__/desktop-sidebar.test.tsx `
  src/ui/__tests__/desktop-command-palette.test.tsx `
  src/ui/__tests__/desktop-shortcuts-dialog.test.tsx `
  src/ui/__tests__/desktop-tab-rail.test.tsx `
  src/ui/__tests__/desktop-tab-switcher.test.tsx `
  src/ui/__tests__/desktop-split-pane.test.tsx `
  src/ui/__tests__/desktop-workspace-root.test.tsx `
  src/ui/__tests__/desktop-glass-tokens.test.ts `
  src/ui/__tests__/desktop-ui-kit.test.tsx `
  src/ui/__tests__/desktop-start.test.tsx `
  src/ui/__tests__/desktop-settings-sheet.test.tsx `
  src/ui/__tests__/desktop-find-bar.test.tsx `
  src/ui/__tests__/desktop-hub-training.test.tsx `
  src/ui/__tests__/desktop-hub-nutrition.test.tsx `
  src/ui/__tests__/desktop-hubs-health.test.tsx `
  src/ui/__tests__/app-desktop-workspace.test.tsx `
  src/ui/__tests__/app-desktop-deeplink.test.tsx
npm run verify:windows-ci
npm run verify:ios-ci
npm run build:windows              # web-билд + NSIS/portable ZIP в dist-windows/
npm run e2e:windows                # Playwright Electron smoke: мост, диалоги, планировщик
npm run diagnose:windows           # read-only диагностика установленного приложения (--json для машинного вывода)
npm run sign:windows:local -- -Action all -Target dist-windows   # локальная самоподписанная подпись (личный ПК)
cargo test --manifest-path tools/he-verify/Cargo.toml
npx prettier --check desktop/*.cjs electron-builder.cjs scripts/build-windows*.mjs e2e/windows-desktop-smoke.mjs
```

`e2e/windows-desktop-smoke.mjs` запускает реальный Electron на собранном
`dist/` (или упакованный exe через `HE_DESKTOP_EXECUTABLE=...`), поднимает
локальный фид обновлений (release 9.9.9 + установщик + `SHA256SUMS-windows.txt`,
dry-run установки) и проверяет `data-platform=desktop`, `window.heDesktop`,
строку заголовка 48px + ленту вкладок 40px (контент с top 88px), группы
сайдбара/«Пульт», командную палитру `Ctrl+K` (поиск «анализ» → Enter открывает
hub «Анализы» новой вкладкой), карточку хаба → подраздел и историю активной
вкладки «назад/вперёд», фокус существующей вкладки из сайдбара, `Ctrl+1`,
диалог `F1`, `Ctrl+T`/`Ctrl+W`/`Ctrl+Shift+T`, сплит `Ctrl+\\` с изменением
доли стрелкой и `Ctrl+Shift+W`, Ctrl+Tab switcher, персист workspace после
reload, выключение стекла (`data-glass=off`), панель поиска `Ctrl+F`
(findInPage), переключение темы title bar, сворачиваемую навигацию,
настройки трея/автозапуска, закрытие в трей, wake
lock, сохранение файла через подменённый системный диалог, backup-хранилище,
планировщик уведомлений, статус фоновых задач, ручная пересинхронизация
напоминаний, полный цикл автообновления (фид → дифференциальная загрузка через
HTTP Range с переиспользованием блоков старого установщика → SHA-256 →
готовность → install dry-run → история событий), доступность отката/паузы
автообновления, `getIdleSeconds`, замок/PIN/re-lock, отклонение file:// в
`openExternal`, запуск `--fire-reminder` при закрытом приложении
(headless-напоминание снимает разовую запись), deep link `healthengine://` через
второй экземпляр, статус распознавателей Windows и отсутствие `pageerror`;
делает скриншот окна в temp.
В `windows-build.yml` этот шаг — гейт релиза (без `continue-on-error`).

## 7. Версии и релиз

- Источник версии — `package.json` (и `android/app/build.gradle` синхронно);
  workflow использует `scripts/apk-version.mjs resolve/apply`, как APK/iOS.
  Electron берёт версию из `package.json` (`app.getVersion()`), имя установщика
  — `HealthEngine-Setup-<version>-windows-x64.exe`.
- Тег `vX.Y.Z` запускает `android-apk`, `ios-build` и `windows-build`; все три
  прикладывают артефакты к одному GitHub Release. Ручной запуск:
  Actions → `windows-build` → Run workflow (`version`, `publish`); публикация
  ручной сборки разрешена только с `main` (проверка в `apk-version.mjs`).
- Для автообновления в релиз вместе с установщиком обязан попасть
  `SHA256SUMS-windows.txt` (workflow кладёт его в каждый релиз с Windows-сборкой;
  там же установщик `HealthEngine-Setup-<version>-windows-x64.exe`). Новый
  Windows-релиз становится доступен установленным версиям автоматически после
  публикации ассетов; релизы без Windows-ассетов/контрольной суммы игнорируются
  (автоустановка не выполняется).
- Publish-джоб `windows-build.yml` перед загрузкой проверяет контрольные суммы
  (`sha256sum -c SHA256SUMS-windows.txt`) и совпадение имён с версией, а при
  добавлении ассетов к уже существующему релизу (его создал `android-apk`)
  идемпотентно обновляет Release notes секцией `<!-- windows-assets -->`
  (версия, артефакты, пометка о подписи) через `gh release edit --notes-file`.
  Шаг `Run desktop smoke test` — обязательный гейт сборки/публикации. В релиз
  также публикуется `HealthEngine-Setup-<ver>-windows-x64.exe.blockmap`
  (включён в `SHA256SUMS-windows.txt`), а сборка кэширует Electron и
  electron-builder (`actions/cache`). `electron-builder.cjs`: локали Electron
  обрезаны до `['ru', 'en-US']`; `compression: 'maximum'` проверен замером и
  отклонён — NSIS-установщик худеет лишь ~на 1,5% (524,8 против 531,0 МБ), а
  сборка замедляется в разы (zip 580→385 МБ — вторичный артефакт).
- CI (`ci.yml`) дополнительно гоняет `verify:windows-ci` и `verify:ios-ci`.

## 8. Файлы этой волны

- `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/schedule.cjs`, `desktop/build/icon.{ico,png}`;
- **Precision Console (волна 30.12):** `src/ui/desktop/DesktopChrome.tsx`,
  `DesktopTitleBar.tsx`, `DesktopSidebar.tsx`, `DesktopCommandPalette.tsx`,
  `DesktopShortcutsDialog.tsx`, `DesktopHome.tsx`, `DesktopIcons.tsx`;
  `src/core/desktop-command-palette.ts`, `desktop-shortcuts.ts`,
  `desktop-home-data.ts`; `desktop/windows-shell.cjs`
  (title bar overlay, Jump List, прогресс панели задач); `src/styles-desktop.css`
  (переписан под Precision Console); `src/core/desktop-shell.ts` (тема overlay);
  `src/App.tsx` (DesktopChrome, история, `data-desktop-tab`),
  `src/ui/screens/DashboardScreen.tsx` (desktop-only чанк «Пульта»),
  `src/ui/native/DesktopUpdateBanner.tsx` (класс `d-update-banner`),
  `desktop/deep-links.cjs`/`src/core/desktop-deep-link-target.ts` (цель `labs`);
  `scripts/health-engine-codesign.cer` (публичный сертификат),
  `docs/WINDOWS-APP-MASTER-PLAN.md` (мастер-план), `docs/WINDOWS-APP-ROADMAP.md`;
- **Precision Glass Workspace (волна 31.12):** `src/core/desktop-workspace.ts`,
  `desktop-workspace-store.ts`, `desktop-prefs.ts`, `desktop-data-search.ts`;
  `src/ui/desktop/DesktopChrome.tsx`, `DesktopTitleBar.tsx`, `DesktopSidebar.tsx`,
  `DesktopTabRail.tsx`, `DesktopTabSwitcher.tsx`, `DesktopSplitPane.tsx`,
  `DesktopWorkspaceRoot.tsx`, `DesktopHubLanding.tsx`, `DesktopCommandPalette.tsx`,
  `DesktopStart.tsx`, `DesktopSettingsSheet.tsx`, `DesktopFindBar.tsx`,
  `DesktopPageHeader.tsx`, `DesktopSegmentedTabs.tsx`, `DesktopUnderlineTabs.tsx`,
  `DesktopKpiCard.tsx`, `DesktopDrawer.tsx`, `DesktopSkeleton.tsx`,
  `DesktopEmptyState.tsx`, `DesktopAmbientArt.tsx` (Bioforge-фон),
  `screens/DesktopHub{Training,Nutrition,Labs,Risks,Pharma,Support}.tsx`;
  `src/styles-desktop-workspace.css` (разделы 0–10: база, Precision Glass,
  Bioforge Glass 8–9 и Bioforge Motion 10);
  тесты `src/ui/__tests__/desktop-ambient-art.test.tsx`,
  `desktop-glass-tokens.test.ts`; правки `src/App.tsx`, `src/main.tsx`,
  `src/core/desktop-shortcuts.ts`, `src/core/desktop-bridge.ts`,
  `desktop/main.cjs`/`preload.cjs` (IPC find-in-page), `TrainingScreen.tsx`,
  `LabsScreen.tsx`, `RiskScreen.tsx`, `PharmaScreen_parts/index.tsx`,
  `SupportScreen.tsx` (initialSubTab хабов); тесты `src/core/__tests__/desktop-*`
  и `src/ui/__tests__/desktop-*`, `app-desktop-workspace.test.tsx`; guard
  `tools/he-verify/src/desktop_ci.rs`; `e2e/windows-desktop-smoke.mjs`;
- `src/styles-desktop.css` (desktop-only чанк), `src/core/desktop-shell.ts`
  (desktop-only чанк сворачиваемой навигации), правки `src/main.tsx`
  (динамические импорты только для `platform === 'desktop'`);
- `desktop/reminder-store.cjs`, `desktop/reminder-tasks.cjs`,
  `desktop/reminder-sync-log.cjs`, `desktop/desktop-settings.cjs`,
  `desktop/updater.cjs`, `desktop/blockmap.cjs`, `desktop/update-history.cjs`,
  `desktop/speech-caps.cjs`, `desktop/deep-links.cjs`,
  `desktop/notification-actions.cjs` (трей, автозапуск, персист и фоновые задачи
  напоминаний с диагностикой, обязательные автообновления с историей,
  откатом/паузой и дифференциальной загрузкой, диктовка Windows, deep links,
  действия тостов «Отложить 10 мин»/«Открыть»); `scripts/diagnose-windows.mjs`,
  `scripts/sign-windows-local.ps1` (диагностика, локальная самоподпись);
  `public/tinyasr/*` (wasm/модель en-ru-uk/VAD/воркер/лицензии GPL-3.0) и
  `src/engines/tinyasr-dictation.ts` (офлайн-диктовка); `src/core/pl-set-video-store.ts`,
  `src/core/desktop-reminder-driver.ts`, `src/core/desktop-deep-link-target.ts`,
  `src/engines/desktop-dictation.ts` (видео подхода, напоминания ББ/ТА/
  единоборств, deep links, диктовка);
  `src/core/desktop-lock.ts`, `src/ui/desktop/*` (блокировка PIN/Windows Hello,
  автоблокировка по бездействию, карточки «Windows-версия», «Обновления
  (Windows)» и «Безопасность входа»); правки `src/App.tsx`,
  `src/core/data-space.ts`,
  `src/ui/screens/ProfileScreen_v2/ProfileSettingsTab.tsx`,
  `src/ui/native/useWakeLock.ts`, `src/core/support-reminders.ts`;
- Windows-камера/OCR: `src/core/native-bridge.ts` (видео desktop),
  `src/ui/components/BarcodeScanner.tsx`, `src/ui/screens/NutritionScreen.tsx`,
  `useLabelScan.ts`, `PLSetVideoButton.tsx`, `VideoCaptureCard.tsx`,
  `src/core/ocr-engine.ts`, `src/engines/food-vision.engine.ts`,
  `useDiaryQueue.ts`, `src/ui/screens/LabsScreen.tsx`;
- `electron-builder.cjs`, `scripts/build-windows.mjs`, `scripts/build-windows-icon.mjs`;
- `.github/workflows/windows-build.yml`; правки `.github/workflows/ios-build.yml`,
  `.github/workflows/ci.yml`;
- `src/core/desktop-bridge.ts`, `src/core/app-platform.ts`, `src/core/app-config.ts`,
  `src/core/native-bridge.ts`, `src/core/apk-share.ts`, `src/core/notifications.ts`,
  `src/core/app-updater.ts`, `src/core/pwa-manager.ts`, `src/core/service-worker.ts`,
  `src/main.tsx`, `vite.config.ts`, `src/ui/native/DesktopUpdateBanner.tsx`,
  `src/ui/desktop/DesktopUpdateCard.tsx`, `src/ui/desktop/update-text.ts`;
  web/TG/APK-стили (`styles.css`, `styles-native*.css`) не менялись — только
  `src/styles-desktop.css`;
- тесты: `src/core/__tests__/desktop-command-palette.test.ts`,
  `src/core/__tests__/desktop-shortcuts.test.ts`,
  `src/core/__tests__/desktop-home-data.test.ts`,
  `src/core/__tests__/desktop-windows-shell.test.ts`,
  `src/ui/__tests__/desktop-home.test.tsx`,
  `src/ui/__tests__/desktop-titlebar.test.tsx`,
  `src/ui/__tests__/desktop-sidebar.test.tsx`,
  `src/ui/__tests__/desktop-command-palette.test.tsx`,
  `src/ui/__tests__/desktop-shortcuts-dialog.test.tsx`,
  `src/core/__tests__/desktop-bridge.test.ts`,
  `src/core/__tests__/desktop-shell.test.ts`,
  `src/core/__tests__/desktop-lock.test.ts`,
  `src/core/__tests__/desktop-updater.test.ts`,
  `src/core/__tests__/desktop-update-history.test.ts`,
  `src/core/__tests__/desktop-blockmap.test.ts`,
  `src/core/__tests__/desktop-notification-actions.test.ts`,
  `src/core/__tests__/diagnose-windows.test.ts`,
  `src/core/__tests__/desktop-reminder-tasks.test.ts`,
  `src/core/__tests__/desktop-reminder-sync-log.test.ts`,
  `src/core/__tests__/desktop-deep-links.test.ts`,
  `src/core/__tests__/desktop-speech-caps.test.ts`,
  `src/core/__tests__/desktop-reminder-driver.test.ts`,
  `src/core/__tests__/pl-set-video-store.test.ts`,
  `src/engines/__tests__/desktop-dictation.test.ts`,
  `src/ui/__tests__/app-desktop-deeplink.test.tsx`,
  `src/ui/screens/ProfileScreen_v2/__tests__/profile-notes-desktop.test.tsx`,
  `src/core/__tests__/desktop-stores.test.ts`,
  `src/core/__tests__/desktop-ocr-offline.test.ts`,
  `src/core/__tests__/desktop-ocr-pdf.test.ts`,
  `src/core/__tests__/native-bridge-desktop.test.ts`,
  `src/ui/__tests__/desktop-app-lock.test.tsx`,
  `src/ui/__tests__/desktop-security-card.test.tsx`,
  `src/ui/__tests__/desktop-windows-card.test.tsx`,
  `src/ui/__tests__/wake-lock-native.test.tsx`,
  `src/ui/__tests__/desktop-update-banner.test.tsx`,
  `src/ui/__tests__/desktop-update-card.test.tsx`,
  `src/ui/components/__tests__/barcode-scanner-desktop.test.tsx`,
  `src/ui/__tests__/barcode-nutrition-desktop.test.tsx`,
  `src/ui/screens/ProfileScreen_v2/__tests__/profile-settings-desktop.test.tsx`,
  `src/ui/screens/TrainingScreen_parts/__tests__/video-capture-card-desktop.test.tsx`,
  дополнения в `app-platform.test.ts`, `app-updater.test.ts`,
  `native-bridge-desktop.test.ts`, `support-reminders.test.ts`,
  `note-speech.test.ts`, `food-vision-engine.test.ts`,
  `data-space*.test.ts`;
- `e2e/windows-desktop-smoke.mjs`;
- `ios/App/App/App.entitlements`, `ios/App/App/Info.plist`,
  `ios/App/App.xcodeproj/project.pbxproj`, `docs/IOS-APP.md`;
- `tools/he-verify/src/desktop_ci.rs`, `tools/he-verify/src/main.rs`,
  `package.json`, `package-lock.json`, `.gitignore`, `docs/WINDOWS-APP.md`.
