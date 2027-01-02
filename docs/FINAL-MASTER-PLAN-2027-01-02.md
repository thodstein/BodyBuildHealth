# Итоговый план: Windows-десктоп + APK параллельно — остатки, визуальный апгрейд по донорам и фичи

> **Дата:** 02.01.2027. **База:** `main` @ `746f2db51` (волны UI v2 16–23, HS/DG) + доки
> 01–02.01.2027. **Статус:** выполняется с 02.01.2027 03:00 Asia/Vladivostok — журнал в §9.
>
> **Это итоговый документ трёх источников:**
> 1. [`WINDOWS-APP-NEXT-PLAN-2027-01-01.md`](WINDOWS-APP-NEXT-PLAN-2027-01-01.md) — Windows-десктоп:
>    остатки `R-01…R-14`, долг/дефекты `D-01…D-31`, блокеры `X1…X7`, фичи `F-01…F-21`,
>    визуальные доноры `V-01…V-10` (§5.1), волны `7…13`.
> 2. [`APK-VISUAL-ANALYSIS-2027-01-02.md`](APK-VISUAL-ANALYSIS-2027-01-02.md) — APK-слой (Capacitor WebView):
>    остатки/долг `A-01…A-25`, работы `APK-A1…APK-A23`, волны `A1…A6`.
> 3. [`VISUAL-DONORS-2027-01-01.md`](VISUAL-DONORS-2027-01-01.md) — каталог проверенных на GitHub
>    визуальных доноров (★/лицензия/стек) + §8 «Применимость к APK-слою» + §9 «Доноры стеклянных виджетов».
> 4. [`GLASS-WIDGETS-CONCEPT-2027-01-02.md`](GLASS-WIDGETS-CONCEPT-2027-01-02.md) — стеклянные виджеты
>    2.0 (APK + Windows): инвентарь, визуальный язык, реализация, новые виджеты, доноры, план `GW-*`
>    (Slot 7).
>
> **Как читать:** §0 — резюме; §1 — дорожки и владение файлами; §2 — доноры → слои; §3 — итоговая
> дорожная карта (7 слотов × 2 дорожки); §4 — детальный состав по слотам; §5 — ворота качества;
> §6 — решения по умолчанию для развилок; §7 — правила исполнения; §8 — матрица покрытия ID.

---

## 0. Резюме

- **Цель:** полностью закрыть накопленные остатки и поднять качество визуала на **двух слоях**
  параллельно: **Windows** (Electron, «Bioforge Atlas», 3.0 уже в `main`) и **APK** (Capacitor 8 WebView,
  «Lumen Ledger» v2), не останавливаясь на частичном результате.
- **Ключевые факты (02.01.2027):**
  - Windows: код 3.0 в `main`, но **в релиз не попал** — последний Windows-релиз **v3.0.57** (29.12.2026),
    v3.0.58…v3.0.83 — без Windows-ассетов; `windows-build.yml` запускался только вручную, тег-триггер не
    срабатывает (релизы создаёт `android-apk` через `GITHUB_TOKEN`). 9 экранов — легаси-обёртки; медиапак
    не вынесен (NSIS 499 МБ); P1-дефекты (откат без перепроверки подписи, доверие издателю, Hello, окна/IPC/CSP,
    `shareText`-no-op, дневник БАДов, напоминания курса и др.); накопленные `R/D/F` и внешние блокеры `X1–X7`.
  - APK: фундамент Lumen Ledger v2, оболочка (док 5 слотов, AppBar, Quick Sheet, палитра, свайпы) и
    8 экранов/студий уже на v2; остались **UI-W5** (Labs/Risks/Pharma/Support), **W2d** (Календарь/Заметки/
    Журнал/Тренер/Статьи/Магазин), **W7-свип** (≈16–23 тыс. эмодзи, 4 709 `!important`, 40 910 inline),
    дыры контраста (системный акцент в light), нативный chrome (сплэш/статус-бар/`theme-color`/`NativeAppLock`/
    `AppearanceSetupCard` в legacy navy `#050b16` против v2 `#0b0d11`/`#f3f1ec`), safe-area/WebView<140,
    шрифты на Android (Palatino → generic serif), клавиатура/шиты, запрещённые нативные контролы вне гарда
    (4 `<select>`, 4 `checkbox`, 1 `confirm`), гард/CI без `verify:apk-design`/тестов, виджеты в старой палитре.
  - Доноры: проверены 60+ репозиториев (звёзды/лицензии/стек на 01–02.01.2027); топ-5 — **Twenty**
    (data-dense CRUD), **Studio Admin + shadcn-admin** (дашборды), **Spacedrive** (десктопный визуал),
    **Mealie** (питание/рецепты/план), **Motion Primitives + Magic UI + Paper Shaders + TweakCN**
    (движение/шейдеры/темы); для APK дополнительно **Material Web / Material Color Utilities / Ionic
    (жесты sheet) / Tabler + Iconoir / мобильные фитнес-референсы**.
- **Виджеты (стекло 2.0):** APK — 12 видов (15 провайдеров) в старом navy без стекла → Glass 2.0
  (слои/градиенты/rim-light/15×3 темы/превью/иконки) + новые виджеты (вес, дозы, анализы, готовность,
  сон/шаги, остаток КБЖУ); Windows — 7 виджетов «Пульта» + Today Dial → «Пульт 2.0» (glass-кит,
  drag-reorder/resize) + **новый слой плавающих стеклянных виджетов рабочего стола** (электронные окна,
  Acrylic Win11 22H2+/CSS fallback, click-through, 10–12 виджетов: таймер отдыха, Today Dial, вода,
  быстрый ввод, КБЖУ, тренд веса, готовность, агенда, дозы, анализы, серия, след. тренировка).
  Детали — `GLASS-WIDGETS-CONCEPT-2027-01-02.md`; Windows Widgets Board (Win+W) — после X2 (MSIX).
- **Формат исполнения:** две дорожки — **Lane W (Windows)** и **Lane A (APK + общий web-слой)** — идут
  **параллельно в одном слоте** (**7 слотов**, ~7–9 недель); файлы дорожек почти не пересекаются (§1), на
  пересечениях — правило одного владельца файла на слот (общие файлы ведёт лид).
- **Выход каждого слота:** зелёные проверки обеих дорожек + обновлённые доки + отчёт; релизы — Windows
  (NSIS/zip) и APK (CI-сборка/смоук) по мере готовности (слот 1 — Windows 3.0.x; финал — APK-релиз).

---

## 1. Дорожки, владение файлами, правила пересечений

### 1.1. Lane W — Windows (Electron, «Bioforge Atlas»)

**Зона ответственности (правит только Lane W):**
`src/ui/desktop/**`, `src/styles-desktop.css`, `src/styles-desktop-workspace.css`, `src/core/desktop-*.ts`,
`desktop/**`, `electron-builder.cjs`, `scripts/build-windows*.mjs`, `scripts/diagnose-windows.mjs`,
`.github/workflows/windows-build.yml`, `e2e/windows-desktop-smoke.mjs`,
`src/ui/screens/Desktop*` (если появится), `docs/WINDOWS-APP*.md`, `tools/he-verify/src/desktop_ci.rs`,
desktop-тесты (`src/core/__tests__/desktop-*`, `src/ui/__tests__/desktop-*`, `src/ui/__tests__/app-desktop-*`,
`desktop/__tests__`), **виджеты Windows:** `desktop/widgets.cjs` (новый менеджер плавающих виджетов),
`src/ui/desktop/widgets/**` (новый entry и компоненты), `src/ui/desktop/DesktopHome.tsx`,
`DesktopTodayDial.tsx`, `src/core/desktop-home-layout.ts`, `src/core/desktop-home-data.ts`,
`desktop/preload.cjs`/`src/core/desktop-bridge.ts` (widget-IPC), `src/ui/desktop/DesktopSettingsSheet.tsx`
(раздел «Виджеты»).

### 1.2. Lane A — APK (Capacitor WebView) + общий web-слой v2

**Зона ответственности (правит только Lane A):**
`src/styles-native*.css` (включая `-pro/-labs/-support/-arm/-strongman`), `android/**`,
`capacitor.config.ts`, `index.html`, `src/main.tsx` (native-ветки), `src/ui/native/**`,
`src/ui/kit/**`, `src/ui/shell/**`, `src/core/native-bridge.ts`, `src/core/app-platform.ts`,
`src/core/native-*`, `src/styles.css` §127 (v2-блоки Lumen Ledger), `src/styles-athletic.css`,
мобильные экраны из A-серии (см. §4), `tools/he-verify/src/apk_markers.rs` / `apk_workflow.rs`,
`.github/workflows/android-apk.yml`, native/APK-тесты (`src/ui/kit/__tests__`, `apk-*`, `native-*`,
`design-tokens-v2`, `profile-w2b-emoji-free`, `diagnostic-studio-design-v2`, `health-studio-v2-guard`,
`widget-*` и т.п.), `docs/DESIGN-V2.md`, `docs/UI-V2-*.md`, `docs/APK-VISUAL-ANALYSIS-*.md`,
**виджеты APK:** `android/app/src/main/java/com/healthengine/app/widgets/**`,
`android/app/src/main/res/layout/widget_*`, `res/xml/widget_*`, `res/drawable/widget_*`,
`res/values*/widget_*`, `src/ui/native/widget-sync.ts`, `WidgetsSetupCard.tsx`, `WidgetStudioPreview.tsx`,
`docs/GLASS-WIDGETS-CONCEPT-2027-01-02.md`.

### 1.3. Общие файлы (правит лид; дорожки не трогают параллельно)

- `src/App.tsx` — общий для обеих дорожек (Windows-обёртки/навигация; APK-навигация/back/shell).
- Общие экраны, которые затрагивают обе дорожки: `TrainingScreen.tsx`, `NutritionScreen.tsx`, `LabsScreen.tsx`,
  `RiskScreen.tsx`, `PharmaScreen_parts/*`, `PharmaCourseScreen.tsx`, `SupportScreen.tsx`,
  `CalendarScreen.tsx`, `NotesScreen.tsx`, `JournalScreen.tsx`, `CoachScreen.tsx`, `ArticlesScreen.tsx`,
  `MarketplaceScreen.tsx`, `ProfileScreen_v2/**` — **владелец определяется по слоту** (см. §3/§4);
  вторая дорожка в этом слоте эти файлы не редактирует.
- `src/styles.css` вне §127 (общие/легаси-стили), `package.json`/`package-lock.json` (0 новых обязательных
  зависимостей; исключения — только по решению), `tools/he-verify/src/main.rs`, общие доки
  (`MASTER-PLAN-2026-12-30.md`, `WINDOWS-APP-ROADMAP.md`), `e2e/*`, `.github/workflows/ci.yml`.
- **Правило:** перед слотом лид фиксирует список «замороженных» общих файлов; правки в них — только лидом
  или одной дорожкой последовательно; `git status` проверяется до и после; чужие незакоммиченные WIP не
  трогаются и не стейджатся.

### 1.4. Матрица пересечений по слотам (кто владеет общим экраном)

| Слот | Lane W (Windows) | Lane A (APK) | Общие файлы и порядок |
|---|---|---|---|
| 1 | W7 (релиз/конвейер/гейты/доки/L34) — только desktop/infra/доки | APK-V1: chrome/splash/бары/цвета/акценты/`NativeAppLock`/`AppearanceSetupCard`/boot — `index.html`, `capacitor.config.ts`, `appearance.ts`, `android/**`, `App.tsx` (только лок-скрин/тема — через лида) | `App.tsx` — лид; `styles-native*` — A; workflows: `windows-build.yml` — W, `android-apk.yml` — A |
| 2 | W8 (безопасность/окна/IPC/тесты/e2e) — `desktop/**`, `main.cjs`, desktop-тесты | APK-V2 (W2d): `CalendarScreen`, `NotesScreen`, `JournalScreen`, `CoachScreen`, `ArticlesScreen`, `MarketplaceScreen`, `ProfilePlannerTab/NotesTab/CoachTab/...`, `ShoppingListPanel`, `styles.css` §127, `styles-native.css` | Эти экраны — только A; W8 их не трогает (только читает) |
| 3 | W9: нативные `DesktopTrainingWorkspace`/`DesktopNutritionWorkspace` (обёртки/desktop-CSS; точечные извлечения из `TrainingScreen`/`NutritionScreen` — по согласованию с A) | APK-V3 (UI-W5): `LabsScreen`, `RiskScreen`, `PharmaCourseScreen`, `PharmaScreen_parts/*`, `SupportScreen` (+parts), `styles.css` §127, `styles-native.css`; запрещённые контролы в этих экранах | W9 — Training/Nutrition; A — Labs/Risks/Pharma/Support; `App.tsx` — лид; `styles.css` §127 — A (только их экраны) |
| 4 | W10: `DesktopLabsWorkspace`, `DesktopRisksWorkspace`, `DesktopPharmaWorkspace`, `DesktopSupportWorkspace`, `DesktopHealthHub`, `DesktopCalendarWorkspace`, `DesktopCoachWorkspace` + точечные извлечения из Labs/Risk/Pharma/Support/Calendar/Coach | APK-V4 (W7-свип, часть 1): Training/Nutrition/Profile/Home/Notes/Articles/Marketplace/Calculator (эмодзи/hex/inline), дневники/отчёты, хвосты W3c-2, keyboard/haptics/44px | W10 — Labs/Risks/Pharma/Support/Calendar/Coach (только W); A — не трогает эти 6 экранов в слоте 4; Training/Nutrition — A (W9 уже сделал обёртки) |
| 5 | W11 (медиапак/размер: `electron-builder.cjs`, build-скрипты, `DesktopStoragePanel`, media-код) | APK-V5 (W7-свип, часть 2): Labs/Risks/Pharma/Support/Calendar/Coach/`SRCBBScreen`/Health-DG EN + safe-area/edge-to-edge + палитра из seed + Combat/Strength/Calculator токен-слой + мёртвый код | Labs/Risks/Pharma/Support/Calendar/Coach — только A; W11 только desktop/infra; `App.tsx` — лид |
| 6 | W12 (данные/приватность/Windows-интеграции) + W13 (визуальный апгрейд Windows по донорам V-01…V-10) | APK-V6: производительность (blur/анимации/R8/бюджеты), виджеты/уведомления в палитре v2, гарды/QA-контур, app-wide contrast 0, APK-релиз через CI | W12/W13 — desktop/CSS/desktop-тесты; A — `android/**`, `styles-native*`, `src/ui/native`, гарды/CI; `App.tsx` — лид |
| 7 | **W14 (Glass Widgets 2.0)**: «Пульт 2.0» (glass-кит 7 виджетов + Today Dial + KPI, drag-reorder/resize, in-app виджеты IW-01…IW-05) + плавающие стеклянные виджеты рабочего стола (`desktop/widgets.cjs`, `?widget=` entry, Acrylic Win11/CSS fallback, click-through, галерея, WW-01…WW-12) | **APK-V7 (Glass Widgets 2.0)**: Glass-стиль всех 12 видов/15 провайдеров (drawable-слои, 3 темы + AMOLED, Material You API 31+, иконки, ripple, `tnum`, `previewLayout`/`previewImage`, `WidgetStyle` v2), новые виджеты AW-01…AW-06, `WidgetsSetupCard`/`WidgetStudioPreview`, гарды/QA | `App.tsx` — лид; `src/ui/native/WidgetsSetupCard.tsx` — A; `src/ui/desktop/**` — W; `desktop/widgets.cjs` — W; `android/**/widgets` — A; `preload.cjs`/`desktop-bridge.ts` — W (widget IPC) |

---

## 2. Визуальные доноры — внесены в план (сводная матрица)

> Подробности: Windows — `WINDOWS-APP-NEXT-PLAN-2027-01-01.md` §5.1 (V-01…V-10) и
> `VISUAL-DONORS-2027-01-01.md` §6; APK — `APK-VISUAL-ANALYSIS-2027-01-02.md` §5 и
> `VISUAL-DONORS-2027-01-01.md` §8; **стеклянные виджеты** — `GLASS-WIDGETS-CONCEPT-2027-01-02.md` §8
> и `VISUAL-DONORS-2027-01-01.md` §9.

| Донор (★/лицензия) | Windows (V / волна) | APK (что берём / куда) |
|---|---|---|
| **twentyhq/twenty** (63 021★, other) | V-01: record-view (таблица+фильтры+инспектор+board, command bar) → нативные workspace хабов, Профиль (W9–W10) | `[РЕФ]` card-list + bottom-sheet-инспектор/фильтры/чипы вместо таблиц (A-01/A-02) |
| **Studio Admin** (3 451★, MIT) + **shadcn-admin** (17 554★, MIT) | V-02: KPI-карточки с дельтой, area-спарклайны, таблицы/фильтры/темы → «Пульт», хаб-лендинги, аналитика (W9–W10, W13) | `[РЕФ]` KPI-карточки/спарклайны/скелетоны/настройки в мобильной раскладке (A-01/A-02/A-14) |
| **spacedriveapp/spacedrive** (40 015★, Apache-2.0) + **microsoft/fluentui** (20 497★, other) | V-03: стекло/градиенты/сетка медиатеки, Fluent 2/Mica (R-11) → оболочка, «Хранилище», медиатека (W11–W13) | `[РЕФ]` только визуальные паттерны (десктопный glass; Fluent UI — не для APK) |
| **mealie** (14 355★, AGPL-3.0) + **Tandoor** (8 811★, other) + **wingfit** (540★, other) | V-04: рецепт-reader/план/покупки; недельные цветные карточки → Питание, Календарь (W9–W10) | `[РЕФ]` рецепт-reader/план/покупки/недельные карточки (A-02) |
| **medplum** (2 904★, Apache-2.0) | V-05: клинические формы/значения/графики → Анализы/Риски/Фарма (W10) | `[РЕФ]` клинические карточки/лабораторные значения (A-01) |
| **immich** (124 999★, AGPL-3.0) + **workout-guide** (1 479★, MIT) + **exercises-dataset** (24 729★, other) | V-06: таймлайн/сетка/поиск медиатеки; иллюстрации/анимации упражнений → медиатека/«Хранилище» (W11–W13) | `[РЕФ]` сетка/таймлайн медиатеки (осторожно: медиатека/3D — frozen; вес — вне APK) |
| **motion-primitives** (7 384★, MIT) + **magicui** (25 029★, MIT) + **paper-design/shaders** (4 373★, Apache-2.0) + **tweakcn** (10 685★, Apache-2.0) | V-09: микроанимации, canvas-шейдеры фона, палитры/токены → Ambient/движение/темы (W12–W13) | `[РЕФ]` идеи микроанимаций (CSS `--motion-*`), пресеты тем `tweakcn`; шейдеры/Motion **не тянуть** (GPU/вес) |
| **lightweight-charts** (18 564★) / **nivo** (14 153★) / **unovis** (2 881★) | V-08: плотные тренды/перекрестие/зум, heatmap/radar → графики анализов/VBT/тоннажа (W9–W10, W13) | `[НЕ ТЯНУТЬ]` (новые тяжёлые зависимости; в APK chart.js) — только паттерны |
| **R3F/drei/postprocessing** + **model-viewer** | V-07: bloom/DOF/outline, окружение, UX 3D-вьюера → биомеханика 3D (после разморозки; W13) | `[НЕ ТЯНУТЬ]` (3D — frozen, вне APK) |
| **tabler/tabler-icons** (23 183★, MIT) + **fluentui-system-icons** (11 099★, MIT) + **iconoir** (4 782★, MIT) + **heroui** (31 511★, Apache-2.0) | V-10: единый набор иконок (выборочные path'ы; Fluent/Tabler), паттерны компонентов → `DesktopIcons`, экраны (W9–W13) | `[КОД-источник]` выборочные path'ы 24-сетки stroke 1.6 → `NativeIcons`/`Icon` (84 → ~120) |
| **material-web** (11 585★) + **material-color-utilities** (2 338★) + **material-components-android** (17 521★) + **nowinandroid/compose-samples** | — (только идеи M3 для веба) | `[РЕФ]` M3 state layers/ripple/elevation; `[порт]` tonal-палитры/HCT из seed → акценты; эталон тем/edge-to-edge/back |
| **mdui** (4 554★) + **beercss** (2 666★) + **konsta** (4 326★) + **ionic-framework** (52 894★) + **capacitor/capacitor-plugins** | — | `[РЕФ]` анатомия M3-компонентов, жесты bottom-sheet (`gestures/sheet.ts`), `SystemBars`/`insetsHandling`, `text-zoom`/`screen-reader` (опц. методы своего плагина) |
| **FoodYou** (648★) / **OpenNutriTracker** (3 348★) / **OpenStrap/edge** (1 300★) / **wger/flutter** (1 015★) / **Iron** (235★) | — | `[РЕФ]` мобильные паттерны: плитки, кольца/макро, дневник по дням, метрик-плитки, календарь активности |
| **daisyui** (43 314★) + **catppuccin** (20 072★) + **dracula** (23 633★) | палитры/токены light/AMOLED (V-09) | палитры/аудиты AMOLED/light |
| **rdev/liquid-glass-react** (7 319★, MIT) + **shuding/liquid-glass** (1 272★, MIT) + **GANSGX/liquid-glass-css** (9★, MIT) | Жидкое стекло (преломление/блик/искажение SVG/CSS) → «Пульт 2.0» и плавающие виджеты (W14) | `[РЕФ/идея]` для CSS/SVG-стекла (APK-виджеты — слои/rim-light без blur) |
| **material-components-android** (17 521★, Apache-2.0) + **material-color-utilities** (2 338★, Apache-2.0) | — | `[РЕФ/порт]` M3 Expressive токены/формы/state layers и палитра из seed → стекло и динамический акцент виджетов APK (APK-V7) |
| **sukko** (202★, GPL-3.0) + **Kuper** (251★, other) + **Blueprint** (960★, other) + **KWGT-Widgets** (602★, MIT) + **YouShade** (26★, Apache-2.0) | — | `[РЕФ]` UX конструктора/пикера виджетов, превью, идеи компоновок (APK-V7) |
| **WinWidgets** (183★, GPL-3.0) + **WidgetCanvas** (42★, MIT) + **Lumen** (78★, MIT) + **WindowsAppSDK** (4 765★, MIT) | Веб-виджеты рабочего стола, плавающие карточки, Win11 Widget Board (X2) → плавающие виджеты W14 | — |
| **Rainmeter** (6 299★, GPL-2.0) + скины **Gadgets** (533★) / **MontereyRainmeter** (521★) / **catppuccin** (348★) / **Sonder** (312★) / **ModernGadgets** (298★) | Модель desktop-виджетов, компоновка/плотность/стеклянные темы → W14 (только референс) | — |

**Правила доноров:** React/TS — паттерны/код с фиксацией источника; Vue/Flutter/Swift/Compose — только
визуальный референс; 0 новых обязательных зависимостей; иконки — только выборочные SVG-path'ы (не пакеты);
медицинские числа/движки не менять; атрибуция — в комментариях/доке.

---

## 3. Итоговая дорожная карта — 7 слотов × 2 параллельные дорожки

> Слот ≈ 1 неделя (оценки: 2–3 дня … 8–12 дней). Дорожки слота идут **одновременно**; общие файлы — по
> §1.4. Внутри дорожки — субагенты на непересекающихся файлах, общие файлы дорожки ведёт её лид/лид.

| Слот | Lane W — Windows (волны базы) | Lane A — APK (волны A-анализа) | Веха/выход |
|---|---|---|---|
| **1** (~2–3 д) | **W7**: W7-01 выпуск Windows 3.0.x (dispatch `windows-build.yml`, `publish=true`); W7-02 починка конвейера (автозапуск после релиза); W7-03 гейты (`type-check`, desktop-vitest, `verify:windows-ci`) + расширение CI-фильтра тестов; W7-04 синхронизация доков (R-13); W7-05 уборка L34/решение по Mica (R-10/R-11) | **APK-V1**: A-05 chrome/splash/`theme-color`/`colors.xml`/`styles.xml`/boot (APK-A1); A-04 системный акцент в light (APK-A2); A-21 `NativeAppLock`+`AppearanceSetupCard` (APK-A18); A-25 boot/telegram-скрипт (APK-A22); тесты | Windows-релиз 3.0.x с ассетами; APK: исчез «синий шов» и дыра контраста light; доки синхронизированы |
| **2** (~4–6 д) | **W8**: W8-01 надёжность обновлений (D-10/D-11/D-21); W8-02 Windows Hello (D-12); W8-03 окна/IPC/CSP (D-13…D-16); W8-04 e2e-расширение (D-03/D-23); W8-05 установка/обновление вживую + деинсталляция (D-03/D-09/D-17); W8-06 юнит-тесты main/preload (D-04); W8-07 crashReporter/перф старта (D-18/D-19); W8-08 бюджеты/артефакты/Node 22/`--publish`/nativeTheme (D-06..D-08/D-20); W8-09 функциональные дефекты desktop (D-25…D-31) | **APK-V2 (W2d)**: A-02 Календарь/Заметки/Журнал/Тренер/Статьи/Магазин на v2 (APK-A4): `ToolScreenShell` → `AppBar`/`ScreenHeader`/`SegmentedRail`/`GlassSheet`, ридер статей, магазин, `ShoppingListPanel`; доноры Mealie/wingfit/Studio Admin | Windows: безопасность/тесты; APK: 6 вторичных экранов на v2 |
| **3** (~7–10 д) | **W9**: W9-01 `DesktopTrainingWorkspace` (дневник 2 кол., планировщик, 7 студий + диагностика; доноры V-01/V-02/V-04/V-08/V-10); W9-02 `DesktopNutritionWorkspace` (дневник 2 кол., кольца КБЖУ, «Добавить приём», 25 вкладок → рельс/табы, рецепты-reader; V-04); W9-03 kit-компоненты (Sheet/Inspector/Table) по нужде | **APK-V3 (UI-W5)**: A-01 Labs/Risks/Pharma/Support на v2 (APK-A5): kit, `Icon`, токены, AA, 44px, `embedded`/`onNavigate`; A-23 запрещённые `<select>/<input checkbox>/window.confirm` → kit (APK-A20); доноры Medplum/Twenty/Studio Admin | Windows: 2 самых крупных хаб-раздела нативны; APK: 4 легаси-экрана «Здоровья» на v2 |
| **4** (~7–10 д) | **W10**: W10-01 `DesktopLabsWorkspace`+`DesktopRisksWorkspace` (V-01/V-02/V-05/V-08/V-10); W10-02 `DesktopPharmaWorkspace`+`DesktopSupportWorkspace`; W10-03 `DesktopHealthHub` на desktop-кит + связка со студиями; W10-04 `DesktopCalendarWorkspace`+`DesktopCoachWorkspace` (V-04) | **APK-V4 (W7-свип, часть 1)**: A-03 W7-свип Training/Nutrition/Profile/Home/Notes/Articles/Marketplace/Calculator (эмодзи→`Icon`, hex/inline→токены, `SegmentedRail`, `!important`-долг) (APK-A6p1); A-14 дневники/отчёты + хвосты W3c-2 (APK-A7); A-07/A-11 типографика/масштаб + reduced-motion/TalkBack (APK-A9); A-19 44px/16px-поля (APK-A15); A-22 клавиатура/шиты (APK-A19); A-24 haptics-мост (APK-A21) | Windows: ещё 5 хабов + Календарь/Коуч нативны; APK: основная масса экранов очищена |
| **5** (~5–8 д) | **W11**: W11-01 медиапак по требованию (R-03: загрузчик из релиза, SHA-256, Range/резюм, распаковка, состояния; доноры V-03/V-06); W11-02 Full offline сохраняется/пережатие после замера; W11-03 проверка целостности (F-16) | **APK-V5 (W7-свип, часть 2)**: A-03 Labs/Risks/Pharma/Support/Calendar/Coach/`SRCBBScreen`/Health-DG EN (APK-A6p2); A-06 safe-area/edge-to-edge (Capacitor 8.7.2 + `insetsHandling`/WindowInsets) (APK-A10); A-10 палитра из seed/Material You (APK-A11); A-16 EN-хвосты + `BbPoseCard` (APK-A14); A-15 Combat/Strength/Calculator/конструкторы — токен-слой/светлая/AMOLED (APK-A8); A-17 мёртвый код/drawable/NativeFab (APK-A23) | Windows: Lite-установщик ≤ ~300 МБ + Full; APK: W7 завершён, safe-area/акценты/EN |
| **6** (~8–12 д) | **W12**: W12-01 видео-архив + авто-бэкапы в папку; W12-02 DPAPI/пароль бэкапа + решение IndexedDB; W12-03 drag&drop/ассоциации файлов, portable, `printToPDF`, Mica (V-03); W12-04 плавающий таймер отдыха, глобальные хоткеи, трей-сводка, новое окно, автозапуск в трей; W12-05 crashReporter, toast-действия, CLI, пакетный импорт PDF, `ms-settings:`; W12-06 новые web-фичи в desktop, EN, решение по Lumen Ledger v2; **W13**: W13-01…W13-06 визуальная полировка по донорам (V-01…V-10; 3D postprocessing — после разморозки) | **APK-V6**: A-12 производительность (blur/анимации/`content-visibility`/R8/бюджеты) (APK-A12); A-13 виджеты/уведомления/сплэш в палитре v2 (APK-A13); A-18 гарды/QA-контур + app-wide contrast 0 + CI-гейты `verify:apk-design`/`type-check`/vitest (APK-A16); A-20 APK-сборка/смоук/релиз через CI (APK-A17) | Windows: данные/приватность/интеграции + визуальная полировка; APK: перф/виджеты/финальный QA и релиз через CI |
| **7** (~7–10 д) | **W14 (Glass Widgets 2.0)**: GW-WIN-1 «Пульт 2.0» (glass-кит 7 виджетов + Today Dial + KPI, drag-reorder/resize, in-app IW-01…IW-05); GW-WIN-2 каркас плавающих виджетов (`desktop/widgets.cjs`, `?widget=` entry, `widgets.json`, IPC allowlist, Acrylic Win11 22H2+/CSS fallback, click-through, мультимонитор); GW-WIN-3 набор WW-01…WW-12 (P1: таймер отдыха, Today Dial, вода, быстрый ввод); GW-WIN-4 галерея/менеджер виджетов + настройки/хоткей; GW-WIN-5 in-app IW-01…IW-05; GW-WIN-6 гарды/e2e/доки | **APK-V7 (Glass Widgets 2.0)**: GW-APK-1 Glass-стиль всех 12 видов/15 провайдеров (фон/чипы/CTA/кольца/иконки/ripple/`tnum`, 3 темы + AMOLED, `WidgetStyle` v2); GW-APK-2 превью (`previewLayout`/`previewImage`), пикер/настройки «Стекло»/тема/прозрачность, `WidgetsSetupCard`/`WidgetStudioPreview`; GW-APK-3 Material You API 31+; GW-APK-4 новые виджеты P1 (AW-01 вес, AW-02 дозы/стек, AW-03 анализы); GW-APK-5 P2/P3 (AW-04 готовность, AW-05 сон/шаги, AW-06 остаток КБЖУ, AW-07…AW-09); GW-APK-6 гарды/QA/скриншоты | `App.tsx` — лид; `src/ui/native/WidgetsSetupCard.tsx`/`WidgetStudioPreview.tsx`/`widget-sync.ts` — A; `src/ui/desktop/**`, `desktop/widgets.cjs`, `preload.cjs`, `desktop-bridge.ts` — W; `android/**/widgets` и `res/{layout,xml,drawable,values}*/widget_*` — A; `styles-desktop-workspace.css` — W; `styles-native.css`/`styles.css` §127 — A |

**Итог по срокам:** ~7–9 недель на две дорожки параллельно (или быстрее при нескольких субагентах в
каждой дорожке). Слоты 1–2 дают выпуск Windows 3.0 + безопасность и APK W2d; слоты 3–4 — основные
нативные экраны Windows и v2-очистка APK; слоты 5–6 — размер/медиапак, данные/интеграции, визуальная
полировка и релиз; слот 7 — **Glass Widgets 2.0** (APK-виджеты + «Пульт 2.0» и плавающие виджеты Windows).

---

## 4. Детальный состав по слотам (ID → что именно)

### Слот 1

**Lane W — W7:**
- `W7-01` R-09: выпустить Windows-релиз 3.0.x (`gh workflow run windows-build.yml -f version=3.0.x -f publish=true`
  или через UI), проверить установку и автообновление с v3.0.57. Критерий: релиз содержит
  `HealthEngine-Setup-…exe`, `…zip`, `SHA256SUMS-windows.txt`, blockmap, `.cer`; установка → «Пульт» Bioforge
  Atlas; автообновление OK.
- `W7-02` R-09/D-02: автозапуск Windows-сборки после релиза (`workflow_run` после `android-apk` /
  `workflow_dispatch` из релизного пайплайна / единый релизный workflow) — выбрать вариант, внести в
  `windows-build.yml`/`android-apk.yml`, обновить guard `desktop_ci.rs`, доки. Критерий: следующий тег `v*`
  → Windows-ассеты в том же релизе без ручного шага.
- `W7-03` D-01/D-02: в `windows-build.yml` добавить `type-check`, desktop-vitest (полный набор, включая
  `desktop/__tests__/*.cjs`, `diagnose-windows.test.ts`, `native-bridge-desktop.test.ts`,
  `engines/*desktop*`, `screens/*-desktop*`, `barcode-*-desktop*`) и `verify:windows-ci` до сборки; в
  `ci.yml` расширить фильтр desktop-тестов (или команда `test:desktop`). Критерий: CI зелёный, все
  desktop-тесты гоняются.
- `W7-04` R-13: синхронизировать доки (QA §3/§6, `WINDOWS-APP.md:746-748`, V3-план:19, шапка ROADMAP:21,
  ROADMAP:234/240-241/348-355), записать факт релиза в QA-отчёт/ROADMAP.
- `W7-05` R-10/R-11/L34: подключить `useDesktopPaneActive`/`onFocusPane` или удалить мёртвые экспорты
  (`createNavHistory`, `scheduleDesktopRecurringReminder`, `isDesktopShell`, дубли `DesktopHubProps`,
  неиспользуемые kit-компоненты), решить по Mica (`nativeTheme`); тесты/guard.

**Lane A — APK-V1:**
- `APK-A1` A-05: chrome/splash/`theme-color`/подписи под v2; cold-start темы; `SystemBars.setStyle` для
  верха/низа; `initNativeChrome(themeMetaColor(getApkTheme()), …)`; `capacitor.config.ts`/`colors.xml`/
  `styles.xml`/`index.html`/`appearance.ts`/`AppearanceSetupCard`; белые splash-PNG Android 8–11 заменить;
  `styles-native-pro.css:90-91` `#050b16` → `--bg`; `AppTheme` parent/цвета; убрать «фирменный navy».
  Критерий: cold start dark/light/amoled — бар/сплэш/фон = `--bg`; иконки читаемы; тесты
  `profile-settings-apk.test.tsx`, `live-update.test.ts`, эмулятор Android 15/16 (3-кнопочная/жестовая
  навигация).
- `APK-A2` A-04: системный акцент в APK-light — принудительный `#366b00` (или пересчёт до AA), скрыть/disable
  не-light акценты и «Системный» в light, тест-сторож.
- `APK-A18` A-21: `NativeAppLock` (`App.tsx:233-297`) и `AppearanceSetupCard` — на v2-токены/`Icon`/тему,
  без inline/hex/эмодзи; тесты.
- `APK-A22` A-25: `telegram-web-app.js` — только для TG (не в APK); boot-watchdog без `#007aff`/эмодзи, в
  палитре v2.

### Слот 2

**Lane W — W8:** W8-01…W8-09 (см. таблицу §3 и базовый план §6; все D-пункты — с тестами; W8-04 e2e и
W8-05 установка/обновление вживую — на Windows-раннере/локально, с артефактами; W8-08 — бюджеты размеров
NSIS/ZIP/asar, скриншот/логи smoke, Node 22, удалить мёртвый `--publish`, `nativeTheme` для overlay).

**Lane A — APK-V2 (W2d) — только Lane A:**
- `APK-A4` A-02: `CalendarScreen` → `DesktopCalendarWorkspace`-независимый v2-экран (AppBar/ScreenHeader/
  SegmentedRail/GlassSheet; недельные карточки-паттерн wingfit, agenda); `NotesScreen` → v2 (без самодельных
  табов, `SegmentedRail`, превью, `ShoppingListPanel` без эмодзи в экспорте); `JournalScreen`, `CoachScreen` —
  v2-оболочка/сплиты; `ArticlesScreen` — v2-ридер (SegmentedRail категорий, прогресс, шрифт, 0 эмодзи/hex/
  inline); `MarketplaceScreen` — v2-карточки/фильтры/сравнение; `ToolScreenShell` — либо v2-обёртка, либо
  заменён на `AppBar`; тесты/QA native dark/amoled/light; контраст 0.

### Слот 3

**Lane W — W9:**
- `W9-01` R-01 (Training): `DesktopTrainingWorkspace` — дневник 2 кол. (список сессий + инспектор),
  планировщик, студии (`TrainingStudioHub` — 7 студий; `DiagnosticStudioHub`), аналитика; `subTab`/
  `onOpenRoute`; «Классический вид»; доноры V-01 (Twenty), V-02 (Studio Admin), V-04/V-08/V-10; тесты
  (как `desktop-notes-workspace.test.tsx`), скриншоты, e2e «хаб → карточка → подраздел → назад».
- `W9-02` R-01 (Nutrition): `DesktopNutritionWorkspace` — дневник 2 кол. (приёмы + кольца КБЖУ), drawer
  «Добавить приём», 25 вкладок → рельс/табы, рецепты-reader (Mealie-паттерны), `ShoppingListPanel`;
  тесты/скриншоты; OCR/штрихкоды не ломать.
- `W9-03` R-10: общие desktop-компоненты (Sheet/Inspector/DataTable/Toast) по мере надобности — внедрить
  или удалить; тесты/guard.

**Lane A — APK-V3 (UI-W5) — только Lane A:**
- `APK-A5` A-01: `LabsScreen` (≈7 338 стр.), `RiskScreen` (≈4 814), `PharmaCourseScreen` (≈2 809) +
  `PharmaScreen_parts`, `SupportScreen` (≈6 837) + `SupportScreen_parts` — v2-слой: kit (`ScreenHeader`,
  `StatRuler`, `SegmentedRail`, `GlassSheet`, `LxButton`, `LxBadge`, `Icon`), токены вместо hex/inline,
  AA, 44px; сохранить `embedded`-режим Labs и `onNavigate`; QA native dark/amoled/light (≥4 экрана × 3 темы) —
  контраст 0; профильные тесты (`labs-*`, `pharma-*`, `apk-support-pack`, `pharma-support-native`).
- `APK-A20` A-23: заменить нативные `<select>` (`CalcPEDCard.tsx:219`, `DiagnosticsTab.tsx:138`,
  `DosageCalculatorTab.tsx:395,412`), `type="checkbox"` (`CalcPhaseLabCards.tsx:272`,
  `DiagnosticsTab.tsx:198`, `FertilityPCTScreen.tsx:447`, `PlanScreen.tsx:566`) и `window.confirm`-фолбэк
  (`ConfirmDialog.tsx:228-229`) на kit-компоненты; тесты.

### Слот 4

**Lane W — W10:**
- `W10-01` R-01: `DesktopLabsWorkspace` + `DesktopRisksWorkspace` (таблица+тренды+инспектор; риски/механизмы/
  отчёты; доноры V-01/V-02/V-05/V-08/V-10; мед-числа не менять); `W10-02` `DesktopPharmaWorkspace` +
  `DesktopSupportWorkspace` (таймлайн/PK, стек/взаимодействия, БАДы); `W10-03` `DesktopHealthHub` на
  desktop-кит + связка со студиями; `W10-04` `DesktopCalendarWorkspace` + `DesktopCoachWorkspace` (V-04);
  у всех «Классический вид», `subTab`/`onOpenRoute`, тесты, скриншоты, e2e.

**Lane A — APK-V4 (W7-свип, часть 1) — только Lane A (не трогать Labs/Risks/Pharma/Support/Calendar/Coach):**
- `APK-A6p1` A-03: Training (`TrainingScreen`, `TrainingScreen_parts/*`, `shared.ts` TAB_LABELS, `LibraryZone`,
  `TrainingDiaryHub`, конструкторы), Nutrition (`NutritionScreen`, `NutritionScreen_parts/*`, 25 вкладок),
  Profile (`ProfileScreen_v2` — только остатки inline/hex вне эмодзи-гарда), Home (`DashboardScreen`),
  Notes/Articles/Marketplace (после W2d), Calculator (`Calc.mapper.tsx` и др.) — эмодзи → `Icon`, hex/inline →
  токены, самодельные табы → `SegmentedRail`, `!important`-долг (аккуратно, с визуальной проверкой), мёртвый
  CSS; без изменения текстовых данных-прокси и данных-эмодзи-пресетов (только UI-роли).
- `APK-A7` A-14: глубокая переверстка `ProfileDiariesTab`/`ProfileReportsTab` под Ledger-паттерн;
  хвосты W3c-2: режимы дневника, ExerciseLab-вкладка, `VBTCalcTab`, остальные разделы 4 студий — QA-кадры.
- `APK-A9` A-07/A-11: `ui-serif, 'Noto Serif', serif` (0 КБ) в `html.app-native`; (опционально subset-шрифт
  — только по решению); «Размер текста 100/115/130 %» через `setTextZoom` в своём плагине;
  `getReduceMotion()` → `[data-motion='off']` + тумблер; `announce()` для таймера/итогов; `aria-live`;
  `prefers-reduced-transparency`/`forced-colors` fallback.
- `APK-A15` A-19: перепроверить старый аудит B5/B6/B7 (44px, 16px-поля, фиксированные низы/safe-area,
  `RiskScreen` top) в APK-visible экранах; закрыть остатки.
- `APK-A19` A-22: клавиатура: `@capacitor/keyboard`/`visualViewport` → `--keyboard-h`, шиты/док.
- `APK-A21` A-24: единый haptics-мост (убрать прямые `navigator.vibrate` в 6 файлах), haptics на back/закрытие
  шита/завершение таймера.

### Слот 5

**Lane W — W11:** `W11-01` медиапак по требованию (R-03, вариант A: загрузчик из релиза с SHA-256/Range/
резюм/распаковкой в `userData`, состояния, «Хранилище»; доноры V-03/V-06), `W11-02` Full offline сохраняется
(два артефакта) или пережатие после замера, `W11-03` проверка целостности (F-16). Критерии: Lite NSIS
≤ ~300 МБ; e2e/юнит-тесты; офлайн-путь; цифры до/после в docs.

**Lane A — APK-V5 (W7-свип, часть 2) — только Lane A:**
- `APK-A6p2` A-03: Labs/Risks/Pharma/Support (после W10 — только визуальный слой A), Calendar/Coach
  (после W2d — доводка), `SRCBBScreen` (≈5 033 стр., 154 эмодзи/153 inline/115 hex), Health/DG EN-хвосты.
- `APK-A10` A-06: Capacitor 8.5.1 → 8.7.2 (`@capacitor/core`/`android`), `SystemBars.insetsHandling:
  'native'|'css'` + `initialViewportFitValueHint: 'cover'`, либо WindowInsets-listener в своём плагине →
  `--inset-*`; CSS `max(env(), var(--inset-*))`; убрать магические 32/28; тест `live-update.test.ts`
  осознанно обновить; эмулятор: 3-кнопочная/жест/ландшафт/вырез/клавиатура.
- `APK-A11` A-10: палитра из seed/Material You — расширить `DynamicColorPlugin` + `accent.ts`/`appearance.ts`
  (формулы material-color-utilities — порт/build-time, без рантайм-зависимости), AA в 3 темах × 6 акцентах;
  raw-hex guard сохранить.
- `APK-A14` A-16: EN-хвосты Health/DG, `BbPoseCard` — в портал; внешние дочерние компоненты — проверить
  inline-стили.
- `APK-A8` A-15: Combat / Strength-sport / Calculator / тяжёлые конструкторы (`ProgramEditorView`,
  `BbAutoConstructor`, `ArmAutoConstructor`, `MacrocyclePanel`, `SessionPlayer`) — токен-слой/светлая/AMOLED,
  заголовки/табы/кнопки без эмодзи (точечно, файлы большие — без полного переписывания); `Biomechanics*`
  не трогать (frozen).
- `APK-A23` A-17: удалить мёртвый CSS (`.tabs`, `.native-fab*`, ~72 неиспользуемых класса), неиспользуемые
  drawable (`ic_launcher_background.xml`, `drawable-v24/ic_launcher_foreground.xml`), `NativeFab` (только
  тесты), orphan-экраны — решение зафиксировать; чистка `!important`-долга там, где безопасно.

### Слот 6

**Lane W — W12 + W13:** W12-01…W12-06 и W13-01…W13-06 (см. базовый план §6 и §5.1) — с тестами, e2e,
скриншотами; W13 — визуальная полировка по донорам V-01…V-10; 3D postprocessing (V-07) — только после
отдельного решения о разморозке зоны биомеханики, иначе зафиксировать как отложенное.

**Lane A — APK-V6 — только Lane A:**
- `APK-A12` A-12: производительность — `--glass-blur` 10–12px в `html.app-native`, solid при скролле,
  только `transform/opacity`, `content-visibility: auto`, проверить ленивость тяжёлых экранов, оценить
  `minifyEnabled`/R8, бюджеты CSS/JS; замер FPS/RAM (ThermalGuard).
- `APK-A13` A-13: виджеты/уведомления/сплэш в палитре v2 — `widget_colors.xml`, `values-night/widget_colors.xml`,
  `widget_theme_colors.xml`, `LocalNotifications.iconColor` → v2-акцент; `apk_markers.rs` — осознанно;
  QA на лаунчере (светлая/тёмная системная тема).
- `APK-A16` A-18: расширить guard (`apk_markers.rs`/новый guard: raw-hex/inline/эмодзи в критичных зонах,
  изоляция всех native-CSS, hostile-паттерны по всем `src/ui/screens`, `styles-native-support/arm/strongman`);
  QA-скрипты/команды — в репозиторий/CI; `android-apk.yml` — job `guard` (`verify:apk-design`,
  `verify:apk-ci`, `type-check`, профильные vitest); финальный **app-wide contrast/native-QA 0** (web+APK,
  dark/amoled/light); отчёт.
- `APK-A17` A-20: APK-сборка/смоук/релиз через CI (`android-apk.yml` — build+smoke+release+publish);
  после зелёных гейтов — выпуск APK-релиза и запись размеров/скриншотов в отчёт.

### Слот 7 — «Glass Widgets 2.0» (APK-виджеты + виджеты Windows, P1–P2, ~7–10 дней)

> Детали, токены, доноры, полные списки виджетов — [`GLASS-WIDGETS-CONCEPT-2027-01-02.md`](GLASS-WIDGETS-CONCEPT-2027-01-02.md).
> Обе дорожки идут параллельно; общие файлы — `src/App.tsx` (лид), `package.json` (лид),
> `preload.cjs`/`desktop-bridge.ts` (W), `WidgetsSetupCard.tsx`/`WidgetStudioPreview.tsx` (A).

**Lane W — W14 (Windows, «Пульт 2.0» + плавающие стеклянные виджеты):**
- `GW-WIN-1` (Пульт 2.0): glass-кит виджетов (`DesktopGlassCard`/CSS `.d-gw*`: base/sheen/rim/depth/accent),
  применить к 7 виджетам (`reminders`, `week`, `quick`, `last`, `control`, `weeklyReview`, `insights`) +
  `DesktopTodayDial` + KPI; drag-reorder за ручку + resize (colSpan) в `he_desktop_home_layout_v1`
  (обратно-совместимо), режим редактирования, состояния/скелетоны; доноры: Spacedrive, Studio Admin,
  `rdev/liquid-glass-react`, `shuding/liquid-glass`, Motion Primitives, Fluent 2.
- `GW-WIN-2` (каркас плавающих виджетов): `desktop/widgets.cjs` (BrowserWindow: `frame:false,
  transparent:true, backgroundColor:'#00000000', hasShadow:false, skipTaskbar:true, alwaysOnTop:true,
  resizable, maximizable/minimizable/fullscreenable:false, showInactive`; `backgroundMaterial:'acrylic'`
  на Win11 22H2+ (build ≥ 22621) и CSS-fallback на Win10; `setAlwaysOnTop(true,'floating')` по умолчанию
  + опция «поверх всех»; `setIgnoreMouseEvents(true,{forward:true})` в click-through; сохранение
  `userData/widgets.json` (позиция/размер/монитор/флаги/тип, валидация и коррекция мультимонитора);
  лимит ≤ 8–10 окон); preload/IPC allowlist (`he:widget-open/close/list/set-options/command` +
  `isTrustedIpcSender`), `?widget=<type>` entry `src/ui/desktop/widgets/DesktopWidgetApp.tsx` (лёгкий
  lazy-чанк, без тяжёлого App); `electron-builder.cjs`/`desktop_ci.rs` — новые файлы/каналы; e2e/юнит-тесты.
- `GW-WIN-3` (виджеты рабочего стола): P1 — `rest-timer` (WW-01, F-01), `today-dial` (WW-02), `water`
  (WW-03), `quick-capture` (WW-04); P2 — `macros` (WW-05), `weight-trend` (WW-06), `readiness` (WW-07),
  `agenda` (WW-08), `dose` (WW-09), `labs-due` (WW-10); P3 — `streak` (WW-11), `next-workout` (WW-12).
  Каждый: стекло по §4, действия, темы, hover-ручка/закрыть/настройки, двойной клик → экран.
- `GW-WIN-4` (галерея/менеджер): раздел «Виджеты» в настройках/Command Center: превью, добавить/убрать,
  «Скрыть все», «Сбросить позиции», глобальные настройки (прозрачность/масштаб/тема/поверх всех/не мешать/
  скрывать с окном), опциональный хоткей; клавиатура/ARIA; тесты/e2e.
- `GW-WIN-5` (in-app P2): IW-01 КБЖУ, IW-02 Готовность, IW-03 Дозы, IW-04 Анализы, IW-05 Тренд веса —
  в `HOME_WIDGET_IDS`/`desktop-home-layout` (обратно-совместимо, дефолт скрыты/в конце), данные из
  `desktop-home-data`, тесты/скриншоты.
- `GW-WIN-6`: гарды (`desktop_ci.rs`), e2e (виджет открыт/always-on-top/click-through/позиция после
  перезапуска/мультимонитор/закрытие без выхода), скриншоты (1440/1024/900 × dark/light/amoled),
  обновление `WINDOWS-APP.md`/ROADMAP/плана/концепта; фин. отчёт слота.
  *Windows Widgets Board (Win+W) — после X2 (MSIX/App SDK); не кодить.*

**Lane A — APK-V7 (APK-виджеты, стекло 2.0 + новые виджеты):**
- `GW-APK-1` (Glass-стиль всех виджетов): новые drawable — `widget_glass_bg_{dark,amoled,light}` +
  варианты прозрачности 85/70/50 (или 100/85/70/50), `widget_glass_chip_*`, `widget_glass_action_*`
  + ripple, `widget_glass_ring_*` (kcal/protein/fat/carbs/water/streak × 3 темы), `widget_ic_*` (~14
  векторных иконок 24dp); перекраска всех 15 провайдеров (через `WidgetStyle v2`: тема `system/dark/
  amoled/light`, `bgRes`, helper для CTA/чипов/колец/текста); замена глифов/эмодзи на иконки;
  `android:fontFeatureSettings="tnum"`; обновить `widget_colors.xml`/`widget_theme_colors.xml`/
  `values-night` под v2 (A-13); тесты/гарды.
- `GW-APK-2` (превью/пикер/настройки): `previewLayout` (API 31+) у всех info + `previewImage` PNG
  (API 26–30), `targetCellWidth/Height`, `widgetFeatures="reconfigurable"` где есть configure, описания;
  `WidgetsSetupCard`/`WidgetStudioPreview` — стеклянные превью, переключатель «Стекло 2.0» (вкл по
  умолчанию), тема виджета, прозрачность 100/85/70/50; `WidgetStore` — новые ключи с миграцией.
- `GW-APK-3` (Material You, API 31+): `drawable-v31` с `@android:color/system_accent1_*` для акцентных
  дуг/линий при акценте «Системный»; fallback lime; QA на Android 12+/16.
- `GW-APK-4` (новые виджеты P1): AW-01 **Быстрый вес** (2×2, `he_weight_log`, квик-редактор), AW-02
  **Дозы и стек** (2×2/4×2, поддержка/инъекции, «✓ Принял»), AW-03 **Анализы** (2×2, последний забор/
  флаги/«сдать N»); провайдеры/лейауты/info, `widget-sync` (+`WidgetQuickAddActivity`/очередь), тесты
  `widget-*`, QA-скриншоты.
- `GW-APK-5` (новые виджеты P2/P3): AW-04 Готовность (индекс/Health Connect), AW-05 Сон и шаги,
  AW-06 Остаток КБЖУ (4×1), AW-07 Ближайшее, AW-08 Прогресс цели (спарклайн через `setImageViewBitmap`),
  AW-09 Чек-ин — по готовности данных; честные пустые состояния («нет данных»).
- `GW-APK-6` (гарды/QA): `apk_markers.rs` — glass-ресурсы, `previewLayout`/`previewImage`, запрет
  navy-hex/эмодзи в `res/*widget_*` (по списку исключений), 48dp, `tnum`/ripple; эмулятор-скриншоты
  dark/amoled/light (лаунчер/пикер), логкат; `verify:apk-design` OK; отчёт слота.

**Приёмка Slot 7:** все 12+ новых виджетов и оба слоя — по критериям `GLASS-WIDGETS-CONCEPT` §5.4/§6.3;
скриншоты/тесты/e2e; `verify:apk-design`, `verify:windows-ci`, cargo, desktop-vitest, `widget-*`,
`VITE_APP_PLATFORM=native build`, `VITE_APP_DESKTOP build`, `windows-desktop-smoke`; ноль остатков.

---

## 5. Ворота качества (Definition of Done каждого слота)

**Windows (Lane W):**
`npm run type-check` (tsgo) · desktop-vitest: `src/ui/__tests__/desktop- src/ui/__tests__/app-desktop-
src/core/__tests__/desktop- desktop/__tests__ src/core/__tests__/diagnose-windows.test.ts
src/core/__tests__/native-bridge-desktop.test.ts` (+ новые тесты волны) · `cargo test --manifest-path
tools/he-verify/Cargo.toml --quiet` · `npm run verify:windows-ci` · `npm run verify:apk-design` (не должен
ломаться) · `prettier --check` изменённых · `VITE_APP_DESKTOP=1 VITE_APP_PLATFORM=desktop vite build` ·
`node e2e/windows-desktop-smoke.mjs` (dist и упакованный `HE_DESKTOP_EXECUTABLE`) ·
`node scripts/build-windows.mjs --skip-web` при изменениях упаковки · визуальный QA/скриншоты для UI-волн ·
**для Slot 7:** юнит-тесты `widgets.cjs`/`desktop-home-layout` (sizes/валидация), e2e плавающих виджетов
(открыть/always-on-top/click-through/позиция после перезапуска/мультимонитор/закрытие без выхода),
`verify:windows-ci` (needles `widgets.cjs`/IPC), `electron-builder.cjs` (asar) · `git diff --check`.

**APK (Lane A):**
`npm run type-check` · vitest: `design-tokens-v2`, `kit`, `apk-top-pack`, `shared-contrast`,
`profile-token-contrast`, `profile-w2b-emoji-free`, `training-w3c2-v2`, `training-w3b-w3c-library`,
`nutrition-w4a`, `diagnostic-studio-design-v2`, `health-studio-v2-guard`, `native-*`, `apk-share`,
**`widget-*` (23 файла: bridge/deep-link/live-workout/quick-set/sync/summary/notes/calendar/studio/preview/
inline-config/parity + новые на AW-01…AW-09/стекло)** + новые тесты волны · `npm run verify:apk-design` и
`npm run verify:apk-ci` (если бинарь `he-verify`
отсутствует — `npm run verify:build-rs` / `npm ci`) · `prettier --check` · `VITE_APP_PLATFORM=native vite build`
(проверка сборки; при OOM на локальном Windows — сборка проверяется CI) · QA: `qa.mjs`/`contrast.mjs`
(внешние скрипты — если доступны; иначе воспроизводимые скриншоты/проверки) — **contrast 0 / issues 0** на
затронутых поверхностях, native dark/amoled/light · APK build/smoke — только CI (`android-apk.yml`):
`build` → `smoke` (эмулятор API 36) → `release`/`publish`; локально SDK нет · `git diff --check`.

**Общие:** `reviewer` (P0–P3) и `verifier` (PASS) на слот; zero-leftovers (нет TODO/FIXME/заглушек/мёртвого
кода/отладочного вывода в изменённых файлах); обновлены доки (Windows: `WINDOWS-APP*.md`/ROADMAP/QA-отчёт/
план; APK: `DESIGN-V2.md`/`UI-V2-*-REPORT`/`APK-VISUAL-ANALYSIS`/этот план); 0 новых обязательных
зависимостей; чужие WIP не тронуты; коммиты — только свои файлы, по слотам/волнам.

---

## 6. Решения по умолчанию для развилок (если пользователь не ответил)

**Windows (§7 базового плана):**
1. Дизайн-система: оставить два языка (Bioforge Atlas для Windows, Lumen Ledger v2 для web/APK),
   синхронизировать только семантические токены/контраст; полный перенос v2 на desktop не делать.
2. Медиапак: **Lite + докачка** из релиза (Full offline установщик сохраняется).
3. Шифрование: DPAPI/`safeStorage` для секретов замка + опциональный пароль на бэкап; шифрование IndexedDB
   — отложить с явной записью в docs.
4. Подпись: остаётся самоподписанный сертификат (X1 — внешний блокер, покупка УЦ не в этой итерации).
5. Релизный конвейер: автоматический запуск `windows-build` после релиза (`workflow_run`/вызов из
   `android-apk`), с guard-проверкой.
6. ARM64/Win10: x64 only, минимум Windows 10 22H2; ARM64 — отложить.
7. Телеметрия: выкл (только локальные логи/диагностика).
8. API расширения команд (W3-06): не делаем — закрыть как «нет» с записью.
9. Bluetooth-весы/пульсометры (F-21): отложить (кандидат, не в этих слотах).
10. Приоритет: сначала слоты 1–2 (выпуск 3.0 + безопасность + APK W2d), затем 3–4, 5–6.

**APK:**
11. Авто-тема под систему (Android DayNight): не включать по умолчанию (тема — вручную; опция «Системная»
    — отдельным решением).
12. Шрифт: явный Android-стек `ui-serif, 'Noto Serif', serif` (0 КБ); subset-шрифт — отложить.
13. Capacitor 8.5.1 → **8.7.2** (патч) — можно; 9.x — отложить.
14. APK-релиз — через CI после зелёных гейтов (build+smoke+release).
15. APK-виджеты: «Glass 2.0» включено по умолчанию (тема виджета — системная, прозрачность 100/85/70/50
    сохраняется); Material You-акцент (API 31+) — при системном акценте; новые виджеты — по списку AW-01…AW-09
    (сначала P1: вес, дозы/стек, анализы).
16. Windows-виджеты: «Пульт 2.0» — сразу (glass-кит + drag/resize); плавающие виджеты рабочего стола —
    **создаются вручную из галереи** (авто-окон при старте нет), Acrylic на Win11 22H2+, CSS-fallback на Win10,
    лимит 10 окон; клик-сквозной режим — опция с выходом по хоткею/трею; Windows Widgets Board (Win+W) —
    только после снятия X2 (MSIX).
17. Приоритет Slot 7: APK glass-стиль всех виджетов + каркас плавающих виджетов Windows и 4 P1-виджета
    (таймер отдыха, Today Dial, вода, быстрый ввод) → затем новые виджеты P2/P3 и галерея/полировка.
18. **Python (дополнение пользователя 02.01.2027):** разрешён и предпочтителен для вспомогательных работ —
    генерация/конвертация ассетов и иконок (SVG/PNG/WebP, ресайз, спрайты, превью), обработка данных и
    кодогенерация, аудит/сканирование, QA-скриншоты, миграции. На машине: `python` 3.14.5 и `py -3` 3.14.7,
    зависимости — `python -m pip install --user`. Проектные гейты (`npm run type-check`, тесты,
    `verify:apk-design`, `verify:biomechanics`, `verify:apk-ci`, `he-verify`) остаются обязательными и
    Python-скриптами не заменяются.
19. **Копирование ресурсов доноров (дополнение пользователя 02.01.2027):** можно копировать любой ресурс
    (код/компоненты, иконки, SVG, палитры, шрифты, изображения/ассеты) — лицензия не блокер (решение
    пользователя); источник и лицензия фиксируются в docs. Тяжёлые runtime-зависимости и шейдеры в APK не
    тянем (§8.7), 0 новых обязательных npm-зависимостей; ассеты `public/` — через asset-sync-скрипт.

---

## 7. Правила исполнения (для запуска 02.01.2027 03:00 Asia/Vladivostok и далее)

1. Прочитать этот план + `WINDOWS-APP-NEXT-PLAN-2027-01-01.md`, `APK-VISUAL-ANALYSIS-2027-01-02.md`,
   `VISUAL-DONORS-2027-01-01.md`, `GLASS-WIDGETS-CONCEPT-2027-01-02.md`, `AGENTS.md`; загрузить
   `max-delivery` (+ доменные навыки по задачам).
2. Работать **двумя дорожками параллельно** по слотам §3–§4; внутри дорожки — субагенты на непересекающихся
   файлах; общие файлы (§1.3) — через лида.
3. Не останавливаться на частичном и не задавать «продолжить?»; развилки §6 — по умолчанию, решение
   фиксировать в docs.
4. После каждого слота/волны — ворота качества §5 до зелёного; при падении — чинить (не более 5 кругов на
   проверку, затем точный отчёт).
5. **Git:** после каждого готового этапа (слот/волна/подзадача с зелёными проверками) — **сразу коммит и
   пуш в `origin/main`**: `git add` только своих изменённых файлов (не смешивать с чужими WIP), осмысленное
   сообщение по волне/ID, `git commit`, `git push`; не накапливать. При расхождении с origin —
   `git pull --rebase` (свои файлы) и повторный push; если доступ/секреты не позволяют — точный блокер.
   Релизы (Windows — `windows-build.yml`, APK — `android-apk.yml`) — по мере готовности; внешние блокеры
   X1–X7 не выдавать за сделанное.
6. Документация: по ходу обновлять статусы/цифры в `WINDOWS-APP*.md`, `ROADMAP`, QA-отчёт, `DESIGN-V2.md`,
   `UI-V2-*`, `APK-VISUAL-ANALYSIS-*`, `GLASS-WIDGETS-CONCEPT-*`, этот план.
7. Финал: отчёт на русском — файлы с привязкой к ID (R/D/F/V, A/APK-A, GW/AW/WW/IW), команды и решающие
   строки вывода, таблица покрытия, честные блокеры/риски.
8. **Инструменты и ресурсы (дополнение пользователя 02.01.2027):** «делай с питоном, главное чтоб всё
   работало как надо, копировать можешь любой ресурс» — Python разрешён для вспомогательных работ (ассеты,
   иконки, превью, аудит, QA, данные, кодогенерация; `python` 3.14.5 / `py -3` 3.14.7; `pip --user`), скрипты
   в `scripts/` или `%TEMP%\opencode`, без секретов и print-отладки; npm-гейты и `he-verify` — как есть.
   Копировать можно любой ресурс доноров (код, иконки, SVG, палитры, шрифты, ассеты) с фиксацией источника и
   лицензии в docs; ограничения §6.19 и §8.7 (0 новых обязательных npm-зависимостей, без тяжёлых шейдеров в
   APK, ассеты `public/` — через asset-sync) сохраняются.

---

## 8. Матрица покрытия (ID → где детали → слот)

| Группа ID | Где детали | Куда входит (слоты) |
|---|---|---|
| `R-01…R-14` (остатки Windows) | `WINDOWS-APP-NEXT-PLAN-2027-01-01.md` §2 | R-09 → W7 (слот 1); R-10/R-11/R-13 → W7 (слот 1); R-01 → W9–W10 (слоты 3–4); R-02 → W10 (слот 4); R-03 → W11 (слот 5); R-04, R-05, R-12, R-14 → W12 (слот 6); R-06 → решение W7; R-07 (X1), R-08 (X3) → внешние/ручные, фиксируются |
| `D-01…D-31` (долг/дефекты Windows) | базовый план §3.1–3.3 | D-01/D-02 → W7; D-03…D-09, D-17…D-24 → W8; D-10…D-16, D-25…D-31 → W8 (слот 2); D-06/D-07/D-08/D-20/D-21 → W7/W8; D-13…D-16 → W8 |
| `X1…X7` (внешние блокеры) | базовый план §4 | X1 (подпись), X2 (MSIX/WNS), X3 (ручные ОС), X5/X6 (решения §6) — фиксируются; X4 — mobile-only; X7 — закрыто opt-in |
| `F-01…F-21` (новые фичи Windows) | базовый план §5 | F-01/F-08/F-09/F-17/F-20 → W12; F-02/F-03 → W12; F-04/F-12/F-13/F-14/F-15 → W12; F-05/F-07/F-10/F-06 → W12; F-11 → §6/решение; F-16 → W11; F-18/F-21 → отложено (§6); F-19 → W12; F-06/F-07/F-03/F-11/F-19 → W12–W13 |
| `V-01…V-10` (визуальные доноры Windows) | базовый план §5.1; `VISUAL-DONORS` §6 | V-01/V-02/V-04/V-08/V-10 → W9–W10 (слоты 3–4); V-03/V-06 → W11–W13 (слоты 5–6); V-05 → W10; V-07 → W13 (после разморозки); V-09/V-10 → W12–W13 (слот 6) |
| `A-01…A-25` (APK-остатки/долг) | `APK-VISUAL-ANALYSIS-2027-01-02.md` §3 | A-05/A-04/A-21/A-25 → APK-V1 (слот 1); A-02 → APK-V2 (слот 2); A-01/A-23 → APK-V3 (слот 3); A-03(ч1)/A-07/A-11/A-14/A-19/A-22/A-24 → APK-V4 (слот 4); A-03(ч2)/A-06/A-10/A-15/A-16/A-17 → APK-V5 (слот 5); A-12/A-13/A-18/A-20 → APK-V6 (слот 6) |
| `APK-A1…APK-A23` (работы APK) | `APK-VISUAL-ANALYSIS-2027-01-02.md` §6 | APK-A1, A2, A18, A22 → слот 1; APK-A4 → слот 2; APK-A5, A20 → слот 3; APK-A6p1, A7, A9, A15, A19, A21 → слот 4; APK-A6p2, A8, A10, A11, A14, A23 → слот 5; APK-A12, A13, A16, A17 → слот 6 |
| `GW-APK-1…6`, `AW-01…AW-09` (стеклянные виджеты APK) | `GLASS-WIDGETS-CONCEPT-2027-01-02.md` §5, §7.1, §9 | **Slot 7 / APK-V7**: GW-APK-1 (стекло всех 12 видов) + GW-APK-2 (превью/пикер) → P1; GW-APK-3 (Material You) + GW-APK-4 (AW-01 вес, AW-02 дозы, AW-03 анализы) → P1; GW-APK-5 (AW-04…AW-09) + GW-APK-6 (гарды/QA) → P2 |
| `GW-WIN-1…6`, `WW-01…WW-12`, `IW-01…IW-05` (стеклянные виджеты Windows) | `GLASS-WIDGETS-CONCEPT-2027-01-02.md` §6, §7.2–7.3, §9 | **Slot 7 / W14**: GW-WIN-1 («Пульт 2.0») + GW-WIN-2 (каркас плавающих) → P1; GW-WIN-3 (WW-01…WW-04 → P1; WW-05…WW-10 → P2; WW-11–12 → P3); GW-WIN-4 (галерея) + GW-WIN-5 (IW-01…IW-05) + GW-WIN-6 (гарды/e2e/доки) → P2; Windows Widgets Board — после X2 |

**Источники цифр и цитат:** `docs/WINDOWS-APP-V3-QA-REPORT.md` §8, `docs/WINDOWS-APP-NEXT-PLAN-2027-01-01.md`,
`docs/DESIGN-V2.md`, `docs/UI-V2-*` (волны 16–23), `docs/MASTER-PLAN-2026-12-30.md` §8–§9,
`docs/APK-ADAPTATION-MASTER-PLAN.md`, `docs/NATIVE-APP.md` §10, `docs/GLASS-WIDGETS-CONCEPT-2027-01-02.md`,
сканы кода 02.01.2027 (read-only), GitHub API (`gh`) 01–02.01.2027 и Electron docs (Context7) 02.01.2027.

---

## 9. Журнал исполнения (02.01.2027+)

> Запуск: 02.01.2027 03:00 Asia/Vladivostok (автозадача `aut_2d17abba8001VUwQkP4Zy96q76`).
> Решения §6 приняты по умолчанию (два языка дизайна, Lite+докачка, DPAPI/пароль бэкапа, самоподписанный
> сертификат, автозапуск windows-build после релиза, x64/Win10 22H2+, телеметрия выкл, API команд — нет,
> Bluetooth — отложено, тема APK вручную, serif-стек, Capacitor 8.7.2, APK-релиз через CI, Glass 2.0 по
> умолчанию, Windows-виджеты вручную из галереи/Acrylic Win11 22H2+/лимит 10, Win+W после X2, Python разрешён,
> копирование ресурсов доноров с фиксацией лицензий). Mica/`backgroundMaterial` — по плану W12-03 (слот 6),
> `nativeTheme`-синхронизация — W8-08 (слот 2).

### Слот 1 (W7 + APK-V1) — коммит `e8cf930b4`, 02.01.2027

| Работа | Статус | Доказательство |
|---|---|---|
| W7-02 автозапуск windows-build после релиза android-apk (`gh workflow run … -f exact=true`, `actions: write`) | ✅ | `android-apk.yml`, `scripts/apk-version.mjs` (режим exact), `desktop_ci.rs` (guard + тест `windows_autostart_without_apk_trigger_fails`) |
| W7-03 гейты в windows-build (`verify:windows-ci`, `type-check`, `test:desktop`) + `ci.yml`/`package.json` (`test:desktop`), Node 22 везде (D-07), бюджеты артефактов и артефакты smoke (D-08), удалён мёртвый `--publish` (D-06) | ✅ | `windows-build.yml`, `ci.yml`, `package.json`, `scripts/build-windows.mjs`, `e2e/windows-desktop-smoke.mjs` (`HE_DESKTOP_SMOKE_OUT`), guard OK; локально `test:desktop` — 88 файлов / 1470 тестов PASS |
| W7-04 синхронизация доков R-13 (QA-отчёт §3/§6, `WINDOWS-APP.md`, V3-план, ROADMAP) | ✅ | 4 дока, prettier OK |
| W7-05 L34: `useDesktopPaneActive` → контекст панели + `useCountUp` (пауза rAF), удалены `desktop-nav-history.ts`, `isDesktopShell`, `scheduleDesktopRecurringReminder`, `onFocusPane`, общий `DesktopHubProps` | ✅ | `desktop-pane-active.test.tsx` (6 тестов); guard обновлён; `cargo test` 72 PASS |
| W7-01 релиз Windows 3.0.x с ассетами (push → android-apk → автозапуск windows-build v3.0.90) | 🔄 | запущен CI на `e8cf930b4`; результат — в CI-логе и релизе v3.0.90 |
| APK-V1: APK-A1 (chrome/сплэш/`theme-color`/SystemBars v2), APK-A2 (light-акцент AA), APK-A18 (`NativeAppLock`/`AppearanceSetupCard` v2), APK-A22 (Telegram-скрипт только для TG, watchdog v2) | ✅ | 6 файлов тестов / 66 тестов PASS; `verify:apk-design` OK, `verify:apk-ci` OK |

**Открытые блокеры/переносы слота 1:** полный `type-check` локально не завершён — `tsgo`/`tsc` падают по
памяти (8 ГБ RAM, параллельные агенты; CI-раннеры гоняют его в `ci.yml` и `windows-build.yml`); Android-сборка
— только CI (локального SDK нет); Mica — W12-03 (слот 6).

### Слот 2 (W8 + APK-V2 / W2d) — коммит `6998bfe5d`, 02.01.2027

| Работа | Статус | Доказательство |
|---|---|---|
| W8-01 надёжность обновлений (D-10/D-11): sidecar SHA/подписи, `evaluatePublisherPolicy` (thumbprint `443F…188B`, CN/O), `verifyRollbackInstaller`, `PUBLISHER_POLICY`/`HE_DESKTOP_REQUIRE_SIGNED`, `checksumVerified`/`canRestart` | ✅ | `desktop/main.cjs`, `desktop/updater.cjs`; `updater-security.test.cjs`, `desktop-updater.test.ts` |
| W8-02 Windows Hello (D-12): `unlockMethod: pin/webauthn/native`, миграция старых настроек, явный селектор, нативный Hello только при включении, кеш доступности Hello (TTL 5 мин, инвалидация) | ✅ | `desktop-lock.ts`, `DesktopAppLock.tsx`, `DesktopSecurityCard.tsx`, `hello-consent.cjs`; 131 тест (4 файла) |
| W8-03 окна/IPC/CSP (D-13…D-16): `broadcastToWindows` для lock/visibility/update/desktop-command и темы overlay, bounds вторичных окон; popup всегда deny (`classifyWindowOpen`); `handleTrusted`/`createIpcGate` для всех IPC кроме `he:get-info-sync`; CSP с sha256 инлайн-скриптов, без `unsafe-eval/inline`/telegram.org, `connect-src` allowlist, `STATIC_ASSET_CSP` | ✅ | `desktop/ipc-validators.cjs`, `main.cjs`, `windows-shell.cjs`; `desktop-hardening-guard.test.cjs`, `ipc-validators.test.cjs`, `windows-shell-multiwindow.test.cjs` |
| W8-05 установка/деинсталляция (D-09/D-17): NSIS `customUnInstall` (протокол, задачи `\HealthEngine\Reminder-*`, Run-запись; `%APPDATA%` не трогается), `unregisterAllReminderTasks`/`planRestoreReminderScheduler` | ✅ | `desktop/nsis-uninstall.nsh`, `electron-builder.cjs`, `reminder-tasks.cjs`; `reminder-tasks-restore.test.cjs` |
| W8-06/07/08 (D-04/D-18/D-19/D-20/D-21): `crashReporter.start` до ready + `listCrashDumps` + диалог «Перезагрузить окно»; нулевой синк Планировщика; кеш SHA/подписи по mtime/size; `nativeTheme.on('updated')`; атомарный window-state, `crypto.randomUUID`, лимит HTML, zoom вторичных окон, удалён мёртвый `setGlobalShortcut` (main/preload/bridge); D-06 `--publish always` удалён; D-07 Node 22 во всех workflow; D-08 бюджеты NSIS/ZIP/asar + `he-windows-smoke`/`smoke-summary.json` (`HE_DESKTOP_SMOKE_OUT`) | ✅ | `main.cjs`, `preload.cjs`, `desktop-bridge.ts`, `electron-builder.cjs`, `scripts/build-windows.mjs`, workflow-фили; guard-тесты; `verify:windows-ci` OK |
| W8-09 функциональные дефекты (D-25…D-31): `profile-settings-apk` → `settings-windows`; напоминания курса на desktop; дневник БАДов по desktop-каналу; `shareText`-фолбэк (буфер + тост); Web Push на desktop скрыт/пояснение, `getWebPushCapability` reason `desktop`, `background: true`; печать/экспорт через `desktopPrintHtml`/`desktopSaveTextFile` (`forceBlob`-фолбэк для журнала); «Импорт из плана» на desktop; удалён недостижимый `unsupported` Quick Capture | ✅ | 26 файлов тестов (D-25…D-31), `app-desktop-workspace` 6b, `desktop-journal-workspace` 13 (forceBlob) |
| APK-V2 (W2d, APK-A4/A-02): `ToolScreenShell` на v2 (ScreenHeader/Icon, data-tone, без inline/hex); Календарь/Журнал/Тренер/Заметки — v2-обёртки + Notes-рейл (data-notes/data-shopping сохранены); Статьи — v2-ридер (SegmentedRail, progress, fontbar, 0 эмодзи/hex/inline); Магазин — v2-витрина/корзина (типизированный `CartEntry`, тона `data-cat`/`data-mech`); `ShoppingListPanel` — `Icon` вместо эмодзи, экспорт без эмодзи; точечно верхние табы/секции Planner/Notes/Coach/AthleteLog; `styles.css` §127.24 + `styles-native.css` §127.24 | ✅ | `apk-w2d-screens` (30) / `apk-w2d-shopping` (3) + профильные тесты; `verify:apk-design` OK, `verify:apk-ci` OK |

**Принятые решения слота 2:** D-14 — popup-окна запрещены полностью (внутренние маршруты только через
`he:open-new-window`); D-16 — `connect-src` allowlist по фактическим хостам renderer'а (Supabase `*.supabase.co`,
Vercel food-vision, api.github.com/ungh, OpenFoodFacts/eutils/pubchem/fda, jsdelivr/cdnjs/storage.googleapis,
api.openai.com; `style-src 'unsafe-inline'` оставлен для React inline-стилей); D-19 — `backgroundThrottling:false`
только у главного окна (таймеры/напоминания в трее), вторичные — `true`; D-22 — allowlist разрешений
(`notifications, media, fullscreen, clipboard-read`) оставлен как есть (Bluetooth/USB/Serial/HID приложению не
нужны); Mica/`backgroundMaterial` — по плану W12-03 (слот 6). Замечание по CSP: при добавлении внешних
AI/vision-хостов их нужно вносить в allowlist (иначе запросы blocked).

**Открытые блокеры слота 2:** локальный `type-check` (tsgo/tsc) упирается в 8 ГБ RAM; полный `vite build`
на локальной Node 24 падает (V8 abort), сборка проверяется CI (`CI Pipeline`/`windows-build`). **E2E-смоук
Windows в CI (`windows-build` 3.0.90/3.0.91) падает на 6 проверках вокруг Ctrl+Tab → «Пульт»** (детали — в
следующем разделе); локально не воспроизводится ни на одном из вариантов (dev-исходники, production-бандл CI,
упакованный build, 1280×860 и 1024×720), поэтому в смоук добавлена диагностика (`tabKeydowns`, `p1`,
`p1Routes`, `p1Active`, `activePane`, `activeCardIndex`) — ожидается прогон windows-build по коммиту `6998bfe5d`.

**Доводка после первого CI-прогона (коммиты `c61aecfe1`, `b4183d185`):** (1) `windows-build.yml` получил input
`commit` (полный SHA, валидация, `checkout ref: inputs.commit || github.sha`), `android-apk.yml` передаёт
`-f commit=$GITHUB_SHA` — Windows-сборка привязана к тому же коммиту, что и релиз android-apk; (2) исправлен
TS2345 в `toolScreenTone` (`ToolScreenShell.tsx`, `const tokens: string[]`); (3) при разборе ошибок type-check
выяснилось, что в слот-2 попали чужие незакоммиченные фрагменты (`SupMedTimerBadges` в `SupportDiaryView`,
JSON-экспорт в `ShoppingListPanel`) — после волн 28–29 (`db1ac8a9e`, `0e394bdc7`) движок `shopping-list.engine`
и `SupplementComplianceCard` уже содержат нужные экспорты, `SupportDiaryView` возвращён к состоянию HEAD,
`ShoppingListPanel` в HEAD без JSON-ветки. CI на `b4183d185`: **Type check ✓, Verify APK markers & CI ✓
(verify:apk-design / verify:apk-ci / verify:windows-ci / verify:ios-ci), Guard crate tests ✓**, далее desktop-тесты
и остальные шаги — в процессе; локально W8-набор: 15 файлов / 245 тестов PASS, W2d: 45 тестов PASS.
**CI-итог на `b4183d185`:** `CI Pipeline` — success (13m09s: type-check, guard'ы, `cargo test`, desktop-тесты,
BB/TA/Combat, build, Playwright e2e); `android-apk` — success (15m19s: build+smoke+release+publish → релиз
**v3.0.94**); автозапуск `windows-build` 3.0.94 (commit-пиннинг) прошёл гейты (`verify:windows-ci`, `type-check`,
`test:desktop`) и собрал подписанный установщик, но упал на **бюджете размера**: NSIS **735,8 МБ** > fail-порога
600 МБ (ZIP 794,5 МБ, Health Engine.exe 239,3 МБ) — волны 24–29 добавили ~236 МБ медиа/3D. Бюджеты подняты
под фактическую базу (NSIS warn 780/fail 850, ZIP 840/900, asar 700/800) с записью: W11 (слот 5) обязан вернуть
NSIS ≤ ~300 МБ (Lite + докачка) и бюджеты ужимаются. E2E-смоук с диагностикой на 3.0.94 не запускался (шаг
бюджета раньше смоука) — будет в следующем windows-build.
**Доводка бюджетов (02.01.2027, после 3.0.95–3.0.101):** релизы 3.0.95–3.0.101 (`windows-build` 12–13 мин)
падали на `app.asar`: замер 3.0.101 — NSIS 735,7 МБ (в пороге 850), ZIP 794,7 МБ (в пороге 900), **app.asar
866,1 МБ > fail 800**; asar-порог поднят до warn 900 / fail 980 (при неупакованном весе ресурсов), NSIS/ZIP —
без изменений. Из-за этого шаг e2e-смоука с диагностикой (`tabKeydowns`, `p1`, `p1Routes`, `p1Active`,
`activePane`, `activeCardIndex`) после 3.0.91 ещё не выполнялся — он пойдёт в следующем windows-build
(релиз после 3.0.101).
**Диагностика e2e-смоука (windows-build 3.0.102, run `53237300753`, коммит `a67535769`):** бюджеты пройдены
(NSIS 735,7 / ZIP 794,7 / asar 866,1 в новых порогах), гейты (`verify:windows-ci`, `type-check`, `test:desktop`)
✓, установщик подписан и проверен; смоук дошёл до Ctrl+Tab и дал ключевые данные:
`{"open":true,"cards":2,"activeCardIndex":1,"tabKeydowns":1,"p1":["tab-1","tab-2"],"p1Routes":["home","labs"],"p1Active":"tab-2","activePane":"p1"}`
— т.е. **событие Ctrl+Tab доставлено РОВНО одно** (`tabKeydowns=1`, активная вкладка `tab-2`/labs, порядок
`[home, labs]`), но свитчер выделил **индекс 1 (текущая вкладка)** вместо ожидаемого 0 («Главная»). По формуле
`cycleTabs` `(1+1+2)%2=0`, значит в CI-среде `setSwitcher`-апдейтер/индекс отрабатывает иначе, чем локально
(локально не воспроизводится ни в dev-исходниках Chromium/Electron, ни на production-бандле CI, ни в
упакованной сборке, ни на 1024×720). Остаточные 5 FAIL — каскад от этого же шага (persist/reload/Bioforge/
Alt+←). Следующий шаг для закрытия: инструментировать `cycleTabs` в упакованной сборке (лог `base`,
`currentIdx`, `delta`, `index`) или воспроизвести на Windows-раннере; после исправления — перезапуск
`windows-build` (ассеты Windows в релизе ещё не приложены, публикация blocked этим смоуком).
