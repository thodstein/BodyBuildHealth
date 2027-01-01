# Windows-приложение Health Engine — мастер-план 3.0 «Bioforge Atlas»: визуал, навигация, фичи и закрытие остатков

> **Дата:** 31.12.2026. **База:** `main` @ `95079fe92` (Bioforge Glass 2.1 поверх
> Precision Glass Workspace 2.0). **Статус:** план; код 3.0 ещё не писался.
> Дополняет [`WINDOWS-APP.md`](WINDOWS-APP.md) (архитектура, подпись, проверки),
> [`WINDOWS-APP-ROADMAP.md`](WINDOWS-APP-ROADMAP.md) (реестр волн и остатков) и
> [`WINDOWS-APP-MASTER-PLAN.md`](WINDOWS-APP-MASTER-PLAN.md) (§11 — редизайн 2.0).
> Здесь — следующий уровень: **кардинальное улучшение визуала, навигации и
> внедрение фич Windows-версии + полное закрытие накопленных остатков**.

## Статус выполнения (обновляется по волнам)

| Волна | Статус | Что закрыто / чем подтверждено |
|---|---|---|
| 0 | ✅ Сделано (01.01.2027) | W5-00: синхронизированы ROADMAP §0.2/§0.3/§3/§5, MASTER-PLAN §7.1/§11.10/§11.13, WINDOWS-APP.md §2.1–2.4, токены 256/56px; W5-01: харнесс `qa-v3.cjs` (вне репо) и `docs/WINDOWS-APP-V3-QA-REPORT.md`; W5-03: baseline-профиль (TTI 2,4 с, RAM 460 МБ, CSS 112 КБ min, tab switch 16 мс); W5-04: в `ci.yml` добавлены `cargo test` (he-verify) и desktop-vitest; W5-02: ручные проверки ОС — чек-лист в QA-отчёте §4 (требуют ручного прогона на ПК) |
| 1 | ✅ Сделано (01.01.2027) | W5-10…W5-17: CSS §11–13, §16–17 (токены/типографика/домены, Ambient 3.0 с зерном и параллаксом, кит v3: Toolbar/Card/DataTable/Inspector/Banner/ErrorState/Sparkline/useCountUp, движение 2.3: crossfade крошек, FLIP вкладок, count-up, спарклайн), внедрение в «Пульт»/6 хабов/«Старт» + loading/error-состояния, тема `system` + масштаб UI (IPC `he:set-ui-zoom`) + язык в настройках, полный RU/EN «Пульта», 6 хабов, «Старта», карточек, замка; desktop-vitest **870 (54 файла)**, type-check 0, guard **70**, e2e **PASS**, QA 16 скриншотов (0 ошибок). Детали — `docs/WINDOWS-APP-V3-QA-REPORT.md` |
| 2 | ✅ Сделано (01.01.2027) | W5-20 Command Center v3 (режимы `> @ # / ?`, превью, Home/End/PageUp/PageDown, live-region, help, реестр команд 54 шт., 80 тестов); W5-21 data providers v2 (+ workout/supplement/calendar/biomech на реальных источниках); W5-22 Quick Capture (Spotlight, парсер, запись weight/bp/sleep/water/meal/note/reminder, undo; `workout` — честный `unsupported`: нужен переход в логгер); W5-23 полностью: превью вкладок, drag-to-split, стрелки ленты, `setDirty`/`setTitle`/`preview` в ctx (`markTabPreview`/`previewTab`), восстановление сессии после сбоя (маркер штатного выхода `he_desktop_session_clean_v1`, диалог «Восстановить сессию?» с «Оставить вкладки»/«Начать с Главной»), вертикальные вкладки opt-in (`he_desktop_vertical_tabs_v1`, `data-tabs-layout='vertical'`, переключатель в настройках); W5-24 рабочие пространства (сохранение/применение/удаление/сайдбар/палитра/событие/deep link); W5-25 сайдбар/крошки/история/избранное/статус-кластер/нативное меню «Вкладки»; W5-26 переназначение клавиш работает (`matchDesktopShortcut` читает overrides), F1 из реестра; W5-27 deep links 3.0 (все хабы, `note&id`, `quick&text`, `workspace&id`, `start`); W5-28 онбординг (авто-показ + повтор из настроек) и «Что нового» |
| 3 | ✅ W5-30; ⚠️ W5-31…34 (оболочки + чистый хром) | W5-30 «Пульт 3.0»: Today Dial (реальные данные, честные 0 без целей), редактируемая раскладка (`he_desktop_home_layout_v1`, скрыть/порядок/сброс), «Итоги недели», «Инсайты» (факты из чисел), count-up/спарклайн — 103 теста; W5-31…W5-34: desktop-оболочки `DesktopScreenShell` + 14 пресетов (панель «← К обзору» + название RU/EN, `data-desktop-shell`) внедрены в `App.tsx` через lazy-чанки для всех внутренних экранов; в догоняющем шаге 2 убрана двойная легаси-шапка, добавлены `content-visibility` для длинных легаси-списков и сайдбар-рельс ≤1007 px; 2-колоночные раскладки 6 хаб-разделов (Тренировки/Питание/Анализы/Риски/Фарма/БАДы) не перестраивались — легаси-аналитика внутри оболочки (честно) |
| 4 | ✅ W5-40…46 (5 экранов нативно), W5-47 ✅ | W5-40 Заметки — 3 панели (фильтры/папки, виртуализированный список, редактор+превью) + «Покупки» + классический вид; W5-44 Статьи — 2 панели (библиотека + читалка 72ch, TOC, прогресс, A−/A+); W5-42 Журнал — list-detail (KPI, добавление/удаление, CSV, виртуализация); W5-45 Магазин — list-detail + сравнение до 3 товаров; W5-46 Профиль — 2 колонки (rail разделов + lazy-вкладки, deep-link `subTab`); W5-41 Календарь и W5-43 Коуч остаются легаси-экранами в оболочке с чистым хромом (см. :867-870); W5-47 Настройки 2.0: 8 разделов, 9 строк «Внешнего вида» (+ «Тонкий арт в AMOLED» opt-in, масштаб 100–200%), 29+ тестов |
| 5 | ✅ W5-50…56; W5-57 — исключения + NSIS/zip; W5-58 зафиксировано | W5-50 thumbar + overlay icon; W5-51 нативный Windows Hello (PowerShell/WinRT, `UserConsentVerifier`); W5-52 мультиокно (≤5 окон, маршрут `he:window-route`); W5-53 локальная диагностика JSONL + панель + **хвост в `diagnose:windows`** (секция «== Диагностика ==», 8 новых тестов, всего 23); W5-54 бета-канал; W5-55 хранилище/видео: **blob'ы видео входят в полную копию JSON** (`approachVideos`, лимит 24 МиБ, restore под теми же id, `approachVideosOmitted`; `data-backup-videos` 7 тестов); W5-56 экспорт/печать из Command Center; W5-57: из desktop-пакета исключены 19 PNG/JPG-фолбэков/неиспользуемых артов (−35,7 МБ сырых): app.asar 574,7 МБ (было 610,1), NSIS 499,2 МБ (было 531,0), zip 544,2 МБ (было 580), NSIS/zip собраны локально, подпись — внешний блокер X1; вынос медиапака/докачка не делались; W5-58: W3-06 API команд — отложено, W3-07 шифрование — отложено, W3-08 телеметрия — выкл |
| 6 | ✅ Локально (+ пуш; релизный workflow не запускался) | W5-60: QA-прогон (`qa-v3.cjs`, 0 ошибок): 1440/1024/900/768/640/420 — без overflow (420 исправлен рельсом 56 px), вертикальные вкладки (рельс 196 px, `main` x=452), масштаб 125% (`innerWidth` 1152); `qa-modes.cjs`: режимы ОС (reduced motion/transparency, forced-colors), масштаб 125/150/200 (1024×688 / 853×573 / 640×430), keyboard-only (15/15 остановок с видимым фокусом, skip-link первым в DOM, Ctrl+K с возвратом фокуса, F1), второе окно (1 title bar 48 px, маршрут «Заметки», закрытие без выхода); `qa-mic.cjs`: фейковый микрофон (getUserMedia → MediaRecorder 394 Б, speech-caps без распознавателей); `qa-layouts` (5 раскладок + AMOLED thin art on/off); W5-61: TTI 1,9 с, RAM 465 МБ, tab switch 13 мс, CSS 131 КБ, FPS 122 — деградаций нет; виртуализация списков (>120 заметки/журнал, >60 статьи) + `content-visibility` для легаси; W5-62: keyboard-only проход, a11y в тестах; W5-63: e2e PASS для `dist` и упакованного `dist-windows/win-unpacked`, guard 71 тест, `verify:windows-ci`/`verify:apk-design` OK; W5-64: доки обновлены (QA-отчёт §8, ROADMAP §0.6, WINDOWS-APP.md §2.5, план); W5-65: коммит и пуш `main`, релизный workflow/подпись NSIS не запускались (X1) |

## 0. Как читать этот план

- **W5-xx** — работы волны 3.0; каждый ID — самостоятельная единица поставки с
  критериями приёмки, файлами и проверками.
- **Lxx** — остаток из инвентаря (§4 и приложение A), привязан к W5-xx.
- **X1…** — внешние блокеры, которые кодом не закрываются (§11).
- Каждая волна заканчивается зелёными проверками (§15), обновлением доков,
  коммитом и релизом (`3.0.61+` → `3.1.0` → `3.2.0` → `3.3.0`), чтобы был откат.
- Жёсткие рамки: только Windows desktop-ветка (`html.app-desktop`, ленивые
  чанки, `isDesktopApp()`); web/APK-разметка не меняется; `verify:apk-design`
  всегда зелёный; новых обязательных зависимостей — 0; никаких выдуманных
  медицинских чисел (только данные существующих движков/правил); без
  `infinite`-анимаций, без заглушек/TODO; ручной копирайт — русский (+ EN для
  desktop-слоя, см. W5-15).

---

## 1. Резюме и цель

К 31.12.2026 Windows-версия прошла путь **Precision Console → Precision Glass
Workspace 2.0 → Bioforge Glass 2.1**: вкладки и сплит, палитра `Ctrl+K` с
поиском по данным, 6 хабов и «Пульт» в bento-раскладке, «Старт», стеклянные
оверлеи, анатомический SVG-фон, `@starting-style`-переходы; 786 desktop-тестов
(51 файл), 69 guard-тестов, e2e `PASS`.

Цель 3.0 — снять разрыв между «красивой оболочкой» и продуктом в целом:

1. **Визуал — «Bioforge Atlas»**: фон-атлас, реагирующий на раздел; три
   типографических регистра (display/body/mono); карточки-уровни и «Today
   Dial» на «Пульте»; движение 2.3 (FLIP вкладок, count-up, crossfade
   заголовков); единый workspace-chrome на **всех** экранах, а не только на
   лендингах.
2. **Навигация — «Command-first Workspace»**: Command Center v3 с режимами
   (`> @ # / ?`) и превью; Quick Capture как отдельный Spotlight
   (`Ctrl+Shift+N`); превью вкладок и drag-to-split; рабочие пространства
   (пресеты раскладки); избранное отовсюду; кликабельные крошки; онбординг;
   полная карта клавиш с переназначением; deep links на все хабы.
3. **Фичи — Windows-интеграции и продукт**: thumbar + overlay icon, трей 3.0,
   нативный Windows Hello (`UserConsentVerifier`), мультиокно, локальная
   диагностика, бета-канал, «Что нового», менеджер хранилища/видео,
   экспорт/печать из палитры, кастомизация «Пульта», полный EN.
4. **Остатки** — W4-09 (внутренние экраны), W2-03/06/07/08/09/10/11,
   W3-01/04/05/06 (в доступном объёме), ручные проверки ОС, QA-матрица и
   синхронизация документации; внешние блокеры (сертификат УЦ, MSIX/WNS)
   остаются честно помеченными.

**Порядок волн:** 0 (стабилизация/измеримость) → 1 (визуальная система) → 2
(навигация) → 3 (экраны-данные) → 4 (экраны-личное/контент) → 5
(Windows-фичи) → 6 (QA/perf/релиз). Оценка: ~6–9 недель одной командой
агентов/разработчика, каждая волна — отдельный релиз.

---

## 2. База: что уже есть (31.12.2026)

| Область | Состояние | Доказательство |
|---|---|---|
| Git / релиз | `main @ 95079fe92`; релизы до 3.0.60 (Windows 3.0.58+ с Authenticode-подписью) | `git log`, ROADMAP §0 |
| Оболочка | title bar 48px + лента вкладок 40px (`main top = 88`), сайдбар 256→56px, крошки «Раздел › Подраздел», история активной вкладки, 4 группы + футер | `DesktopTitleBar.tsx`, `DesktopChrome.tsx:319-483`, `DesktopSidebar.tsx` |
| Рабочее пространство | модель вкладок (pinned/singleton/preview/dirty/transient, история на вкладку, сплит `p1`/`p2`, лимит 20, `he_desktop_workspace_v1`), switcher `Ctrl+Tab`, сплит (`Ctrl+\\`), «Старт» (`Ctrl+T`) | `desktop-workspace.ts`, `desktop-workspace-store.ts`, `DesktopWorkspaceRoot.tsx`, `DesktopSplitPane.tsx`, `DesktopTabSwitcher.tsx` |
| Палитра | `Ctrl+K`: команды навигации/действий, нечёткий поиск RU/EN, недавние (`he_desktop_recent_commands_v1`), поиск по данным 6 видов (упражнение/продукт/анализ/заметка/задача/статья; лимиты 5/вид, 20 всего, debounce 180 мс) | `desktop-command-palette.ts`, `desktop-data-search.ts:16,42-45`, `DesktopCommandPalette.tsx` |
| Поиск по странице | `Ctrl+F` → Electron `findInPage`/`stopFindInPage` (IPC `he:find-in-page`) | `DesktopFindBar.tsx`, `desktop/main.cjs` |
| «Пульт» | 525 строк: статус-чипы, 6 KPI с иконками/метрами, bento 12 колонок, 8 быстрых действий, недельная статистика; фиксированная раскладка | `DesktopHome.tsx`, `desktop-home-data.ts`, `desktop-home.test.tsx` |
| Хабы | 6 лендингов bento (`--wide`/`--summary`/`--half`/`--full`), summary на реальных данных; корень раздела открывает лендинг, карточки — legacy-подэкраны через `initialSubTab` | `DesktopHub*.tsx`, `App.tsx:1522-1545` |
| «Старт» | 2 колонки, hero с мета-чипами, «Продолжить», избранное, быстрые действия, подсказки | `DesktopStart.tsx`, `DesktopWorkspaceRoot.tsx:81-103` |
| Настройки/внешность | лист настроек: 6 разделов (Внешний вид, Windows, Обновления, Безопасность входа, Данные, О приложении); тема dark/light/amoled, плотность, стекло on/off/auto, анимации full/reduced; ключи `he_app_theme`, `he_desktop_density_v1`, `he_desktop_glass_v1`, `he_desktop_motion_v1` | `DesktopSettingsSheet.tsx:48-53`, `desktop-prefs.ts` |
| Визуал | Bioforge Glass 2.1: `DesktopAmbientArt` (волокна/контуры/кольцо/линейка/ЭКГ), `--g-*` токены, стекло/свечение, `@starting-style`-входы, press/hover; light/dark/amoled; AMOLED — без ambient; 4406 строк / 125 КБ workspace-CSS (+ `styles-desktop.css` 1997 строк / 56 КБ) | `styles-desktop-workspace.css` §8–10, `DesktopAmbientArt.tsx`, `desktop-glass-tokens.test.ts` (9) |
| Клавиатура | `Ctrl+K`, `Ctrl+1…7`, `Ctrl+T/W/Shift+T/Tab/Shift+Tab/9/\\/Shift+W`, `F6`, `Alt+←/→`, `Ctrl+B`, `Ctrl+Shift+N` (палитра в quick-режиме), `Ctrl+Shift+F`, `Ctrl+F`, `Ctrl+,`, `F1` | `desktop-shortcuts.ts`, `DesktopShortcutsDialog.tsx` |
| Windows-интеграции | автообновление (SHA-256, Authenticode, blockmap/Range, история, откат, очистка `updates/`), задачи Планировщика для фоновых напоминаний, deep links `healthengine://` (allowlist), трей, автозапуск, single-instance, сохранение bounds `window-state.json`, Jump List (4 задачи), прогресс на панели задач, `titleBarOverlay` по теме, бэкап/сброс, PIN+WebAuthn-замок, tinyasr-диктовка, диагностика `diagnose:windows` | `desktop/main.cjs`, `windows-shell.cjs`, `deep-links.cjs`, `desktop-settings.cjs` |
| Проверки | 786 desktop-тестов (51 файл), `cargo test` 69, `verify:windows-ci` OK, `verify:apk-design` OK, e2e `windows-desktop-smoke.mjs` (1704 строки) PASS, 14 скриншотов QA 1440/1024/900 dark/light/amoled | прогоны 31.12.2026, отчёт волны 2.1 |

---

## 3. Аудит: что мешает назвать версию «кардинально лучше»

Находки по коду на 31.12.2026, по убыванию важности.

### P1 — разрыв между оболочкой и экранами, неиспользованный фундамент

- **F01. Внутренние экраны — легаси.** `App.tsx:1522-1646`: desktop-лендинги
  есть только у корней 6 хабов; всё остальное — прежние экраны (`NotesScreen`
  → `ProfileNotesTab.tsx` 9542 строки, `CalendarScreen` → `ProfilePlannerTab.tsx`
  7935, `CoachScreen` → `ProfileCoachTab.tsx` 4841, `NutritionScreen.tsx` 8759,
  `LabsScreen.tsx` 7223, `SupportScreen.tsx` 6715, `RiskScreen.tsx` 4679,
  `TrainingScreen.tsx` 2783, `ProfileDiariesTab.tsx` 3792, `ProfileSettingsTab.tsx`
  1716, `ArticlesScreen.tsx` 1284, `MarketplaceScreen.tsx` 320). Пользователь
  видит современный «Пульт»/хабы и мобильную вёрстку внутри — это главный
  визуальный разрыв.
- **F02. Кит-компоненты не внедрены, мёртвый CSS.** `DesktopPageHeader`,
  `DesktopSegmentedTabs`, `DesktopUnderlineTabs`, `DesktopKpiCard`,
  `DesktopDrawer`, `DesktopSkeleton`, `DesktopEmptyState` существуют и покрыты
  `desktop-ui-kit.test.tsx`, но не импортируются ни одним экраном/хабом (grep
  по `src/ui/desktop` — только сами определения и тесты). Хабы и «Пульт»
  свёрстаны вручную теми же классами. Мёртвые CSS-классы (`d-kpi2*`,
  `d-seg-tab`, `d-utabs`, `d-skeleton*`, `d-empty2*`, `d-drawer-*`, `d-nav-btn`)
  занимают место, а часть из них (`d-page-header`, `d-kpi2`, `d-seg`, `d-utabs`,
  `d-empty2`) до сих пор требуется guard-ом (`desktop_ci.rs:280-283`).
- **F03. Модель workspace и часть экспортов не подключены.** `useDesktopPaneActive`
  (`DesktopWorkspaceRoot.tsx:33`) не вызывается нигде → тяжёлые экраны в сплите
  продолжают работать в фоне. `setTabDirty`/`setTabTitle`/`preview`
  (`desktop-workspace.ts:560,569`) вызываются только в store/тестах → нет
  живых dirty-точек, preview-вкладок и заголовков вкладки от редактора.
  Также без вызовов: `createNavHistory` (`desktop-nav-history.ts:37` — App
  использует историю workspace), `desktopOpenDataFolder` (`desktop-bridge.ts:364`),
  `onFocusPane` у `DesktopChrome` (`DesktopChrome.tsx:58` — App не передаёт);
  `DesktopHubProps` продублирован в 6 файлах хабов.
- **F04. Навигация неоднородна и неполна.** `health` (HealthHub) и `start`
  («Старт») отсутствуют в сайдбаре и в командах палитры (`DesktopChrome.tsx:319-483`,
  `desktop-command-palette.ts` — nav: home/training/nutrition/labs/risks/pharma/
  support); «Старт» доступен только `Ctrl+T`/«+»; `Ctrl+8` свободен (нет
  перехода на `health`); `Ctrl+L` (поиск по данным) не назначен; избранное
  добавляется только из контекстного меню вкладки; крошки в title bar не
  кликабельны; нет пресетов раскладки, drag-to-split и превью вкладок;
  в палитре нет Home/End/PageUp/PageDown, live-region «Найдено N» и режима
  «только действия»; `Ctrl+Shift+N` показывает все 18 `action:`-команд вместо
  быстрых фактов (вес/вода/еда/давление/сон/заметка); `he_desktop_recent_commands_v1`
  не внесён в `DEVICE_LEVEL_KEYS` (`data-space.ts:66-122`).
- **F05. Палитра и поиск неглубокие.** Только 6 видов данных, лимит 20, нет
  превью результата, режимов/префиксов, действий «открыть в новой вкладке/
  в сплит», нет команд экспорта/бэкапа/печати, переключения темы/плотности/
  стекла/анимаций, управления хранилищем.
- **F06. EN-локаль неполная.** `useLocale` есть в 13 файлах desktop (chrome,
  rail, switcher, split, drawer, palette, settings, start), но «Пульт», 6
  хабов (`DesktopHome.tsx`, `DesktopHub*.tsx`), `DesktopHubLanding`,
  `DesktopUpdateCard`, `DesktopWindowsCard`, `DesktopSecurityCard`,
  `DesktopAppLock` не используют `pick`/`useLocale` → при переключении EN
  контент остаётся русским. Плюс захардкоженные строки:
  `desktop-shell.ts:67` («Развернуть/Свернуть боковую панель»),
  `DesktopWorkspaceRoot.tsx:162` (`aria-label="Основная панель"`).

### P2 — недостающие фичи и интеграции

- **F07. Настройки неглубокие** (`DesktopSettingsSheet.tsx:48-53`): нет
  масштаба UI, языка, трея/автозапуска/хоткея, уведомлений, переназначения
  клавиш, хранилища и видео, диагностики, бета-канала, повтора онбординга,
  «Что нового». `desktop-settings.cjs:18` хранит только `closeToTray`,
  `startAtLogin`.
- **F08. Нет онбординга** (W2-06/W4-15), **кастомизации «Пульта»** (W2-03),
  **кастомизации клавиш** (W2-09), **бета-канала** (W2-07 — `updater.cjs:556`
  всегда отбрасывает prerelease/draft), **экспорта из палитры** (W2-08),
  **фокуса заметки по deep link** (`reminder&id=`, ROADMAP §3.3).
  `Ctrl+Shift+N` открывает палитру в quick-режиме (`DesktopChrome.tsx` ~864) —
  отдельного Spotlight с грамматикой нет; команды «вода» в каталоге нет.
- **F09а. Тема/меню/системные мелочи (W2-05).** Переключатель темы в title bar
  циклит только light/dark (`DesktopChrome.tsx:115-123`), нет `'system'`;
  нет `win.setBackgroundColor`/`backgroundMaterial:'mica'`; нативное меню —
  только File/Edit/View/Help (`desktop/main.cjs:2604-2700`) без команд
  вкладок/сплита.
- **F09. Windows-интеграции неполные.** Jump List (4 задачи) и прогресс
  обновления есть (`windows-shell.cjs:27-48,107-141`), но нет
  `setThumbarButtons`/`setOverlayIcon` (W2-04), нативного `UserConsentVerifier`
  (W3-01; сейчас WebAuthn-путь), мультиокна (W3-04), локальной диагностики
  JSONL (W3-05), API расширения команд (W3-06).
- **F10. Хранилище и бэкап.** Видео подхода (blob'ы IndexedDB) не входит в
  бэкап — только ссылки `idb:set-video/<id>`; нет менеджера хранилища/видео,
  нет оценки размеров, нет управления лимитами из UI.
- **F11. Визуал статичен между разделами.** `DesktopAmbientArt` один и тот же
  для всех маршрутов (нет доменного тинта/акцентов), типографика без
  display/mono-регистров, нет «Today Dial» и спарклайнов на «Пульте», нет
  FLIP-перехода вкладок и count-up чисел; light-тема проверена только на
  «Пульте»/хабах; нет масштабирования 125–150–200%.
- **F11а. Состояния загрузки/ошибки не проработаны.** `DesktopHome` читает
  данные синхронно (`safeLoad`), ошибки молча дают `emptySnapshot`
  (`DesktopHome.tsx:120-126,197`), fallback `DashboardScreen` — пустой
  `<div data-desktop="home-loading" />` (`DashboardScreen.tsx:782`); хабы
  читают данные синхронно, без скелетонов, только текстовые «нет данных».
- **F12. Производительность не измерена** (W4-13 «архитектурно»): нет метрик
  FPS/RAM/чанков/TTI; списки (палитра, заметки, журнал, статьи) без
  виртуализации; тяжёлые экраны не паузятся.

### P3 — QA, документация, процесс

- **F13. QA-матрица неполная:** сняты 1440×900, 1024×768, 900×700 (dark/light/
  amoled); нет 768×1024, 640×760, 420×720, zoom 125/150/200%, keyboard-only
  прохода, реальных ОС-настроек reduced transparency/motion/high contrast,
  упакованного smoke после 2.1.
- **F14. Документация рассинхронизирована:** `WINDOWS-APP-ROADMAP.md` §3
  (строки 230–304) до сих пор перечисляет как «план» уже сделанные 2.1–2.5,
  3.1–3.5, 4.1–4.4 (см. §0.1); §0.2 всё ещё пишет «Phase 2–3 Запланировано»
  (поиск по данным и workspace-вкладки сделаны); счётчики в §0.1 устарели
  (CSS 44,7 КБ vs фактические 57,8+127,8 КБ; «59 ok» e2e vs 84 проверки).
  В `WINDOWS-APP-MASTER-PLAN.md` §7.1 — плановые имена `desktop-theme.ts`,
  `DesktopSettings.tsx`, `DesktopHubFrame.tsx`; §11.10 перечисляет
  несуществующие файлы (`TabRail.tsx`, `DesktopSheet.tsx`, `DesktopKpi.tsx`,
  `desktop-search-providers.ts`, `screens/DesktopTrainingHub.tsx` и др.);
  §11.13/§11.11 — W4-15 «сделано» при отсутствии онбординга; §11.10/§11.9 —
  устаревшие размеры CSS. В `docs/WINDOWS-APP.md` — ссылки «§2.3» на старую
  структуру, `styles-desktop.css:16-17` хранит старые `--d-nav-w: 244px`/
  `--d-nav-rail-w: 68px` (перекрываются workspace-CSS).
- **F15. Ручные проверки ОС не выполнены:** клик по кнопке тоста Windows,
  реальный микрофон в Electron; CI-долг (`test:core` локально), размер
  установщика (~525–560 МБ, медиапак не выделен).
- **F16. Внешние блокеры** — см. §11 (не код).

---

## 4. Инвентарь остатков (полный)

| ID | Остаток | Где зафиксировано / доказательство | Закрывается |
|---|---|---|---|
| L01 | Внутренние экраны — легаси (W4-09, волны A/B/C) | F01; `App.tsx:1522-1646`; размеры файлов §3 | W5-31…W5-34, W5-40…W5-46 |
| L02 | Кит-компоненты не внедрены (W4-06) | F02; grep: 0 импортов в экранах | W5-12 |
| L03 | `useDesktopPaneActive` не вызывается (W4-13) | F03; `DesktopWorkspaceRoot.tsx:33` | W5-61 |
| L04 | `setTabDirty`/`setTabTitle`/`preview` не вызываются (W4-02/03) | F03; `desktop-workspace.ts:560,569` | W5-23, W5-40 |
| L05 | Избранное только из контекстного меню вкладки | F04; `DesktopChrome`/`DesktopTabRail` | W5-25 |
| L06 | Онбординг-тур отсутствует (W2-06/W4-15) | мастер-план §6 W2-06, §11.11 W4-15 | W5-28 |
| L07 | Кастомизация клавиш отсутствует (W2-09) | мастер-план §6 W2-09 | W5-26 |
| L08 | Бета-канал обновлений отсутствует (W2-07) | мастер-план §6 W2-07 | W5-54 |
| L09 | Экспорт/бэкап/печать из палитры отсутствуют (W2-08) | мастер-план §6 W2-08 | W5-56 |
| L10 | Deep links не покрывают все хабы; фокус заметки по `id` не реализован | `desktop/deep-links.cjs:23-43`; ROADMAP §3.3 | W5-27, W5-40 |
| L11 | Thumbar/overlay icon отсутствуют (W2-04) | `windows-shell.cjs:143-150`; нет вызовов в `main.cjs` | W5-50 |
| L12 | Кастомизация «Пульта» отсутствует (W2-03) | `DesktopHome.tsx` (525 строк), фиксированная сетка | W5-30 |
| L13 | Нативный Windows Hello (W3-01) | WebAuthn-путь; нет `UserConsentVerifier` | W5-51 |
| L14 | Мультиокно (W3-04) | `main.cjs` — одно окно, single-instance `:2931` | W5-52 |
| L15 | Локальная диагностика сбоев JSONL (W3-05) | нет лога `render-process-gone`/`unresponsive` | W5-53 |
| L16 | API расширения команд (W3-06) | отсутствует | W5-58 (решение) |
| L17 | Шифрование локального хранилища (3.6/W3-07) — отложено | ROADMAP §0.1 п.3.6 | W5-58 (решение) |
| L18 | Внешняя телеметрия (4.5/W3-08) — отложено | ROADMAP §0.1 п.4.5 | W5-58 (решение) |
| L19 | Видео подхода: blob'ы не в бэкапе; нет менеджера хранилища | ROADMAP §2.3 | W5-55 |
| L20 | Ручные проверки: клик по тосту, микрофон | ROADMAP §2.3 | W5-02 |
| L21 | QA-матрица: 768/640/420, zoom, keyboard-only, ОС-режимы, упакованный smoke | F13; WINDOWS-APP.md §2.3/2.4 | W5-01, W5-60, W5-62 |
| L22 | Профилирование FPS/RAM/чанков | F12; ROADMAP §0.4 W4-13 | W5-03, W5-61 |
| L23 | EN-локаль: «Пульт», 6 хабов, кит — RU-only | F06; grep `useLocale` — 13 файлов без них | W5-15 |
| L24 | `health`/`start` нет в сайдбаре и палитре | F04; `DesktopChrome.tsx:319-483` | W5-25 |
| L25 | Настройки: 6 разделов, нет UI-масштаба/языка/системы/клавиш/хранилища/диагностики | F07; `DesktopSettingsSheet.tsx:48-53` | W5-15, W5-47 |
| L26 | Quick Capture = quick-режим палитры | F08; `DesktopChrome.tsx` ~864 | W5-22 |
| L27 | ROADMAP §3 устарел; счётчики расходятся | F14; ROADMAP строки 230–304 | W5-00 |
| L28 | CI-долг: локальный `test:core`/build; PR-гейты | F15; ROADMAP §3.4.2 | W5-04 |
| L29 | Размер установщика (~525–560 МБ), медиапак не выделен | ROADMAP §0.1 п.2.2 | W5-57 |
| L30 | AMOLED без ambient — по плану; «тонкий арт» в AMOLED не делаем | WINDOWS-APP.md §2.4 | решение зафиксировано (W5-14) |
| L31 | Хабы/Пульт свёрстаны вручную вместо кита | F02 | W5-12 |
| L32 | Нет «Что нового» после обновления | история обновлений только в карточке | W5-28, W5-54 |
| L33 | Нет масштаба UI/шрифта | F07 | W5-15 |
| L34 | Мёртвый код/экспорты: неиспользуемые `createNavHistory`, `scheduleDesktopRecurringReminder`, `desktopOpenDataFolder`, `isDesktopShell`, `onFocusPane` (не передаётся из App), дубли `DesktopHubProps` в 6 файлах; мёртвые CSS-классы (`d-kpi2*`, `d-seg-tab`, `d-utabs`, `d-skeleton*`, `d-empty2*`, `d-drawer-*`, `d-nav-btn`), причём часть из них требуется guard-needles | F02; `desktop-nav-history.ts:37`, `desktop-reminder-driver.ts:133`, `desktop-bridge.ts:364`, `DesktopChrome.tsx:58`, `styles-desktop-workspace.css:186,922-1636`, `desktop_ci.rs:280-283` | W5-12, W5-16, W5-17, W5-58 |
| L35 | У «Пульта»/хабов нет состояний загрузки/ошибки: `DesktopHome` читает синхронно (`safeLoad`), ошибки молча → `emptySnapshot`; fallback `DashboardScreen` — пустой `<div data-desktop="home-loading">`; хабы читают синхронно без скелетонов | `DesktopHome.tsx:120-126,197`; `DashboardScreen.tsx:782`; `DesktopHub*.tsx` | W5-12, W5-30 |
| L36 | Палитра/клавиши: `Ctrl+8` не назначен (свободен под `health`), `Ctrl+L` (поиск по данным) отсутствует, нет Home/End/PageUp/PageDown и live-region «Найдено N», нет режима «только действия»; `Ctrl+Shift+N` показывает все 18 `action:`-команд (включая отчёты/дневники), нет команды «вода»; `he_desktop_recent_commands_v1` не внесён в `DEVICE_LEVEL_KEYS` | `desktop-shortcuts.ts:144-159`, `DesktopCommandPalette.tsx:333-352`, `DesktopChrome.tsx:491,864`, `desktop-command-palette.ts:88-614`, `data-space.ts:66-122` | W5-20, W5-22, W5-26 |
| L37 | Рассинхрон документации шире ROADMAP §3: MASTER-PLAN §7.1 (плановые имена `desktop-theme.ts`/`DesktopSettings.tsx`/`DesktopHubFrame.tsx`), §11.10 (несуществующие файлы), размеры CSS; ROADMAP §0.2 (Phase 2–3 «Запланировано»), §0 счётчики (44,7 КБ CSS, 59 ok e2e), §5; WINDOWS-APP.md ссылки «§2.3» и старые токены 244/68 в `styles-desktop.css` | F14; `MASTER-PLAN:387-404,912-922,959`, `ROADMAP:20-29,69,230-304`, `styles-desktop.css:16-17` | W5-00 |
| L38 | Тема без `'system'` (переключатель в title bar циклит только light/dark), нет `win.setBackgroundColor`/`backgroundMaterial:'mica'` (W2-05), нативное меню — только File/Edit/View/Help без команд вкладок/сплита | `DesktopChrome.tsx:115-123`; `desktop/main.cjs:2604-2700` | W5-15, W5-25 |

---

## 5. Направление 3.0 «Bioforge Atlas» — визуал

### 5.1. Идея и сигнатуры

«Bioforge» — кузница тела (ассоциации: сила, дисциплина, точность). «Atlas» —
атлас тела и данных: анатомические карты, лабораторные координаты, живые
показатели. Экран — не набор карточек, а **рабочая станция исследователя
собственного тела**:

1. **Живой атлас на фоне** — анатомический SVG-арт меняет акцент и видимые
   группы по разделу (тренировки — лаймовые волокна/векторы, питание —
   изумрудное кольцо, анализы — циановые ЭКГ/сетка, риски — янтарный
   контур-пульс, фарма — фиолетовая молекулярная решётка, БАДы — бирюзовые
   капсулы-кольца, личное — синие дуги, «Пульт» — сбалансированный лайм+циан).
   Переход — плавная смена CSS-переменных (400 мс), без `infinite`.
2. **Типографика трёх регистров**: Display (`Segoe UI Variable Display` /
   `Bahnschrift SemiCondensed`) для заголовков и чисел-героев; Body
   (`Segoe UI Variable Text`) для интерфейса; Mono (`Cascadia Mono`/`Consolas`)
   для метрик, лабораторных значений, кодов и подсказок клавиш. Все — системные
   шрифты Windows, без сети и новых зависимостей.
3. **«Today Dial»** на «Пульте» — радиальное кольцо дня (ккал/БЖУ/вода/
   тренировка/приверженность) на реальных данных `desktop-home-data.ts`, с
   центральным значением и сегментами; hover/фокус раскрывает детали; цифры
   считаются честно (0 — это 0).
4. **Data-ink и плотность**: карточки четырёх уровней (hero/summary/standard/
   ghost), таблицы с моно-числами (`tabular-nums`), «инспектор» справа вместо
   модалок на десктопе, пустые/загрузочные/ошибочные состояния как часть языка.
5. **Сдержанное движение**: только обратная связь и входы (≤ 300 мс, кроме
   фоновой прорисовки), без декоративных пульсаций; всё отключается
   reduced-motion.

### 5.2. Доменные акценты

Токены (только на `html.app-desktop`, переопределяются по `data-desktop-tab`
на `.d-workspace`/`main`, которые уже выставляются `App.tsx`/`DesktopWorkspaceRoot`):

| Раздел | `--g-domain` (смысловой акцент) | Атлас-мотив | Заметки |
|---|---|---|---|
| home | лайм + циан (баланс) | волокна + кольцо + ЭКГ | как в 2.1, с Today Dial |
| training | лайм `var(--accent)` | волокна + векторы силы | усилить волокна |
| nutrition | изумруд/акцент | кольцо-метаболизм + дуги | |
| labs | циан `#6cb6ff` (через `color-mix`) | ЭКГ + сетка + кольцо | |
| risks | янтарь `var(--d-warning)` | контур-пульс + дуги | без красных «тревог» на пустых данных |
| pharma | фиолетовый `var(--d-info)`-микс | молекулярная решётка (точки+связи) | |
| support | бирюза (cyan+accent микс) | капсулы-кольца | |
| personal/profile/notes/calendar/journal/coach | синий `var(--d-info)` | топографические контуры | |
| articles/marketplace | нейтральный лайм 50% | линейка + крестики | reader не отвлекает |
| health | циан+лайм | кольцо + ЭКГ | |

Реализация: `data-desktop-tab` уже есть на `<main>` (`App.tsx:1654`) и на
`.d-pane-screen` (`DesktopWorkspaceRoot.tsx:111`). Достаточно селекторов
`html.app-desktop [data-desktop-tab='labs']` для переопределения `--g-aurora-*`,
`--g-art-*`, `--g-domain`, `--g-art-opacity` домена; переход — `transition:
--g-aurora-1 …` не работает для custom properties без `@property`, поэтому
плавность даёт `transition` на `background`/`stroke`/`color` слоёв
(`background 400ms`, `stroke 400ms`) либо `@property` для ключевых цветов
(Chromium/Electron поддерживает). Выбрать `@property` (по 2–3 цвета на домен),
guard допускает `@property` (начинается с `@`).

### 5.3. Токены v3 (добавление к §8–10)

- Типографика: `--font-display`, `--font-body`, `--font-mono`;
  `--type-display-1/2` (34/32 px), `--type-h1` (26), `--type-h2` (14,
  uppercase, tracking .09em), `--type-metric` (28–34, mono), `--type-body`
  (13–14), `--type-caption` (11), `--type-label` (10, uppercase).
- Поверхности/глубина: `--g-stage-1/2/3` (уровни вложенности), `--g-edge-hi`,
  `--g-edge-lo`, `--g-grain-opacity` (0.035 dark / 0.02 light), `--g-aura-hero`
  (радиальное свечение за hero), `--g-selection` (accent 28%).
- Домены: `--g-domain`, `--g-domain-soft`, `--g-domain-ink`; тема light/amoled
  переопределяет.
- Движение: `--dur-1…6` (уже есть), `--ease-out/spring/in-out`; новые
  `--dur-enter` (280ms), `--dur-domain` (400ms), `--dur-count` (600ms).
- Состояния: `--g-focus-ring` (двойное кольцо; уже `--g-focus`), `--g-danger-*`
  (для деструктивных действий), `--g-ok-*`.
- Все существующие `--g-shadow-*`, `--g-aurora-*`, `--g-art-*` сохраняются;
  AMOLED: `--g-aurora-*: transparent`, `--g-art-opacity: 0`, `.d-ambient {
  display: none }` (как в 2.1), `--g-grain-opacity: 0.02` (зерно допустимо
  или 0 — решение по скриншоту), `--g-domain` остаётся для акцентов UI.

### 5.4. Типографика и сетка

- Шкала отступов 4/8/12/16/24/32; радиусы `--r-*` (уже есть); карточки
  hero — 20–24 px, standard — 14–16, pill — full.
- Заголовок экрана (`.d-page-title`) — Display 26–30; eyebrow — label 10
  uppercase с чертой-акцентом; подзаголовок — body 13, max-width 76ch; метрики
  — mono, `font-variant-numeric: tabular-nums`.
- Reader (статьи) — ширина 72ch, размер 15–16 px, интерлиньяж 1.65; масштаб
  шрифта читалки (A−/A+) — настройка экрана.
- Плотность `compact` остаётся; добавляется масштаб UI 100/110/125/150%
  (W5-15) через `webFrame.setZoomFactor` (масштабирует всё окно, CSS-пиксели
  остаются логическими). Высоту `titleBarOverlay` (48 CSS px) проверить на
  125/150% и, если она не масштабируется вместе с окном, пересчитывать её в
  main при смене зума.

### 5.5. Компоненты (кит v3) и паттерны

| Компонент | Назначение / состояния | Статус |
|---|---|---|
| `DesktopPageHeader` | eyebrow, title, sub, meta-чипы, actions (primary/secondary), breadcrumbs | доработать, внедрить везде (W5-12) |
| `DesktopToolbar` | строка фильтров/поиска/сортировки/действий экрана; sticky; клавиатура | новый |
| `DesktopSegmentedTabs` / `DesktopUnderlineTabs` | 2–5 pill-сегментов / 6+ подчёркнутых; badge; roving tabindex | внедрить (W5-12) |
| `DesktopKpiCard` | label, value (count-up), unit, delta, sparkline, tone, meter | доработать, внедрить |
| `DesktopCard` | tier hero/summary/standard/ghost; interactive/non-interactive | новый (обёртка классов) |
| `DesktopDataTable` | колонки/сортировка/фильтр/выбор строки/row-actions/empty/loading/skeleton; клавиатура (стрелки/Enter/Home/End); виртуализация опционально | новый |
| `DesktopInspector` | правый инспектор 360–520 px (resizable), секции, действия, закрытие Esc/клик-вне; на базе `DesktopDrawer` | новый (на базе `DesktopDrawer`) |
| `DesktopDrawer` | мобильный/узкий drawer | рефакторинг в Inspector |
| `DesktopEmptyState` / `DesktopSkeleton` / `DesktopErrorState` | пусто/загрузка/ошибка (retry) | доработать/внедрить |
| `DesktopBanner` | инфо/предупреждение/ошибка с действием | новый |
| `DesktopToast` (через `toastStore`) | success/warning/error/info + undo | расширить (undo) |
| `DesktopCommandCenter` | палитра v3 (см. §6.2) | новый |
| `DesktopQuickCapture` | Spotlight (см. §6.3) | новый |
| `DesktopTabPreview` | hover-карточка вкладки | новый |
| `DesktopWorkspaceSwitcher` | пресеты раскладки | новый |
| `DesktopOnboarding` | тур | новый |
| `DesktopStatusCluster` | sync/update/lock/offline в title bar/сайдбаре | новый |

Правила: не добавлять новые UI-библиотеки; все компоненты — React + CSS
классы `d-*`; каждый компонент получает тесты (ARIA/клавиатура/состояния) и
story-скриншот в QA-харнессе; при внедрении в экраны — удалять дублирующую
разметку и мёртвый CSS.

### 5.6. Движение 2.3 (каталог)

| # | Движение | Реализация | Условия |
|---|---|---|---|
| 1 | Вход экрана | opacity-переход `@starting-style` (как 2.1) | reduced → мгновенно |
| 2 | Смена крошек/title | crossfade текста (opacity+translateY 4px) при смене маршрута | |
| 3 | Доменный тинт фона | transition цветов/`@property` 400 мс | |
| 4 | Прорисовка арта | `stroke-dashoffset` 1.2–2.1 с один раз (как 2.1) | |
| 5 | Stagger карточек | `--enter-delay` (как 2.1) | |
| 6 | Count-up чисел | rAF 600 мс, easing-out, `tabular-nums`; только при первом появлении | reduced → сразу |
| 7 | Спарклайн/кольцо | `stroke-dashoffset` 500 мс при появлении | |
| 8 | FLIP вкладок | перестановка/открытие/закрытие вкладок в ленте (transform/width 160–200 мс) | без layout-анимации внутри скролла |
| 9 | Палитра/Quick Capture | вход панели 180–190 мс + превью crossfade 120 мс | |
| 10 | Превью вкладки | fade+slide 120 мс | |
| 11 | Инспектор | slide 220 мс + затемнение 160 мс | |
| 12 | Тосты/undo | вход/выход 180 мс | |
| 13 | Онбординг | подсветка/шаг 220 мс | |

Все — finite, только transform/opacity/filter/цвета (без анимации layout вне
FLIP вкладок), `prefers-reduced-motion`/`data-motion='reduced'` отключает
длительности и задержки. `infinite` запрещён guard-ом.

### 5.7. Темы, доступность, масштаб

- **Dark** — база; **Light** — полный аудит всех экранов после волн 3–4
  (контраст ≥ 4.5:1 для текста, ≥ 3:1 для крупного/границ контролов; мягкие
  тени `--g-shadow-*`); **AMOLED** — `#000`, без ambient/SVG-арта (решение
  зафиксировано; при желании «тонкий арт» — отдельная опция позже).
- **High contrast**: `prefers-contrast: more` + `forced-colors: active`
  (правила уже есть в §8 — расширить на новые компоненты).
- **Zoom/масштаб**: 100/110/125/150% (W5-15), проверка на 1440×900 и 1024×768.
- **Keyboard/ARIA**: каждый новый компонент — фокус-ловушки, возврат фокуса,
  `aria-*` (роли таблиц/деревьев, `aria-activedescendant` в палитре),
  live-region для тостов; итоговое значение с count-up доступно скринридеру
  сразу (анимация — только визуальная).
- **Skip-links**: ссылка «К содержимому» в начале `.d-titlebar` (видима по
  фокусу) — W5-14.

---

## 6. Навигация 3.0 «Command-first Workspace»

### 6.1. Модель и правила

Пять слоёв, один реестр команд:

1. **Сайдбар** — каталог разделов (Обзор, Тренировки, Здоровье, Личное,
   Футер), избранное, недавние, «Старт», статус, профиль.
2. **Лента вкладок** — рабочие вкладки, pinned/preview/dirty, split, switcher.
3. **Command Center (`Ctrl+K`)** — единый вход: команды, разделы, вкладки,
   данные, справка; превью и действия.
4. **Quick Capture (`Ctrl+Shift+N`)** — быстрый ввод фактов (вес, давление,
   сон, вода, еда, заметка, тренировка, напоминание) в оверлее-Spotlight.
5. **Deep links / Jump List / трей** — внешние входы, ведущие в те же слои.

Правило: **любое действие доступно минимум двумя способами** (клавиатура +
палитра/кнопка), и всё, что делает кнопка, есть в `desktop-command-registry`
(единый реестр: `id`, `titleRu/En`, `subtitleRu/En`, `icon`, `group`, `keys?`,
`run(ctx)`, `enabled?(ctx)`). Палитра, F1, онбординг, меню — генерируются из
реестра; расхождение невозможно by design.

### 6.2. Command Center v3

- **Режимы/префиксы**: `>` — только действия; `@` — разделы/экраны; `#` —
  вкладки (переключить, закрыть, закрепить, открыть в сплите); `/` — только
  данные; `?` — справка по клавишам и возможностям; без префикса — всё, с
  приоритетом: вкладки → разделы → действия → данные → недавние.
- **Превью-панель справа** (в широком окне ≥ 1100px): для команды — описание
  и клавиши, для данных — карточка (например, упражнение: мышцы/оборудование;
  продукт: КБЖУ на 100 г; анализ: значение/дата; заметка: отрывок; статья:
  заголовок/раздел), для вкладки — маршрут/статус.
- **Действия с результатом**: `Enter` — открыть/выполнить; `Ctrl+Enter` — в
  новой вкладке; `Alt+Enter` — в сплит (вторая панель); `Ctrl+Shift+Enter` —
  в избранное (для маршрутов); `Ctrl+C`? нет.
- **Группы результатов**: «Вкладки», «Разделы», «Действия», «Данные:
  упражнения/продукты/анализы/заметки/задачи/статьи/…», «Недавние».
- **Новые команды**: переключение темы/плотности/стекла/анимаций, масштаб
  UI, фокус-режим, сплит, сохранить/открыть рабочее пространство, экспорт
  тренировок CSV, бэкап JSON, отчёт недели PDF/печать, менеджер хранилища,
  диагностика, бета-канал, онбординг, «Что нового», блокировка.
- **Data providers v2**: к существующим 6 видам (`exercise`, `food`, `lab`,
  `note`, `task`, `article`) добавить: `workout` (сессии дневника),
  `supplement`/`course` (активный курс/стек — только чтение существующих
  данных), `calendar` (события/задачи плана), `biomech` (упражнения каталога
  биомеханики), `device`? нет. Лимиты: ≤5/вид, ≤25 всего; дебаунс 180 мс;
  ленивые импорты; RU/EN/ё; без дублей; ранжирование — существующее + бонус
  за недавние.
- **A11y**: `combobox`/`listbox`/`option`, `aria-activedescendant`, превью —
  `aria-live="polite"` (только краткий заголовок), возврат фокуса.

### 6.3. Quick Capture (Spotlight)

- **Вызов**: `Ctrl+Shift+N` (в глобальной карте), кнопка «+» в title bar,
  трей-меню, Jump List («Быстрый ввод»), опциональный глобальный хоткей
  (`Ctrl+Shift+Space`, по умолчанию выкл, настройка), deep link
  `healthengine://quick?text=...`.
- **Оверлей**: компактная панель по центру сверху (как Spotlight), поле ввода,
  чипы-подсказки распознанного типа, превью записи, «Enter — сохранить»,
  «Esc — отмена», «Tab — сменить тип», история последних вводов (локально).
- **Грамматика** (`desktop-quick-capture.ts`, чистый парсер + тесты):
  - `вес 82.5` / `82.5 кг` → дневник веса;
  - `давление 120/80 пульс 64` → дневник давления;
  - `сон 7.5` → дневник сна;
  - `вода 300` → вода за сегодня;
  - `еда 450 ккал 40 б 20 ж 55 у` / `+ приём` → дневник питания (углеводы —
    «у»/«угл»);
  - `заметка ...` / свободный текст → новая заметка (первая строка — заголовок);
  - `тренировка ...` → быстрый лог/переход в логгер (без выдуманных подходов);
  - `напомнить <когда> <что>` → напоминание (существующий парсер дат, если
    есть; иначе — только дата/время в явном формате).
- **Честность**: никаких медицинских выводов; неизвестный ввод не
  «угадывается» — показывается подсказка формата; ошибки — тост; после
  сохранения — тост с «Отменить» (undo через существующие store-действия);
  всё пишется в те же хранилища, что и экраны (единый источник истины).
- **Не в фокусе**: не перехватывает ввод в полях (глобальный хоткей в main —
  только когда окно активно/свёрнуто в трей — решение W5-22).

### 6.4. Вкладки и сплит 2.1

- **Превью вкладки** (hover/фокус): `DesktopTabPreview` — заголовок, маршрут
  (`routeSubLabel`), бейджи (dirty/preview/second-pane), подсказки «закрепить/
  закрыть/в избранное».
- **Drag-to-split**: перетаскивание вкладки на левый/правый край панели
  (drop-зоны ~20% ширины) открывает её во второй панели; на центр — перенос
  в текущую панель; клавиатурная альтернатива — пункт меню «Открыть в сплите».
- **Overflow**: стрелки прокрутки ленты + кнопка «Все вкладки и действия»
  (меню уже есть — добавить прокрутку/стрелки и `wheel`-горизонтальный скролл).
- **Dirty/preview/title**: `DesktopWorkspaceRenderContext` расширяется
  `setDirty(bool)`, `setTitle(string)`, `preview(bool)`; `NotesScreen`-адаптер
  вызывает их при редактировании/сохранении; закрытие dirty-вкладки —
  существующий диалог подтверждения; preview-вкладка заменяется при переходе
  из палитры/сайдбара (как в VS Code), закрепляется при редактировании.
- **Восстановление сессии после сбоя**: если `he_desktop_workspace_v1` есть, а
  приложение было закрыто аварийно (флаг `cleanExit` в workspace/настройках) —
  предложить восстановить/начать с «Главной» (диалог, не блокирующий).
- **Вертикальные вкладки** (opt-in, `he_desktop_vertical_tabs_v1`): лента
  вкладок переезжает в сайдбар списком (как Arc/Vivaldi), горизонтальная
  лента скрывается; по умолчанию выкл. Реализация — во второй половине
  волны 2 (W5-23, P2).

### 6.5. Рабочие пространства (пресеты раскладки)

- «Сохранить раскладку…» — имя, набор вкладок (pinned/preview игнорируются:
  сохраняются маршруты и активная), сплит и доли; `he_desktop_workspaces_v1`
  (≤ 20 пресетов, валидация при чтении, миграция).
- Секция «Рабочие пространства» в сайдбаре и команды в палитре: открыть в
  текущем окне (заменить текущие вкладки или добавить вкладками — по
  умолчанию заменить после подтверждения, если открыто > 1 вкладки), удалить,
  переименовать. Никаких «дефолтных» выдуманных пресетов.

### 6.6. Сайдбар, title bar, крошки, статус

- Сайдбар: сворачиваемые группы (`he_desktop_sidebar_groups_v1`), «Старт» в
  «Обзоре» (открыть/фокус), HealthHub в «Здоровье» (или оставить 4 пункта +
  «Здоровье» как отдельный вход — решение: пункт «Здоровье» первым в группе,
  ведущий на `health`), ширина 224/256/288 (`he_desktop_sidebar_width_v1`),
  счётчики бейджей без изменений.
- Избранное: ★ в контексте вкладки, в палитре (`Ctrl+Shift+Enter`), в
  заголовке страницы/крошках (иконка-звезда), в сайдбаре (контекстное меню
  «убрать»); хранится в workspace `favorites` (как сейчас).
- Title bar: кликабельные крошки (`Раздел` → корень раздела, `Подраздел` →
  подраздел), меню истории по правому клику/стрелке вниз, статус-кластер
  (облако/синк, обновление готово, замок, офлайн) — иконки с tooltip,
  кликабельные (открывают соответствующие настройки/статус), кнопка языка
  RU/EN остаётся (или переезжает в настройки; дублирование допустимо).
- Палитра и сайдбар: `health`/`start`/`workspace` команды (L24).

### 6.7. Клавиатура и F1

- Сохраняются все текущие сочетания (см. §2).
- Новые: `Ctrl+Shift+N` Quick Capture (заменяет quick-палитру); `Ctrl+8` —
  HealthHub (свободный слот после `Ctrl+1…7`); `Ctrl+L` — поиск по данным
  (из мастер-плана §4.5); `Alt+1…9` — переключение вкладок по позиции;
  `Ctrl+=`/`Ctrl+-`/`Ctrl+0` — масштаб UI; `F2` — переименовать рабочее
  пространство (в соответствующем контексте).
- **Переназначение** (`he_desktop_keybindings_v1`): только renderer-команды;
  запись комбинации, проверка конфликтов и зарезервированных (`Ctrl+W`,
  `Alt+F4` и нативные), сброс к дефолту; редактор — в настройках и в F1-диалоге.
- **F1** — диалог-шпаргалка по группам (Навигация, Вкладки, Вид, Инструменты)
  из реестра команд; печать/сохранение PDF не обязательны.

### 6.8. Deep links 3.0

Расширить `ALLOWED_TARGETS` (`desktop/deep-links.cjs:23-43`) и
`DESKTOP_DEEP_LINK_TARGETS` (`desktop-deep-link-target.ts:41-58`) новыми
целями: `risks`, `pharma`, `profile`, `journal`, `coach`, `articles`,
`marketplace`, `health`, `start`, `workspace` (`&id=`), `note` (`&id=` — фокус
заметки), `quick` (`&text=` — Quick Capture). Ограничения длины/символов —
как сейчас; неизвестные цели отклоняются; дедуп — существующий; обновить
`App.tsx`-обработчик, тесты `desktop-deep-links`/`app-desktop-deeplink`,
`windows-shell` Jump List (добавить «Быстрый ввод»), docs.

### 6.9. Онбординг и «Что нового»

- **Онбординг** (5–6 шагов, `he_desktop_onboarding_v1 = {version, doneAt}`):
  1) title bar и крошки; 2) лента вкладок (пин/закрытие/перетаскивание);
  3) сайдбар и избранное; 4) `Ctrl+K` (режимы); 5) сплит (`Ctrl+\\`);
  6) Quick Capture (`Ctrl+Shift+N`). Подсветка элемента (spotlight),
  «Далее/Пропустить», стрелки/Enter/Esc, фокус-ловушка; не блокирует
  клавиатуру вне шага; показывается один раз после первого запуска (или по
  кнопке «Повторить обучение» в настройках/`F1`).
- **«Что нового»**: после смены версии — одноразовая панель/диалог с кратким
  списком изменений (источник — локальный `update-history.json`/release notes
  из установщика или статический JSON в бандле для текущей версии),
  «Понятно»; хранить `he_desktop_whats_new_seen_v1 = version`.

---

## 7. Экраны 3.0

### 7.1. Шаблоны раскладки

| Шаблон | Каркас | Экраны |
|---|---|---|
| **Overview** | PageHeader (eyebrow/title/meta/actions) + hero/workbench + bento | Пульт, HealthHub, «Старт» |
| **Hub** | PageHeader + bento-карточки + summary | 6 хабов (уже есть, унифицировать китом) |
| **List-detail** | Toolbar (поиск/фильтры/сортировка) + DataTable слева/сверху + Inspector справа | Анализы (дневник), Журнал, Заметки (список), Магазин |
| **Three-pane** (внутри экрана) | Навигация/список + редактор/контент + контекст/превью; коллапс в 2/1 панель по ширине | Заметки, Календарь, AI-коуч, Статьи (библиотека+reader) |
| **Analytics** | PageHeader + KPI-ряд + графики/таблицы + инспектор | Тренировки-аналитика, Риски, Анализы-тренды, Фарма-PK |
| **Focus/Logger** | Минимальный chrome (focus mode) + крупные контролы + таймер | Логгер тренировки, Quick Capture |
| **Settings** | Навигация секций слева + контент справа (уже есть в листе настроек; расширить) | Настройки, Профиль |

Общее: заголовок экрана всегда через `DesktopPageHeader` (eyebrow + title +
sub + meta + actions), тулбар — `DesktopToolbar`, таблицы — `DesktopDataTable`,
детали — `DesktopInspector`, пусто/загрузка/ошибка — китовые. Внутренние
экраны монтируются desktop-оболочками (`Desktop*Workspace.tsx`) **рядом** с
легаси-экранами: web/APK продолжают рендерить прежние файлы, desktop — новые
оболочки, которые переиспользуют существующие store/движки/части UI и не
переписывают 5–9-тысячные файлы целиком (точечные правки — по правилам
AGENTS-MEMORY, без тотального Prettier-переформатирования).

### 7.2. «Пульт 3.0» (W5-30)

- **Hero**: слева приветствие/дата/статус-чипы (как сейчас), справа —
  **Today Dial** (кольцо из 4–5 сегментов: ккал/белок/вода/тренировка/
  приверженность, центр — главное число дня, под ним — подпись), кнопки
  действий рядом.
- **Редактируемая раскладка** (`he_desktop_home_layout_v1`): режим
  «Настроить» (кнопка/палитра) — перетаскивание и клавиатурное перемещение
  (Alt+стрелки/меню) карточек, скрытие/показ, сброс; валидация id при чтении;
  виджеты: `reminders`, `week`, `quick`, `last`, `control`, `todayDial`,
  `weeklyReview`, `insights`. По умолчанию — текущая bento-раскладка + dial.
- **Спарклайны**: 7-дневные серии из существующих данных (ккал, тренировки,
  вес — если есть) в KPI/карточке недели; нулевые дни — 0 (честно).
- **Сводка недели**: карточка «Итоги недели» → экран/диалог с фактами
  (тренировки, объём, ккал-среднее, adherence, сон/вес) + экспорт PNG/PDF
  (существующие пути) — без диагнозов.
- **Инсайты**: 2–4 коротких факта-наблюдения («белок 82% от цели — 3 дня
  подряд», «тренировок на неделе: 0») со ссылками; формулировки — только по
  данным, без медицинских рекомендаций; если данных нет — блок скрыт.
- **Quick deck**: 8 быстрых действий (как сейчас), с клавишами-подсказками.
- Приёмка: скриншоты 1440/1024/900 dark/light/amoled; e2e: dial/редактирование
  сохраняется после reload; тесты layout-валидации; overflow=false.

### 7.3. Хабы и внутренние экраны — данные (W5-31…W5-34)

| Экран | Текущее | Цель 3.0 | Shell + переиспользование |
|---|---|---|---|
| Тренировки | hub; `TrainingScreen.tsx` 2783 строки (дневник/планировщик/логгер/аналитика) | Hub полируется китом; дневник 2 колонки (список+день), планировщик с тулбаром, логгер в focus-режиме (rest-timer виджет), аналитика с KPI/графиками/таблицами | `DesktopTrainingWorkspace.tsx`: рендерит существующие части/табы через адаптер, оборачивая в chrome; тяжёлые подэкраны паузятся `useDesktopPaneActive`; `initialSubTab` сохраняется |
| Питание | hub; `NutritionScreen.tsx` 8759 строк | Дневник 2 колонки (приёмы + КБЖУ-кольца/вода), drawer «Добавить приём» (существующие формы/OCR/штрихкоды), рецепты в reader-панели | `DesktopNutritionWorkspace.tsx`; `initialSubTab` |
| Анализы | hub; `LabsScreen.tsx` 7223 строки | Дневник: таблица + тренды (split), инспектор маркера (значение/дата/норма/история — из существующих правил), фильтры, архив бланков, отчёты | `DesktopLabsWorkspace.tsx`; без новых медчисел |
| Риски | hub; `RiskScreen.tsx` 4679 строк | Аналитика: KPI-ряд (систем/механизмов/отклонений), карточки механизмов/систем, клинический слой, отчёты; числа — из `RiskScreen`-движков | `DesktopRisksWorkspace.tsx` |
| Фарма | hub; `PharmaScreen_parts/index.tsx` 832 строки + части | Активный курс таймлайн, приём/расписание, PK-графики (из существующих движков), каталог/инспектор вещества | `DesktopPharmaWorkspace.tsx` |
| БАДы | hub; `SupportScreen.tsx` 6715 строк | Стек на сегодня, флаги взаимодействий, дневник приёма, каталог | `DesktopSupportWorkspace.tsx` |
| HealthHub | `HealthHub.tsx` 85 строк, вкладка `health` | Overview-шаблон: 4 карточки-сегмента + сводка (анализы/риски/фарма/БАДы), доступен из сайдбара | встроить в `DesktopHubLanding`/новый `DesktopHealthHub.tsx` |

Приёмка каждого: скриншоты 1440/900 dark/light; e2e-сценарий «hub → карточка →
внутренний экран → назад» продолжает работать; существующие тесты экранов
зелёные; `verify:apk-design` OK; никаких новых медицинских чисел.

### 7.4. Личное, контент, настройки (W5-40…W5-47)

| Экран | Текущее | Цель 3.0 | Shell / стратегия |
|---|---|---|---|
| Заметки | `NotesScreen` → `ProfileNotesTab.tsx` 9542 строки + `ShoppingListPanel` | 3-pane: папки/поиск/список — редактор — контекст (превью markdown, мета, вложения); автосохранение, PIN/папки, покупки — вкладка/инспектор; dirty/title вкладки; deep link `note&id` | `DesktopNotesWorkspace.tsx`: вынести переиспользуемые подкомпоненты/хуки из `ProfileNotesTab` точечно (без переписывания файла целиком), новые панели — китом; список заметок виртуализируется при >200 |
| Календарь | `CalendarScreen` → `ProfilePlannerTab.tsx` 7935 строк | Grid (месяц/неделя/день) + agenda-панель + инспектор события/drawer; связь с напоминаниями/планом | `DesktopCalendarWorkspace.tsx` |
| Журнал | `JournalScreen` → `ProfileAthleteLogTab.tsx` 1221 строка | Таблица/фильтры + инспектор записи + экспорт CSV | `DesktopJournalWorkspace.tsx` |
| AI-коуч | `CoachScreen` → `ProfileCoachTab.tsx` 4841 строка | Сплит: список диалогов/подопечных + чат + контекст-панель (данные подопечного) | `DesktopCoachWorkspace.tsx`; логика существующая |
| Статьи | `ArticlesScreen.tsx` 1284 строки | Библиотека (поиск/категории/закладки) + reader 72ch (TOC, прогресс, размер шрифта, изображения) | `DesktopArticlesWorkspace.tsx` |
| Магазин | `MarketplaceScreen.tsx` 320 строк | Карточки/таблица + фильтры + сравнение | `DesktopMarketplaceWorkspace.tsx` |
| Профиль | `ProfileScreen_v2.tsx` 658 + `ProfileSettingsTab` 1716 + дневники (`ProfileDiariesTab` 3792 и др.) | Двухколоночный профиль: навигация секций + контент (аккаунт/синк, цели, настройки, дневники); карточки синка/бэкапа | `DesktopProfileWorkspace.tsx` (адаптер к существующим вкладкам) |
| Настройки | лист настроек, 6 разделов | 2-колоночный settings-шаблон + новые разделы (§8 W5-47) | `DesktopSettingsSheet.tsx` расширить; ключи в `desktop-prefs.ts`/`desktop-settings.cjs` |

### 7.5. «Старт» и HealthHub

- «Старт»: остаётся 2-колоночным; добавляются рабочие пространства (W5-24),
  недавние документы/заметки (если данные есть), подсказки Quick Capture;
  визуально — китом.
- HealthHub: включается в сайдбар/палитру (L24), получает итоговые метрики
  (последний забор, активные риски, курс, стек) из существующих данных.

---

## 8. Windows-фичи и интеграции

| ID | Фича | Детали | Критерии приёмки |
|---|---|---|---|
| W5-50 | Taskbar: thumbar + overlay icon + Jump List/трей 3.0 (W2-04, L11) | `win.setThumbarButtons` ≤ 4 кнопок (Новая тренировка, Записать еду, Быстрый ввод, Заметка; иконки из ресурсов сборки); `win.setOverlayIcon` — «обновление готово»/ошибка (сброс); Jump List + «Быстрый ввод»; трей-меню: «Сегодня (ккал/тренировка)», «Быстрый ввод», «Открыть», «Заблокировать», «Выход» | Юнит-тесты `windows-shell.cjs` (сборка кнопок/overlay), e2e проверяет вызовы через мок/состояние; ручная проверка на ПК в W5-02/после релиза; graceful-фолбэк при отсутствии API |
| W5-51 | Нативный Windows Hello (W3-01, L13) | `UserConsentVerifier` через PowerShell/WinRT-helper (как `speech-caps.cjs`/`reminder-tasks.cjs`), таймаут 15 с, `Available/NotAvailable`; PIN и WebAuthn остаются; явное предупреждение «не шифрует IndexedDB» | На ПК без Hello — честный статус и PIN; с Hello — подтверждение; тесты парсинга/ошибок; опция в настройках |
| W5-52 | Мультиокно (W3-04, L14) | «Открыть в новом окне» для Заметки/Статьи/Отчёта/Дневника (команда палитры + контекст вкладки); реестр окон в main; маршрут через аргумент/IPC; общий `localStorage` (события `storage`) и single-instance сохранён | Второе окно открывает нужный экран; правки в заметке видны в главном окне; закрытие вторичного не выходит из приложения; e2e/юнит-тест реестра |
| W5-53 | Локальная диагностика (W3-05, L15) | JSONL-ротация `userData/diagnostics/app-YYYYMMDD.jsonl` (≤ 2 МБ × 5): `render-process-gone`, `unresponsive`, `child-process-gone`, ошибки обновления/напоминаний/замка/диплинков; экспорт ZIP/папки из настроек; `diagnose:windows` показывает хвост | Файл пишется при событиях (юнит-тест ротации), экспорт работает, сети нет |
| W5-54 | Обновления: бета-канал + «Что нового» (W2-07, L08, L32) | `he_desktop_beta_channel_v1` (opt-in): запрос релизов включает pre-release только при включённом канале; SHA-256/Authenticode/blockmap не ослабляются; «Что нового» после смены версии | Переключатель в настройках «Обновления»; запрос без канала — только stable; тесты updater; панель «Что нового» один раз на версию |
| W5-55 | Хранилище и бэкап (L19) | Страница «Хранилище»: оценка размеров (localStorage/IndexedDB/env), список видео подхода (размер/дата/удалить), лимит и автопрунинг, «очистить кэши»; политика видео в бэкапе: явный предупреждающий баннер + опция «включить видео в бэкап» (если объём разумный) или «экспортировать видео-архив» | Размеры считаются без зависаний; удаление видео освобождает место; бэкап предупреждает о видео; тесты |
| W5-56 | Экспорт/печать из Command Center и экранов (W2-08, L09) | Команды «Экспорт тренировок CSV», «Бэкап JSON», «Итоги недели PDF/печать», «Экспорт анализов CSV» и т.п. через существующие пути (`saveTextFile`/`printHtml`); ошибки — тостом | Команды в палитре и на экранах; тесты вызова моста; ручной smoke |
| W5-57 | Размер установщика/медиапак (2.2, L29) | Замер состава `dist/`; кандидаты: `exercise-catalog-media` (~211 МБ), `exercise-media`, `models`, `organs`, `mediapipe`, `tesseract`, `biomechanics`, `pdfjs`; опциональный «медиапак» с докачкой из релиза (blockmap/zip) или WebP/AVIF-пережатие; офлайн по умолчанию сохраняется | Отчёт до/после (МБ), упакованный smoke и ключевые экраны (OCR/3D/медиатека) PASS; решение зафиксировано в docs |
| W5-58 | Отложенные решения (W3-06/07/08, L16–L18) | Зафиксировать: шифрование IndexedDB (W3-07) — план/срок или осознанный отказ; телеметрия (W3-08) — остаётся выкл; API команд (W3-06) — спроектировать `registerDesktopCommand` (только встроенные/подписанные, без кода с диска) или отложить | Запись решения в docs с обоснованием; если реализуем — тесты и guard |

---

## 9. Техническая архитектура

### 9.1. Новые/изменяемые модули

**Core (`src/core/`)** — чистые модули с unit-тестами:

- `desktop-command-registry.ts` — реестр команд v3 (id, RU/EN, icon, group,
  keys, run, enabled), регистрация встроенных команд, сборка F1/палитры/меню.
- `desktop-search-modes.ts` (или расширение `desktop-data-search.ts`) — режимы
  `> @ # / ?`, парсинг префиксов, ранжирование, лимиты, новые виды (workout,
  supplement/course, calendar, biomech).
- `desktop-quick-capture.ts` — парсер грамматики Quick Capture (типы, значения,
  валидация, формат ошибок), без побочных эффектов.
- `desktop-workspaces.ts` — пресеты раскладки (сериализация/валидация/лимиты),
  ключ `he_desktop_workspaces_v1`.
- `desktop-home-layout.ts` — раскладка «Пульта» (id виджетов, порядок, скрытые,
  валидация, сброс), ключ `he_desktop_home_layout_v1`.
- `desktop-keybindings.ts` — карта клавиш v2 (дефолты, overrides, конфликты,
  нормализация, сброс), ключ `he_desktop_keybindings_v1`.
- `desktop-onboarding.ts` — шаги/статус, ключ `he_desktop_onboarding_v1`.
- `desktop-whats-new.ts` — версия/список изменений, ключ
  `he_desktop_whats_new_seen_v1`.
- `desktop-deep-link-target.ts` — расширение целей (§6.8).
- `desktop-prefs.ts` — расширение: `uiScale`/`locale`/`sidebarWidth`/
  `betaChannel`/`quickCaptureHotkey` (или отдельные ключи, см. §9.2),
  с валидацией значений и применением атрибутов.
- `desktop-diagnostics-format.ts` (если нужен форматтер событий для JSONL).

**UI (`src/ui/desktop/`)** — новые файлы: `DesktopCommandCenter.tsx`
(эволюция `DesktopCommandPalette.tsx`), `DesktopQuickCapture.tsx`,
`DesktopTabPreview.tsx`, `DesktopWorkspaceSwitcher.tsx`,
`DesktopOnboarding.tsx`, `DesktopToolbar.tsx`, `DesktopDataTable.tsx`,
`DesktopInspector.tsx`, `DesktopBanner.tsx`, `DesktopCard.tsx`,
`DesktopErrorState.tsx`, `DesktopStatusCluster.tsx`, `DesktopWhatsNew.tsx`;
оболочки экранов: `DesktopTrainingWorkspace.tsx`,
`DesktopNutritionWorkspace.tsx`, `DesktopLabsWorkspace.tsx`,
`DesktopRisksWorkspace.tsx`, `DesktopPharmaWorkspace.tsx`,
`DesktopSupportWorkspace.tsx`, `DesktopNotesWorkspace.tsx`,
`DesktopCalendarWorkspace.tsx`, `DesktopJournalWorkspace.tsx`,
`DesktopCoachWorkspace.tsx`, `DesktopArticlesWorkspace.tsx`,
`DesktopMarketplaceWorkspace.tsx`, `DesktopProfileWorkspace.tsx`,
`DesktopHealthHub.tsx`; доработки: `DesktopHome.tsx`, `DesktopHub*.tsx`,
`DesktopStart.tsx`, `DesktopSettingsSheet.tsx`, `DesktopChrome.tsx`,
`DesktopTabRail.tsx`, `DesktopSidebar.tsx`, `DesktopTitleBar.tsx`,
`DesktopWorkspaceRoot.tsx`, `DesktopAmbientArt.tsx`, `DesktopShortcutsDialog.tsx`.

**Electron (`desktop/`)**: `main.cjs` (окна/реестр окон, thumbar/overlay,
quick-capture хоткей, zoom, diagnostics-логгер, новые IPC), `preload.cjs` +
`src/core/desktop-bridge.ts` (allowlist новых каналов), `windows-shell.cjs`
(thumbar/overlay/трей-меню/Jump List), `deep-links.cjs` (цели), `updater.cjs`
(бета-канал), `desktop-settings.cjs` (системные настройки main: `betaChannel`,
глобальный хоткей Quick Capture; остальное — renderer-ключи из §9.2), новый
`diagnostics-log.cjs`.

**CSS**: `src/styles-desktop-workspace.css` — новые разделы (нумерация после
§10): 11 «Bioforge Atlas — токены/типографика/домены», 12 «Ambient 3.0»,
13 «Кит v3 и WorkspaceChrome», 14 «Экраны (оболочки)», 15 «Command Center/
Quick Capture/онбординг», 16 «Анимации 2.3», 17 «Fallback/адаптив v3».
Все селекторы `html.app-desktop`; без `infinite`; blur только оверлеи
(allowlist-guard); без внешних шрифтов (только системные).

### 9.2. Ключи хранилища (новые)

| Ключ | Где | Формат/лимит |
|---|---|---|
| `he_desktop_workspaces_v1` | workspace/renderer | `{version:1, items:[{id,name,panes:{p1:{tabs:[route…],active},p2?},ratio}]}` ≤ 20, валидация |
| `he_desktop_home_layout_v1` | renderer | `{version:1, order:[id…], hidden:[id…]}` (whitelist id) |
| `he_desktop_keybindings_v1` | renderer | `{version:1, overrides:{commandId: keys}}` (проверка конфликтов) |
| `he_desktop_onboarding_v1` | renderer | `{version:1, doneAt}` |
| `he_desktop_whats_new_seen_v1` | renderer | `version` |
| `he_desktop_ui_scale_v1` | renderer (применяется через IPC zoom) | `100|110|125|150` |
| `he_desktop_locale_v1` (или существующий ключ локали) | renderer | `ru|en` |
| `he_desktop_sidebar_width_v1` | renderer | `224|256|288` |
| `he_desktop_sidebar_groups_v1` | renderer | `{collapse:{[groupId]:boolean}}` |
| `he_desktop_vertical_tabs_v1` | renderer | `0|1` |
| `he_desktop_beta_channel_v1` | main (`desktop-settings.cjs`) | boolean |
| `he_desktop_quick_capture_*` | main/renderer | последние вводы (≤ 20) локально |

Существующие ключи (`he_desktop_workspace_v1`, `he_app_theme`,
`he_desktop_density_v1`, `he_desktop_glass_v1`, `he_desktop_motion_v1`,
`he_desktop_nav_collapsed_v1`, `he_desktop_recent_commands_v1`,
`he_desktop_lock_v1`, `he_desktop_lock_throttle_v1`) не переименовываются;
миграции — при чтении (валидация + дефолты).

### 9.3. IPC (новые каналы, строгий allowlist)

`he:set-ui-zoom` (number 100–150), `he:open-new-window` (route),
`he:quick-capture` (main → renderer: показать Spotlight),
`he:set-global-shortcut` (вкл/выкл, только разрешённые комбинации),
`he:diag-export` / `he:diag-open-folder`, `he:get-beta-channel` /
`he:set-beta-channel`, `he:window-route` (main → renderer для вторичных окон).
Thumbar/overlay icon main обновляет сам по состоянию обновления/замка —
renderer кнопки не диктует. Все каналы — с валидацией аргументов;
`contextIsolation` и `sandbox` не ослабляются; guard проверяет
наличие/allowlist.

### 9.4. Совместимость и инварианты

- Web/APK: `App.tsx` рендерит прежние экраны; desktop-оболочки подключаются
  только в `isDesktopApp()`-ветке `renderScreenFor`/`DesktopWorkspaceRoot`.
- Легаси-файлы 5–9 тыс. строк не переписываются целиком и не переформатируются
  Prettier-ом (правило AGENTS-MEMORY): только точечные извлечения/обёртки;
  чужие WIP-файлы не трогаем.
- Сохраняются контракты: `data-desktop-tab`, `data-tab`/`data-target`,
  `data-desktop-hub`, `data-hub-summary`, классы `.d-*`, e2e-селекторы,
  deep links, `initialSubTab`, `he_desktop_workspace_v1` формат v1
  (расширения — обратно совместимые поля).
- Числа/медицина: только существующие движки/правила; никаких новых порогов
  или «диагнозов» в UI-текстах; дисклеймеры сохраняются.
- Производительность: ленивые чанки (экраны/палитра/Quick Capture/онбординг/
  статьи), никаких тяжёлых импортов в core-бандл; `useDesktopPaneActive` для
  паузы; виртуализация длинных списков.

---

## 10. Дорожная карта

Приоритеты: **P0** — блокеры/фундамент; **P1** — главный пользовательский
эффект; **P2** — усиление; **P3** — процесс/долг. Сложность: S (≤ 0,5 дня),
M (1–2 дня), L (> 2 дней).

### Волна 0 — «Стабилизация и измеримость» (~2–3 дня)

| ID | Что | Файлы | Сл. | Критерии приёмки |
|---|---|---|---|---|
| W5-00 | P3 Синхронизация документации: ROADMAP §0.2/§0.5/§3/§5 → фактические статусы и счётчики; MASTER-PLAN §7.1/§11.10/§11.13 (плановые имена → фактические, размеры, W4-15); WINDOWS-APP.md ссылки §2.3 и старые токены 244/68 в `styles-desktop.css`; FAQ/Troubleshooting | `docs/WINDOWS-APP-ROADMAP.md`, `docs/WINDOWS-APP.md`, `docs/WINDOWS-APP-MASTER-PLAN.md`, `src/styles-desktop.css` | S | Нет «планов» на сделанное (L27, L37); ссылки/счётчики верны; prettier |
| W5-01 | P1 QA-харнесс v2: визуальный прогон (экраны × 1440/1280/1024/900/768/640/420 × dark/light/amoled × reduced/glass-off/zoom), метрики overflow/контролов/консоли; скрипт вне репо | TEMP-скрипты, отчёт в docs | M | 0 console/page errors; таблица метрик в отчёте волны; эталон для волн 1–6 |
| W5-02 | P1 Ручные проверки ОС: клик по кнопке тоста, микрофон, reduced transparency/motion, high contrast, масштаб Windows 125/150% | `docs/WINDOWS-APP.md` §2.2/2.3 | S | Результаты зафиксированы; найденные дефекты — в план/фиксы |
| W5-03 | P2 Профилирование baseline: TTI, RAM idle/2-вкладки/сплит, FPS анимаций, размер чанков | отчёт | M | Цифры baseline в §12 (бюджеты сверяются) |
| W5-04 | P2 CI-гигиена: локальный полный build/`test:core` (проверить зависимости от чужого WIP), PR-гейты (`verify:windows-ci`, `cargo test`, desktop vitest) | `.github/workflows/*`, guard | S–M | Чистый прогон зафиксирован; гейты в PR/CI |

### Волна 1 — «Bioforge Atlas: Visual System» (~5–7 дней)

| ID | Что | Файлы | Сл. | Критерии приёмки |
|---|---|---|---|---|
| W5-10 | P0 Токены/типографика v3 (display/body/mono, домены, stage/grain/aura, motion) + контраст-тесты | `styles-desktop-workspace.css` §11, `desktop-glass-tokens.test.ts` | M | Контраст ≥ AA (dark/light/amoled); токены парсятся тестами; guard-needles |
| W5-11 | P0 Ambient 3.0: доменный тинт по `data-desktop-tab` (переход 400 мс), доменные акценты арта, зерно; AMOLED без арта; fallback | CSS §12, `DesktopAmbientArt.tsx`, тест | M | Скриншоты 7 доменов; смена раздела меняет тинт; reduced → мгновенно; AMOLED чёрный; guard/тесты |
| W5-12 | P0 Кит v3 + внедрение: PageHeader/Toolbar/Card/KpiCard/DataTable/Inspector/EmptyState/Skeleton/ErrorState/Banner; «Пульт», 6 хабов, «Старт» переводятся на кит; честные loading/error-состояния (скелетон/ошибка+retry вместо молчаливого `emptySnapshot` и пустого `home-loading`) (L02, L31, L35); `DesktopHubProps` — один общий тип; мёртвая разметка/экспорты удаляются | `src/ui/desktop/*`, `screens/DesktopHub*.tsx`, `DesktopHome.tsx`, `DesktopStart.tsx`, `DashboardScreen.tsx`, CSS §13 | L | Компонентные тесты (ARIA/клавиатура/состояния); скриншоты «до/после»; 0 импортов-дублей; e2e зелёный; состояния loading/error проверены тестами |
| W5-13 | P1 Движение 2.3: FLIP вкладок, crossfade крошек/заголовка, count-up, спарклайн/кольцо, превью/инспектор/тост анимации (см. §5.6) | CSS §16, `DesktopTabRail.tsx`, `DesktopKpiCard.tsx`, chrome | M | Reduced-motion выключает; guard `infinite` — ок; e2e проверяет transitionProperty; визуальных лагов нет (FPS из W5-03) |
| W5-14 | P1 Доступность/темы: light-аудит, high contrast, skip-link, фокус-кольца, ARIA новых компонентов; AMOLED-решение зафиксировано (L30) | CSS, компоненты, тесты | M | Скриншоты light по всем обновлённым экранам; контраст-тест; чек-лист §12 |
| W5-15 | P1 Масштаб UI + тема `'system'` + полный EN/RU (L23, L25, L33, L38): zoom 100/110/125/150 через IPC; выбор темы dark/light/amoled/system (система → `nativeTheme`), оценка `setBackgroundColor`/Mica (Win11, с фолбэком); словарь desktop-слоя (Пульт, хабы, «Старт», кит, настройки, `Desktop*Card`, `DesktopAppLock`, `DesktopHubLanding`); захардкоженные строки (`desktop-shell.ts:67`, `DesktopWorkspaceRoot.tsx:162`); `he_desktop_recent_commands_v1` и device-ключи в `DEVICE_LEVEL_KEYS` (`data-space.ts:66-122`); переключатель языка в настройках | `desktop-prefs.ts`, составной словарь, `DesktopSettingsSheet.tsx`, `desktop/main.cjs`/`preload.cjs`/`desktop-bridge.ts`, `src/core/data-space.ts`, экраны | L | Zoom работает и сохраняется; EN-режим без русских строк в desktop-слое (тест словаря); тема system следует ОС; RU-дефолт; titleBarOverlay корректен |
| W5-16 | P2 Ревизия CSS/кода: чистка мёртвых правил и неиспользуемых экспортов (`d-kpi2`, `d-seg-tab`, `d-utabs`, `d-skeleton*`, `d-empty2*`, `d-drawer-*`, `d-nav-btn`, `createNavHistory`, дубли-обёртки), порядок разделов, синхронные правки guard-needles, размер в бюджете (L34) | CSS, `desktop_ci.rs`, core | S | Размер ≤ бюджета §12; мёртвых классов/экспортов нет; prettier/guard; diffs осмысленные |
| W5-17 | P2 Guard/e2e/тесты волны: needles новых разделов/токенов; обновление устаревших needles kit-CSS вместе с W5-12/W5-16; проверки `@property`/`@starting-style`, `infinite` запрещён, скоуп/blur по веткам, IPC-allowlist | `desktop_ci.rs`, e2e, тесты | M | Новые needles/проверки; 0 падений; cargo/verify зелёные |

### Волна 2 — «Command-first Navigation 3.0» (~6–8 дней)

| ID | Что | Файлы | Сл. | Критерии приёмки |
|---|---|---|---|---|
| W5-20 | P0 Command Center v3: реестр команд, режимы `> @ # / ?`, превью, действия Enter/Ctrl+Enter/Alt+Enter/Ctrl+Shift+Enter, недавние, новые команды (тема/плотность/экспорт/хранилище/диагностика/онбординг/workspaces); клавиатура Home/End/PageUp/PageDown, live-region «Найдено N», режим «только действия», `Ctrl+L` (поиск по данным); 18 `action:`-команд — в группы, а не в quick-режим (L36) | `desktop-command-registry.ts`, `desktop-command-palette.ts`, `DesktopCommandPalette.tsx` (→`DesktopCommandCenter`), тесты | L | Unit ≥ 25 новых; e2e: режимы, превью, Ctrl+Enter/Alt+Enter, Home/End; a11y combobox/live-region; RU/EN |
| W5-21 | P1 Data providers v2: новые виды (workout, supplement/course, calendar, biomech) + ранжирование/лимиты; действия с результатами | `desktop-data-search.ts`, тесты | M | Поиск находит новые виды; лимиты/дебаунс; нет дублей; ленивые импорты |
| W5-22 | P0 Quick Capture (Spotlight): парсер + оверлей + вызовы (`Ctrl+Shift+N`, «+», трей, Jump List, опц. глобальный хоткей), типы ввода (включая «вода»), undo-тост; убрать показ всех 18 `action:`-команд из quick-режима (L26, L36) | `desktop-quick-capture.ts`, `DesktopQuickCapture.tsx`, `DesktopChrome.tsx`, main/preload | L | Парсер-тесты (все типы + ошибки); e2e: ввод веса/заметки → сохранено → undo; не перехватывает ввод в полях; без медвыводов |
| W5-23 | P1 Вкладки/сплит 2.1: превью вкладки, drag-to-split, overflow-стрелки, dirty/preview/title wiring (`DesktopNotesWorkspace` и др.), restore-session, вертикальные вкладки opt-in (L04) | `DesktopTabRail.tsx`, `DesktopWorkspaceRoot.tsx`, `DesktopTabPreview.tsx`, workspace/store, CSS | L | e2e: drag-to-split, превью hover, dirty-точка/заголовок от редактора, восстановление; тесты модели |
| W5-24 | P1 Рабочие пространства: сохранение/открытие/переименование/удаление пресетов, секция сайдбара + палитра | `desktop-workspaces.ts`, `DesktopSidebar.tsx`, `DesktopStart.tsx`, CSS | M | Валидация/лимиты; e2e: сохранить → изменить → открыть → восстановилось; тесты |
| W5-25 | P0 Сайдбар/Titlebar 3.0: `health`/`start` в навигации и палитре, избранное отовсюду, сворачиваемые группы, ширина, кликабельные крошки + меню истории, статус-кластер; нативное меню: команды вкладок/сплита через `he:desktop-command` (L05, L24, L38) | `DesktopChrome.tsx`, `DesktopSidebar.tsx`, `DesktopTitleBar.tsx`, `desktop/main.cjs` (меню), CSS | M | e2e: крошки/избранное/health/start; тесты; скриншоты |
| W5-26 | P1 Клавиатура 2.0: новые сочетания (`Ctrl+8` → HealthHub, `Ctrl+L` → поиск по данным, зум, `Alt+1…9`), переназначение (`he_desktop_keybindings_v1`), конфликты/сброс, F1 из реестра (L07, L36) | `desktop-shortcuts.ts`, `desktop-keybindings.ts`, `DesktopShortcutsDialog.tsx`, `DesktopSettingsSheet.tsx` | M | Тесты конфликтов/сброса; смена клавиши работает без reload; F1 обновлён |
| W5-27 | P1 Deep links 3.0: цели всех хабов/экранов, `workspace`, `note&id`, `quick&text`; App-обработчик; Jump List; docs (L10) | `deep-links.cjs`, `desktop-deep-link-target.ts`, `App.tsx`, тесты | M | Тесты allowlist/парсинга/дедупа; docs-список целей |
| W5-28 | P2 Онбординг + «Что нового» (L06, L32) | `desktop-onboarding.ts`, `DesktopOnboarding.tsx`, `DesktopWhatsNew.tsx`, `DesktopSettingsSheet.tsx` | M | Тур с клавиатуры/Esc/skip; повтор в настройках; «Что нового» раз на версию; e2e-проход |

### Волна 3 — «Screens A: данные» (~7–9 дней)

| ID | Что | Файлы | Сл. | Критерии приёмки |
|---|---|---|---|---|
| W5-30 | P0 «Пульт 3.0»: Today Dial, редактируемая раскладка (W2-03, L12), спарклайны, сводка недели, инсайты, quick deck | `DesktopHome.tsx`, `desktop-home-layout.ts`, `desktop-home-data.ts`, CSS | L | Скриншоты 1440/1024/900 × 3 темы; e2e: dial + редактирование сохраняется; тесты валидации layout; числа — из реальных данных |
| W5-31 | P1 Тренировки: `DesktopTrainingWorkspace` (дневник 2 кол., планировщик, focus-логгер, аналитика) + hub китом | `DesktopTrainingWorkspace.tsx`, `DesktopHubTraining.tsx`, CSS, `App.tsx` | L | Hub→карточка→экран→назад; существующие тесты/движки зелёные; скриншоты; `useDesktopPaneActive` для тяжёлых частей |
| W5-32 | P1 Питание: `DesktopNutritionWorkspace` (дневник 2 кол., кольца, drawer «Добавить приём», рецепты-reader) | `DesktopNutritionWorkspace.tsx`, `DesktopHubNutrition.tsx`, CSS | L | То же; OCR/штрихкоды/этикетки работают; скриншоты |
| W5-33 | P1 Анализы + Риски: `DesktopLabsWorkspace` (таблица+тренды+инспектор), `DesktopRisksWorkspace` (аналитика/механизмы/отчёты) | `DesktopLabsWorkspace.tsx`, `DesktopRisksWorkspace.tsx`, CSS | L | То же; никаких новых медчисел; `repo_lab`/движок рисков — источники |
| W5-34 | P1 Фарма + БАДы + HealthHub: таймлайн курса/PK, стек/взаимодействия, HealthHub в кит-шаблоне | `DesktopPharmaWorkspace.tsx`, `DesktopSupportWorkspace.tsx`, `DesktopHealthHub.tsx`, CSS | L | То же; HealthHub в сайдбаре/палитре (W5-25) |

### Волна 4 — «Screens B: личное и контент» (~7–9 дней)

| ID | Что | Файлы | Сл. | Критерии приёмки |
|---|---|---|---|---|
| W5-40 | P0 Заметки 3-pane: список/папки/поиск — редактор — контекст/превью; dirty/title, deep link `note&id`, виртуализация | `DesktopNotesWorkspace.tsx`, `ProfileNotesTab` (точечные извлечения), CSS, `App.tsx` | L | Функции заметок (PIN/папки/покупки/автосохранение) работают; e2e: редактирование → dirty → сохранение; скриншоты |
| W5-41 | P1 Календарь: grid+agenda 3-pane, инспектор события | `DesktopCalendarWorkspace.tsx`, CSS | L | Существующие тесты планировщика зелёные; переходы из «Пульта»/хаба; скриншоты |
| W5-42 | P1 Журнал: таблица+фильтры+инспектор+CSV | `DesktopJournalWorkspace.tsx`, CSS | M | Фильтры/экспорт; виртуализация; скриншоты |
| W5-43 | P1 AI-коуч: split (диалоги/подопечные + чат + контекст) | `DesktopCoachWorkspace.tsx`, CSS | M | Существующая логика коучинга; скриншоты |
| W5-44 | P1 Статьи: библиотека + reader (TOC, прогресс, шрифт, закладки) | `DesktopArticlesWorkspace.tsx`, CSS | M | Reader 72ch; TOC/прогресс; тесты навигации; скриншоты |
| W5-45 | P2 Магазин: карточки/таблица/фильтры/сравнение | `DesktopMarketplaceWorkspace.tsx`, CSS | S–M | Функции сохранены; скриншоты |
| W5-46 | P1 Профиль: двухколоночный workspace (секции + контент, синк/бэкап) | `DesktopProfileWorkspace.tsx`, CSS | L | Все вкладки профиля доступны; скриншоты; тесты |
| W5-47 | P1 Настройки 2.0: разделы Внешний вид (масштаб/язык), Окно и система (трей/автозапуск/хоткей/сайдбар), Уведомления, Клавиши, Обновления (канал/история/откат/что нового), Безопасность, Данные (хранилище/видео/бэкап), Диагностика, О продукте (онбординг) (L25) | `DesktopSettingsSheet.tsx`, `desktop-prefs.ts`, `desktop-settings.cjs`, main/preload/bridge | L | Все настройки сохраняются/применяются; тесты; скриншоты |

### Волна 5 — «Windows-интеграции и фичи» (~6–8 дней)

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W5-50 | Thumbar/overlay/Jump List/трей 3.0 (W2-04, L11) | M | §8 |
| W5-51 | Нативный Windows Hello (W3-01, L13) | M | §8 |
| W5-52 | Мультиокно (W3-04, L14) | L | §8 |
| W5-53 | Локальная диагностика JSONL (W3-05, L15) | M | §8 |
| W5-54 | Бета-канал + «Что нового» (W2-07, L08, L32) | S–M | §8 |
| W5-55 | Хранилище/видео/бэкап (L19) | M–L | §8 |
| W5-56 | Экспорт/печать из палитры и экранов (W2-08, L09) | M | §8 |
| W5-57 | Размер/медиапак (2.2, L29): замер `dist/` (факт: `public/exercise-catalog-media` 211,8 МБ, `mediapipe` 75,1, `tesseract` 48,1, `tinyasr` 35,4, `models` 34,1; `electron-builder.cjs:28` пакует весь `dist/**/*`), опциональная докачка/пережатие | L | §8 |
| W5-58 | Решения по W3-06/07/08 (L16–L18); заодно подключить/убрать неиспользуемые экспорты (`desktopOpenDataFolder` — кнопка «Открыть папку данных» в «Диагностике», `createNavHistory`, `scheduleDesktopRecurringReminder`, `isDesktopShell`, `onFocusPane`) (L34) | S | §8 |

### Волна 6 — «QA, производительность, релиз» (~4–6 дней)

| ID | Что | Сл. | Критерии |
|---|---|---|---|
| W5-60 | Полная визуальная матрица + регресс-скрипт (все экраны × 7 размеров × 3 темы × режимы) (L21) | M | Таблица метрик, 0 ошибок, скриншоты в TEMP |
| W5-61 | Производительность: замеры, ленивые экраны, `useDesktopPaneActive` (L03), виртуализация, бюджеты §12 (L22) | M–L | Метрики до/после в отчёте; бюджеты соблюдены |
| W5-62 | Доступность: keyboard-only, axe/ARIA, zoom 125/150/200, high contrast, reduced ОС | M | Чек-лист §12 пройден; дефекты закрыты |
| W5-63 | E2E + guard: новые сценарии (§12.2), guard-needles/секции/infinite/скоуп/blur/IPC-allowlist | M | e2e PASS; cargo test растёт; verify-гейты OK |
| W5-64 | Docs/ROADMAP/MASTER-PLAN/FAQ/release notes | S | Доки соответствуют коду; счётчики верны |
| W5-65 | Релизы волн: 3.1.0 (волны 1–2), 3.2.0 (3–4), 3.3.0 (5), 3.3.x (6); упакованный smoke, автообновление/откат | S–M | Релизы опубликованы; обновление 3.0.x → 3.x проверено |

**Порядок внутри волн:** W5-10 → W5-11 → W5-12 → (W5-13 ∥ W5-14) → W5-15 →
W5-17; затем W5-20 → W5-21 → W5-22 → W5-23 → W5-24 → W5-25 → W5-26 → W5-27 →
W5-28; затем 3 → 4 → 5 → 6. Тяжёлые волны 3–4 идут экранами по 2–3 параллельно
(непересекающиеся файлы); общие файлы (`App.tsx`, `DesktopChrome.tsx`,
workspace-store, CSS, guard, e2e) ведёт лид.

---

## 11. Внешние блокеры и отложенное (не код)

| ID | Блокер | Что нужно | Статус плана |
|---|---|---|---|
| X1 | SmartScreen-репутация / подпись УЦ (OV/EV) или Azure Trusted Signing | платный сертификат/аккаунт Azure, замена секретов `WINDOWS_CERTIFICATE_*`, обновление `.cer` | код/workflow готовы; **внешний блокер** |
| X2 | MSIX + WNS push при закрытой сессии Windows | Azure/MSIX, WNS-бэкенд | **внешний блокер** (вне объёма) |
| X3 | Ручные проверки ОС: клик по кнопке тоста, реальный микрофон | ручной прогон на ПК | эмуляция закрыта (QA §8: режимы ОС, фейковый микрофон — getUserMedia/MediaRecorder, тост-действия — юнит-тесты `desktop-notification-actions`); реальный клик по тосту ОС и живой микрофон/нативное распознавание — ручной прогон на ПК |
| X4 | Платформенные ограничения | Health Connect/HealthKit, виджеты рабочего стола, MLKit, FCM, haptics, OTA LiveUpdate — только мобильные | зафиксировано в docs |
| X5 | Шифрование локального хранилища (W3-07) | дизайн ключей/миграция | отложено осознанно; решение — W5-58 |
| X6 | Внешняя телеметрия (W3-08) | согласие + бэкенд | отложено осознанно |
| X7 | «Тонкий арт» в AMOLED | продуктовое решение | закрыто как opt-in: `he_desktop_amoled_art_v1` / `data-amoled-art='on'` + переключатель «Тонкий арт в AMOLED»; по умолчанию — чистый чёрный без арта (CSS §23, QA §8) |

---

## 12. QA, Definition of Done, бюджеты

### 12.1. Визуальная матрица (W5-60)

- **Экраны:** Пульт, 6 хабов, внутренние экраны (Тренировки/Питание/Анализы/
  Риски/Фарма/БАДы), Заметки, Календарь, Журнал, AI-коуч, Статьи, Магазин,
  Профиль, Настройки (все разделы), Старт, HealthHub, Command Center (режимы),
  Quick Capture, Tab switcher, Tab preview, Инспектор, Онбординг.
- **Размеры:** 1440×900, 1280×800, 1024×768, 900×700, 768×1024, 640×760,
  420×720 (+ масштаб 125/150/200% на 1440×900 и 1024×768).
- **Темы/режимы:** dark, light, amoled; glass off; reduced motion; reduced
  transparency; high contrast (forced-colors); плотность compact.
- **Метрики:** `scrollWidth <= clientWidth` (док + контейнеры + карточки в
  пределах pane), размеры интерактивных целей (≥ 28 px в десктоп-хроме, ≥ 44 px
  для основных кнопок), контраст пар, 0 console/page errors, отсутствие
  обрезанных русских строк.

### 12.2. E2E-добавления (W5-63)

- Command Center: режимы `> @ # /`, превью, `Ctrl+Enter` (новая вкладка),
  `Alt+Enter` (сплит), поиск новых видов данных.
- Quick Capture: все типы ввода, сохранение, undo, Esc, не срабатывает в полях.
- Рабочие пространства: сохранить → изменить → открыть → проверить вкладки/сплит.
- Вкладки: превью по hover, drag-to-split (pointer-события), dirty-точка из
  редактора заметки, заголовок вкладки, восстановление сессии.
- Сайдбар/крошки/избранное: `health`/`start` в навигации, клик по крошке,
  добавление в избранное из палитры.
- Клавиатура: переназначение команды, конфликт отклонён, сброс; F1 из реестра.
- Онбординг: проход с клавиатуры, Esc/skip, повтор из настроек; «Что нового».
- Настройки: масштаб UI (проверка `zoomFactor`), язык EN/RU, бета-канал
  (локальный фид), хранилище/удаление видео.
- Deep links: новые цели (`risks`, `pharma`, `note&id`, `quick&text`, …).
- Мультиокно: открыть заметку в новом окне, синхронизация через storage-событие.
- Производительность: переключение вкладок/хабов ≤ бюджета; на «Пульте» нет
  long tasks > 100 мс (PerformanceObserver).
- Визуальные проверки Bioforge 2.1 (фон, bento, переходы, рельс) сохраняются.

### 12.3. Guard (W5-63)

- Обязательные файлы/needles новых разделов CSS и компонентов; `infinite`
  запрещён; `@keyframes` только конечные; скоуп `html.app-desktop` по каждой
  ветке comma-списка; blur-бюджет по каждой ветке; needles по CSS без
  комментариев; `@property` и `@starting-style` допускаются парсером.
- Новые IPC-каналы — в allowlist preload/main и в guard-проверке; deep-link
  цели; отсутствие внешних URL шрифтов; `verify:apk-design` (маркеры);
  `verify:windows-ci` (workflow/подпись/модули).
- Проверка, что desktop-код не импортируется в web/APK-бандл статически.

### 12.4. Бюджеты (уточняются после W5-03)

| Метрика | Бюджет |
|---|---|
| Новые runtime-зависимости | 0 |
| JS desktop-слоя (gzip, все lazy-чанки 3.0) | +80 КБ к baseline 2.1 (без учёта существующих экранов) |
| CSS `styles-desktop-workspace.css` | ≤ 180 КБ raw (сейчас 125 КБ), ≤ 14 разделов |
| blur-правила | только оверлеи (allowlist), ≤ 12 правил |
| RAM idle (главное окно, «Пульт») | ≤ baseline + 60 МБ |
| Переключение вкладки (hub ↔ hub) | ≤ 200 мс до первого кадра |
| TTI «Пульт» | ≤ 500 мс после загрузки чанка |
| Long tasks на «Пульте»/хабах | 0 > 100 мс |
| FPS входов/FLIP | ≥ 55 на 1440×900 |
| Сеть | 0 запросов шрифтов/ассетов при старте (системные шрифты, локальные ассеты) |

### 12.5. Definition of Done волны

1. Все W5-xx волны реализованы без заглушек/TODO; web/APK не затронуты.
2. `npm run type-check` — 0 ошибок; `vitest` — desktop-наборы + новые тесты
   зелёные (число тестов растёт); `cargo test` — все тесты; `verify:windows-ci`,
   `verify:apk-design` OK; `prettier --check`/`git diff --check` чистые.
3. Production Vite build + `build-windows.mjs --skip-web`/упакованный smoke —
   PASS (для релизных волн); e2e `windows-desktop-smoke.mjs` — PASS, 0 ошибок.
4. Визуальная матрица §12.1 для затронутых экранов снята; метрики в отчёте.
5. Docs обновлены (WINDOWS-APP.md §2.x, ROADMAP, этот план — статусы,
   MASTER-PLAN при необходимости), release notes для релиза.
6. `reviewer` (P0–P3) без открытых P0/P1; `verifier` PASS; zero-leftovers.
7. Каждая волна — отдельный коммит/релиз с возможностью отката (фича-флаги:
   `he_desktop_vertical_tabs_v1`, `he_desktop_beta_channel_v1`,
   `data-glass`/`data-motion` и т.д.).

---

## 13. Риски и митигация

| Риск | Влияние | Митигация |
|---|---|---|
| Легаси-экраны (5–9 тыс. строк) ломаются при интеграции | Регрессии функций, конфликты с чужими WIP, раздутые диффы | Desktop-оболочки рядом, точечные извлечения без переписывания; существующие тесты экранов — обязательный гейт; никаких Prettier-проходов по легаси |
| Огромный объём (6 волн) | Не закончить / усталость кода | Релиз после каждой волны; приоритет P0→P1; волны 1–2 дают основной визуальный/навигационный скачок; фичи-флаги |
| Производительность ambient/анимаций | Просадки FPS, RAM | CSS-переменные/transform/opacity, `@property` только на 2–3 цвета, parallelism выкл по reduced; бюджеты §12.4 и замеры W5-03/61 |
| Сложность Command Center/Quick Capture | Ошибки ввода, потеря данных | Чистые парсеры/реестр с unit-тестами, запись только через существующие store, undo, валидация, честные ошибки |
| Мультиокно/синхронизация состояния | Рассинхрон, конфликты | Только контентные экраны; storage-события; single-instance; лимит окон; тесты |
| Guard/доки расходятся с кодом | «План и продукт разошлись» | Guard-needles в каждой волне, тесты токенов/словаря, обновление доков в DoD |
| i18n: EN неполный | Смешанные языки | Единый словарь desktop-слоя + тест «нет русских строк в EN» для desktop-компонентов; RU — дефолт |
| Глобальный хоткей конфликтует с системой | Неудобство | По умолчанию выкл; выбор комбинации с проверкой занятости; фолбэк на трей/Jump List |
| Безопасность новых IPC | Утечка/эскалация | Строгий allowlist, валидация аргументов, contextIsolation/sandbox без ослабления, guard-проверка |

---

## 14. Решения по умолчанию (чтобы не было развилок)

1. **Зависимости** — 0 новых; шрифты только системные; иконки — расширение
   `DesktopIcons`.
2. **Порядок** — сначала визуальная система и навигация (волны 1–2), потом
   экраны (3–4), потом Windows-фичи (5): оболочка задаёт язык, экраны его
   наследуют.
3. **Сплит** — глобально максимум 2 панели; «3-панельные» раскладки (Заметки,
   Календарь, Коуч) — локальный шаблон внутри экрана, не глобальный сплит.
4. **Вертикальные вкладки** — opt-in, по умолчанию выкл.
5. **Quick Capture** — сначала оверлей в приложении; глобальный хоткей —
   opt-in (по умолчанию выкл), трей/Jump List — включены.
6. **AMOLED** — чистый чёрный без ambient/арта; «тонкий арт» — отдельное
   решение позже.
7. **Язык** — RU по умолчанию; EN — полный для desktop-слоя (chrome, Пульт,
   хабы, «Старт», кит, настройки, оболочки экранов), переключатель в настройках.
8. **Масштаб UI** — 100/110/125/150% через `webFrame.setZoomFactor`; CSS-пиксели
   остаются логическими; titleBarOverlay проверяется на каждом значении.
9. **Windows Hello** — нативный `UserConsentVerifier` как дополнительный
   фактор; PIN и WebAuthn остаются; честная надпись «не шифрует IndexedDB».
10. **Медиапак** — только после замера W5-57 и без потери офлайн-функций по
    умолчанию; если делаем — опциональная докачка.
11. **Шифрование хранилища и телеметрия** — осознанно отложены (W5-58
    фиксирует решение), пока нет требований безопасности/бэкенда.
12. **Релизы** — 3.1.0 после волн 1–2, 3.2.0 после 3–4, 3.3.0 после 5,
    3.3.x после 6; каждая волна — отдельный коммит.

---

## 15. Чек-лист проверок (после каждой волны)

```powershell
npm run type-check
npx vitest run src/ui/__tests__/desktop- src/ui/__tests__/app-desktop- src/core/__tests__/desktop-
npx prettier --check src/styles-desktop-workspace.css src/ui/desktop src/ui/__tests__/desktop-* e2e/windows-desktop-smoke.mjs docs/WINDOWS-APP*.md
cargo test --manifest-path tools/he-verify/Cargo.toml --quiet
npm run verify:windows-ci
npm run verify:apk-design
git diff --check
$env:VITE_APP_DESKTOP='1'; $env:VITE_APP_PLATFORM='desktop'; node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build
node e2e/windows-desktop-smoke.mjs
node scripts/build-windows.mjs --skip-web   # релизные волны
$env:HE_DESKTOP_EXECUTABLE='D:\BodyBuildHealth\dist-windows\win-unpacked\Health Engine.exe'; node e2e/windows-desktop-smoke.mjs
npm run diagnose:windows                    # на установленном приложении
```

Визуальный QA-прогон (W5-01/W5-60) — вне репозитория (скрипты и скриншоты в
`%TEMP%\opencode\qa-*`), результаты — таблицей в отчёте волны.

---

## Приложение A. Сводка «остаток → волна»

| Волна | Остатки (L#) / пункты мастер-плана |
|---|---|
| 0 | L20, L21 (часть), L22 (baseline), L27, L28, L37 |
| 1 | L02, L23, L25 (виджет масштаба/языка), L30, L31, L33, L34 (CSS/кит), L35, L38 (тема system); W4-06/10/11/12 (полировка) |
| 2 | L04, L05, L06, L07, L10, L24, L26, L32, L36; W2-06/08/09/10, W4-04/15 |
| 3 | L01 (Тренировки/Питание/Анализы/Риски/Фарма/БАДы/Health), L12, L03 (часть), L35 (Пульт); W2-03, W4-07/08 |
| 4 | L01 (Заметки/Календарь/Журнал/Коуч/Статьи/Магазин/Профиль/Настройки), L04 (dirty/title), L25; W4-09 |
| 5 | L08, L09, L11, L13, L14, L15, L16, L17, L18, L19, L29; W2-04/07/08, W3-01/04/05/06 |
| 6 | L03 (финал), L21, L22 (замеры); W4-12/13/16 |
| Внешние | X1–X7 (§11) |

## Приложение B. Карта экранов «сейчас → 3.0»

| Экран | Сейчас (desktop) | Цель 3.0 | Оболочка |
|---|---|---|---|
| Пульт | bento, фиксированная раскладка | hero + Today Dial, редактируемый bento, спарклайны, сводка недели, инсайты | `DesktopHome.tsx` + `desktop-home-layout.ts` |
| Тренинг | hub → legacy `TrainingScreen` | hub + дневник 2 кол., focus-логгер, аналитика | `DesktopTrainingWorkspace.tsx` |
| Питание | hub → legacy `NutritionScreen` | hub + дневник 2 кол., кольца, drawer приёма, reader рецептов | `DesktopNutritionWorkspace.tsx` |
| Анализы | hub → legacy `LabsScreen` | таблица + тренды + инспектор маркера + архив/отчёты | `DesktopLabsWorkspace.tsx` |
| Риски | hub → legacy `RiskScreen` | аналитика: KPI, механизмы/системы, отчёты | `DesktopRisksWorkspace.tsx` |
| Фарма | hub → legacy `PharmaScreen` | курс-таймлайн, приём, PK-графики, каталог | `DesktopPharmaWorkspace.tsx` |
| БАДы | hub → legacy `SupportScreen` | стек на сегодня, взаимодействия, дневник, каталог | `DesktopSupportWorkspace.tsx` |
| HealthHub | `HealthHub` (не в сайдбаре) | overview-шаблон + вход из сайдбара/палитры | `DesktopHealthHub.tsx` |
| Заметки | `NotesScreen` → `ProfileNotesTab` | 3-pane: папки/список + редактор + контекст/превью | `DesktopNotesWorkspace.tsx` |
| Календарь | `CalendarScreen` → `ProfilePlannerTab` | grid (месяц/неделя/день) + agenda + инспектор | `DesktopCalendarWorkspace.tsx` |
| Журнал | `JournalScreen` → `ProfileAthleteLogTab` | таблица + фильтры + инспектор + CSV | `DesktopJournalWorkspace.tsx` |
| AI-коуч | `CoachScreen` → `ProfileCoachTab` | список диалогов/подопечных + чат + контекст | `DesktopCoachWorkspace.tsx` |
| Статьи | `ArticlesScreen` | библиотека + reader 72ch (TOC/прогресс/шрифт/закладки) | `DesktopArticlesWorkspace.tsx` |
| Магазин | `MarketplaceScreen` | карточки/таблица + фильтры + сравнение | `DesktopMarketplaceWorkspace.tsx` |
| Профиль | `ProfileScreen_v2` + дневники | 2-колоночный workspace (секции + контент, синк/бэкап) | `DesktopProfileWorkspace.tsx` |
| Настройки | лист, 6 разделов | 2-колоночный лист, 9 разделов | `DesktopSettingsSheet.tsx` |
| Старт | 2 колонки | + рабочие пространства/подсказки Quick Capture, кит | `DesktopStart.tsx` |
| Command Center | палитра v2 | режимы, превью, действия, новые данные/команды | `DesktopCommandCenter.tsx` |
| Quick Capture | quick-палитра | Spotlight с грамматикой и undo | `DesktopQuickCapture.tsx` |
| Онбординг / «Что нового» | нет | тур 5–6 шагов; панель после обновления | `DesktopOnboarding.tsx`, `DesktopWhatsNew.tsx` |
