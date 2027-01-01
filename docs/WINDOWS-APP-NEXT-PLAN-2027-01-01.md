# Windows-приложение Health Engine — план остатков и новых фич после 3.0 «Bioforge Atlas»

> **Дата:** 01.01.2027. **База:** `main` @ `746f2db51` (после волн 20–23 web UI v2;
> код 3.0 — коммиты `8b089e2e7`, `e08f7ade0`, `63a9d8990`, `0ff1f522b`).
> **Статус:** только план — код по этому документу ещё не писался.
> **Дополнение 02.01.2027:** визуальные доноры — §5.1 (V-01…V-10, волна 13);
> стеклянные виджеты 2.0 — §5 F-22/F-23 и **волна 14** (`GLASS-WIDGETS-CONCEPT-2027-01-02.md`);
> APK-слой — `docs/APK-VISUAL-ANALYSIS-2027-01-02.md`; итоговый план двух
> слоёв (Windows + APK параллельно) — `docs/FINAL-MASTER-PLAN-2027-01-02.md`;
> каталог доноров — `docs/VISUAL-DONORS-2027-01-01.md`.
> **Источники:** `docs/WINDOWS-APP.md`, `docs/WINDOWS-APP-ROADMAP.md`,
> `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`,
> `docs/WINDOWS-APP-V3-QA-REPORT.md`, `docs/WINDOWS-APP-MASTER-PLAN.md` +
> сверка с кодом (`src/ui/desktop/**`, `src/core/desktop-*`, `desktop/*.cjs`,
> `src/App.tsx`, `electron-builder.cjs`, `.github/workflows/*`,
> `e2e/windows-desktop-smoke.mjs`, `tools/he-verify/src/desktop_ci.rs`).
>
> Формат: остатки 3.0 — `R-xx`, долг/дефекты в уже сделанном — `D-xx`,
> внешние блокеры — `X1…X7`, новые фичи — `F-xx`, волны — 7…14
> (версии 3.1.0 → 3.4.0). Приоритеты: **P0** — блокер релиза/данных,
> **P1** — крупный пользовательский эффект, **P2** — усиление, **P3** — долг.
> Сложность: S (≤0,5 дня), M (1–2 дня), L (3–7 дней), XL (>1 недели).

---

## 0. Резюме (что важно знать сразу)

1. **Код 3.0 «Bioforge Atlas» готов и проверен, но в релиз не попал.**
   Последний Windows-релиз с установщиком — **v3.0.57 (29.12.2026)**; релизы
   v3.0.58…v3.0.83 (включая v3.0.83 «Latest» на 01.01.2027 09:19 UTC) содержат
   только `app-*.apk` и `web-bundle-*.zip` — Windows-ассетов в них нет.
   `windows-build.yml` последний раз запускался 29.12.2026 (ручной
   `workflow_dispatch`); триггер `push: tags v*` не срабатывает, потому что
   релизы/теги создаёт `android-apk.yml` через `GITHUB_TOKEN` (такой push не
   запускает другие workflow). Т.е. все изменения волн 0–6 (визуал, Command
   Center, Quick Capture, раскладки, Windows-интеграции, бэкап видео,
   медиапак) пользователь установщиком ещё не получил.
2. **Главный незакрытый остаток кода — 9 легаси-экранов внутри 3.0-оболочки:**
   Тренировки, Питание, Анализы, Риски, Фарма, БАДы (6 хаб-разделов),
   Календарь, AI-коуч и хаб «Здоровье» — это тонкие обёртки
   `DesktopScreenShell` (17–23 строки) поверх экранов 832–8663 строк;
   нативные раскладки 3.0 сделаны только для Заметок, Статей, Журнала,
   Магазина и Профиля.
3. **Размер установщика:** NSIS **499,2 МБ**, portable ZIP **544,2 МБ**,
   `app.asar` **574,7 МБ**; `public/` = **548,2 МБ**, из них
   `exercise-catalog-media` **211,8 МБ**, `mediapipe` 75,1, `tesseract` 48,1,
   `tinyasr` 35,4, `models` 34,1, `exercise-media` 31,4. Вынос медиапака в
   докачиваемый архив (W5-57) не делался — только исключены 19 PNG/JPG
   (−35,7 МБ сырых).
4. **Отложено осознанно (W5-58):** шифрование локального хранилища (W3-07),
   внешняя телеметрия (W3-08 — выкл), API расширения команд (W3-06).
   PIN/Windows Hello **не шифруют** IndexedDB/localStorage.
5. **Внешние блокеры:** X1 — доверенная подпись (OV/EV или Azure Trusted
   Signing; самоподписанный сертификат в CI есть, но SmartScreen на чужих ПК
   его не доверяет); X2 — MSIX + WNS push для уведомлений при закрытой
   сессии Windows; X3 — ручные проверки ОС (реальный клик по кнопке тоста,
   живой микрофон/нативное распознавание речи, реальные переключатели ОС).
6. **Долг CI/e2e/тестов:** `ci.yml` гоняет только тесты с префиксами
   `desktop-`/`app-desktop-` (теряет `desktop/__tests__/*.cjs`,
   `diagnose-windows.test.ts`, `native-bridge-desktop.test.ts`,
   `engines/*desktop*`, `screens/*-desktop*`); `windows-build.yml` не гоняет
   `type-check`/vitest/`verify:windows-ci` и не зависит от CI; e2e не покрывает
   установку NSIS, portable ZIP, реальное обновление, мультиокно, печать,
   Windows Hello, глобальный хоткей, трей, Jump List/thumbar, Планировщик
   задач, сессионное восстановление, миграции данных.
7. **Деинсталляция не чистит следы в системе:** `HKCU\Software\Classes\health­engine`
   (протокол), задачи `\HealthEngine\Reminder-*`, запись автозапуска
   `HKCU\…\Run` — в `main.cjs`/NSIS нет хука очистки (данные в `%APPDATA%`
   сохраняются намеренно, `deleteAppDataOnUninstall: false`).
8. **Новые фичи 01.01.2027 (волны 20–23 web UI v2) в Windows-версии** работают
   как легаси-экраны внутри оболочки, но не имеют ни desktop-раскладок, ни
   своих команд палитры/deep links/сайдбара: 7 студий тренировок (включая
   «Здоровье»), «Студия диагностики», дизайн-система «Lumen Ledger» v2
   (desktop сознательно оставлен на «Bioforge Atlas»).
9. **Дефекты/долг безопасности, найденные сверкой кода (P1):**
   откат обновления запускает сохранённый установщик **без перепроверки
   SHA-256/подписи** (D-10); доверие к обновлению не привязано к издателю —
   `unsigned`/`unknown` допускаются, а `subject` сертификата не сверяется
   (D-11); два несогласованных механизма Windows Hello — нативный
   `UserConsentVerifier` на локскрине показывается и разблокирует без PIN
   независимо от настройки (D-12); вторичные окна не получают lock/события и
   тему overlay (D-13); popup-окна `window.open` без preload/guard/лимита
   (D-14); проверка отправителя IPC только в 5 из ~30 обработчиков (D-15);
   CSP с `unsafe-inline`/`unsafe-eval` и `connect-src` на любой хост (D-16).
10. **Функциональные дефекты desktop-режима (P1):** «Поделиться
    тренировкой» на desktop ничего не делает (`shareText` → `false` без
    фолбэка, D-28); напоминания курса скрыты (`isNativeApp()` вместо
    desktop, D-26); дневник БАДов на desktop идёт по web-ветке таймеров
    `Notification` (D-27); deep-link `profile-settings-apk` на desktop ведёт
    в пустоту (D-25); Web Push-карточка в настройках бесполезна (D-29);
    часть печати/экспорта идёт мимо desktop-моста (D-30).
11. **Новые Windows-фичи, которых ещё нет:** Mica/`backgroundMaterial`,
    drag-and-drop импорт файлов, ассоциации файлов (`.hebackup` и др.),
    `crashReporter`/минидампы, portable-режим (данные рядом с exe), плавающее
    always-on-top окно таймера отдыха, автономные бэкапы в выбранную папку +
    видео-архив, шифрование бэкапа/DPAPI-хранилище секретов, tray-сводка «на
    сегодня», `printToPDF` напрямую в файл, CLI-быстрый ввод, пакетный импорт
    PDF из папки, Bluetooth-весы/пульсометры (кандидат).
12. **Порядок работ:** сначала волна 7 (выпустить 3.0 релизом + починить
    релизный конвейер и CI-гейты + синхронизировать доки), затем волна 8
    (безопасность обновлений/окон/IPC + функциональные дефекты desktop-режима
    + e2e/юнит-база), волны 9–10 (нативные раскладки Тренировки/Питание →
    Анализы/Риски/Фарма/БАДы/Здоровье/Календарь/Коуч), волна 11 (медиапак и
    размер), волна 12 (данные/приватность + Windows-интеграции 3.1 + новые
    web-фичи).

---

## 1. Снимок состояния на 01.01.2027 (факты с доказательствами)

| Область | Факт | Доказательство |
|---|---|---|
| Релиз Windows | последний с установщиком — **v3.0.57** (29.12.2026); v3.0.58…v3.0.83 — без Windows-ассетов | `gh release view v3.0.57 --json assets` → `HealthEngine-Setup-3.0.57-windows-x64.exe`, `…zip`, `SHA256SUMS-windows.txt`; `gh release view v3.0.83` → только `app-debug.apk`, `app-release.apk`, `web-bundle-v3.0.83.zip` |
| Запуски `windows-build` | только 4 ручных `workflow_dispatch` (27–29.12.2026) | `gh run list --workflow windows-build.yml` |
| Триггер релиза | `android-apk.yml` создаёт теги/релизы через `gh release create` (`GITHUB_TOKEN`) — `push: tags` в `windows-build.yml:27-29` не зажигается | `.github/workflows/windows-build.yml:16-29`, `android-apk.yml:436-443` |
| Код 3.0 | в `main` (`8b089e2e7`, `e08f7ade0`, `63a9d8990`, `0ff1f522b`); `HEAD` ушёл дальше (волны web UI v2 20–23) | `git log --oneline -- desktop src/ui/desktop …` |
| Desktop-тесты | **78 файлов / 1390 тестов**; профильные наборы **11 файлов / 173 теста** (бэкап/хранилище/Quick Capture/диагностика/настройки) | `docs/WINDOWS-APP-V3-QA-REPORT.md` §8 |
| Guard | `cargo test` he-verify **71 passed**; `verify:windows-ci` OK; `verify:apk-design` OK | `docs/WINDOWS-APP-V3-QA-REPORT.md` §8 |
| E2E | `e2e/windows-desktop-smoke.mjs` PASS для `dist/` и упакованного `dist-windows/win-unpacked/Health Engine.exe` | `docs/WINDOWS-APP-V3-QA-REPORT.md` §8 |
| QA-метрики | `firstPaint 1925 мс`, DOMContentLoaded 808 мс, FPS 122, RAM 465 МБ, переключение вкладки 13 мс, CSS workspace 131 КБ min; 1024/900/768/640/420 — overflow=false; 0 ошибок страницы/консоли | `docs/WINDOWS-APP-V3-QA-REPORT.md` §8 |
| Артефакты | `app.asar` 574,7 МБ; NSIS 499,2 МБ; portable ZIP 544,2 МБ | сборка `build-windows.mjs --skip-web` 01.01.2027, QA §8 |
| Окружение | Electron `^45.8.2`, electron-builder `^26.18.0`, Playwright `^1.62.1`, Node engines `>=20 <25` (CI 20, Windows-сборка 22), Windows 10/11 **x64 only** | `package.json:8,128-132`, `.github/workflows/ci.yml:14`, `windows-build.yml:76`, `electron-builder.cjs:86-89` |
| Публичные ассеты | `public/` 548,2 МБ: exercise-catalog-media 211,8; mediapipe 75,1; tesseract 48,1; tinyasr 35,4; models 34,1; exercise-media 31,4; gamx 21,5; exercise-arm-media 17,6; biomechanics 15,9; organs 14,0 | замер `Get-ChildItem public/<dir>` 01.01.2027 |

### 1.1. Что уже закрыто в 3.0 (не переделывать)

- **Визуал «Bioforge Atlas»:** токены/типографика/доменный тинт, Ambient 3.0
  (арт, зерно, параллакс), кит v3 (Toolbar/Card/DataTable/Inspector/Banner/
  ErrorState/Sparkline/useCountUp), «Пульт 3.0» (Today Dial, редактируемая
  раскладка, итоги недели, инсайты), FLIP вкладок, crossfade крошек, тема
  «Системная», масштаб UI 100–200%, AMOLED «тонкий арт» opt-in.
- **Навигация:** Command Center v3 (режимы `> @ # / ?`, превью, live-region,
  справка), Quick Capture (7 видов, `workout` — реальная сессия, undo),
  рабочие пространства, онбординг и «Что нового», переназначение клавиш + F1,
  deep links 3.0 (`note&id`, `quick&text`, `workspace&id`, все хабы, `start`),
  превью вкладок, drag-to-split, восстановление сессии после сбоя,
  вертикальные вкладки opt-in, сайдбар/крошки/избранное/история/статус,
  нативное меню «Вкладки».
- **Экраны:** нативные Заметки (3-pane), Статьи (2-pane), Журнал
  (list-detail), Магазин (list-detail + сравнение), Профиль (2 колонки) —
  у всех «Классический вид»; оболочки `DesktopScreenShell` для остальных
  14 экранов; 6 хаб-лендингов; «Старт»; «Настройки 2.0» (8 разделов).
- **Данные:** Quick Capture во все хранилища, полная копия JSON с видео
  подходов (`approachVideos`, лимит 24 МиБ), бюджет 48 МБ и лимит импорта
  60 МБ, строгое чтение IDB, откат вытеснения видео, device-level ключи.
- **Windows-интеграции:** thumbar (4 кнопки) + overlay + прогресс на панели
  задач, Jump List (4 задачи), трей-меню, автозапуск, нативный Windows Hello
  (`UserConsentVerifier`), мультиокно (≤5), диагностика JSONL + хвост в
  `diagnose:windows`, бета-канал, экспорт/печать из Command Center, экран
  замка PIN/Hello/автоблокировка (0/5/15/30/60 мин), deep link
  `healthengine://` (28 целей), тосты с «Отложить 10 мин»/«Открыть»,
  фоновые задачи Планировщика, обязательные автообновления (SHA-256,
  Authenticode, blockmap/Range, история, откат, пауза), диктовка tinyasr +
  фолбэк `System.Speech`, камера/OCR/видео подхода через Chromium.
- **Медиапак:** исключены 19 PNG/JPG-фолбэков и неиспользуемых артов
  (−35,7 МБ сырых): app.asar 574,7 МБ, NSIS 499,2 МБ, ZIP 544,2 МБ.
- **QA/доступность:** skip-link первым в DOM, возврат фокуса после палитры,
  эмуляция режимов ОС (reduced motion/transparency, forced-colors), 15/15
  остановок Tab с видимым фокусом, 7 размеров окна, второе окно, фейковый
  микрофон, 0 ошибок страницы/консоли; 78 файлов / 1390 desktop-тестов,
  11 файлов / 173 профильных теста, cargo 71, e2e PASS (dist + packaged).

---

## 2. Остатки 3.0 (не сделано или сделано частично)

### R-01 · P1 · XL — Нативные desktop-раскладки 6 хаб-разделов (W5-31…W5-34)

- **Статус:** частично. Сделаны лендинги хабов (`DesktopHub*.tsx`, 12–19 КБ,
  bento + summary на реальных данных) и общий хром (`DesktopScreenShell`),
  но сами разделы — легаси-экраны без переписывания.
- **Доказательство:**
  - `src/App.tsx:186-201` — `DESKTOP_SCREEN_SHELLS` для `training`, `nutrition`,
    `labs`, `risks`, `pharma`, `support` (и `calendar`, `coach`, `health`).
  - Обёртки по 17–23 строки: `src/ui/desktop/screens/DesktopTrainingWorkspace.tsx:1-23`,
    `DesktopNutritionWorkspace.tsx`, `DesktopLabsWorkspace.tsx`,
    `DesktopRisksWorkspace.tsx`, `DesktopPharmaWorkspace.tsx`,
    `DesktopSupportWorkspace.tsx`, `DesktopHealthHub.tsx` — все рендерят
    `DesktopScreenShell` вокруг `{children}`.
  - Обёртки по 17–23 строки и **не используют** `subTab`/`onOpenRoute`
    (`DesktopScreenShell.tsx:25-33`) — просто рендерят `{children}`.
  - Легаси-файлы (≈ строк на 01.01.2027): `TrainingScreen.tsx` 2014
    (+ части `TrainingScreen_parts/*`), `NutritionScreen.tsx` 8760 (+ parts),
    `LabsScreen.tsx` 7337 (+ parts), `RiskScreen.tsx` 4813,
    `PharmaScreen_parts/index.tsx` 847 + `PharmaCourseScreen.tsx` 2808
    (+ 8 вкладок), `SupportScreen.tsx` 6836 (+ parts),
    `src/ui/HealthHub.tsx` 85.
  - `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md:18` — «W5-31…W5-34: ⚠️
    оболочки + чистый хром … 2-колоночные раскладки не перестраивались»;
    `docs/WINDOWS-APP.md:657-660`.
- **Что сделать (по одному нативному workspace на раздел, легаси не
  переписывать — извлекать/оборачивать компоненты):**
  - `DesktopTrainingWorkspace`: дневник 2 кол. (список сессий + инспектор),
    планировщик, студии (`TrainingStudioHub` — 7 студий, `DiagnosticStudioHub`),
    аналитика; deep-link `subTab`; «Классический вид».
  - `DesktopNutritionWorkspace`: дневник 2 кол. (приёмы + кольца КБЖУ),
    drawer «Добавить приём», 25 вкладок → рельс разделов/табов, рецепты-reader.
  - `DesktopLabsWorkspace` + `DesktopRisksWorkspace`: таблица анализов +
    тренды + инспектор; риски/механизмы/отчёты (источник чисел — только
    существующие движки, `repo_lab`).
  - `DesktopPharmaWorkspace` + `DesktopSupportWorkspace`: таймлайн курса/PK,
    стек/взаимодействия; БАДы/протоколы.
  - `DesktopHealthHub`: 4 карточки-сегмента на desktop-кит (сейчас веб-кит
    `HubCard`/`HubGrid` из `src/ui/kit`).
- **Критерии приёмки:** у каждого раздела — desktop-раскладка с
  `DesktopScreenShell` + `subTab`/`onOpenRoute`, тесты (как
  `desktop-notes-workspace.test.tsx` — 19 тестов), «Классический вид» с
  легаси-экраном, скриншоты 1440×900/1024×768 × dark/light, существующие
  тесты/движки зелёные, `verify:apk-design`/`verify:windows-ci` OK,
  e2e-проверка «хаб → карточка → подраздел → назад».
- **Риск:** файлы 4–9 тыс. строк — только точечные извлечения, без
  форматирования Prettier-ом; медицинские числа не менять.

### R-02 · P2 · L — Нативные Календарь и AI-коуч (W5-41, W5-43)

- **Статус:** не делались; легаси внутри оболочки с чистым хромом.
- **Доказательство:** `DesktopCalendarWorkspace.tsx:1-17`,
  `DesktopCoachWorkspace.tsx` (17 строк); `src/ui/screens/CalendarScreen.tsx`
  (34 строки-маршрутизатор → `ProfilePlannerTab.tsx` ≈8227 строк),
  `CoachScreen.tsx` (32 → `ProfileCoachTab.tsx` ≈4964 строки);
  `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md:19,867-870`.
- **Что сделать:** `DesktopCalendarWorkspace` — grid месяца + agenda +
  инспектор события 3-pane; `DesktopCoachWorkspace` — split (диалоги/подопечные
  + чат + контекст); «Классический вид»; deep-link `subTab`.
- **Критерии приёмки:** существующие тесты планировщика/коучинга зелёные,
  новые UI-тесты, скриншоты, e2e «Пульт → Календарь → событие».

### R-03 · P1 · L — Медиапак и размер установщика (W5-57)

- **Статус:** частично (замер + 19 исключений). Вынос/докачка и пережатие не
  делались.
- **Доказательство:** `electron-builder.cjs:27-71` (пакует весь `dist/**/*`
  кроме 19 файлов), `docs/WINDOWS-APP-V3-QA-REPORT.md:187-192,263-268`;
  замер `public/` 548,2 МБ (см. §1).
- **Что сделать (варианты, выбрать в §8):**
  - **A. Lite + медиапак по требованию:** базовый установщик без
    `exercise-catalog-media` (211,8 МБ) и, возможно, `exercise-arm-media`
    (17,6) / `gamx` (21,5); при первом открытии медиатеки — загрузка
    `media-pack-<ver>.zip` из GitHub Release с SHA-256 из
    `SHA256SUMS-windows.txt` (повторно использовать механизм updater:
    проверка суммы, докачка, распаковка в `userData/media-pack/<ver>/`,
    префлайт места); честное пустое состояние «медиапак не загружен».
  - **B. Full offline / Lite:** два установщика (как сейчас + облегчённый);
  - **C. Пережатие:** WebP→AVIF для каталога, дедуп, выкинуть неиспользуемое
    (после замера).
- **Критерии приёмки:** NSIS ≤ ~280–300 МБ (Lite), Full офлайн сохраняется;
  после скачивания медиапака медиатека/3D/OCR работают; e2e/юнит-тесты
  загрузчика и отсутствия медиапака; цифры «до/после» в docs; `SHA256SUMS`
  обновлён; офлайн-установщик без сети не деградирует.

### R-04 · P3 · S — Решение по API расширения команд (W3-06)

- **Статус:** отложено (W5-58), код не создавался (`src/core/desktop-extensions.ts`
  отсутствует; `registerDesktopCommand` нет).
- **Что сделать:** принять решение до реализации: либо «не делаем» с явной
  записью в ограничениях, либо `registerDesktopCommand` только для встроенных
  команд (без загрузки кода с диска) + guard.
- **Критерии приёмки:** запись решения в `docs/`; если реализуем — тесты/guard.

### R-05 · P2 · L — Шифрование локального хранилища (W3-07 / ROADMAP 3.6)

- **Статус:** отложено осознанно; PIN/Hello защищает экран, но **не шифрует**
  данные на диске (`docs/WINDOWS-APP.md:714-722`).
- **Что сделать (минимум — программа-максимум):**
  1. DPAPI/safeStorage для секретов: пароль/PIN-верификатор и ключи замка —
     `safeStorage.encryptString/decryptString` (Windows DPAPI), миграция
     существующих записей `he_desktop_lock_v1`.
  2. Опциональный пароль на экспортируемый бэкап (WebCrypto PBKDF2/Argon2 +
     AES-GCM; новый формат `he-backup-v2`, обратная совместимость импорта).
  3. Оценка шифрования IndexedDB: либо шифровать чувствительные домены
     (анализы/фарма/заметки) на уровне приложения (WebCrypto), либо
     документировать отказ; SQLCipher в Electron без нативной сборки
     (`npmRebuild:false`) нежелателен.
- **Критерии приёмки:** миграция без потери данных (тест restore старого
  формата), PIN/Hello-поток не ломается, тесты шифрования/расшифровки,
  явная запись в docs «что шифруется, что нет».

### R-06 · P3 · S — Внешняя телеметрия (W3-08 / ROADMAP 4.5)

- **Статус:** осознанно выкл.; есть локальные `diagnostics/app-*.jsonl`,
  `update-history.json`, `reminder-tasks-log.json`, `diagnose:windows`.
- **Что сделать:** оставить выкл.; при желании — опциональный экспорт
  диагностики в файл (уже есть `he:diag-bundle`) и локальные минидампы
  (`crashReporter`, см. F-04) без отправки.

### R-07 · P0 (внешний) — Доверенная подпись (X1)

- **Статус:** самоподписанный сертификат заведён в CI/локально; на чужих ПК
  SmartScreen предупреждает. Последние релизы 3.x вообще без Windows-ассетов
  (см. R-09).
- **Что нужно:** платный OV/EV-сертификат (экспортируемый `.pfx`) или Azure
  Trusted Signing; заменить `WINDOWS_CERTIFICATE_*`, обновить
  `scripts/health-engine-codesign.cer`, пересобрать релиз.
- **Критерии приёмки:** `Get-AuthenticodeSignature` = `Valid` на установщике
  и `Health Engine.exe`; автообновление показывает `signatureStatus:'valid'`.

### R-08 · P2 (внешний/ручной) — Ручные проверки ОС (X3 / W5-02)

- **Статус:** эмуляция закрыта (QA §8), но вживую не проверялись:
  клик по кнопке тоста Windows («Отложить 10 мин»/«Открыть»), реальный
  микрофон в Electron (tinyasr и `System.Speech` при наличии языкового
  пакета «Речь Windows»), реальные переключатели ОС (reduced
  motion/transparency, high contrast), системный масштаб Windows 125/150%,
  доверие сертификату.
- **Что сделать:** чек-лист ручного прогона на ПК (зафиксировать результат
  в QA-отчёте §9): установка → тост (свернуть/закрыть окно) → клик
  «Отложить»/«Открыть» → диктовка в Заметке → переключение режимов ОС →
  масштаб 125/150%.
- **Критерии приёмки:** таблица результатов «проверка → дата → OK/дефект»
  в QA-отчёте; найденные дефекты — в план/фиксы.

### R-09 · P0 · M — Выпустить 3.0 и починить релизный конвейер (W5-65)

- **Статус:** не сделано. Код 3.0 в `main`, но Windows-релиз — v3.0.57
  (29.12.2026). Релизы v3.0.58…v3.0.83 — без Windows-ассетов.
- **Доказательство:** `gh release list`, `gh run list --workflow windows-build.yml`
  (4 запуска, все `workflow_dispatch` 27–29.12), `android-apk.yml:436-443`
  (`gh release create` с `GITHUB_TOKEN`), `windows-build.yml:16-29`
  (триггер `push: tags` + `workflow_dispatch`).
- **Что сделать:**
  1. Запустить `windows-build.yml` на `main` (dispatch, `version=3.0.84` или
     следующий актуальный, `publish=true`) — получить установщик 3.0.x с
     Bioforge Atlas, проверить подпись (самоподписанный сертификат,
     `signed=true`) и e2e-гейт.
  2. Починить конвейер, чтобы Windows-ассеты появлялись в каждом релизе:
     либо в `android-apk.yml`/`apk-release` после создания релиза
     вызывать `windows-build.yml` через `workflow_dispatch`
     (`gh workflow run`, токен с `actions:write`), либо в
     `windows-build.yml` добавить триггер `workflow_run` (после успешного
     `android-apk`/`Android Release`), либо единый релизный workflow
     (tag → android + ios + windows). Выбрать в §8.
  3. Release notes: секция `<!-- windows-assets -->` уже идемпотентно
     обновляется (`windows-build.yml:423-469`); добавить в неё ссылку на
     установщик и пометку подписи.
  4. Обновить `docs/WINDOWS-APP.md` §7 (релиз 3.0.x) и QA-отчёт (факт релиза).
- **Критерии приёмки:** релиз `vX.Y.Z` содержит `HealthEngine-Setup-…exe`,
  `HealthEngine-…zip`, `SHA256SUMS-windows.txt`, blockmap, `.cer`; установка
  на чистом ПК → версия 3.0.x, экран «Пульт» Bioforge Atlas; автообновление
  с v3.0.57 → 3.0.x проходит (SHA-256 + подпись/допуск `unknown`).

### R-10 · P2 · S–M — Мёртвые экспорты и незавершённая проводка (L34)

- **Статус:** частично. `desktopOpenDataFolder` подключён в
  `DesktopDiagnosticsPanel.tsx:15,137`; остальное не подключено.
- **Доказательство (grep по `src/`, без тестов):**
  - `useDesktopPaneActive` — только определение
    `src/ui/desktop/DesktopWorkspaceRoot.tsx:39`; тяжёлые экраны в сплите не
    паузятся (W5-61 фактически не закрыт).
  - `createNavHistory` — только определение `src/core/desktop-nav-history.ts:37`;
    весь модуль (94 строки) не импортируется в проде (история вкладок живёт
    в `desktop-workspace.ts`).
  - `scheduleDesktopRecurringReminder` — только определение
    `src/core/desktop-reminder-driver.ts:133`.
  - `isDesktopShell` — только определение `src/core/desktop-bridge.ts:286`.
  - `onFocusPane` — объявлен `DesktopChrome.tsx:81`, вызывается
    `DesktopChrome.tsx:1274,1298`, но `App.tsx` его не передаёт.
  - `DesktopHubProps` продублирован в 6 хабах (`DesktopHubLabs.tsx:24`,
    `DesktopHubTraining.tsx:30`, `DesktopHubPharma.tsx:21`,
    `DesktopHubSupport.tsx:24`, `DesktopHubRisks.tsx:22`,
    `DesktopHubNutrition.tsx:28`).
  - **Компоненты кита v3 используются только тестами** (в прод-коде нет
    ссылок): `DesktopDataTable.tsx` (201 строка), `DesktopInspector.tsx`
    (115), `DesktopDrawer.tsx` (125, только внутри Inspector),
    `DesktopToolbar.tsx` (18), `DesktopUnderlineTabs.tsx` (99),
    `DesktopSegmentedTabs.tsx` (118) — импорты только в
    `src/ui/__tests__/desktop-ui-kit-v3.test.tsx:14-19` и
    `desktop-ui-kit.test.tsx`; при этом `src/core/desktop-whats-new.ts:29-32`
    заявляет, что «DataTable, Inspector … применяется на экранах и хабах».
  - Компоненты кита из плана 2.0 (`DesktopSheet`, `DesktopDialog`,
    `DesktopContextMenu`, `DesktopTooltip`, `DesktopToast`,
    `DesktopGlassToggle`) не созданы (нет файлов в `src/ui/desktop/`).
  - `desktopSetGlobalShortcut` (`desktop-bridge.ts:694-706`) и
    `desktopSetUiZoom` (`:758-772`) — обёртки, не используемые UI (UI идёт
    через `setDesktopSettings`/`window.heDesktop.setUiZoom`).
- **Что сделать:** подключить `useDesktopPaneActive` (провайдер активной
  панели в `DesktopSplitPane`/`DesktopWorkspaceRoot`; использовать в
  тяжёлых экранах/3D/rAF: пауза `requestAnimationFrame`, таймеров, видео);
  `onFocusPane` передать из `App.tsx` (или удалить); `createNavHistory`,
  `scheduleDesktopRecurringReminder`, `isDesktopShell` — либо использовать,
  либо удалить (и синхронно поправить guard-needles); `DesktopHubProps` —
  один общий тип; компоненты кита — либо внедрить в хабы/экраны волн 9–10,
  либо удалить вместе с CSS и поправить текст «Что нового»; по
  `DesktopDialog`/`DesktopToast` — решить, нужны ли они для единообразия.
- **Критерии приёмки:** grep не находит неиспользуемых экспортов (кроме
  задокументированных), тест на паузу панели (виртуализация/rAF), guard и
  тесты зелёные.

### R-11 · P3 · S — Mica / `backgroundMaterial` (W2-05, W5-15)

- **Статус:** не сделано/не запротоколировано. В `desktop/main.cjs` нет
  `backgroundMaterial`, `setBackgroundColor`; окно рисует фон CSS.
- **Что сделать:** на Windows 11 (сборка ≥ 22000) — опционально
  `backgroundMaterial: 'mica'` для главного окна с фолбэком на CSS-фон; на
  Windows 10 — `setBackgroundColor` по теме; проверить читаемость текста
  и стеклянных поверхностей.
- **Критерии приёмки:** выбор темы dark/light/amoled/системная не ломает
  фон; на Win10 фолбэк; скриншоты; ручная проверка на Win11.

### R-12 · P2 · M — Бэкап видео: лимиты и отдельный видео-архив

- **Статус:** blob'ы видео подходов входят в полную копию JSON (base64,
  лимит 24 МиБ сырых байт, общий бюджет base64 48 МБ, лимит импорта 60 МБ);
  большие архивы не входят (`approachVideosOmitted` —
  `docs/WINDOWS-APP-ROADMAP.md:249-252`, `src/core/data-backup.ts`).
- **Что сделать:** экспорт/импорт отдельного видео-архива (ZIP с
  `videos/<id>.webm` + манифест) без лимита 24 МиБ; выбор папки/сохранение
  через `dialog.showSaveDialog`; предупреждение в UI; обратная совместимость
  текущего JSON-бэкапа.
- **Критерии приёмки:** тесты round-trip архива (включая >24 МиБ),
  офлайн-проверка, UI-кнопка в «Хранилище»/«Данные».

### R-13 · P3 · S — Синхронизация документации (фактические расхождения)

- **Проверено, что устарело:**
  - `docs/WINDOWS-APP-V3-QA-REPORT.md:63-64` — «768/640/420 — нет», zoom —
    «в W5-60», при закрытых §7–§8 (`QA:161-179,241-243`).
  - `docs/WINDOWS-APP-V3-QA-REPORT.md:145-148` — «вторичное окно визуально
    не проверялось» (закрыто §8, `QA:253-255`).
  - `docs/WINDOWS-APP.md:746-748` — «бэкап переносит только ссылки
    `idb:set-video/<id>`, blob'ы остаются локально» — противоречит §2.5
    (`WINDOWS-APP.md:636-639`).
  - `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md:19` — в статусе волны 4
    перепутаны ID: «W5-41/43 Статьи» (правильно W5-41 Календарь, W5-43 Коуч,
    W5-44 Статьи — ср. `:867-870`).
  - `docs/WINDOWS-APP-ROADMAP.md:21` — шапка «Код 3.0 ещё не писался»;
    `:240-241` — «гейт `Valid` в CI не пропустит самоподписанный сертификат»
    (противоречит §4.2/`WINDOWS-APP.md:815-819`); `:234` — «установщик
    ~525–560 МБ» (факт 499,2 МБ); `:348-355` — в «остаётся открытым» до сих
    пор перечислены уже сделанные в 3.0 thumbar/overlay, нативный Windows
    Hello, мультиокно, бета-канал, клавиши, онбординг, диагностика.
  - `docs/WINDOWS-APP-ROADMAP.md:239-241,312` — CI-долг/локальный билд
    (частично актуально, см. D-02).
- **Что сделать:** проход по 4 документам, исправить статусы/цифры/ID,
  сослаться на этот план как на следующий уровень.

### R-14 · P2 · M — Новые web-фичи (волны 20–23 UI v2) в Windows-версии

- **Статус:** работают как легаси-экраны внутри оболочки (тот же `dist/`), но
  не интегрированы в desktop-навигацию, палитру, deep links, избранное,
  пространства и не имеют desktop-раскладок.
- **Что появилось в web после 3.0:**
  - дизайн-система **«Lumen Ledger» v2** (`docs/DESIGN-V2.md`; desktop
    сознательно не тронут — `DESIGN-V2.md:172`), токены/кит `src/ui/kit`;
  - 7 студий тренировок: `TrainingStudioHub` (721 строка; 7-я студия —
    «Здоровье»: 8 разделов, 20 всего — `docs/UI-V2-WAVE23-REPORT-2027-01-01.md`;
    всего 7 студий / 17+ калькуляторов);
  - «Студия диагностики» на дизайн-системе v2: 6 хабов
    (`DiagnosticStudioHub.tsx` 730 строк, `docs/UI-V2-WAVE22-REPORT-2027-01-01.md`);
  - перестроенные экраны «Питание» (25 вкладок), «Тренировка», «Профиль».
- **Что сделать:** команды палитры/сайдбара/избранного для студий; deep
  links `healthengine://open?target=training&studio=…` (и health/diagnostics);
  desktop-обёртки для новых экранов; ревизия «Классического вида» после
  перевёрстки; решить по дизайн-системе (см. §8 и F-11).
- **Критерии приёмки:** из палитры/сайдбара открываются все новые студии и
  разделы; deep links покрывают новые цели (тесты allowlist); e2e-переход.

---

## 3. Долг и дефекты в уже сделанном (найдено сверкой кода)

### 3.1. Безопасность и надёжность

| ID | Приор. | Что | Доказательство | Что сделать |
|---|---|---|---|---|
| D-10 | **P1** | **Откат запускает сохранённый установщик без повторной проверки SHA-256 и Authenticode** — проверяются только имя, версия, возраст ≤30 дней и место на диске; подмена файла в `userData/updates` исполняется как `--updated /S --force-run` | `desktop/main.cjs:883-901,1524-1583` | сохранять рядом ожидаемый SHA-256 (и подпись) при скачивании; перед `spawn` отката перепроверять хеш/подпись; при несовпадении — отказ + тост и запись в диагностику; тесты |
| D-11 | **P1** | **Доверие к обновлению не привязано к издателю:** неподписанный (`unsigned`) и `unknown` допускаются; `verifyAuthenticode` возвращает `subject`, но проверяется только `status === 'invalid'`; хеш и подпись берутся из того же GitHub-релиза (нет независимого trust root) | `desktop/main.cjs:1227-1239,1651-1672`; `desktop/updater.cjs:1739-1752` | политика издателя: allowlist subject/thumbprint (самоподписанный thumbprint `443F…188B`, после X1 — subject УЦ); принимать `unsigned` только пока нет сертификата и явно показывать это в UI; тесты на чужой/подменённый сертификат |
| D-12 | **P1** | **Два несогласованных механизма Windows Hello:** настройка `hello` включает WebAuthn (`setDesktopHello`), а нативный `UserConsentVerifier` на локскрине показывается всегда при `available` и разблокирует без PIN и без включённой настройки; переключателя нативного Hello нет; `he:hello-availability` не кешируется (PowerShell-спавн при каждом открытии настроек/замка) | `src/ui/desktop/DesktopAppLock.tsx:159-172,211,294-345,369-391,453-463`; `src/core/desktop-lock.ts:497-541`; `src/ui/desktop/DesktopSecurityCard.tsx:229-258,505-516,797-809`; `desktop/hello-consent.cjs:319-348` | единая настройка способа разблокировки (PIN / WebAuthn / нативный Hello), явный переключатель; нативный Hello — только если включён; кеш доступности; тесты UI/логики |
| D-13 | **P1** | **Вторичные окна не получают lock/visibility/update/desktop-command и не обновляют `titleBarOverlay`:** `he:lock-now`, `he:system-lock`, `he:window-visibility`, `he:update-status`, `he:desktop-command` идут только в `mainWindow`; `applyTitleBarTheme` меняет overlay только главного окна; вторичные не сохраняют bounds | `desktop/main.cjs:515,997-999,1696-1706,2435-2446,2541-2555,2952,3333-3357` | рассылать события во все окна, тема overlay — по всем окнам, сохранять bounds/позицию каждого вторичного окна (или сбрасывать), замок на всех окнах |
| D-14 | **P1** | **Popup-окна (`window.open`/`target=_blank` для app-origin/about:blank) не контролируются:** окно без `preload`, не в `contentWindows` (не закрывается в `before-quit`, не в лимите 5), без `will-navigate`-guard — может уйти на внешний URL через `location.href` | `desktop/main.cjs:3232-3253,3358-3379,3260,3386,3457-3463` | либо запретить popup целиком (открывать внутренние маршруты через `he:open-new-window`), либо заводить в реестр окон с preload/guard/лимитом; тесты |
| D-15 | **P1** | **Проверка отправителя IPC не системная:** `isTrustedIpcSender` используется только в 5 обработчиках из ~30 (`he:open-new-window`, `he:diag-bundle`, `he:diag-open-folder`, `he:hello-availability`, `he:hello-verify`); остальные (`he:save-file`, `he:app-data-write/read`, `he:notify`, `he:open-external`, `he:print-html`, `he:set-ui-zoom`, `he:install-update`, `he:speech-recognize` и др.) sender не проверяют | `desktop/main.cjs:2558-2573,2581-2929` | общий wrapper `handleTrusted(channel, fn)` с проверкой точного origin для всех каналов (кроме sync-info при загрузке preload); тест на отказ чужому sender |
| D-16 | P2 | **CSP слабый и только на HTML-ответах:** `script-src 'self' 'unsafe-inline' 'unsafe-eval' app: https://telegram.org`, `connect-src 'self' app: data: blob: https: http: ws: wss:`, `object-src 'none'`, `base-uri 'self'`; для JS/CSS/JSON заголовок CSP не ставится | `desktop/main.cjs:194-207,345` | убрать `unsafe-eval`/`unsafe-inline` (nonce/hash для инлайн-скриптов), `connect-src` — allowlist (Supabase-хост, `app:`/`data:`/`blob:`); проверить необходимость `telegram.org` в desktop; тест/guard |
| D-17 | P2 | **Задачи Планировщика не чистятся:** `unregisterAllReminderTasks` (`desktop/reminder-tasks.cjs:616-647`) нигде не вызывается; после удаления приложения задачи `\HealthEngine\Reminder-*` могут оставаться и указывать на несуществующий exe; нет `-WakeToRun` (ПК не будить) и пользовательских ограничений | `desktop/reminder-tasks.cjs:199-210,616-647`; `desktop/main.cjs` — 0 вызовов; `electron-builder.cjs:108` | NSIS uninstall hook + очистка при удалении; опция `-WakeToRun` (если нужна) и явная документация ограничений (X2) |
| D-18 | P2 | **Нет `crashReporter`/минидампов:** падения рендерера (`render-process-gone`, `child-process-gone`) и `unresponsive` пишутся в JSONL, но дампов и автоперезагрузки/диалога «перезагрузить окно» нет | `desktop/main.cjs:3427-3444`; grep `crashReporter` — 0 | `crashReporter.start({uploadToServer:false})`, дампы в `userData/crashes`, показ в «Диагностике», кнопка «Перезагрузить окно» после падения рендерера |
| D-19 | P2 | **Стоимость старта и PowerShell-спавны:** `restorePersistedReminders()` на старте через `persistReminders()` запускает синхронизацию Планировщика (PowerShell) даже без напоминаний; `restoreUpdateState()` асинхронно хеширует до ~500 МБ установщика + PowerShell Authenticode; `hello-availability` без кеша; `backgroundThrottling:false` держит рендерер активным в трее | `desktop/main.cjs:2353,2162-2166,3565-3573,1585-1689,2365-2389,3208,3297` | не синкать задачи при нуле напоминаний; кеш SHA/подписи установщика по mtime/size; кеш доступности Hello; пересмотреть `backgroundThrottling` (пауза при скрытом окне, кроме таймеров) |
| D-20 | P2 | **Нет нативных интеграций Windows 11/системы:** `nativeTheme`, `backgroundMaterial`/Mica, системный акцент, `setAboutPanelOptions` не используются; тема кнопок окна приходит только из renderer (`he:set-titlebar-theme`) | `desktop/main.cjs:17-34,2541-2555`; grep — 0 | см. F-06 и R-11; `nativeTheme.on('updated')` → переключать overlay/фон при теме «Системная» |
| D-21 | P3 | **Мелкие дефекты:** `he:set-global-shortcut` и `desktopSetGlobalShortcut` — дублирующий неиспользуемый путь (UI идёт через `setDesktopSettings`); `desktopSetUiZoom` в bridge не используется (UI зовёт `window.heDesktop.setUiZoom`); `errorCode:'url'` не входит в `PUBLIC_ERROR_CODES` → UI видит `unknown`; `installUpdateNowInner` проверяет только `phase==='ready'` и `updateInstaller`, но не `checksumVerified`/`canRestart`; `window-state.json` пишется не атомарно; `he:print-html` — имя temp-файла через `Math.random`, без лимита размера HTML; у `contentWindow` нет своего zoom | `desktop/main.cjs:2662,2665,1446 vs 1024,1133,1208-1212,3097-3113,2705-2709,3581-3583`; `src/core/desktop-bridge.ts:694-704,758-772` | починить по списку (или удалить мёртвое), тесты |
| D-22 | P3 | **Allowlist разрешений:** `notifications, media, fullscreen, clipboard-read`; нет `display-capture`, `geolocation`, `clipboard-sanitized-write`, Bluetooth/USB/Serial/HID | `desktop/main.cjs:3132-3147` | зафиксировать решение в docs (вероятно, оставить как есть — функциям приложения это не нужно) |

### 3.2. Тесты, CI, релиз, документация

| ID | Приор. | Что | Доказательство | Что сделать |
|---|---|---|---|---|
| D-01 | P1 | CI-фильтр desktop-тестов теряет тесты вне префиксов | `.github/workflows/ci.yml:38` — `src/ui/__tests__/desktop- src/ui/__tests__/app-desktop- src/core/__tests__/desktop-`; не попадают `desktop/__tests__/*.cjs`, `src/core/__tests__/diagnose-windows.test.ts`, `native-bridge-desktop.test.ts`, `src/engines/__tests__/desktop-dictation|tinyasr-*|note-speech`, `src/ui/screens/**/*-desktop*`, `src/ui/components/__tests__/barcode-scanner-desktop.test.tsx` | расширить шаг (или добавить `npm run test:desktop` с явным списком), зелёный прогон в CI |
| D-02 | P1 | `windows-build.yml` не зависит от CI-гейтов и не гоняет `type-check`/vitest/`verify:windows-ci`; тег-триггер не срабатывает для релизов (см. R-09) | `.github/workflows/windows-build.yml:16-29,35-59` (нет `needs`/шагов проверки) | добавить шаги проверок (или `workflow_call`/зависимость от CI) и триггер от релизного пайплайна (R-09) |
| D-03 | P1 | E2E не покрывает: установку NSIS/деинсталляцию, запуск из portable ZIP, реальное обновление (`/S` установка, rollback, `--updated`), мультиокно, печать `he:print-html`, Windows Hello verify, глобальный хоткей, `he:diag-bundle`, реальное применение zoom, вертикальные вкладки, session recovery, трей-клики, Jump List/thumbar/overlay, регистрацию протокола/автозапуска/задач Планировщика, открытие остальных экранов, миграции/restore бэкапа, OCR/PDF-ассеты в asar | `e2e/windows-desktop-smoke.mjs` (2318 строк) — список проверок; `main.cjs:247,455-456,921-933,2483-2492` (тест-профиль отключает реальные интеграции); `QA:145-148,197-203,270` | добавить сценарии e2e (волна 8), для установки/обновления — отдельный Windows-джоб/локальный скрипт |
| D-04 | P2 | `desktop/main.cjs` (≈3,6 тыс. строк) и `desktop/preload.cjs` без прямых юнит-тестов; IPC-валидация/ошибки не покрыты | нет тестов на main/preload; только guard-needles `tools/he-verify/src/desktop_ci.rs:1067-1187` и smoke | вынести чистые валидаторы IPC в `.cjs`-модуль(и) с тестами; smoke на ошибки |
| D-05 | P2 | Тест-профиль отключает реальные интеграции (автозапуск, протокол, фид) — реальные механизмы не проверяются | `desktop/main.cjs:247,455-456,921-933,2483-2492` | минимум один сценарий с реальной регистрацией протокола/автозапуска в изолированном профиле (или VM/CI-шаг) |
| D-06 | P3 | `build-windows.mjs --publish` передаёт `--publish always` в electron-builder, но в `electron-builder.cjs` нет `publish`-провайдера — путь мёртвый | `scripts/build-windows.mjs:90-91`, `electron-builder.cjs:19-112` | удалить флаг/ветку или задокументировать, что публикует только workflow |
| D-07 | P3 | Разные версии Node: CI 20, Windows-сборка 22; `engines >=20 <25` | `ci.yml:14`, `windows-build.yml:76`, `package.json:8` | выровнять на 22 (или зафиксировать матрицу), пин патча |
| D-08 | P2 | Нет бюджетов размера артефактов и производительности в CI; скриншот smoke не грузится артефактом | `windows-build.yml:224` (только печать MB), `e2e/windows-desktop-smoke.mjs:1975` (`%TEMP%`), `QA:94-103` | порог (fail/warn) на NSIS/ZIP/asar, загрузка скриншота/логов smoke артефактом, budgets в `verify:windows-ci` |
| D-09 | P2 | Деинсталлятор не чистит протокол `healthengine://`, задачи `\HealthEngine\Reminder-*`, автозапуск | в `main.cjs`/`electron-builder.cjs` нет обработчика uninstall/NSIS include; `setAsDefaultProtocolClient` (`main.cjs:2488`), `app.setLoginItemSettings` (`main.cjs:458`), `reminder-tasks.cjs:616` | NSIS `include`/`customUnInstall` (или hook при удалении): снять регистрацию протокола, задачи Планировщика, `Run`-запись; данные в `%APPDATA%` оставить (сейчас так) |
| D-23 | P3 | e2e не открывает большинство экранов (Тренировки/Риски/Фарма/БАДы/Заметки/Журнал/Статьи/Магазин/Профиль/Календарь/Коуч) | `e2e/windows-desktop-smoke.mjs` — проверяются «Анализы»/«Главная»/«Старт»/«Питание» | смоук-обход всех разделов с проверкой `data-desktop-shell`/`data-section` |
| D-24 | P3 | `baseline`-метрики QA/бюджеты не проверяются автоматически | `QA:94-103`; `qa-v3.cjs` — вне репозитория | перенести перф-проверку в e2e/скрипт (TTI, RAM, tab switch) с порогом |

*Примечание:* device-level ключи `he_desktop_*` в `DEVICE_LEVEL_KEYS` внесены
(`src/core/data-space.ts:112-136`) — при добавлении новых ключей следить за
списком. Дублирующий долг по документации — см. R-13.

### 3.3. Функциональные дефекты desktop-режима (найдено сверкой кода)

| ID | Приор. | Что | Доказательство | Что сделать |
|---|---|---|---|---|
| D-25 | P1 | **Битый deep-link настроек на desktop:** цель `profile-settings-apk` → `DesktopProfileWorkspace` → `settingsSection:'apk'`, но секция «4.4 Телефон · APK» рендерится только при `isNativeApp()` — на desktop ссылка ведёт в пустоту | `src/App.tsx:446`; `DesktopProfileWorkspace.tsx:98-100`; `ProfileSettingsTab.tsx:1689` | на desktop мапить `settings-apk` на `settings-system`/`settings` или убрать цель из палитры/списка; тест |
| D-26 | P1 | **Напоминания курса скрыты на desktop:** карточка `RemindCard` рендерится под `{isNativeApp() && …}`, хотя desktop-движок напоминаний курса существует (Планировщик) | `src/ui/screens/PharmaCourseScreen.tsx:1767`; `src/core/desktop-reminder-driver.ts`; `desktop/main.cjs` | показывать карточку при `isDesktopApp() || isNativeApp()` с desktop-путём; тест |
| D-27 | P1 | **Дневник БАДов на desktop идёт по web-ветке:** `nativePlatform = isNativeApp()` → `false` на desktop, поэтому включаются web-таймеры `new Notification`, текст «Работает, пока приложение открыто» и запрос разрешения — при том что `syncSupportDiaryNativeReminders` для desktop уже ставит системные задачи (двойной/неверный канал) | `SupportDiaryView.tsx:1122-1128,1220-1261,2709-2735,1780-1790`; `src/core/support-reminders.ts:244-249`; `SupportDiaryView.tsx:1161-1169` | ввести `isDesktopApp()` в ветку напоминаний (тексты, таймеры), оставить один канал — desktop-планировщик; тесты |
| D-28 | P1 | **`shareText` на desktop — no-op:** «Поделиться тренировкой» вызывает `shareText()`, который на desktop всегда `false` без фолбэка — кнопка ничего не делает | `src/core/native-bridge.ts:481`; `SessionPlayer.tsx:9735-9752` | фолбэк на desktop: копировать текст в буфер + тост «Скопировано»; тест |
| D-29 | P2 | **Web Push UI на desktop:** `WebPushCard` рендерится в настройках уведомлений без desktop-гейта, хотя SW на desktop снимается и push не поддерживается (`getWebPushCapability` смотрит только `isNativeApp()`); `getNotifyCapability()` для desktop возвращает `background:false`, а UI обещает фоновые задачи Планировщика | `ProfileSettingsTab.tsx:1289-1290`; `src/core/web-push.ts:173-197`; `src/main.tsx:423-451`; `src/core/notifications.ts:223-228`; `DesktopWindowsCard.tsx:86-96,433` | скрыть/заменить `WebPushCard` на desktop (или показать пояснение), привести `background` к факту (доступен Планировщик / честный статус); тесты |
| D-30 | P2 | **Часть легаси-путей печати/экспорта идёт мимо desktop-моста:** `window.open`+`print()`/Blob-скачивание вместо `desktopPrintHtml`/`desktopSaveTextFile` (на Electron — popup-окно/скачивание без диалога Electron, зависит от D-14) | `src/ui/screens/ProfileScreen_v2/planner-day-print.ts:97-113,204-221,269-277`; `src/ui/screens/Calculator/download-export.ts:45`; `src/engines/weekly-report.engine.ts:88` | перевести на desktop-мост (файл/печать); тесты; e2e печати |
| D-31 | P3 | **Мелочи:** скрыт на desktop «Импорт из плана» в пустом дневнике еды (`isNativeApp()`); ветка `unsupported` Quick Capture с текстом «пока нельзя сохранить» недостижима (`applyQuickCapture` поддерживает все 8 видов); устаревший комментарий про пустые `navBadges` | `NutritionScreen_parts/diary/DayMealsList.tsx:162-166`; `DesktopQuickCapture.tsx:138-143`; `desktop-quick-capture-apply.ts:535-553`; `App.tsx:546-548` | проверить/включить импорт плана на desktop; убрать недостижимый текст/комментарий |

---

## 4. Внешние блокеры (кодом в этой ветке не закрываются)

| ID | Блокер | Что нужно для снятия | Что уже готово |
|---|---|---|---|
| X1 | Доверенная подпись (SmartScreen) | OV/EV-сертификат или Azure Trusted Signing | код/секреты/подпись самоподписанным, проверка `Valid` в CI |
| X2 | MSIX + WNS push при закрытой сессии Windows | Azure/MSIX + WNS-бэкенд | Планировщик задач для вошедшего пользователя |
| X3 | Ручные проверки ОС | прогон на ПК (R-08) | эмуляция/юнит-тесты |
| X4 | Только мобильные функции | — | Health Connect/HealthKit, виджеты, MLKit, FCM, haptics, OTA — mobile-only |
| X5 | Шифрование хранилища | решение + реализация (R-05) | PIN/Hello-замок |
| X6 | Внешняя телеметрия | согласие + бэкенд | локальные логи/диагностика |
| X7 | «Тонкий арт» в AMOLED | закрыто как opt-in `he_desktop_amoled_art_v1` | — |

---

## 5. Новые фичи, которые стоит внедрить в Windows-версию

> Каждая — с обоснованием (зачем именно Windows), приоритетом/сложностью и
> критериями приёмки. Не дублируют сделанное (см. §1/§2).

| ID | Фича | Зачем / суть | Приор. | Сл. | Критерии приёмки |
|---|---|---|---|---|---|
| F-01 | **Плавающее окно таймера отдыха** (always-on-top, компактное) | Уникально для десктопа: во время подхода/отдыха поверх других окон виден таймер с кнопками «+15 с/Пауза/Пропустить» и звуком; по завершении — тост. Интеграция с текущим таймером тренировки | P1 | M | окно `alwaysOnTop`, маршрут `he:window-route`, не выходит из приложения при закрытии, настройка вкл/выкл, e2e/юнит-тест реестра окон |
| F-02 | **Автономные бэкапы в папку + ротация** | Раз в N дней (или при выходе) сохранять полный бэкап JSON в выбранную папку (`dialog.showOpenDialog`), хранить последние K копий; индикация в «Хранилище»; восстановление в один клик | P2 | M | планировщик main-процесса, тесты ротации, UI-настройка, ручной/авто-экспорт без диалога |
| F-03 | **Видео-архив** (ZIP с видео подходов) | Снимает лимит 24 МиБ JSON-бэкапа (R-12): экспорт/импорт всех видео одним архивом | P2 | M | round-trip >24 МиБ, UI в «Хранилище», предупреждения |
| F-04 | **Крэш-репорты локально** (`crashReporter`/минидампы) | Сейчас `render-process-gone`/`unresponsive` пишутся в JSONL, но без дампа; локальные минидампы + кнопка «собрать пакет диагностики» Zasypkina (уже есть `he:diag-bundle`) | P2 | S–M | `crashReporter.start({uploadToServer:false})`, дампы в `userData/crashes`, `diagnose:windows` показывает, тест ротации |
| F-05 | **Drag-and-drop и ассоциации файлов** | Перетащить CSV/XLSX/PDF/фото/JSON-бэкап на окно → предложить импорт (анализы/тренировки/еда/восстановление); ассоциация `.hebackup` (или свой ZIP) в `electron-builder.cjs` (`fileAssociations`) + `open-file`/`second-instance` | P1 | M | e2e: drop/аргумент файла → диалог импорта → данные; без дублей; ошибки тостом |
| F-06 | **Mica/Acrylic (Win11) + `setBackgroundColor`** | Нативный фон окна для Win11, аккуратнее с `titleBarOverlay`; см. R-11 | P3 | S | скриншоты Win11/10, фолбэк |
| F-07 | **Portable-режим (данные рядом с exe)** | Portable ZIP сейчас пишет данные в `%APPDATA%`; флаг `--portable` (или файл-маркер) → `userData = <dir>/data` — переносимость на флешке, несколько копий | P2 | S–M | `HE_DESKTOP_USER_DATA`-подобная подмена до `app.whenReady`, тест пути, docs |
| F-08 | **Трей 3.0: сводка «Сегодня»** | В тултипе/меню трея — ккал/тренировка/следующее напоминание (данные из main или рендер через IPC); быстрые действия «Быстрый ввод», «Начать тренировку» | P2 | M | обновление без утечек IPC, локализация RU/EN, ручная проверка |
| F-09 | **Глобальные хоткеи 2.0** | Кроме Quick Capture (`Ctrl+Shift+Space`): «Показать/скрыть окно», «Таймер отдыха ±», настраиваемые в разделе «Клавиши» | P3 | S–M | регистрация/освобождение при выходе, конфликты, настройка |
| F-10 | **`printToPDF` напрямую в файл + пакетный экспорт** | Сейчас печать идёт системным диалогом `he:print-html`; добавить сохранение PDF через `webContents.printToPDF` (отчёт недели, дневник, анализы) с выбором файла | P2 | S–M | кнопка/команда палитры, тест IPC, файл открывается, кириллица корректна |
| F-11 | **Синхронизация дизайна с «Lumen Ledger» v2** | Web/APK перешли на v2 (`src/ui/kit`, токены), desktop остался на «Bioforge Atlas» — два кита/токена = двойная поддержка. Либо перенести семантические токены/компоненты v2 в desktop, либо явно закрепить «два языка» и синхронизировать только палитру/контраст | P2 | L | решение в §8; при выборе v2 — контраст-тесты, скриншоты, guard |
| F-12 | **Windows Toast: прогресс/расширенные действия** | Тост обновления с прогрессом загрузки не нужен (есть taskbar), но полезны действия «Готово/Отложить 30 мин/Открыть» для напоминаний и «Начать тренировку»; проверить Action Center (кнопки после закрытия окна) | P2 | S–M | toast XML c actions, ручная проверка на Win10/11 |
| F-13 | **CLI-быстрый ввод** | `Health Engine.exe --quick "вес 82,5"` (через second-instance) — для скриптов/PowerShell/AutoHotkey; без открытия окна (Quick Capture обрабатывает и выходит) | P3 | S | разбор аргументов, тест second-instance, docs |
| F-14 | **Пакетный импорт лабораторных PDF из папки** | Desktop-сценарий: выбрать папку с бланками → OCR всех PDF по очереди → предпросмотр/подтверждение; переиспользовать `lab-ocr`/`lab-auto-parser` | P2 | M | выбор папки, прогресс/отмена, без дублей, тесты на фикстурах |
| F-15 | **Настройки рядом с системными** | `he:open-external` уже разрешает `ms-settings:<page>` (`desktop/main.cjs:2763-2764`), но UI использует только `ms-settings:speech` в заметках (`ProfileNotesTab.tsx:7375`); добавить в раздел «Windows/Уведомления» настроек ссылки «Уведомления Windows», «Речь», «Автозапуск/Планировщик» | P3 | S | кнопки открывают нужные страницы `ms-settings:`; тест вызова моста |
| F-16 | **Проверка целостности/ремонт медиапака** | Для R-03: кнопка «Проверить медиапак» (SHA-256, перекачать битые файлы) | P3 | S | тест проверки, UI в «Хранилище» |
| F-17 | **Второе окно: «Открыть в новом окне» для всех экранов + синхронизация** | Сейчас мультиокно есть (≤5, `he:window-route`), но e2e не проверено и UI-команда ограничена; добавить контекстное меню вкладки/палитру для всех разделов и синхронизацию состояния заметок/настроек | P2 | M | e2e второго окна, storage-события, закрытие без выхода |
| F-18 | **ARM64-сборка / Windows 10 минимум** | Решить: нужна ли Windows on ARM (Snapdragon) — добавить `arch: arm64` в `electron-builder.cjs`/workflow; проверить Win10 21H2 | P3 | M | сборка/запуск на ARM64 (если решено), docs |
| F-19 | **Локализация EN для оставшихся легаси-экранов** | EN уже полный для desktop-слоя; легаси-экраны внутри оболочки при EN могут оставаться русскими — проверить и закрыть ключевые (Тренировки/Питание/Анализы/Риски/Фарма/БАДы/Заметки/Календарь) | P2 | L | тест словаря/скриншоты EN, нет русских строк в desktop-навигации и нативных раскладках |
| F-20 | **Автозапуск с «тихим» стартом в трей** | `startAtLogin` уже есть, но при запуске открывается окно; опция «Запускать свёрнутым в трей» (+ `--autostart` уже используется) | P3 | S | настройка в «Окно и система», тест аргументов |
| F-21 | **Bluetooth-устройства: весы и пульсометры** (кандидат на исследование) | Electron поддерживает Web Bluetooth (`select-bluetooth-device`) — умные весы (вес тела) и нагрудные пульсометры (пульс в тренировке) закрывают реальный сценарий; нужна оценка: протоколы GATT (Weight Scale `0x181D`, Heart Rate `0x180D`), разрешения, хранение, медицинские границы | P3 | XL | прототип подключения, политика разрешений (сейчас Bluetooth не в allowlist `main.cjs:3132-3147`), запись в существующие хранилища с подтверждением, тесты на mock-устройстве; если не делаем — запись решения |
| F-22 | **Плавающие стеклянные виджеты рабочего стола** (Glass Widgets 2.0) | Frameless transparent always-on-top окна Electron: Win11 22H2+ `backgroundMaterial:'acrylic'` + CSS-fallback Win10; `setIgnoreMouseEvents` click-through; сохранение позиций/мультимонитор; виджеты WW-01…WW-12 (таймер отдыха, Today Dial, вода, быстрый ввод, КБЖУ, тренд веса, готовность, агенда, дозы, анализы, серия, след. тренировка); галерея/менеджер в настройках/Command Center | P1 | L | `GLASS-WIDGETS-CONCEPT-2027-01-02.md` §6–7; `desktop/widgets.cjs` + `?widget=` entry; e2e (always-on-top/click-through/позиция/мультимонитор); лимит 10 окон; Widgets Board (Win+W) — после X2 |
| F-23 | **«Пульт 2.0»: стеклянные in-app виджеты** | Glass-кит для 7 виджетов «Пульта» + Today Dial + KPI (base/sheen/rim/depth/accent), drag-reorder + resize (`he_desktop_home_layout_v1.sizes`), режим редактирования, новые in-app виджеты IW-01…IW-05 (КБЖУ, готовность, дозы, анализы, тренд веса) | P1–P2 | L | `GLASS-WIDGETS-CONCEPT-2027-01-02.md` §6.1, §7.3; тесты layout, e2e, скриншоты 3 тем |

### 5.1. Визуальный апгрейд Windows по донорам (V-серия, внесено 02.01.2027)

> Каталог доноров с проверенными ★/лицензиями — [`VISUAL-DONORS-2027-01-01.md`](VISUAL-DONORS-2027-01-01.md);
> для APK-слоя применимость — `APK-VISUAL-ANALYSIS-2027-01-02.md` §5. Ниже — что именно берём в
> Windows-версию и в какую волну. Правила: код переносим только из React/TS-доноров (MIT/Apache/other —
> лицензия не важна по решению пользователя, но фиксируем источник в комментарии/доке); Vue/Flutter/Swift —
> только визуальный референс; 0 новых обязательных зависимостей (паттерны/свои реализации, иконки — только
> выборочные SVG-path'ы); медицинские числа/движки не менять.

| ID | Донор | Что берём | Куда (экраны/файлы) | Волна |
|---|---|---|---|---|
| V-01 | [twentyhq/twenty](https://github.com/twentyhq/twenty) (63 021★) | Record-view: таблица + фильтры/чипы + инспектор записи + представления (table/board), command bar, плотные списки, скелетоны | Нативные workspace хабов (R-01): `DesktopTrainingWorkspace`, `DesktopNutritionWorkspace`, `DesktopLabsWorkspace`, `DesktopRisksWorkspace`, `DesktopPharmaWorkspace`, `DesktopSupportWorkspace`, `DesktopProfileWorkspace` | W9–W10 |
| V-02 | [Studio Admin](https://github.com/arhamkhnz/next-shadcn-admin-dashboard) (3 451★) + [shadcn-admin](https://github.com/satnaing/shadcn-admin) (17 554★) | KPI-карточки с дельтой, area/line-спарклайны, таблицы с сортировкой/чипами, переключатели тем, настройки, скелетоны | «Пульт 3.0», хаб-лендинги (`DesktopHub*.tsx`), «Анализы»/«Тренировки» (аналитика), `DesktopHome`/`DesktopKpiCard` | W9–W10, W13 |
| V-03 | [spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) (40 015★) + [microsoft/fluentui](https://github.com/microsoft/fluentui) (20 497★) | Стекло/градиенты/тени, сетка медиатеки, «пространства», пустые состояния; Fluent 2 токены/Mica/Windows 11 (R-11) | Оболочка (`styles-desktop-workspace.css`, `DesktopChrome.tsx`), «Хранилище»/`DesktopStoragePanel`, медиатека, R-11 Mica | W11–W13 |
| V-04 | [mealie-recipes/mealie](https://github.com/mealie-recipes/mealie) (14 355★) + [TandoorRecipes/recipes](https://github.com/TandoorRecipes/recipes) (8 811★) + [wingfit](https://github.com/itskovacs/wingfit) (540★) | Рецепт-reader (типографика, шаги, ингредиенты), план питания, список покупок; недельные цветные карточки сессий → Календарь/Планер | `DesktopNutritionWorkspace` (25 вкладок → рельс/reader, `ShoppingListPanel`), `DesktopCalendarWorkspace` (R-02) | W9–W10 |
| V-05 | [medplum/medplum](https://github.com/medplum/medplum) (2 904★) | Клинические формы/карточки, лабораторные значения и графики, тёмная тема, аккуратные таблицы | `DesktopLabsWorkspace`, `DesktopRisksWorkspace`, `DesktopPharmaWorkspace` (без новых медицинских чисел) | W10 |
| V-06 | [immich-app/immich](https://github.com/immich-app/immich) (124 999★) + [bryllim/workout-guide](https://github.com/bryllim/workout-guide) (1 479★) + [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) (24 729★) | Таймлайн/сетка/поиск медиатеки, альбомы; иллюстрации/3D-анимации упражнений (медиа-донор) | Медиатека упражнений, «Хранилище» (видео подхода), карточки упражнений; вес — в медиапакет R-03 | W11–W13 |
| V-07 | [pmndrs/react-three-fiber](https://github.com/pmndrs/react-three-fiber) (34 843★) + [drei](https://github.com/pmndrs/drei) (10 416★) + [postprocessing](https://github.com/pmndrs/postprocessing) (3 419★) + [model-viewer](https://github.com/google/model-viewer) (8 503★) | Bloom/DOF/SSAO/outline, окружение/тени/камера, UX 3D-вьюера (предустановки камеры, hotspots) | Биомеханика 3D (зона frozen — только после отдельного решения; `Biomechanics3DView`, `BiomechanicsOpenAnatomy3D`), 3D-орган/боль | W13 (после разморозки) |
| V-08 | [tradingview/lightweight-charts](https://github.com/tradingview/lightweight-charts) (18 564★) / [plouc/nivo](https://github.com/plouc/nivo) (14 153★) / [f5/unovis](https://github.com/f5/unovis) (2 881★) | Плотные тренды с перекрестием/зумом (анализы, VBT, тоннаж); heatmap/radar для студий | Графики анализов/тренировок: `DesktopLabsWorkspace`, `DesktopRisksWorkspace`, аналитика студий (сейчас chart.js; не тянуть второй тяжёлый стек без нужды — паттерны/свои SVG) | W9–W10, W13 |
| V-09 | [motion-primitives](https://github.com/ibelick/motion-primitives) (7 384★) + [magicui](https://github.com/magicuidesign/magicui) (25 029★) + [paper-design/shaders](https://github.com/paper-design/shaders) (4 373★) + [tweakcn](https://github.com/jnsahaj/tweakcn) (10 685★) | Микроанимации (переходы, текст, док, слайдеры), canvas-шейдеры фона (mesh-градиент/зерно/лучи) вместо статичного зерна, палитры/токены dark/light/amoled | `DesktopAmbientArt.tsx`/CSS §11–12 (Bioforge Ambient), движение 2.3/3.0, темы/токены (`styles-desktop-workspace.css`, `desktop-prefs.ts`) | W12–W13 |
| V-10 | [tabler/tabler-icons](https://github.com/tabler/tabler-icons) (23 183★) + [fluentui-system-icons](https://github.com/microsoft/fluentui-system-icons) (11 099★) + [iconoir](https://github.com/iconoir-icons/iconoir) (4 782★) + [heroui](https://github.com/heroui-inc/heroui) (31 511★) | Единый набор иконок (24-сетка) — замена разнобоя/эмодзи; паттерны компонентов HeroUI | `DesktopIcons.tsx` (выборочные path'ы; на Windows — Fluent/Tabler), экраны W9–W10; без импорта целых пакетов | W9–W13 |

**Не для Windows:** Vue/Flutter/Swift-only доноры (Mealie/Tandoor — только паттерны вёрстки; Iron, FoodYou,
OpenNutriTracker, OpenStrap — референсы для APK/мобильного вида), `AFFiNE`/`Notesnook`/`Jan`/`LobeHub` —
дополнительные референсы (Notes/AI-коуч), без обязательного внедрения.

**Волна 13 (Windows, P2, ~4–6 дней) — визуальная полировка по донорам:** V-01/V-02 (доводка хабов и
«Пульта» паттернами Twenty/Studio Admin), V-03 (оболочка/токены Spacedrive + Fluent/Mica), V-06 (медиатека
Immich-паттернами), V-07 (3D postprocessing — после разморозки), V-08 (графики), V-09 (шейдеры/движение/
темы), V-10 (иконки); скриншоты 1440/1024/900 × dark/light/amoled; e2e/guard зелёные; отчёт.

---

## 6. Предлагаемая дорожная карта (волны 7–14)

### Волна 7 — «Релиз 3.0 и база гейтов» (P0, ~2–3 дня)

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W7-01 | Выпустить Windows-релиз 3.0.x из `main` (dispatch `windows-build.yml`, `publish=true`), проверить установку/автообновление с 3.0.57 (R-09) | S–M | релиз содержит Windows-ассеты, установка → Bioforge Atlas, автообновление OK |
| W7-02 | Починить конвейер: автоматический запуск Windows-сборки после релиза (`workflow_run`/`workflow_dispatch` из android-apk/единый workflow) (R-09/D-02) | M | следующий тег `v*` → Windows-ассеты в том же релизе без ручного шага |
| W7-03 | Гейты в `windows-build.yml`: `type-check`, desktop vitest, `verify:windows-ci` до сборки; расширить CI-фильтр desktop-тестов (D-01, D-02) | S–M | CI зелёный; все desktop-тесты (включая `desktop/__tests__`, `diagnose-windows`) гоняются |
| W7-04 | Синхронизация доков (R-13) + запись факта релиза в QA-отчёт/ROADMAP | S | нет противоречий статусов; prettier |
| W7-05 | Уборка L34 и Mica-решение: подключить `useDesktopPaneActive`/`onFocusPane` или удалить мёртвые экспорты; решить по Mica (R-10/R-11) | S | grep чистый, тесты/guard зелёные |

### Волна 8 — «Безопасность, окна и тестовая база» (P1, ~6–8 дней)

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W8-01 | Надёжность обновлений: перепроверка SHA-256/подписи сохранённого установщика перед откатом (D-10); политика издателя (allowlist subject/thumbprint, `unsigned` только без сертификата, явный статус в UI) (D-11); `installUpdateNow` проверяет `checksumVerified`; `errorCode:'url'` в публичный список (D-21) | M | тесты: подменённый установщик отката отклонён; чужой сертификат отклонён; обновление с v3.0.57 → 3.0.x проходит |
| W8-02 | Windows Hello: единая настройка способа разблокировки (PIN/WebAuthn/нативный `UserConsentVerifier`), явный переключатель, кеш доступности, нативный Hello не показывается при выключенной настройке (D-12) | M | тесты UI/логики; ручная проверка на ПК с Hello |
| W8-03 | Изоляция окон и IPC: рассылка lock/visibility/update/desktop-command и темы overlay во все окна + bounds вторичных (D-13); запрет/регистрация popup-окон (D-14); единый `handleTrusted` для всех IPC (D-15); ужесточение CSP (D-16, `unsafe-eval`/`unsafe-inline` убрать, `connect-src` — allowlist) | L | тесты на отказ чужому sender; e2e второго окна (замок/тема); guard на CSP |
| W8-04 | E2E-расширение: мультиокно, печать/PDF, Windows Hello (мок/факт), глобальный хоткей, `he:diag-bundle`, реальный zoom, вертикальные вкладки, session recovery, трей/меню, обход всех разделов (D-03, D-23) | M–L | e2e PASS в CI (Windows runner) |
| W8-05 | Установка/обновление вживую: NSIS `/S` установка → запуск → деинсталляция; обновление с v3.0.57 на текущую (локальный фид + реальный установщик); portable ZIP; деинсталляция чистит протокол/задачи/автозапуск (D-03, D-09, D-17) | L | скрипт/smoke-джоб на windows-latest PASS; после uninstall в реестре/Планировщике пусто |
| W8-06 | Юнит-тесты `main.cjs`/`preload.cjs`: вынести валидаторы IPC/аргументов в модули, тесты (D-04) | M | покрытие ключевых IPC, тесты зелёные |
| W8-07 | Надёжность и перф старта: `crashReporter` локально + кнопка «Перезагрузить окно» (D-18); не синкать задачи Планировщика при нуле напоминаний; кеш SHA/подписи установщика и Hello; пересмотр `backgroundThrottling` (D-19); мелкие дефекты (D-21) | M | метрики старта не хуже baseline; тесты |
| W8-08 | Бюджеты и артефакты smoke: порог размера NSIS/ZIP/asar, загрузка скриншота/логов smoke (D-08); Node 22 везде (D-07); удалить `--publish` (D-06); `nativeTheme` для overlay (D-20) | S | CI падает при превышении бюджета; артефакты видны |
| W8-09 | Функциональные дефекты desktop-режима: `shareText`-фолбэк (D-28); напоминания курса (D-26); дневник БАДов по desktop-каналу (D-27); deep-link `profile-settings-apk` (D-25); Web Push-карточка и `background`-флаг (D-29); печать/экспорт через desktop-мост (D-30); мелочи (D-31) | M | тесты на каждый пункт; ручная проверка на desktop |

### Волна 9 — «Нативные раскладки: Тренировки и Питание» (P1, ~7–10 дней)

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W9-01 | `DesktopTrainingWorkspace`: дневник 2 кол., планировщик, студии (7 студий + диагностика), аналитика; classic view; `subTab`; e2e (R-01) | L | тесты, скриншоты, e2e |
| W9-02 | `DesktopNutritionWorkspace`: дневник 2 кол. (кольца КБЖУ), «Добавить приём» drawer, 25 вкладок через рельс/табы, рецепты-reader (R-01) | L | тесты, скриншоты, OCR/штрихкоды работают |
| W9-03 | Общие desktop-кит-компоненты под экраны (Sheet/Drawer/Inspector/Table) по мере надобности (R-10) | M | переиспользование, тесты, guard |

### Волна 10 — «Нативные раскладки: здоровье» (P1, ~7–10 дней)

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W10-01 | `DesktopLabsWorkspace` + `DesktopRisksWorkspace` (таблица+тренды+инспектор; риски/механизмы/отчёты) (R-01) | L | тесты, скриншоты, движки не тронуты |
| W10-02 | `DesktopPharmaWorkspace` + `DesktopSupportWorkspace` (таймлайн/PK, стек/взаимодействия, БАДы) (R-01) | L | тесты, скриншоты |
| W10-03 | `DesktopHealthHub` на desktop-кит + связка с новыми студиями «Здоровье»/«Диагностика» (R-01, R-14) | S–M | тесты, скриншоты |
| W10-04 | `DesktopCalendarWorkspace` и `DesktopCoachWorkspace` (R-02) | L | тесты, скриншоты, e2e |

### Волна 11 — «Размер и медиапак» (P1, ~5–8 дней)

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W11-01 | Медиапак по требованию (R-03, вариант A): загрузчик из релиза (SHA-256, Range/резюм), распаковка в `userData`, состояния «не загружен/загрузка/ошибка/готов», настройки в «Хранилище» | L | Lite NSIS ≤ ~300 МБ; e2e/юнит-тесты; офлайн-путь |
| W11-02 | Full offline установщик сохраняется (два артефакта) или пережатие AVIF/WebP после замера | M | цифры до/после в docs |
| W11-03 | Проверка целостности медиапака (F-16) | S | тест |

### Волна 12 — «Данные, приватность и Windows-интеграции 3.1» (P2, ~8–12 дней)

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W12-01 | Видео-архив (F-03/R-12) + автономные бэкапы в папку (F-02) | M | round-trip >24 МиБ, ротация, UI |
| W12-02 | Шифрование: DPAPI/safeStorage для секретов замка, опциональный пароль на бэкап; решение по IndexedDB (R-05) | M–L | миграция, тесты, docs |
| W12-03 | Drag-and-drop + ассоциации файлов (F-05), portable-режим (F-07), `printToPDF` (F-10), Mica/`backgroundMaterial` (F-06/R-11) | M | e2e/тесты, скриншоты Win10/11 |
| W12-04 | Плавающий таймер отдыха (F-01) + глобальные хоткеи 2.0 (F-09) + трей-сводка (F-08) + «Открыть в новом окне» для всех экранов (F-17) + автозапуск в трей (F-20) | M–L | окно/хоткеи/трей, e2e/ручная проверка |
| W12-05 | Крэш-репорты локально (F-04), расширенные действия тостов (F-12), CLI-быстрый ввод (F-13), пакетный импорт PDF (F-14), `ms-settings:` ссылки (F-15) | S–M | тесты, UI |
| W12-06 | Новые web-фичи в desktop (R-14): палитра/сайдбар/deep links/студии; EN-полнота (F-19); решение по Lumen Ledger v2 (F-11) | M–L | e2e, скриншоты, тесты |

### Волна 13 — «Визуальный апгрейд Windows по донорам» (P2, ~4–6 дней)

> Доноры и маппинг — §5.1 (V-01…V-10), каталог — `docs/VISUAL-DONORS-2027-01-01.md`.

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W13-01 | Хаб-экраны и «Пульт» по паттернам Twenty/Studio Admin: KPI с дельтой, area-спарклайны, фильтры/чипы, скелетоны, пустые состояния (V-01, V-02) | M–L | скриншоты 1440/1024/900 × 3 темы; тесты; e2e |
| W13-02 | Оболочка/фон: токены Spacedrive, Fluent 2/Mica (R-11), шейдерный ambient (Paper Shaders) вместо статичного зерна, движение (Motion Primitives), палитры TweakCN (V-03, V-09) | M | FPS/RAM не хуже baseline; `prefers-reduced-motion`; guard |
| W13-03 | Медиатека/«Хранилище» по паттернам Immich: таймлайн/сетка/поиск/альбомы, карточки упражнений (V-06) | M | скриншоты, тесты, офлайн |
| W13-04 | Графики: плотные тренды (lightweight-charts-паттерны/свой SVG) для анализов/VBT/тоннажа; heatmap/radar (V-08) | M–L | скриншоты, тесты, без нового тяжёлого стека |
| W13-05 | Иконки: единый набор Tabler/Fluent System Icons/Iconoir — выборочные path'ы в `DesktopIcons.tsx`, 0 эмодзи в UI-ролях (V-10); HeroUI-паттерны где уместно | S–M | grep/тест, контраст |
| W13-06 | 3D-биомеханика: postprocessing (bloom/DOF/outline) + model-viewer UX — **только после разморозки** зоны биомеханики (V-07); иначе зафиксировать как отложенное | M–L | FPS, скриншоты; решение |

### Волна 14 — «Glass Widgets 2.0: стеклянные виджеты Windows» (P1–P2, ~7–10 дней)

> Концепт, токены, доноры и новые виджеты — `docs/GLASS-WIDGETS-CONCEPT-2027-01-02.md`
> (§6, §7.2–7.3, §8.1/§8.3). Идёт параллельно с APK-волной APK-V7 (стеклянные виджеты APK).

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W14-01 | «Пульт 2.0»: glass-кит виджетов (base/sheen/rim/depth/accent), 7 виджетов + Today Dial + KPI, drag-reorder + resize (`he_desktop_home_layout_v1.sizes`), режим редактирования, состояния/скелетоны (GW-WIN-1) | L | скриншоты 1440/1024/900 × dark/light/amoled; e2e; тесты layout; FPS/guard |
| W14-02 | Каркас плавающих виджетов: `desktop/widgets.cjs` (frameless transparent always-on-top; `backgroundMaterial:'acrylic'` Win11 22H2+ / CSS fallback Win10; `setIgnoreMouseEvents` click-through; `widgets.json`; мультимонитор; лимит 10; preload/IPC allowlist; `?widget=` entry; asar/guard) (GW-WIN-2) | L | e2e: открыть/always-on-top/click-through/позиция после перезапуска/мультимонитор/закрытие без выхода; `verify:windows-ci` |
| W14-03 | Виджеты рабочего стола: P1 — таймер отдыха (F-01), Today Dial, вода, быстрый ввод; P2 — КБЖУ, тренд веса, готовность, агенда, дозы, анализы; P3 — серия, след. тренировка (WW-01…WW-12) (GW-WIN-3) | L | каждый: данные/действия/3 темы/стекло; e2e + скриншоты; ручной QA |
| W14-04 | Галерея/менеджер виджетов: раздел «Виджеты» в настройках/Command Center (превью, добавить/убрать, скрыть все, сброс позиций, прозрачность/масштаб/тема/поверх всех/не мешать/скрывать с окном), хоткей; in-app IW-01…IW-05; гарды/e2e/доки (GW-WIN-4…6) | M–L | ARIA/клавиатура; тесты; e2e; доки/отчёт |
| — | **Windows Widgets Board (Win+W)** — только после X2 (MSIX/App SDK widget provider); сейчас не кодить, дизайн-референс сохранить | — | запись в docs |

**Итог по срокам:** ~7–9 недель одной командой/агентом; волны 7–8 можно
сделать параллельно с 9–10 (разные файлы), 11–12 — после 9–10. Волны 7–13
Windows идут **параллельно** с APK-слоем (APK-V1…APK-V6 из
`docs/FINAL-MASTER-PLAN-2027-01-02.md`, тот же слот — вторая дорожка),
волна 14 — вместе с APK-волной APK-V7 (Slot 7 «Glass Widgets 2.0»).

---

## 7. Продуктовые развилки (нужно решение пользователя)

1. **Дизайн-система:** (а) перенести «Lumen Ledger» v2 на desktop и
   постепенно убрать «Bioforge Atlas»; (б) оставить два языка, синхронизируя
   только токены/контраст; (в) оставить как есть. Влияет на F-11 и оценку
   волн 9–10.
2. **Медиапак:** (а) Lite + докачка (меньше установщик, нужна сеть при первом
   открытии медиатеки); (б) два установщика Full/Lite; (в) только пережатие
   без выноса. Влияет на R-03/W11.
3. **Шифрование:** (а) DPAPI для секретов + пароль на бэкап (минимум);
   (б) полное шифрование чувствительных доменов; (в) оставить как есть.
   Влияет на R-05.
4. **Подпись (X1):** покупать OV/EV или Azure Trusted Signing (бюджет/срок)?
   До решения релизы остаются самоподписанными.
5. **Релизный конвейер:** единый релизный workflow (tag → android+ios+windows)
   или вызов `windows-build` из `android-apk`.
6. **Windows on ARM / Windows 10:** поддерживать ли ARM64; минимальная
   версия Win10 — 21H2/22H2.
7. **Крэш-репорты/телеметрия:** только локально или отправка при явном
   согласии (X6).
8. **Публичный API команд (W3-06):** делать или закрыть как «нет».
9. **Bluetooth-устройства (F-21):** нужны ли весы/пульсометры через Web Bluetooth
   (потребует расширения allowlist разрешений и протоколов GATT) — или
   откладываем и фиксируем отказ.
10. **Порядок приоритетов:** если ресурс ограничен — сначала волны 7–8 (релиз
    3.0 + безопасность/тесты), затем волна 9 (Тренировки/Питание), потом 11
    (размер); Календарь/Коуч (R-02) можно отложить до после 3.1.

---

## 8. Чек-лист проверок (Definition of Done для волн)

```powershell
npm run type-check
# desktop-набор (после расширения — единая команда test:desktop)
node node_modules/vitest/vitest.mjs run `
  src/ui/__tests__/desktop- src/ui/__tests__/app-desktop- `
  src/core/__tests__/desktop- src/core/__tests__/diagnose-windows.test.ts `
  src/core/__tests__/native-bridge-desktop.test.ts `
  src/engines/__tests__/desktop-dictation.test.ts `
  src/engines/__tests__/tinyasr-dictation.test.ts `
  desktop/__tests__ src/ui/screens/**/*-desktop*.test.*
cargo test --manifest-path tools/he-verify/Cargo.toml --quiet
npm run verify:windows-ci
npm run verify:apk-design
npm run e2e:windows                 # dist/ (или упакованный exe через HE_DESKTOP_EXECUTABLE)
node scripts/build-windows.mjs --skip-web   # NSIS + ZIP + размеры
# после релиза:
npm run diagnose:windows
```

Плюс визуальный QA (`qa-v3.cjs`/`qa-modes.cjs` — вне репозитория), ручной
чек-лист ОС (§2 R-08), упакованный smoke (`HE_DESKTOP_EXECUTABLE=…`),
`npx prettier --check` изменённых файлов, обновление документации
(`WINDOWS-APP.md`, ROADMAP, QA-отчёт, этот план).

---

## Приложение A. Карта desktop-экранов на 01.01.2027

16 секций (`src/core/desktop-workspace.ts:18-53`); «К обзору» есть только у
6 хабов (`App.tsx:203`, `DESKTOP_HUB_SECTIONS`). Числа строк — на 01.01.2027
(≈, по данным инвентаризации).

| Маршрут | Оболочка (`App.tsx:186-201`) | Тип | Тело / субтабы | Строк |
|---|---|---|---|---|
| `home` | `DesktopHome.tsx` (в `DashboardScreen`) | **нативно** | 7 виджетов + редактируемая раскладка | 1097 |
| `start` | `DesktopStart.tsx` | **нативно** | вкладка «Старт» (`Ctrl+T`) | 279 |
| `notes` | `DesktopNotesWorkspace` | **нативно** (3-pane) | «Классический вид» → `NotesScreen` → `ProfileNotesTab` | 1426 → 89 → 9796 |
| `journal` | `DesktopJournalWorkspace` | **нативно** (list-detail) | «Классический вид» → `JournalScreen` → `ProfileAthleteLogTab` | 1180 → 29 → 1272 |
| `articles` | `DesktopArticlesWorkspace` | **нативно** (2-pane) | «Классический вид» → `ArticlesScreen` | 698 → 1372 |
| `marketplace` | `DesktopMarketplaceWorkspace` | **нативно** (list-detail) | «Классический вид» → `MarketplaceScreen` | 570 → 337 |
| `profile` | `DesktopProfileWorkspace` | **гибрид** (нативный rail 4 разделов + legacy-вкладки) | classic → `ProfileScreen_v2` (658); вкладки: User 87, Diaries 3875, Reports 1407, Settings 1789 | 326 |
| `training` | `DesktopTrainingWorkspace` (17–23) | обёртка | `DesktopHubTraining` 436 → `TrainingScreen` 2014 + части; субтабы `planner, runtime, diary, analytics, intelligence, library`; внутри — 7 студий (`TrainingStudioHub` 721, `DiagnosticStudioHub` 730) | 2014+ |
| `nutrition` | `DesktopNutritionWorkspace` | обёртка | `DesktopHubNutrition` 472 → `NutritionScreen` 8760 + parts; субтабы `diary, mealplan, catalog, reference, charts, reports`; 25 вкладок | 8760+ |
| `labs` | `DesktopLabsWorkspace` | обёртка | `DesktopHubLabs` 466 → `LabsScreen` 7337 + parts; субтабы `diary, overview, trends, catalog, risks, reports` | 7337+ |
| `risks` | `DesktopRisksWorkspace` | обёртка | `DesktopHubRisks` 365 → `RiskScreen` 4813 + parts; субтабы `calculations, clinical, tz_spec, info, reports` | 4813+ |
| `pharma` | `DesktopPharmaWorkspace` | обёртка | `DesktopHubPharma` 291 → `PharmaScreen_parts/index` 847 + `PharmaCourseScreen` 2808 + 8 вкладок; субтабы `course, reports, calculators, info` | 3655+ |
| `support` | `DesktopSupportWorkspace` | обёртка | `DesktopHubSupport` 385 → `SupportScreen` 6836 + parts; субтабы `diary, calculator, protocols, info, catalog, symptoms, women` | 6836+ |
| `calendar` | `DesktopCalendarWorkspace` | обёртка | `CalendarScreen` 34 → `ProfilePlannerTab` 8227 | 34 → 8227 |
| `coach` | `DesktopCoachWorkspace` | обёртка | `CoachScreen` 32 → `ProfileCoachTab` 4964 | 32 → 4964 |
| `health` | `DesktopHealthHub` | обёртка | `HealthHub` 85 (4 карточки на web-кит `HubGrid`/`HubCard`) | 85 |

Нативные desktop-экраны для сравнения: `DesktopNotesWorkspace.tsx` 1426,
`DesktopJournalWorkspace.tsx` 1180, `DesktopArticlesWorkspace.tsx` 698,
`DesktopMarketplaceWorkspace.tsx` 570, `DesktopProfileWorkspace.tsx` 326,
хабы `DesktopHub*` 291–472. CSS: `styles-desktop.css` 2220 строк (8
разделов), `styles-desktop-workspace.css` 6840 строк (§0–23), плюс
`DesktopNotesWorkspace.css` 887, `DesktopJournalWorkspace.css` 864,
`DesktopArticlesWorkspace.css` 707, `DesktopMarketplaceWorkspace.css` 1024,
`DesktopProfileWorkspace.css` 286.

Ядро (`src/core/desktop-*.ts`): `desktop-bridge.ts` 1050,
`desktop-workspace.ts` 1248, `desktop-command-palette.ts` 1162,
`desktop-data-search.ts` 793, `desktop-lock.ts` 596, `desktop-quick-capture-apply.ts`
555, `desktop-storage.ts` 446, `desktop-prefs.ts` 414, `desktop-keybindings.ts`
374, `desktop-home-data.ts` 352, `desktop-shortcuts.ts` 286,
`desktop-workspace-store.ts` 262, `desktop-deep-link-target.ts` 250,
`desktop-quick-capture.ts` 242, `desktop-workspaces.ts` 235,
`desktop-home-layout.ts` 196, `desktop-shell.ts` 183, `desktop-reminder-driver.ts`
177, `desktop-onboarding.ts` 159, `desktop-whats-new.ts` 128,
`desktop-nav-history.ts` 94 (не используется), `desktop-session.ts` 90.

## Приложение B. Ключевые файлы и ссылки

- Документы: `docs/WINDOWS-APP.md`, `docs/WINDOWS-APP-ROADMAP.md`,
  `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`,
  `docs/WINDOWS-APP-V3-QA-REPORT.md`, `docs/WINDOWS-APP-MASTER-PLAN.md`,
  `docs/DESIGN-V2.md`, `docs/UI-V2-WAVE21-REPORT-2027-01-01.md`,
  `docs/UI-V2-WAVE22-REPORT-2027-01-01.md`,
  `docs/UI-V2-WAVE23-REPORT-2027-01-01.md`,
  `docs/VISUAL-DONORS-2027-01-01.md` (каталог визуальных доноров),
  `docs/APK-VISUAL-ANALYSIS-2027-01-02.md` (APK-слой, A-серия),
  `docs/FINAL-MASTER-PLAN-2027-01-02.md` (итоговый план Windows + APK),
  `docs/GLASS-WIDGETS-CONCEPT-2027-01-02.md` (стеклянные виджеты 2.0: APK + Windows).
- Electron: `desktop/main.cjs` (≈3,6 тыс. строк), `desktop/preload.cjs` (276),
  `desktop/updater.cjs` (2055), `desktop/blockmap.cjs` (403),
  `desktop/update-history.cjs` (270), `desktop/reminder-tasks.cjs` (682),
  `desktop/reminder-store.cjs` (173), `desktop/reminder-sync-log.cjs` (247),
  `desktop/desktop-settings.cjs` (118), `desktop/speech-caps.cjs` (259),
  `desktop/deep-links.cjs` (220), `desktop/windows-shell.cjs` (298),
  `desktop/diagnostics-log.cjs` (373), `desktop/hello-consent.cjs` (362),
  `desktop/notification-actions.cjs` (205), `desktop/schedule.cjs` (43).
- Сборка/релиз: `electron-builder.cjs`, `scripts/build-windows.mjs`,
  `scripts/diagnose-windows.mjs`, `.github/workflows/windows-build.yml`,
  `.github/workflows/ci.yml`, `e2e/windows-desktop-smoke.mjs`,
  `tools/he-verify/src/desktop_ci.rs`.
- Core: `src/core/desktop-*.ts` (23 файла), `src/core/desktop-bridge.ts`,
  `src/core/data-space.ts` (`DEVICE_LEVEL_KEYS:66-136`),
  `src/core/data-backup.ts`, `src/core/pl-set-video-store.ts`.
- UI: `src/ui/desktop/**` (46 файлов + `screens/` 25),
  `src/styles-desktop.css`, `src/styles-desktop-workspace.css` (§0–23).
- Тесты: `src/core/__tests__/desktop-*` (35), `src/ui/__tests__/desktop-*`
  (39 + 2 `app-desktop-*`), `desktop/__tests__` (2), прочие desktop-тесты
  в экранах/движках.
