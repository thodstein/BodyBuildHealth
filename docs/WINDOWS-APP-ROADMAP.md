# Windows-версия (Electron) — остатки и план развития

Снимок состояния: **31.12.2026** (Bioforge Glass 2.1 поверх Precision Glass
Workspace 2.0). Документ дополняет [`docs/WINDOWS-APP.md`](WINDOWS-APP.md)
(архитектура, подпись §4, проверки §6, версии и релиз §7) и
[`docs/WINDOWS-APP-MASTER-PLAN.md`](WINDOWS-APP-MASTER-PLAN.md) (мастер-план
продукта/дизайна/внедрения; полный план редизайна 2.0 — §11). Здесь — что уже
закрыто, что осталось (включая подпись) и поэтапный план доработок с критериями
приёмки.

> **Обновление 30.12:** план полного редизайна 2.0 «Precision Glass Workspace»
> (вкладки, сплит, стекло/свет, раскладки, анимация, компоненты, фазы
> W4-01…W4-16) сохранён в мастер-плане §11; краткая сводка — §0.3 ниже.
> План 2.0 реализован (итоги — §0.4), визуальная доработка 2.1 «Bioforge
> Glass» — §0.5.
>
> **Обновление 31.12 (план 3.0):** следующий уровень — «Bioforge Atlas»:
> кардинальное улучшение визуала, навигации и фич Windows-версии + полное
> закрытие остатков (волны W5-00…W5-65, инвентарь L01–L38, внешние блокеры) —
> [`docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`](WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md).
> Код 3.0 реализован (коммиты `8b089e2e7`, `e08f7ade0`, `63a9d8990`, `0ff1f522b`,
> 01.01.2027) — итоги в §0.6 и `WINDOWS-APP-V3-QA-REPORT.md`; дальше — план
> остатков [`WINDOWS-APP-NEXT-PLAN-2027-01-01.md`](WINDOWS-APP-NEXT-PLAN-2027-01-01.md)
> и итоговый двухслойный [`FINAL-MASTER-PLAN-2027-01-02.md`](FINAL-MASTER-PLAN-2027-01-02.md).

## 0. Фактическое состояние на 30.12.2026 (Precision Console; итоги 2.0/2.1 — §0.4–0.5)

| Что | Состояние |
|---|---|
| Git | `origin/main == 98fb0a86e` — волна Precision Console + сертификат подписи (родитель `dad89a8b7`, чужие training-studios); предыдущие наши волны: `27f2f89ad` (blockmap/откат/toast/tinyasr/локальная подпись), `1b4e66272`, `510317042` |
| Релизы GitHub | `v3.0.55`, `v3.0.56`, `v3.0.57` (Latest, неподписанные); в каждом `HealthEngine-Setup-<ver>-windows-x64.exe`, `HealthEngine-<ver>-windows-x64.zip`, `SHA256SUMS-windows.txt`, Windows-секция `<!-- windows-assets -->` в notes. Следующий релиз (3.0.58) — первый с Authenticode (самоподписанный сертификат) и Precision Console |
| CI | `windows-build` run `52459423117` (3.0.56) и `52466541371` (3.0.57) — success; `Run desktop smoke test` — обязательный гейт; publish сверяет `sha256sum -c` и имена с версией |
| Установленное приложение | `C:\Users\thods\AppData\Local\Programs\Health Engine` — **3.0.57** (`Health Engine.exe` 3.0.57.0, реестр `DisplayVersion=3.0.57`), запущено; протокол `healthengine://` зарегистрирован в HKCU |
| Живое автообновление | 3.0.54 → 3.0.55, 3.0.55 → 3.0.56, **3.0.56 → 3.0.57** (ready 80 с, SHA-256 из релиза совпал, установка при выходе `--updated /S --no-force-run`) |
| userData (`%APPDATA%\Health Engine`) | `update-history.json` (цепочка `available → downloading → verifying → ready → installed 3.0.56→3.0.57 → up-to-date`), `reminder-tasks-status.json` = `{ok:true, expected:0, registered:0, missing:0, error:""}`, `updates/` — сохранены установщики 3.0.56 и 3.0.57 (~1,06 ГБ, копия для отката) |
| Планировщик Windows | задачи `\HealthEngine\` — 0 (напоминаний нет); реальный сценарий «создано → приложение закрыто → задача сработала headless → запись снята, задача удалена» проверен 29.12 на основном профиле |
| Подпись Authenticode | **самоподписанный сертификат заведён** 29.12: секреты `WINDOWS_CERTIFICATE_BASE64`/`WINDOWS_CERTIFICATE_PASSWORD` (CN=Health Engine, O=BodyBuildHealth; thumbprint `443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B`, до 2031-12-29), публичный `scripts/health-engine-codesign.cer`; CI временно доверяет сертификату на раннере и проверяет `Valid`; для SmartScreen на чужих ПК по-прежнему нужен сертификат УЦ (§2.1) |
| Локальные артефакты сборки | `dist/` пересобран под Precision Console (30.12: `styles-desktop-*.css` 44,7 КБ, `DesktopChrome` 40,2 КБ raw / 12,3 КБ gzip, `DesktopHome` — отдельный чанк; на 31.12 после 2.0/2.1 — `styles-desktop.css` 57,8 КБ и `styles-desktop-workspace.css` 127,8 КБ, см. §0.4–0.5); `dist-windows/`: `HealthEngine-Setup-3.0.54-windows-x64.exe` 560 193 001 Б (без подписи локально), portable ZIP 607 276 599 Б, `.blockmap` 582 999 Б; в `app.asar` входит `desktop/windows-shell.cjs` |
| Последние проверки | **30.12 (снимок Precision Console; актуальные цифры — §0.4–0.5):** `npm run type-check` чисто (exit 0); целевой vitest **78 файлов / 1132 теста passed** (включая 5 новых core- и 5 UI-наборов Precision Console); `cargo test` **40 passed** (на 31.12 — 22 теста модуля `desktop_ci.rs`, 69 тестов крейта `he-verify`, §0.4 W4-16); `verify:windows-ci` OK; `verify:apk-design` OK; prettier clean; production Vite build + `build-windows.mjs --skip-web` OK; упакованный Electron smoke `PASS` (59 `ok`, 0 `FAIL`, `console errors: 0`, `page errors: 0` на 30.12; после 2.0/2.1 e2e расширен, визуальный QA 1440/1024/900 — 14 скриншотов, §0.4–0.5) |

## 0.1. Статус выполнения плана (волна 29.12.2026, вечер)

| Пункт | Статус | Чем подтверждено / причина |
|---|---|---|
| 1.1 OV/EV сертификат → секреты | **Внешний блокер (самоподписанный уже в CI)** | секреты `WINDOWS_CERTIFICATE_*` теперь заняты самоподписанным сертификатом; для доверия на чужих ПК/репутации SmartScreen нужен OV/EV или Azure Trusted Signing (§2.1) |
| 1.2 Azure Trusted Signing | **Внешний блокер** | нет учётной записи Azure/сертификата; ветка не добавлялась |
| 1.3 Самоподписанная подпись (личный ПК + CI) | **Сделано** | `scripts/sign-windows-local.ps1` (`CN=Health Engine, O=BodyBuildHealth`, PFX в `.signing-local/`, пароль в `pfx-password.txt`); тот же PFX в GitHub Secrets; `Prepare signing certificate` импортирует публичную часть в `LocalMachine\Root`/`TrustedPublisher` раннера; публичный `.cer` в репо и в релизе; проверено на ПК (`create`→`sign`→`verify` = `Valid`→`remove`, чистка хранилищ) |
| 1.4 Документация подписи | **Сделано** | `docs/WINDOWS-APP.md` §4.0/§4.2 (самоподписанный вариант, доверие на ПК, ротация) |
| 2.1 Таймаут Authenticode 60 с + повтор | **Сделано** | `desktop/updater.cjs`, тесты `desktop-updater.test.ts` |
| 2.2 Уменьшение размера | **Сделано (локали, сжатие оценено, desktop-исключения)** | `electronLanguages: ['ru','en-US']` (в `win-unpacked` только 2 локали). `compression: 'maximum'` проверен замером: NSIS 524,8 vs 531,0 МБ (−1,5%) при многократно большем времени сборки (zip 580→385 МБ — вторичный артефакт) → оставлен `normal`. В догоняющем шаге 2 (01.01.2027) из desktop-пакета `electron-builder` исключены 19 PNG/JPG-фолбэков `<picture>` (Chromium всегда берёт WebP) и неиспользуемых артов (−35,7 МБ сырых): `app.asar` 574,7 МБ (было 610,1), NSIS 499,2 МБ (было 531,0), zip 544,2 МБ (было 580). Вынос медиапака отдельным архивом/докачка не делались (211 МБ `exercise-catalog-media` — основной кандидат на будущее) |
| 2.3 Дифференциальные обновления | **Сделано** | `desktop/blockmap.cjs` + Range-загрузка в `updater.cjs`; e2e: 100 КиБ из 300 КиБ по Range, 0 полных GET; blockmap публикуется workflow |
| 2.4 Откат из UI + очистка `updates/` | **Сделано** | кнопка «Откатить к <версия>» в карточке, `update-rollback-hold.json` (пауза), политика: текущий + предыдущий ≤30 дней при ≥2× месте; тесты карточки/моста |
| 2.5 Пересинхронизация + уведомление о сбоях | **Сделано** | кнопка «Пересинхронизировать задачи» (`he:sync-reminder-tasks`), уведомление после 3 сбоев подряд, тесты |
| 2.6 MSIX/WNS push | **Внешний/отложено** | требует Azure/MSIX и бэкенд — вне объёма, зафиксировано в ограничениях |
| 3.1 Диктовка | **Сделано (встроенный tinyasr + фолбэк System.Speech)** | `public/tinyasr/` (движок tinyasr, модель en-ru-uk ~33 МБ gzip, Silero VAD; GPL-3.0-or-later, `NOTICE.md`) + `src/engines/tinyasr-dictation.ts` (Web Worker, file-режим); реальная запись JFK 11 с распознана точно за ~2 с; тест `tinyasr-real.test.ts` с настоящими wasm/моделью; `System.Speech` остаётся фолбэком, культуры/`pickDictationLang`/`no-speech`/`ms-settings:speech` сохранены |
| 3.2 Действия в тостах Windows | **Сделано (реальный клик — ручная проверка)** | `desktop/notification-actions.cjs` (`toastXml` с «Отложить 10 мин»/«Открыть»), `action`-событие + `Notification.handleActivation` после restore, snooze через синтетическое разовое напоминание (id `2e9+id`, повторный snooze переиспользует id, `cancelNotifications` снимает производное), `fired-reminders.json` для холодного старта; юнит-тесты 24 |
| 3.3 Deep links 2.0 | **Сделано** | цели `settings`, `reminder` (+`id`), `reminderId` в мосте, App-навигация; тесты deep-links/App |
| 3.4 Видео/бэкап/сброс | **Сделано (blob'ы видео входят в полную копию с лимитом)** | общий лимит 600 МиБ + вытеснение старых, предупреждение >80%, очистка `he_pl_set_video_db` при полном сбросе (`deleteAllDatabasesSync`); полная копия JSON включает `approachVideos` (base64, лимит 24 МиБ сырых байт, `approachVideosOmitted` при превышении) и восстанавливает blob'ы под теми же `idb:set-video/<id>` (`importBackup` → `restoreSetVideoBlob`); баннер «Хранилища» и подтверждение восстановления честно говорят про видео; тесты `data-backup-videos` (7) |
| 3.5 Копирайт карточек напоминаний | **Сделано** | `StrengthRemindersCard`, `BbRemindersCard`, `cb-fight-journal-card` — Windows-тексты на desktop, тесты |
| 3.6 Шифрование локального хранилища | **Отложено (осознанно)** | крупная миграция данных (L), отдельных требований безопасности в этой волне нет — вынесено в следующий этап |
| 4.1 `npm run diagnose:windows` | **Сделано (+ хвост диагностики)** | `scripts/diagnose-windows.mjs` (read-only JSON/текст, 23 теста), проверено на ПК; в догоняющем шаге 2 добавлена секция «== Диагностика ==»: хвост `diagnostics/app-YYYYMMDD.jsonl` (20 событий, санитизация, `parseErrors`, предупреждения об ошибках) |
| 4.2 CI-долг | **Частично** | добавлены `actions/cache` (Electron/electron-builder); `compression: maximum` отклонён замером (см. 2.2), `timeout-minutes` оставлен 75; полный локальный `npm run build`/`test:core` зависят от чужого WIP (не наши файлы) |
| 4.3 Релизный процесс | **Сделано** | blockmap в `SHA256SUMS`/ассетах/notes; чек-лист в §7 `docs/WINDOWS-APP.md` |
| 4.4 Troubleshooting/документация | **Сделано** | `docs/WINDOWS-APP.md` обновлён (обновления/откат/blockmap/напоминания/диктовка/видео/подпись/проверки) |
| 4.5 Мониторинг | **Отложено (осознанно)** | без внешнего бэкенда; локальные журналы (`update-history.json`, `reminder-tasks-log.json`, `diagnose:windows`) достаточны |

## 0.2. Волна 30.12 — Precision Console (Windows-only редизайн и навигация ПК)

| Пункт | Статус | Чем подтверждено |
|---|---|---|
| Своя строка заголовка 48px (titleBarOverlay, история назад/вперёд, Ctrl+K-триггер, быстрый ввод, тема) | **Сделано** | `desktop/main.cjs` (`titleBarStyle: 'hidden'` + `titleBarOverlay`), `DesktopTitleBar.tsx`, `App.tsx` (история вкладок в `desktop-workspace.ts`), IPC `he:set-titlebar-theme`; e2e smoke проверяет title bar 48px, историю, тему |
| Сгруппированный сайдбар (Обзор/Тренировки/Здоровье/Личное + футер), адаптив 1008/721–1007/≤720 | **Сделано** | `DesktopSidebar.tsx`, `src/styles-desktop.css`; e2e: группы, рельс 56px (в 2.0 — сайдбар 256→56px), `Ctrl+B` |
| Командная палитра Ctrl+K (37 команд, нечёткий поиск, недавние, быстрый ввод) | **Сделано** | `desktop-command-palette.ts` (14+14 тестов), `DesktopCommandPalette.tsx`; e2e: Ctrl+K → «анализ» → Enter → «Анализы» |
| Горячие клавиши (Ctrl+1..7, Alt+←/→, Ctrl+, F1) | **Сделано** | `desktop-shortcuts.ts` (7 тестов), `DesktopShortcutsDialog.tsx`; e2e: Ctrl+1, F1 |
| «Пульт» на Главной вместо мобильного hero | **Сделано** | `src/core/desktop-home-data.ts` (16 тестов), `DesktopHome.tsx` (21 тест), desktop-only чанк из `DashboardScreen.tsx` |
| Hub-страницы без постеров (Тренинг/Питание/Анализы/Риски/Фарма/БАДы/Профиль) | **Сделано** | `src/styles-desktop.css` (скрыты постеры/подложки, сетка `auto-fit minmax(300px,1fr)`, выравнивание по верху) |
| Windows-интеграции: Jump List, прогресс обновления в панели задач, overlay темы | **Сделано** | `desktop/windows-shell.cjs` (30 тестов), `desktop/main.cjs`; цель deep link `labs` |
| Мастер-план (продукт, дизайн, фичи, фазы, QA) | **Сделано (обновлён 30.12: + §11 редизайн 2.0)** | `docs/WINDOWS-APP-MASTER-PLAN.md` (~1000 строк: Precision Console + §11 Precision Glass Workspace; ссылки на Fluent/title bar/NavigationView/Electron/OSS) |
| Phase 2–3 (глобальный поиск по данным, workspace-вкладки, кастомизация пульта, thumbar/overlay icon, Windows Hello, MSIX/WNS) | **Частично сделано (31.12.2026):** глобальный поиск по данным (`desktop-data-search.ts`, W4-14) и workspace-вкладки/сплит (`desktop-workspace.ts`, W4-02/03) реализованы (§0.4) | Остаются: thumbar/overlay icon, нативный Windows Hello, мультиокно, бета-канал, кастомизация клавиш, онбординг, локальная диагностика и др. — инвентарь L01–L38 и волны W5-xx плана 3.0 (`docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`, §0.5); MSIX/WNS — внешний блокер (2.6); исходные критерии — `docs/WINDOWS-APP-MASTER-PLAN.md` §6 (W2-*/W3-*) и §11 (W4-01…W4-16, §0.3) |

## 0.3. План редизайна 2.0 «Precision Glass Workspace» (обновлён 30.12.2026)

| Пункт | Статус | Где смотреть |
|---|---|---|
| Концепция и направление | **План сохранён** | Мастер-план §11.1, §11.3: «Graphite Glass & Light» — стекло только на хроме/оверлеях, ambient + rim light, ≤ 2 акцентов, 5 уровней глубины |
| Бенчмарки лучших приложений и открытого кода | **План сохранён** | §11.2: Microsoft Fluent (Acrylic/Mica/NavigationView/Title bar/Layering), Apple HIG Materials/Motion, WCAG 2.2; Zen Browser, VS Code, AFFiNE, Logseq, AppFlowy, Twenty; Linear/Raycast/Arc/Things/Amie/Whoop/Oura как UX-ориентиры; библиотеки (cmdk/Radix/react-resizable-panels/motion/TanStack Virtual) оценены |
| Система вкладок и навигации | **План сохранён** | §11.4: три слоя (рабочие вкладки 40px под title bar 48px / сайдбар 256→56px / палитра Ctrl+K); модель workspace с per-tab историей, pinned/singleton/transient/preview/dirty, drag/FLIP, overflow, контекстные меню, Ctrl+Tab switcher, сплит 2 панели, персист `he_desktop_workspace_v1`, single active mount; полная клавиатурная карта |
| Расположение вкладок и контента | **План сохранён** | §11.4.2 (ASCII-геометрия 1440×900 → 420×720, адаптив), §11.5.1 (7 шаблонов: overview/hub/list-detail/editor/analytics/settings/split), §11.5.2 (карта 18 экранов: Пульт, Тренинг, Питание, Анализы, Риски, Фарма, БАДы, Профиль, Заметки 3-pane, Календарь, Журнал, AI-коуч, Статьи, Магазин, Настройки, Старт), §11.5.3 (SegmentedTabs/UnderlineTabs) |
| Стекло, свет, токены | **План сохранён** | §11.3.2–11.3.6: материалы glass/chrome/overlay/floating, fallback (reduced transparency/forced-colors/no backdrop-filter/`data-glass=off`), blur-бюджет ≤ 3, токены v2 (`--g-*`, `--elev-*`, `--dur-*`, `--ease-*`), типографика, сетка/плотность/ширины |
| Анимация | **План сохранён** | §11.7: токены и каталог 20+ анимаций (FLIP вкладок, палитра, drawer, switcher, stagger, KPI count-up, графики, shimmer), только transform/opacity, reduced-motion, 60 FPS |
| Компоненты и доступность | **План сохранён** | §11.6 (матрица компонентов/состояний/ARIA), §11.8 (контраст, клавиатура, ARIA-роли, reduced-motion/transparency/contrast, масштаб 125–200%) |
| Архитектура и фазы | **План сохранён (реализован, см. §0.4)** | §11.10 (модули `desktop-workspace.ts`, `desktop-workspace-store.ts`, `desktop-prefs.ts`, `desktop-data-search.ts`, `DesktopTabRail`, `DesktopTabSwitcher`, `DesktopSplitPane`, `Desktop*`, интеграция в `App.tsx` без изменения web/APK), §11.11 (W4-01…W4-16 с файлами и критериями), §11.13 (e2e-добавления, DoD, риски) |
| Реализация | **Реализована (ядро, 31.12.2026)** | См. §0.4: workspace-вкладки, сплит, switcher, стекло/токены, компоненты, 6 хабов, «Старт», палитра v2 + поиск по данным, лист настроек, find-in-page, guard и e2e обновлены; остатки (W4-09 и др.) и следующий уровень — план 3.0 `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md` |

## 0.4. Реализация 2.0 «Precision Glass Workspace» (31.12.2026)

| ID | Статус | Файлы / чем подтверждено |
|---|---|---|
| W4-01 Токены v2, ambient, материалы, fallback | **Сделано** | `src/styles-desktop-workspace.css` (`--g-*`, `--elev-*`, `--dur-*`, `--ease-*`, ambient, dark/light/amoled, `data-glass=off`, reduced transparency/motion, forced-colors, prefers-contrast), `desktop-prefs.ts` (12 тестов, синхронизация темы с ProPanel); `desktop-glass-tokens.test.ts` (контраст ≥ 4.5:1 в 3 темах, blur-бюджет, скоуп) |
| W4-02 Модель workspace + store + история + персист + deep links + App | **Сделано** | `desktop-workspace.ts` (38 unit-тестов: инварианты home/start, компактная запись, restore), `desktop-workspace-store.ts` (`he_desktop_workspace_v1`, 6 тестов), `App.tsx` (`renderScreenFor`, `DesktopWorkspaceRoot`, `openSection`), `app-desktop-workspace.test.tsx` (11), deep links `app-desktop-deeplink.test.tsx` (15) |
| W4-03 Chrome v2: title bar + tab rail + сайдбар v2 + drag/pin/контекст + адаптив | **Сделано** | `DesktopTabRail.tsx` (16 тестов), `DesktopChrome.tsx` (живые бейджи, favorites из контекста вкладки, защита hotkeys в полях/под оверлеями), `DesktopTitleBar.tsx` (крошки), `DesktopSidebar.tsx` (поиск-пилюля/избранное/недавние/профиль, автоскролл активного пункта); анимации входа — `@starting-style` + CSS-переходы (v2.1 Bioforge, §0.5), визуальный QA 1440/1024/900 снят (dark/light/amoled, hub, «Старт», настройки, сплит, палитра) |
| W4-04 Tab switcher, «Все вкладки», закрытые, команды вкладок | **Сделано** | `DesktopTabSwitcher.tsx` (8 тестов), `desktop-shortcuts.ts` (Ctrl+T/W/Shift+T/Tab/Shift+Tab/9/\\/Shift+W/F6/N/F/F), «⋯»-меню ленты, `desktop-shortcuts.test.ts` (8), Esc/focus-trap/возврат фокуса палитры |
| W4-05 Split view | **Сделано** | `DesktopSplitPane.tsx` (7 тестов, `role=separator aria-valuenow`, ±2%, Home/End, 50/50, drag, active-pane, F6-фокус панели), персист `splitRatio`, ресайз-адаптив (< 1000px сплит скрыт), персист после reload (e2e); `DesktopWorkspaceRoot.tsx` (8) |
| W4-06 Шаблоны/компоненты | **Сделано (ядро)** | `DesktopPageHeader`, `DesktopSegmentedTabs`, `DesktopUnderlineTabs`, `DesktopKpiCard`, `DesktopDrawer`, `DesktopSkeleton`, `DesktopEmptyState`, `DesktopStart`; `desktop-ui-kit.test.tsx` (24) + `desktop-start.test.tsx` (10). `DataTable`/`ContextMenu`/`Tooltip` как отдельные компоненты — контекстное меню вкладок встроено в `TabRail` |
| W4-07 Волна A: Пульт v2, Тренинг hub, Питание hub | **Сделано (лендинги + Пульт)** | «Пульт» — `DesktopHome.tsx` (30.12); `DesktopHubTraining.tsx`/`DesktopHubNutrition.tsx` (`desktop-hub-training.test.tsx` 15, `desktop-hub-nutrition.test.tsx` 18), `DesktopHubLanding.tsx`; внутренние экраны Тренинга/Питания — без переписывания (следующий шаг) |
| W4-08 Волна B: Анализы, Риски, Фарма, БАДы | **Сделано (лендинги + initialSubTab)** | `DesktopHubLabs/Risks/Pharma/Support.tsx` (`desktop-hubs-health.test.tsx` 50); ветки `initialSubTab` в `LabsScreen`/`RiskScreen`/`PharmaScreen`/`SupportScreen` (переходы из карточек хабов); данных-новых медицинских чисел нет |
| W4-09 Волна C: 3-pane Заметки, Календарь, Журнал, Коуч, Статьи, Магазин, Профиль, Настройки | **Частично** | Настройки — `DesktopSettingsSheet.tsx` (16 тестов, settings-шаблон); остальные экраны сохранены без изменений (desktop-полировка общими стилями); 3-pane/reader-раскладки — отдельная волна (честно в §2.3 WINDOWS-APP.md) |
| W4-10 Полировка стекла/света | **Сделано (CSS)** | glass/chrome/overlay/floating в `styles-desktop-workspace.css`, blur только у оверлеев, fallback-режимы, sheen/glow токены; скриншоты 3 тем — при GUI-прогоне |
| W4-11 Движение | **Сделано (CSS)** | токены `--dur-*`/`--ease-*`, hover-lift, press, crossfade; reduced-motion и `data-motion=reduced` отключают переходы; FLIP-замер 60 FPS — при GUI-прогоне |
| W4-12 Доступность | **Сделано (код + тесты)** | `role=tablist/tab/tabpanel`, `role=listbox/option` + `aria-activedescendant` (switcher), `role=separator aria-valuenow`, focus-trap drawer/sheet/dialog, Esc/возврат фокуса, двойное фокус-кольцо, клавиатурные альтернативы drag (меню «Переместить влево/вправо»), forced-colors; ручной keyboard-only проход — при GUI-прогоне |
| W4-13 Производительность | **Сделано (архитектурно)** | single active mount в `DesktopWorkspaceRoot`, неактивные вкладки размонтированы, blur ≤ 3 (только оверлеи), desktop-only lazy-чанки; замеры RAM/FPS/чанков — при профилировании на машине с GUI |
| W4-14 Поиск по данным + Ctrl+F find-in-page | **Сделано** | `desktop-data-search.ts` (12 тестов: упражнения/продукты/анализы/заметки/задачи/статьи), `DesktopCommandPalette.tsx` v2 (22 теста), IPC `he:find-in-page`/`he:stop-find-in-page` в `desktop/main.cjs`/`preload.cjs`/`desktop-bridge.ts` + `DesktopFindBar.tsx` (`desktop-find-bar.test.tsx`, `desktop-find-in-page.test.ts`) |
| W4-15 Онбординг, Ctrl+Shift+N, настройки внешности, «Старт» | **Сделано (без онбординг-тура)** | `desktop-prefs.ts` (11 тестов), `DesktopSettingsSheet.tsx`, `DesktopStart.tsx`, Ctrl+Shift+N (палитра быстрых действий); отдельный онбординг-тур — следующий шаг |
| W4-16 QA и выкатка | **Сделано (локально)** | `desktop_ci.rs` (22 теста модуля, 69 тестов крейта `he-verify`), e2e `windows-desktop-smoke.mjs` расширен (вкладки/история/сплит/switcher/persist/reduced-motion/поиск по данным/find-in-page), docs обновлены, type-check/vitest/verify-гейты зелёные; упакованный smoke — см. отчёт волны |

## 0.5. Bioforge Glass — визуальная доработка 2.1 (волна 31.12.2026)

Запрос: «красивый фон в стиле бодибилдинг/медицина/dark, стекло и свечение,
анимации переходов и нажатий, без пустого места».

| Пункт | Статус | Где смотреть / чем подтверждено |
|---|---|---|
| Фон «анатомическая лаборатория» | **Сделано** | `DesktopAmbientArt.tsx` (волокна-контуры, биометрическое кольцо, линейка, крестики, ЭКГ; прорисовка один раз через `@starting-style` + transition `stroke-dashoffset`), `.d-ambient` (радиальные поля, сетка 56px + точки, виньетка; в AMOLED скрыт), токены `--g-aurora-*`/`--g-art-*`/`--g-grid-line`/`--g-shadow-*` в dark/light/amoled; прозрачные контентные поверхности; `desktop-ambient-art.test.tsx` (3), `desktop-glass-tokens.test.ts` (9) |
| Стекло и свечение | **Сделано** | Возврат `backdrop-filter` оверлеям (обход web-правила `.app *` c `!important`) под `prefers-reduced-transparency: no-preference` и `:not([data-glass='off'])`; glass-карточки с rim-light/sheen; glow primary-кнопок, активных вкладок/пунктов/команд; KPI-иконки с тонами и метрами |
| Анимации переходов и нажатий | **Сделано** | Входы через `@starting-style` + `transition` (opacity/translate, панели/оверлеи, SVG `stroke-dashoffset`) + stagger `--enter-delay` `:nth-child`; press scale/brightness; hover lift/свечение; база всегда видима (нет «залипания»); reduced-motion обнуляет длительности/задержки; `@keyframes` не используются, `infinite` запрещён guard |
| «Пульт» без пустот | **Сделано** | `DesktopHome.tsx`: статус-чипы, KPI с иконками/тонами/метрами, bento 12 колонок (`align-items: stretch`, quick на 2 строки), компактные быстрые действия с иконками, недельная статистика, пустые состояния с иконками и растяжкой; `desktop-home.test.tsx` (29) |
| Хабы (6) — bento + summary | **Сделано** | `screens/DesktopHub*.tsx`: `--wide` (7) + `--summary` (5) + карточки 4/6/12, summary-панели на реальных данных (последняя тренировка, «Сегодня», отклонения, риск с метром, курс, стек), сетка заполняет высоту панели; тесты `desktop-hub-training`/`desktop-hub-nutrition` (33) и `desktop-hubs-health` (66) |
| «Старт» — 2 колонки | **Сделано** | `DesktopStart.tsx`: `d-start-grid`/`d-start-col`, мета-чипы, hero-баннер, панели-секции, выравнивание колонок; `desktop-start.test.tsx` (12) |
| Сайдбар/настройки/legacy | **Сделано** | Компактный сайдбар (пункты 32px, маска прокрутки), плотные строки настроек, прозрачные legacy-экраны с fluid-контейнерами 1560px и стеклянными `.card` |
| Guard, e2e, QA | **Сделано** | `desktop_ci.rs`: `infinite` запрещён, парсер пропускает блоки keyframes и вложенные `@starting-style`, проверка скоупа по каждой ветке comma-списка, blur-бюджет по каждой ветке, needles по CSS без комментариев (`@starting-style`, `--enter-delay`, фон/bento); e2e smoke расширен Bioforge-проверками (SVG-фон, bento 12 колонок, summary, переходы входа `@starting-style`/`--enter-delay`, reduced-motion, «Старт» 2 колонки, scroll/overflow и клиппинг карточек); визуальный QA 1440/1024/900 dark/light/amoled (14 скриншотов, 0 ошибок) |

## 0.6. План 3.0 «Bioforge Atlas» — выполнение (волна 01.01.2027)

| Волна | Статус | Кратко |
|---|---|---|
| 0 | ✅ | Доки синхронизированы; `ci.yml` + `cargo test`/desktop-vitest; QA-харнесс `qa-v3.cjs` и `docs/WINDOWS-APP-V3-QA-REPORT.md`; baseline-профиль |
| 1 | ✅ | Токены/типографика/домены, Ambient 3.0 (доменный тинт, зерно, параллакс, 3 группы арта), кит v3 (Toolbar/Card/DataTable/Inspector/Banner/ErrorState/Sparkline/useCountUp), внедрение в «Пульт»/6 хабов/«Старт» + error/retry, тема `system`, масштаб UI 100–150% (IPC), полный RU/EN «Пульта»/хабов/«Старта»/карточек/замка, FLIP вкладок, skip-link, crossfade крошек |
| 2 | ✅ | Command Center v3 (режимы `> @ # / ?`, превью, live-region, help, реестр команд), +4 вида данных (workout/supplement/calendar/biomech), Quick Capture (Spotlight, 7 видов записи + undo; `workout` создаёт реальную сессию в журнале тренировок), рабочие пространства, онбординг + «Что нового», сворачиваемые группы/крошки-кнопки/история/избранное/статус, превью вкладок, drag-to-split, `preview()`/`setDirty`/`setTitle` в ctx, восстановление сессии после сбоя (диалог «Восстановить сессию?»), вертикальные вкладки opt-in (`he_desktop_vertical_tabs_v1`), переназначение клавиш + F1 из реестра, deep links 3.0, нативное меню «Вкладки»; фокус после закрытия палитры возвращается на элемент-источник |
| 3 | ✅ W5-30; ⚠️ W5-31…34 (оболочки + чистый хром) | «Пульт 3.0» (Today Dial, редактируемая раскладка, «Итоги недели», «Инсайты»); оболочки `DesktopScreenShell` + 14 пресетов в `App.tsx`; двойная легаси-шапка убрана, длинные легаси-списки — `content-visibility`; 6 хаб-разделов (Тренировки/Питание/Анализы/Риски/Фарма/БАДы) сохраняют легаси-аналитику внутри оболочки (их 2-колоночные раскладки не перестраивались) |
| 4 | ✅ W5-40…46 (нативные раскладки 5 экранов); W5-47 ✅ | Заметки — 3 панели (фильтры/папки, виртуализированный список, редактор+превью) + «Покупки» + классический вид; Статьи — 2 панели (библиотека + читалка 72ch, TOC, прогресс, A−/A+); Журнал — list-detail (KPI, добавление/удаление, CSV, виртуализация); Магазин — list-detail + сравнение до 3 товаров; Профиль — 2 колонки (rail разделов + lazy-вкладки, deep-link `subTab`); у всех «Классический вид» с легаси-экраном. Календарь/Коуч — оболочка + чистый хром (легаси-планер/режим тренера внутри). «Настройки 2.0»: 9 строк «Внешнего вида» (+ «Тонкий арт в AMOLED» opt-in, масштаб 200%), 8 разделов |
| 5 | ✅ W5-50…56; W5-57 — замер + исключения; W5-58 зафиксировано | Thumbar+overlay icon, нативный Windows Hello, мультиокно, диагностика JSONL + панель + хвост в `diagnose:windows`, бета-канал, хранилище/видео, экспорт/печать из Command Center; полная копия JSON включает видео подходов (`approachVideos`, лимит 24 МиБ, restore под теми же id, `approachVideosOmitted`); W5-57: из desktop-пакета исключены PNG/JPG-фолбэки HeroImg и неиспользуемые арты (19 файлов, −35,7 МБ сырых), NSIS/zip собраны локально; вынос медиапака отдельным архивом не делался |
| 6 | ✅ (локально; релизный workflow не запускался) | QA: 1440/1024/900/768/640/420 — без overflow (420 исправлен рельсом 56px), вертикальные вкладки, масштаб 125/150/200%, режимы ОС (reduced motion/transparency, forced-colors), keyboard-only проход, второе окно (1 title bar 48px, маршрут «Заметки»), фейковый микрофон (getUserMedia/MediaRecorder), 0 ошибок; e2e PASS для `dist` и упакованного `win-unpacked`; guard 71; `/tmp`-артефакты; релизы/подпись NSIS — внешние блокеры (X1) |

Подробности и цифры — `docs/WINDOWS-APP-V3-QA-REPORT.md`, статусы W5-ID —
`docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md` («Статус выполнения»).

> **Следующий уровень (01.01.2027):** план остатков, доделок и новых фич после
> 3.0 — [`WINDOWS-APP-NEXT-PLAN-2027-01-01.md`](WINDOWS-APP-NEXT-PLAN-2027-01-01.md)
> (R-01…R-14, D-01…D-31, X1…X7, F-01…F-21, V-01…V-10, волны 7–14; факт: последний
> Windows-релиз — v3.0.57, код 3.0 в релиз не попал).
>
> **Итоговый план 02.01.2027 (Windows + APK параллельно):**
> [`FINAL-MASTER-PLAN-2027-01-02.md`](FINAL-MASTER-PLAN-2027-01-02.md) — 7 слотов ×
> 2 дорожки; APK-анализ — [`APK-VISUAL-ANALYSIS-2027-01-02.md`](APK-VISUAL-ANALYSIS-2027-01-02.md);
> визуальные доноры — [`VISUAL-DONORS-2027-01-01.md`](VISUAL-DONORS-2027-01-01.md);
> стеклянные виджеты 2.0 — [`GLASS-WIDGETS-CONCEPT-2027-01-02.md`](GLASS-WIDGETS-CONCEPT-2027-01-02.md).

## 1. Что уже закрыто

- **Обязательные автообновления**: `desktop/updater.cjs` + `desktop/main.cjs` —
  GitHub Releases → самый новый релиз с Windows Setup → SHA-256 из
  `SHA256SUMS-windows.txt`/`digest` → Authenticode → NSIS `/S` при выходе или
  «Перезапустить и обновить»; авто-проверка 15 с/6 ч/resume/вручную;
  `update-history.json` + история в карточке настроек; префлайт места на диске
  (`disk-space`, `fs.statfs` с фолбэком на существующего предка); сохранение
  установщика установленной и предыдущей версии; восстановление `installing →
  ready` без повторного скачивания; событие `installed`; single-flight
  проверки/установки; уведомления при ручной проверке во время загрузки.
- **Релизный конвейер**: `windows-build.yml` — гейт `Run desktop smoke test`
  (без `continue-on-error`), проверка `sha256sum -c` и версии в именах, проверка
  Authenticode (при включённой подписи — `Valid`), идемпотентная Windows-секция
  notes (`gh release edit --notes-file`) при добавлении ассетов к релизу,
  ретрай при гонке создания релиза; Rust-guard `tools/he-verify/src/desktop_ci.rs`
  (40 тестов на 30.12; после 2.0/2.1 — 22 теста модуля `desktop_ci.rs`, 69 тестов
  крейта `he-verify`, §0.4 W4-16) проверяет workflow, подпись, IPC, модули, e2e.
- **Фоновые напоминания**: задачи Планировщика `\HealthEngine\Reminder-<id>` →
  `<exe> --fire-reminder <id>`; регистрация → удаление только устаревших →
  проверка `Get-ScheduledTask` (`{ok, expected, registered, missing}`);
  `reminder-tasks-status.json` / `reminder-tasks-log.json`, ретраи 1/5/15 мин,
  IPC `he:get-reminder-task-status` и строка статуса в карточке «Windows-версия»;
  headless-срабатывание, second-instance, дедуп по `lastFiredAt`, поздний запуск
  после сна до 30 мин; исправлен баг PowerShell 5.1 на пустом списке.
- **Автоблокировка и безопасность**: PIN (PBKDF2) + опциональный Windows Hello,
  автоблокировка по бездействию 0/5/15/30/60 мин (по умолчанию 15), системная
  блокировка/сон, блокировка из меню/трея.
- **Deep links `healthengine://`**: строгий разбор URL и целей (как у виджетов
  Android), регистрация протокола в HKCU, холодный старт и `second-instance`
  (приоритет `--fire-reminder`), доставка в окно (`he:consume-deep-link`/
  `he:deep-link`), в renderer — тот же обработчик, что у виджетов, с дедупом.
- **Диктовка Windows**: детект `System.Speech` распознавателей
  (`he:speech-caps`), запись 16 кГц PCM16 WAV и распознавание через
  `SpeechRecognitionEngine` (`he:speech-recognize`), честный статус и подсказка
  при 0 распознавателей.
- **Видео подхода**: desktop-запись хранится в IndexedDB (`idb:set-video/<id>`,
  лимит 200 МиБ, prune сирот) и переживает перезапуск; фолбэк — blob-URL.
- **Напоминания ББ-авто / ТА / единоборств**: на desktop идут через
  main-планировщик (`src/core/desktop-reminder-driver.ts`), web остаётся
  превью, APK/iOS — Capacitor; `rescheduleStoredReminderAlarms` включает desktop.
- **Трей/автозапуск, wake lock, локальный OCR, камера/штрихкоды, сворачиваемая
  навигация, карточки «Windows-версия» / «Обновления» / «Безопасность входа».**

## 2. Что осталось

### 2.1. Подпись Authenticode (самоподписанный сертификат добавлен; для чужих ПК нужен УЦ)

- **Сделано 29.12:** в GitHub-секреты `WINDOWS_CERTIFICATE_BASE64` /
  `WINDOWS_CERTIFICATE_PASSWORD` заведён самоподписанный Code Signing сертификат
  `CN=Health Engine, O=BodyBuildHealth` (thumbprint
  `443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B`, до 2031-12-29). Публичная часть —
  `scripts/health-engine-codesign.cer` (прикладывается к релизу как
  `HealthEngine-code-signing.cer`). `Prepare signing certificate` проверяет пароль
  и временно импортирует сертификат в `LocalMachine\Root`/`TrustedPublisher`
  раннера, поэтому гейт `Valid` проходит; установщик, `Health Engine.exe` и
  portable ZIP-содержимое подписаны Authenticode. Релизы v3.0.55–v3.0.57 (и
  локальная сборка 3.0.54) — ещё неподписанные; первый подписанный релиз — 3.0.58.
- **Остаётся внешним блокером:** сертификат УЦ (OV/EV) или Azure Trusted Signing
  для репутации SmartScreen и доверия на чужих ПК. Код и workflow готовы: нужно
  заменить значения секретов `WINDOWS_CERTIFICATE_*` (и обновить `.cer`).
- **Как убрать «Неизвестный издатель» на своём ПК:** установить
  `scripts\health-engine-codesign.cer` в «Доверенные корневые центры» и
  «Доверенные издатели» (`certutil -user -addstore Root ...` +
  `-addstore TrustedPublisher ...`, см. `docs/WINDOWS-APP.md` §4.2). Автообновление
  и без доверия работает: недоверенная подпись даёт `UnknownError` → `unknown`
  (допускается), отклоняются только `HashMismatch`/`NotTrusted`.

### 2.2. Внешние и платформенные ограничения (актуально после волны 29.12)

- **Подпись**: самоподписанный сертификат заведён в CI (§2.1); для SmartScreen на
  чужих ПК по-прежнему нужен сертификат УЦ. Локальная подпись:
  `scripts/sign-windows-local.ps1` (тот же сертификат, PFX в `.signing-local/`).
- **Распознаватели речи Windows**: на этом ПК `System.Speech.Recognition` вернул 0
  распознавателей (нет языкового пакета «Речь Windows»); диктовка работает через
  встроенный офлайн-движок **tinyasr** (WASM + модель en-ru-uk, `public/tinyasr/`),
  `System.Speech` — только фолбэк. Реальная запись (JFK, 11 с) распознана точно
  за ~2 с; реальный микрофон в Electron на этом ПК не проверялся (нет записи с
  микрофона в e2e), но WASM/модель/воркер проверены в Node-тесте и в Electron-smoke.
- **Действия в тостах Windows**: реализованы (`toastXml`: «Отложить 10 мин»,
  «Открыть»; `action`-событие + `Notification.handleActivation`, холодный старт,
  `fired-reminders.json`). Реальный клик по кнопке тоста на Windows в e2e не
  воспроизводился (только юнит-тесты разбора/активации) — проверить вручную.
- **Фон после выхода из Windows**: задачи Планировщика работают для вошедшего
  пользователя; после logout/выключения пропущенное разовое напоминание
  отбрасывается. Push при полностью закрытой сессии требует MSIX/WNS + бэкенд
  (не реализовано — внешняя инфраструктура).
- **Только мобильные платформы**: Health Connect/HealthKit, виджеты рабочего
  стола, нативный MLKit, FCM-пуши, haptics, аппаратная кнопка «Назад», OTA
  LiveUpdate, Service Worker/PWA-установка.
- **Размер и обновления**: установщик 499,2 МБ (NSIS, замер 01.01.2027; app.asar
  574,7 МБ после исключения 19 PNG/JPG-фолбэков W5-57), portable ZIP 544,2 МБ;
  дифференциальные обновления через blockmap v2 (Range, переиспользование
  блоков) реализованы, полный SHA-256 проверяется всегда; при отсутствии blockmap
  или Range — полная загрузка. `updates/` хранит текущий и предыдущий установщик
  (≤30 дней, при ≥2× свободного места). На `C:` свободно ~10,4 ГБ.
- **Прочее**: полный `npm run build`/`test:core` локально зависят от чужого WIP
  (`sync:exercise-media`, `offline-plate-ocr`), в CI чисто; гейт `Valid` в CI
  проходит — `Prepare signing certificate` импортирует публичный сертификат в
  `LocalMachine\Root`/`TrustedPublisher` раннера (самоподписанный сертификат,
  `WINDOWS-APP.md` §4.2); на чужих ПК без сертификата — предупреждение SmartScreen
  (нужен УЦ, §2.1); резервная копия
  `he_pl_set_video` переносит ссылки `idb:set-video/<id>`, а полная копия JSON
  теперь несёт и сами blob'ы видео подходов (base64, лимит 24 МиБ сырых байт;
  при превышении — `approachVideosOmitted` и предупреждение) и восстанавливает
  их под теми же id (обновлено в догоняющем шаге 2, см. §0.6).

### 2.3. Мелкие остатки

- Резервная копия видео подхода: blob'ы входят в полную копию JSON (base64,
  лимит 24 МиБ сырых байт) и восстанавливаются под теми же id; очень большие
  архивы видео частично не войдут (`approachVideosOmitted` — предупреждение в
  UI). Лимит импорта 60 МБ выбран под этот объём (обновлено 01.01.2027).
- Шифрование локального хранилища (3.6) и внешний мониторинг (4.5) — отложены
  осознанно (см. таблицу 0.1).
- Реальный клик по кнопкам тоста Windows и реальный микрофон в Electron — ручная
  проверка на ПК (в e2e не воспроизводимы без устройства ввода/UI-активации).

## 3. План остатков и дальнейшего развития

> **Статус на 31.12.2026:** таблицы ниже сохраняют исходные формулировки и
> критерии приёмки (волна 29.12); фактические статусы — в колонке «Статус» и в
> §0.1. Сделано: 1.3–1.4, 2.1–2.5, 3.1–3.5, 4.1, 4.3–4.4. Внешние блокеры:
> 1.1–1.2 (сертификат УЦ/Azure Trusted Signing), 2.6 (MSIX/WNS). Отложено:
> 3.6 (шифрование), 4.5 (мониторинг). Частично: 4.2 (CI-долг). Ручные проверки
> ОС: реальный микрофон в Electron (3.1) и реальный клик по кнопке тоста (3.2) —
> см. §2.2–2.3. Остатки Phase 2–3 Precision Console и следующий уровень
> (thumbar/overlay, нативный Windows Hello, мультиокно, бета-канал, клавиши,
> онбординг, диагностика) — план 3.0:
> [`docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`](WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md)
> (волны W5-xx, инвентарь L01–L38).

Приоритеты: **P0** — внешний блокер/безопасность релиза, **P1** — надёжность
обновлений и фоновых сценариев, **P2** — паритет и UX, **P3** — процесс/долг.
Сложность: S (≤0,5 дня), M (1–2 дня), L (>2 дней).

### Этап 1 (P0) — Подпись Authenticode и SmartScreen

| Шаг | Статус | Что сделать | Сложность | Риск | Критерии приёмки |
|---|---|---|---|---|---|
| 1.1 | **Внешний блокер** (самоподписанный сертификат уже заведён в CI и локально — §0.1 п. 1.3; для чужих ПК нужен УЦ) | **OV/EV Code Signing сертификат** (Certum/SSL.com/DigiCert/Sectigo, экспортируемый `.pfx`) → `scripts\signing-setup.cmd` / `gh secret set WINDOWS_CERTIFICATE_BASE64/PASSWORD` | S (код готов) | Средний: сертификат платный; новые с 2023 выдаются на токене/в облаке — нужен экспортируемый `.pfx` | `windows-build` собирает `signed=true`; `Get-AuthenticodeSignature` установщика и `Health Engine.exe` = `Valid`; notes содержат «Установщик подписан Authenticode»; автообновление показывает `signatureStatus:'valid'` |
| 1.2 | **Внешний блокер** (нет учётной записи Azure/сертификата; ветка не добавлялась) | **Azure Trusted Signing** (облачная подпись, если сертификат нельзя экспортировать): заменить в workflow шаг подписи на `azure/trusted-signing-action` (или добавить отдельную ветку по секретам `AZURE_*`), передать готовый подписанный exe/установщик в проверку/публикацию | M | Средний: нужна учётная запись Azure, сертификат Trusted Signing, правки workflow и guard-ов | То же, что 1.1; Rust-guard учитывает новый путь подписи; локальная сборка не ломается |
| 1.3 | **Сделано** (см. §0.1) | **Самоподписанный сертификат для личного ПК** (бесплатная альтернатива): `New-SelfSignedCertificate -Type CodeSigningCert`, экспорт в `.p12`; подписывать **локальную** сборку через `WIN_CSC_LINK`/`WIN_CSC_KEY_PASSWORD` (workflow не трогать — его гейт `Valid` намеренно не пропустит самоподписанный); импортировать сертификат в `Trusted Root`/`Trusted Publishers` этого ПК | S | Низкий: доверие только на этом ПК, для других машин не подходит | `Get-AuthenticodeSignature` локального установщика = `Valid` на этом ПК; SmartScreen не предупреждает; в документации §4.0 явно оговорено, что для релизов нужен сертификат УЦ |
| 1.4 | **Сделано** (см. §0.1) | Обновить `docs/WINDOWS-APP.md` §4 и Release notes после выбора варианта | S | Низкий | Документация соответствует фактическому статусу подписи |

### Этап 2 (P1) — Надёжность обновлений, размер, откат

| Шаг | Статус | Что сделать | Файлы | Сложность | Критерии приёмки |
|---|---|---|---|---|---|
| 2.1 | **Сделано** (см. §0.1) | Таймаут `verifyAuthenticode` 20 с → 60 с + один повтор при `unknown` (нагрузка/антивирус) | `desktop/updater.cjs`, тесты `src/core/__tests__/desktop-updater.test.ts` | S | Под нагрузкой `signatureStatus` не `unknown`; тесты на таймаут/повтор |
| 2.2 | **Сделано** (локали `ru/en-US`; `compression: maximum` отклонён замером; медиапак не выделялся; см. §0.1) | **Уменьшение размера установщика**: аудит `dist/` (сейчас ~569 МБ: `exercise-media`, `exercise-catalog-media`, `exercise-arm-media`, `models`, `organs`, `mediapipe`, `tesseract`, `biomechanics`, `pdfjs`, `gamx`); вынести тяжёлое медиа в опциональный «медиапак»/докачиваемый архив или сжать (WebP/AVIF, `asar` compression maximum, исключить ненужное для Windows); замерить Setup до/после | `electron-builder.cjs`, `scripts/build-windows.mjs`, `vite.config.ts`/`public/*` (аккуратно, без изменений APK/веб-ассетов) | M–L | Размер Setup/прирост обновления меньше без потери офлайн-функций; упакованный smoke и ключевые экраны (OCR, 3D, медиатека) PASS; в `docs/WINDOWS-APP.md` зафиксированы цифры |
| 2.3 | **Сделано** (blockmap v2 + Range-загрузка; см. §0.1) | **Дифференциальные обновления** (оценка и, при реальной выгоде, внедрение): либо `blockmap`-диффы электрон-апдейтера (переход с собственного движка — отдельное решение), либо гибрид: лёгкий NSIS + докачиваемые медиапаки; сравнить объём трафика | `desktop/updater.cjs`, `desktop/main.cjs`, workflow | L | Загрузка обновления < 30–50% текущей для типичного релиза; проверка SHA-256 и подписи сохранена; откат/восстановление работают; e2e обновления (локальный фид) PASS |
| 2.4 | **Сделано** (кнопка «Откатить к <версия>», пауза, очистка `updates/`; см. §0.1) | **Безопасный откат из UI**: кнопка «Установить предыдущую версию» в карточке «Обновления (Windows)» (использует сохранённый установщик предыдущей версии, после установки — не автообновляться на текущую до явного согласия или предупредить, что обновление вернётся), плюс автополитика очистки `updates/` (хранить не более 2 установщиков и удалять копию для отката старше 30 дней / при свободном месте < 2×размера) | `desktop/main.cjs`, `desktop/preload.cjs`, `src/core/desktop-bridge.ts`, `src/ui/desktop/DesktopUpdateCard.tsx`, тесты | M | Кнопка отката работает на реальном установщике (или явно документировано, почему откат ручной: обязательные обновления возвращают новую версию); очистка не удаляет текущий/новый установщик; тесты + e2e |
| 2.5 | **Сделано** (кнопка «Пересинхронизировать задачи», уведомление о сбоях; см. §0.1) | **Статус фоновых задач в UI**: кнопка «Пересинхронизировать сейчас» (IPC `he:sync-reminder-tasks`), уведомление пользователю при повторных ошибках синка, проверка/пересоздание задач после обновления версии (exe path меняется) | `desktop/main.cjs`, `desktop/reminder-tasks.cjs`, `DesktopWindowsCard.tsx` | S–M | Кнопка синхронизирует и обновляет статус; после автообновления задачи указывают на новый exe; тесты |
| 2.6 | **Внешний блокер** (MSIX/WNS + бэкенд; вне объёма, см. §0.1) | **Фон после logout / push**: оценить MSIX + WNS + бэкенд для уведомлений при закрытой сессии Windows (вне текущего объёма; внешняя инфраструктура) | — | L | Решение зафиксировано (делаем/не делаем), при отказе — честная запись в ограничениях |

### Этап 3 (P2) — Паритет и UX

| Шаг | Статус | Что сделать | Файлы | Сложность | Критерии приёмки |
|---|---|---|---|---|---|
| 3.1 | **Сделано** (tinyasr + фолбэк `System.Speech`, см. §0.1); ручная проверка реального микрофона в Electron — открыта (§2.2) | **Диктовка с языковым пакетом**: установить «Речь Windows» (Параметры → Время и язык → Речь → Добавить язык с распознаванием), проверить реальный путь на ПК; добавить deeplink в `ms-settings:speech`, выбор культуры из установленных, обработку «ничего не расслышал» | `desktop/speech-caps.cjs`, `src/engines/desktop-dictation.ts`, `ProfileNotesTab.tsx` | S–M | На ПК с распознавателем фраза распознаётся и вставляется в заметку; без него — прежняя честная подсказка; тесты/документация |
| 3.2 | **Сделано** (toastXml, action-событие, snooze, `fired-reminders.json`; см. §0.1); реальный клик по кнопке тоста на Windows — ручная проверка (§2.2) | **Действия в тостах Windows**: `Notification.toastXml` с кнопками (`Открыть`, для напоминаний — `Отложить 10 мин`/`Готово`), обработка activation (протокол/`second-instance`/COM-активатор), проверка на реальном Windows | `desktop/main.cjs`, `desktop/reminder-store.cjs`, e2e | M | Клик по кнопке тоста выполняет действие без открытия лишних окон; без поддержки — graceful fallback на клик по тосту; e2e/документация |
| 3.3 | **Сделано** (цели `settings`, `reminder` + `id`; см. §0.1); фокус конкретной заметки по `id` в UI не реализован — план 3.0 (W5-27/W5-40) | **Deep links 2.0**: цели `settings` (Профиль → Настройки) и `reminder&id=…` (экран «Заметки», id в `reminderId` и `sessionStorage['he:reminder-focus']`; фокус конкретной заметки в UI пока не реализован — зафиксировано), ссылки из тостов «Открыть», список поддерживаемых ссылок в `docs/WINDOWS-APP.md` | `desktop/deep-links.cjs`, `src/App.tsx`, `src/core/desktop-bridge.ts` | M | Ссылки открывают нужный экран в холодном старте и втором экземпляре; тесты `desktop-deep-links`/`app-desktop-deeplink` |
| 3.4 | **Сделано** (общий лимит, очистка при сбросе; blob'ы видео входят в полную копию JSON с лимитом 24 МиБ и восстанавливаются — см. §0.1) | **Видео/данные**: экспорт видео подхода в бэкап (или явная пометка в экспорте), очистка `he_pl_set_video_db` при сбросе данных, общий лимит хранилища видео и предупреждение | `src/core/pl-set-video-store.ts`, `src/core/data-space.ts`, `PLSetVideoButton.tsx` | S–M | «Сброс данных» удаляет видео; бэкап не содержит битых ссылок без пометки; тесты |
| 3.5 | **Сделано** (см. §0.1) | **Копирайт напоминаний**: проверить `StrengthRemindersCard`, `BbRemindersCard`, `Combat`-карточки и другие места с «APK» на desktop-подсказки | `src/ui/**` (точечно) | S | На Windows нет текстов «фон — в APK»; тесты обновлены |
| 3.6 | **Отложено** (осознанно; см. §0.1; решение/срок — план 3.0 W5-58) | **Безопасность данных**: оценить шифрование локального хранилища (SQLCipher/WebCrypto для IndexedDB), журнал входов/блокировок, опциональный автозапуск с блокировкой | `src/core/desktop-lock.ts`, `src/core/db.ts` и др. | L | Решение и сроки зафиксированы; при внедрении — миграция без потери данных |

### Этап 4 (P3) — Процесс, CI, документация

| Шаг | Статус | Что сделать | Сложность | Критерии приёмки |
|---|---|---|---|---|
| 4.1 | **Сделано** (см. §0.1) | **Диагностический скрипт** `npm run diagnose:windows`: версия ОС/приложения, статус протокола, `updates/`, `update-history.json`, `reminder-tasks-status.json`, задачи `\HealthEngine\`, размеры папок; вывод в консоль/JSON для отчётов | S | Скрипт работает на установленном приложении, не меняет данные; описан в `docs/WINDOWS-APP.md` |
| 4.2 | **Частично** (кэш Electron/electron-builder добавлен; полный локальный build/`test:core` зависит от чужого WIP; см. §0.1) | **CI-долг**: стабилизировать локальный полный `npm run build` (зависимость от `sync:exercise-media`/чужого WIP) и `offline-plate-ocr` flaky-тест; в `windows-build.yml` добавить кэш electron/electron-builder (если ускоряет), оставить smoke-гейт; проверить, что `verify:windows-ci` и `cargo test` входят в обязательные проверки PR | M | Чистый клон собирается `npm run build`; CI зелёный без ручных обходов |
| 4.3 | **Сделано** (см. §0.1) | **Релизный процесс**: единые notes для APK/iOS/Windows при теге `v*` (сейчас `windows-build` добавляет свою секцию — проверить порядок при одновременном запуске 3 workflow); чек-лист релиза в `docs/WINDOWS-APP.md` §7 | S | Релиз по тегу содержит все ассеты и корректные notes; чек-лист актуален |
| 4.4 | **Сделано** (см. §0.1) | **Документация/Troubleshooting**: раздел «если обновление не пришло» (где смотреть `update-history.json`, `reminder-tasks-log.json`, `signatureStatus`), FAQ по SmartScreen/подписи, ссылка на этот roadmap из `docs/WINDOWS-APP.md` | S | Раздел есть, ссылки рабочие |
| 4.5 | **Отложено** (осознанно; см. §0.1) | **Мониторинг**: (опционально) отправка анонимной телеметрии ошибок обновления/напоминаний при наличии согласия; без внешнего бэкенда — только локальные логи | M | При отказе — зафиксировано в ограничениях |

## 4. Быстрые команды для проверки после изменений

```powershell
npm run type-check
npx vitest run <целевые desktop-* тесты; полный список — docs/WINDOWS-APP.md §6>
cargo test --manifest-path tools/he-verify/Cargo.toml --quiet
npm run verify:windows-ci
npm run verify:apk-design
npx prettier --check desktop/*.cjs electron-builder.cjs docs/WINDOWS-APP.md docs/WINDOWS-APP-ROADMAP.md
$env:VITE_APP_DESKTOP='1'; $env:VITE_APP_PLATFORM='desktop'; node ./node_modules/vite/bin/vite.js build
node scripts/build-windows.mjs --skip-web
$env:HE_DESKTOP_EXECUTABLE='D:\BodyBuildHealth\dist-windows\win-unpacked\Health Engine.exe'; node e2e/windows-desktop-smoke.mjs
# релиз (Windows 3.0.x): gh workflow run windows-build.yml --ref main -f version=3.0.X -f publish=true
```

## 5. Итог

- **Подпись:** самоподписанный сертификат заведён в CI и на личном ПК
  (1.3–1.4 — сделано, §0.1); внешний блокер релизного уровня — сертификат УЦ
  (OV/EV `.pfx` → два секрета GitHub, 1.1) или Azure Trusted Signing (1.2) для
  репутации SmartScreen и доверия на чужих ПК.
- **Надёжность и волна 29.12 закрыты:** автообновление с проверкой SHA-256,
  историей, префлайтом диска, сохранением предыдущего установщика,
  восстановлением после неудачной установки и откатом из UI; дифференциальные
  обновления (blockmap); пересинхронизация фоновых задач; deep links 2.0;
  диктовка tinyasr; диагностика `diagnose:windows` (2.1–2.5, 3.1–3.5, 4.1,
  4.3–4.4 — сделано, §0.1).
- **Precision Console (30.12) и Precision Glass Workspace 2.0 / Bioforge Glass
  2.1 (31.12) реализованы:** workspace-вкладки, сплит, поиск по данным, стекло
  и анимированный фон, 6 хабов, «Пульт», «Старт», лист настроек, find-in-page —
  см. §0.2, §0.4–0.5.
- **Остаётся открытым (на 02.01.2027):** 1.1–1.2 (внешний сертификат УЦ/Azure),
  2.6 (MSIX/WNS — внешний блокер), 3.6 (шифрование — отложено до волн W12),
  4.2 (CI-долг — закрывается в W7–W8), 4.5 (мониторинг — отложено), ручные
  проверки ОС (реальный микрофон в Electron — 3.1, реальный клик по кнопке
  тоста — 3.2), а также остатки и фичи после 3.0 — инвентарь R/D/F/X плана
  [`WINDOWS-APP-NEXT-PLAN-2027-01-01.md`](WINDOWS-APP-NEXT-PLAN-2027-01-01.md)
  и итоговый двухслойный план
  [`FINAL-MASTER-PLAN-2027-01-02.md`](FINAL-MASTER-PLAN-2027-01-02.md).
