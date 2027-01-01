# APK-слой BodyBuildHealth — дополнительный анализ визуала и план улучшения (02.01.2027)

> **Зачем:** второй, независимый от Windows-плана, разбор APK-слоя (Capacitor WebView,
> `html.app-native`, дизайн-система «Lumen Ledger» v2) — что уже сделано, что не
> доделано, где визуальный долг Android-оболочки, какие доноры применимы к APK.
> **База:** `main` @ `746f2db51` (волны UI-W0…UI-W23 + HS/DG). **Метод:** чтение
> `docs/DESIGN-V2.md`, `docs/UI-V2-*`, `docs/MASTER-PLAN-2026-12-30.md` §8–§9,
> `docs/APK-ADAPTATION-MASTER-PLAN.md`, `docs/NATIVE-APP.md` + read-only сканы кода
> (`src/styles-native.css`, `src/ui/**`, `android/**`, `capacitor.config.ts`,
> `tools/he-verify/src/apk_markers.rs`) и GitHub API (`gh`) для доноров.
> **Статус:** план; код по этому документу ещё не писался.
>
> Связанные документы: [`FINAL-MASTER-PLAN-2027-01-02.md`](FINAL-MASTER-PLAN-2027-01-02.md)
> (итоговый план двух слоёв), [`WINDOWS-APP-NEXT-PLAN-2027-01-01.md`](WINDOWS-APP-NEXT-PLAN-2027-01-01.md)
> (Windows-часть), [`VISUAL-DONORS-2027-01-01.md`](VISUAL-DONORS-2027-01-01.md) (каталог доноров),
> [`GLASS-WIDGETS-CONCEPT-2027-01-02.md`](GLASS-WIDGETS-CONCEPT-2027-01-02.md) (стеклянные виджеты 2.0).

---

## 1. Снимок APK-слоя (факты)

| Параметр | Факт | Источник |
|---|---|---|
| Платформа | Capacitor 8.5.1 (`@capacitor/core`, `android`), плагины: app 8.1.1, status-bar 8.0.3, splash-screen 8.0.2, keyboard 8.0.5, haptics 8.0.2, local-notifications 8.3.1, live-update 8.4.2, health 8.14.1, mlkit barcode 8.2.1 и др. | `package.json` |
| Android SDK | `minSdk 26`, `compileSdk/targetSdk 36`, версия `3.0.54` (versionCode 3000054) | `android/variables.gradle`, `android/app/build.gradle` |
| WebView | Общий `dist/` (тот же, что web/TG), `html.app-native`; темы `data-apk-theme` (`''`/dark, `light`, `amoled`) + акценты `data-apk-accent` (`mint/sky/violet/amber/system`); «Системный» — Material You через `DynamicColorPlugin.java` + `src/ui/native/dynamic-color.ts` | `src/ui/native/appearance.ts`, `src/core/native-bridge.ts` |
| CSS | `src/styles-native.css` **16 616 строк / 566 893 Б (554 КБ)**: `!important` **4 709** (4 351 легаси + 358 в v2-слое), raw-hex **340**, `rgba()` 1 114, 196 `backdrop-filter`, 11 `@keyframes`, 507 `:active`; слой v2 `§127` — строки 15407–16616 (**1 210 строк / 48,6 КБ**: 358 `!important`, 194 hex, из них 94 — не `--token`). Плюс `styles-native-pro.css` (121 стр.), `styles-native-labs/support/arm/strongman.css` (грузятся лениво) — всего **6 файлов, 20 406 строк, 718 КБ**. `src/styles.css` §127 — 7 268 строк / 307 КБ (571 `!important`, 1 069 `html.app-native`, 148 `.lx-*`). В `src` (прод): **40 910 inline-стилей** в 757 файлах, **27 280 raw-hex** в 804 файлах, **≈16–23 тыс. эмодзи** (счёт зависит от методики: Extended_Pictographic без типографики — 15 950; диапазоны — 23 041) | сканы 02.01.2027 |
| Kit и иконки | `src/ui/kit`: `Icon` (общий набор с `NativeIcons.tsx` — 84 иконки), `ScreenHeader`, `StatRuler`, `SegmentedRail`, `GlassSheet`, `HubGrid/HubCard`, `LxButton`, `LxBadge`, `AppBar`, `CommandPalette`, `QuickSheet` | `docs/DESIGN-V2.md:88-112` |
| Оболочка | Док 5 слотов (Сегодня · Тренировка · ＋ · Здоровье · Питание), Профиль — аватар в `AppBar`, вторичные — из Quick Sheet/палитры, свайпы `home→training→health→nutrition`, `AppContextBar`, `AppOverlays`, `NativeOfflinePill`; маркеры `apk_markers.rs` | `src/ui/shell/AppChrome.tsx`, `docs/DESIGN-V2.md:128-160` |
| Android-оболочка | `AppTheme`/`AppTheme.NoActionBar`/`AppTheme.NoActionBarLaunch` (SplashScreen API), статус/навбар `pro_navy_deep #050b16`, иконки тёмные `windowLightStatusBar=false`; splash `#050b16` + `@mipmap/ic_launcher`, `launchShowDuration 1200`; `SystemBars.insetsHandling: 'disable'`; edge-to-edge через `overlaysWebView`; `enableOnBackInvokedCallback=true`; `useCleartextTraffic=false`; `localeConfig`, `supportsRtl=true`; адаптивная иконка `#0a1628` + `<monochrome>` (themed icons); 20+ нативных виджетов (Today/Week/Calendar/Notes/Nutrition/Workout/Summary/…), Quick Settings tiles, live-уведомление | `android/app/src/main/**`, `capacitor.config.ts`, `MainActivity.java` |
| QA-охват | Волны 16–23: web/native скриншоты, контраст 0 на затронутых поверхностях; последний **полный** app-wide прогон — волна 17 (web 198 / native 254 легаси-находки); новые разделы HS/DG проверены точечно (native light 5–20 кадров) | `docs/UI-V2-*.md` (сводка в §5) |
| Артефакты | v3.0.58: debug ≈520 МБ, release ≈505 МБ, web-bundle ≈471 МБ; v3.0.60: release ≈482 МБ, web-bundle ≈449 МБ | `docs/UI-V2-REPORT-2026-12-31.md:203-204`, `docs/UI-V2-WAVE17-REPORT-2026-12-31.md:164-165` |

---

## 2. Что уже сделано по APK-визуалу (не переделывать)

- **Фундамент v2 (UI-W0):** токены Lumen Ledger для 4 сред (web dark/light, APK dark/amoled/light), AA-контраст
  закреплён `design-tokens-v2.test.ts` (11 окружений), единый `Icon`/kit, стекло только на chrome (≤2 слоёв,
  solid-fallback), движение `--motion-*`; APK-light акцент `#366b00` (4.82:1).
- **Оболочка (UI-W1):** реестр `nav-registry.ts`, док 5 слотов + «＋» Quick Sheet, `AppBar`, `CommandPalette`
  (ленивый чанк), свайпы, haptics, prefetch, бейджи; хаб «Здоровье» (4 карточки).
- **Экраны:** «Сегодня» (APK PRO-лендинг на v2), «Профиль» (hero + subnav; 4 вкладки — светлая тема,
  эмодзи-фри весь `ProfileScreen_v2`), Заметки/Планер/Тренер (v2-слой, `.tool-screen`), «Тренировка»
  (hero, планирование, вкладки, конструктор, студии, библиотека, проведение/тепловая карта, Pulse Console,
  дневник `--chart-1…12`, APK-поверхности §127.19–20), «Питание» (hero + 4 раздела, 25 вкладок — QA
  native 150 скриншотов, контраст 0), студия «Здоровье» (8 разделов / 20 всего; HS-1…HS-3),
  «Студия диагностики» (6 хабов, `.dg-*`, без эмодзи/инлайн-стилей/`!important`, `DiagnosticLab.css` удалён).
- **Темы/акценты:** 3 APK-темы, пользовательские акценты (кроме light), Material You accent на Android 12+
  (`DynamicColorPlugin`); `theme-color`/статус-бар/сплэш обновляются при ручном переключении темы.

---

## 3. Остатки и долг APK-слоя (A-серия)

> Приоритеты: **P1** — заметно влияет на визуал/контраст/восприятие, **P2** — усиление, **P3** — долг.
> Сложность: S ≤0,5 дня, M 1–2 дня, L 3–7 дней.

### A-01 · P1 · L — UI-W5: v2-слой для «Здоровья» (Labs / Risks / Pharma / Support)

- **Статус:** ⏳ не начат (`DESIGN-V2.md:209`, `MASTER-PLAN-2026-12-30.md:555`, `UI-V2-WAVE21-REPORT:112-115`).
- **Факты:** `LabsScreen.tsx` (≈7 338 строк) — 95 эмодзи, 457 `style={{`, 429 hex, kit 0;
  `RiskScreen.tsx` (≈4 814) — 94 эмодзи, 330 inline, 324 hex; `PharmaCourseScreen.tsx` (≈2 809) — 11 эмодзи,
  230 inline, 174 hex (+ `PharmaScreen_parts` 164 эмодзи); `SupportScreen.tsx` (≈6 837) — 177 эмодзи,
  297 inline, 136 hex (+ `SupportScreen_parts` 2 299 эмодзи; `FertilityPCTScreen` 150 КБ).
- **Почему не сделано:** файлы были в рабочем дереве с чужими правками (Windows-агент), HS-1 встраивал
  LabsScreen обёрткой без изменения файла.
- **Что сделать:** перевести 4 экрана на kit v2 (ScreenHeader/StatRuler/SegmentedRail/GlassSheet/`Lx*`,
  `Icon` вместо эмодзи, токены вместо hex/inline, контраст AA, 44px), сохранить `embedded`-режим и
  `onNavigate`; QA web + native (dark/amoled/light) на 0; тесты-сторожа.
- **Приёмка:** 0 эмодзи/raw-hex/inline в затронутых файлах; native QA ≥ 3 тем × 4 экрана — contrast 0;
  `verify:apk-design` OK; профильные тесты (`labs-*`, `pharma-*`, `apk-support-pack`).

### A-02 · P1 · L — UI-W2d: самостоятельные экраны Календарь / Заметки / Журнал / Тренер / Статьи / Магазин на v2

- **Статус:** ⏳ (`DESIGN-V2.md:206`, `MASTER-PLAN:552,626`, `UI-V2-W2C-REPORT:84-85`).
- **Факты:** `CalendarScreen.tsx`, `NotesScreen.tsx`, `JournalScreen.tsx`, `CoachScreen.tsx` — тонкие обёртки
  над `ToolScreenShell` (легаси: `className="tool-screen ath-scope"`, inline-стили, hex-пропсы
  `#60a5fa`/`#f59e0b`/`#a78bfa`/`#22d3ee`, самодельные табы `NotesScreen.tsx:24-77`; kit/SegmentedRail — 0);
  `ArticlesScreen.tsx` — 8 эмодзи, 182 `style={{`, 196 hex; `MarketplaceScreen.tsx` — 2 эмодзи, 85 inline,
  63 hex; `ShoppingListPanel` — экспортные строки движка с 🛒/⭐.
- **Что сделать:** оболочка v2 (`AppBar`/`ScreenHeader`/`SegmentedRail`/`GlassSheet`), ридер статей
  (`SegmentedRail` категории, прогресс, шрифт), магазин (карточки/фильтры/сравнение), заметки/планер/журнал/
  тренер — hero/subnav v2 + чистка inline/hex, пустые/loading/error-состояния, 44px.
- **Приёмка:** экраны используют kit; 0 эмодзи в заголовках/кнопках/табах; native QA dark/amoled/light;
  контраст 0; профильные тесты зелёные.

### A-03 · P1 · L — UI-W7: полный свип (эмодзи → `Icon`, raw-hex/inline → токены, `!important`-долг, мёртвый код)

- **Статус:** ⏳ (`DESIGN-V2.md:211`, `MASTER-PLAN:557`).
- **Факты (сканы 02.01.2027):** эмодзи в `src/ui` — **15 950 в 655 файлах** (в `src/engines` 2 519 в 275,
  `src/core` 90 в 19); `kit`/`shell`/`ProfileScreen_v2` — 0. Топ: `NutritionScreen.tsx` 248, `SupportScreen.tsx`
  177, `SRCBBScreen.tsx` 154, `SessionPlayer.tsx` 145, `ProgramEditorView.tsx` 240, `ArmAutoConstructor.tsx` 254,
  `BbAutoConstructor.tsx` 201, `MacrocyclePanel.tsx` 310, `Calc.mapper.tsx` 312, `SupportScreenData.tsx` 302,
  `IndividualPlanResults.tsx` 445, `meal-plan-engine.ts` 367. По папкам: `TrainingScreen_parts` 5 729 (278 файлов),
  `NutritionScreen_parts` 3 094 (101), `SupportScreen_parts` 2 299 (60), `Calculator` 587 (20).
  Хвост W3c-2: `shared.ts` (TAB_LABELS) 112, `LibraryZone` 5, `TrainingDiaryHub` 55.
  `!important`: `styles-native.css` 4 709; `styles-native-support.css` 500, `-arm` 327, `-strongman` 281,
  `-labs` 137; `styles.css` 1 154. Мёртвый `<NativeFab>` (только тесты); `SRCBBScreen.tsx` 5 033 строки,
  154 эмодзи, 153 inline, 115 hex.
- **Что сделать:** свип по волнам-частям (не ломая данные/контент: эмодзи в текстовых данных-прокси/эмодзи-пресетах
  допустим только вне UI-заголовков/кнопок/табов); заменить самодельные табы на `SegmentedRail`; перевести
  inline/hex в токены; чистить `!important` с визуальной проверкой; удалить мёртвый код; финальные QA.
- **Приёмка:** новые/изменённые файлы без эмодзи в UI-ролях; тесты-сторожа (расширить `kit`/новый
  `apk-design-guards`); QA/контраст 0 по всем экранам; отчёт W7.

### A-04 · P1 · S — Дыра контраста: «Системный» акцент в APK-light

- **Факт:** `writeSystemVars()` пишет `--accent/--accent-2/--accent-contrast` инлайном в `<html>`
  (`src/ui/native/appearance.ts:184-199`), `applyApkAccent()` при сохранённом `system` вызывает его на старте
  без гейта темы (`:236-248`, вызов из `initApkAppearance` — `:106`), а в `styles-native.css` светлый
  `--accent: #366b00` задан без `!important` (`:15629`) → инлайн перекрывает; карточка предлагает все акценты
  независимо от темы (`AppearanceSetupCard.tsx:194-206`). Док сам признаёт: кастомные акценты на светлой
  <3:1 (`UI-V2-REPORT:30-32`).
- **Что сделать:** для light принудительно `#366b00` (или пересчёт `contrastForHex` до AA), скрыть/дизейблить
  не-light акценты и «Системный» в light, тест-сторож.
- **Приёмка:** в light при любом сохранённом акценте `--accent` = AA-значение; тест на `system`+light.

### A-05 · P1 · M — Нативный chrome APK под v2: статус/навбар, сплэш, `theme-color`, подписи

- **Факты:**
  - холодный старт в light-теме: `src/main.tsx:378` → `initApkAppearance()`, затем `:386` `initNativeChrome()`
    **без аргументов** → `style='dark'` (светлые иконки) и `#050b16`; `initNativeChrome('#eef2f6','light')`
    зовётся только из `AppearanceSetupCard.tsx:113-115` при ручном переключении; нижний навбар вообще
    `windowLightNavigationBar=false` в `styles.xml`;
  - палитра: `themeMetaColor()` → dark `#050b16` / light `#eef2f6` / amoled `#000` (`appearance.ts:51-55`),
    `initNativeChrome` default `#050b16` (`native-bridge.ts:1687`), `capacitor.config.ts` Splash/StatusBar
    `#050b16`, `colors.xml` `pro_navy #0a1628` / `pro_navy_deep #050b16`, `styles.xml` бары `@color/pro_navy_deep`,
    `index.html` boot-фон `#050b16`/`#eef2f6`/`#000`, `ic_launcher_background #0a1628`, подписи в
    `AppearanceSetupCard` «Тёмная — фирменный navy»; а v2 dark `--bg #0b0d11`, light `#f3f1ec`;
  - `@capacitor/status-bar`: на **Android 16 (API 36)** `overlaysWebView`/`backgroundColor` не работают —
    остаётся только `setStyle`; `SystemBars` (в `@capacitor/core`) умеет `setStyle` для **обеих** панелей.
- **Дополнительно (аудит кода 02.01.2027):**
  - `styles-native-pro.css:90-91` — `body { background-color: #050b16 }` (legacy navy) поверх v2 `--bg #0b0d11`
    (оба файла грузятся `Promise.all` в `main.tsx:338`, порядок каскада не зафиксирован);
  - сплэш на Android 8–11 — **белые PNG** `res/drawable*/splash.png` (все 17 файлов — белый цвет),
    на Android 12+ — `#050b16` + `@mipmap/ic_launcher` (полный launcher-значок) с подложкой `#0a1628`;
  - `NativeAppLock` (`src/App.tsx:233-297`) — инлайн-стили, `#050b16`, эмодзи 🔒/🖐️, `#f87171`: в
    light/amoled локскрин остаётся тёмным navy; `AppearanceSetupCard.tsx` — 13 inline, 5 hex, эмодзи ✅,
    превью на navy-градиенте и подписи «фирменный navy»;
  - `index.html`: спиннер `#c8f560` (не `--accent #c9f73a`), фон dark `#050b16`, light `#eef2f6` (не
    `#f3f1ec`), watchdog-оверлей с синей `#007aff` и эмодзи; скрипт `telegram-web-app.js` грузится и в APK;
  - `AppTheme` в `styles.xml` — parent `Theme.AppCompat.Light.DarkActionBar`, цвета баров захардкожены navy,
    `values-night` для приложения отсутствует.
- **Что сделать:** единый источник цветов v2 (dark `#0b0d11`, amoled `#000`, light `#f3f1ec`) в
  `capacitor.config.ts`, `colors.xml`, `styles.xml`, `index.html` (inline+boot), `appearance.ts`,
  `AppearanceSetupCard`, `styles-native-pro.css`; `initNativeChrome` вызывать с темой из `getApkTheme()`;
  перейти на `SystemBars.setStyle` (Dark/Light для верха и низа), `StatusBar.setBackgroundColor` — legacy ≤14/15;
  сплэш — цвет v2 + отдельный vector-glyph (не adaptive-icon целиком), белые PNG заменить/удалить; убрать
  «navy»-подписи; `NativeAppLock` — на v2-токены/`Icon`/тему; не грузить telegram-скрипт в APK-сборке.
- **Приёмка:** холодный старт dark/light/amoled — цвет бара/сплэша/фона совпадает с `--bg` (ΔE≈0), иконки
  читаемы в light; `themeMetaColor` = `--bg`; тесты `profile-settings-apk.test.tsx`, `live-update.test.ts`;
  device/эмулятор QA (Android 15/16, 3-кнопочная навигация и жесты).

### A-06 · P2 · M — Safe-area/edge-to-edge по-настоящему

- **Факт:** `SystemBars.insetsHandling: 'disable'` (`capacitor.config.ts`), `SystemBars` в JS не вызывается
  (типы есть в `@capacitor/core 8.5.1`); нижняя навигационная панель не настраивается вовсе
  (`windowLightNavigationBar=false` в `styles.xml:20-21`, JS трогает только StatusBar; на API 36
  `StatusBar.setBackgroundColor` при edge-to-edge — no-op); в `styles-native.css`
  `--app-safe-top: max(env(safe-area-inset-top), var(--tg-safe-top), 32px)` (L40–46), низ `max(env(), 28px)`
  (L15838–15847); по докам Capacitor для WebView < 140 `env(safe-area-inset-*)` могут быть 0, рекомендован
  `insetsHandling: 'native'|'css'`; на Android 16 opt-out edge-to-edge отменён; боковые inset часто 0
  (в CSS — обход `padding-left/right: max(env(), 8px)`); 94 вхождения `env(safe-area-inset-*)` в native CSS.
- **Что сделать:** обновить `@capacitor/core`/`android` 8.5.1 → 8.7.2 и перевести на `insetsHandling: 'native'`
  (или `'css'`) + `initialViewportFitValueHint: 'cover'`; при непрохождении — `ViewCompat.setOnApplyWindowInsetsListener`
  в существующем плагине → `--inset-top/bottom/left/right`; в CSS `max(env(), var(--inset-*))`; убрать
  магические 32/28 там, где есть реальный inset.
- **Приёмка:** эмулятор/устройство: 3-кнопочная навигация, жесты, ландшафт, вырез, клавиатура — док не
  перекрыт, ContextBar не под статус-баром; тест `live-update.test.ts` осознанно обновлён.

### A-07 · P2 · M — Типографика и масштаб текста на Android

- **Факты:** `--font-display: 'Palatino Linotype','Book Antiqua',Palatino,Georgia,serif` — на Android всё
  отсутствует → generic serif; шрифтов в `public/` нет (`@font-face` — 0, `*.woff2/*.ttf` — 0); `viewport` —
  `maximum-scale=1.0, user-scalable=no` (pinch-zoom выключен) + `-webkit-text-size-adjust` в native CSS
  отсутствует; системный font scale на CSS-px не влияет; в native CSS 52 объявления `font-size ≤9px`;
  тема выбирается только вручную (`AppearanceSetupCard`), автоподстройки под системную тему
  (`prefers-color-scheme`/`uiMode`) для APK нет.
- **Что сделать:** явный стек `ui-serif, 'Noto Serif', serif` (0 КБ) или один subset variable-шрифт 600
  latin+cyrillic (взвесить вес APK/OTA); «Размер текста 100/115/130 %» через `WebSettings.setTextZoom`
  (метод в существующем нативном плагине — 0 npm-deps; `@capacitor/text-zoom` — только по согласию);
  проверить фиксированные высоты (`--nav-height 76px`, ContextBar 44px) при 130 %.
- **Приёмка:** серифная обложка одинакова на Android 10–16; 130 % не ломает док/шапку; тест/QA.

### A-08 · P2 · M — Сенсорный отклик: state layers, pressed, haptics

- **Факт:** `-webkit-tap-highlight-color: transparent`; `:active scale(.98)` местами; `touch-action: manipulation`
  точечно; haptics — только «＋»/действия Quick Sheet/пилюли.
- **Что сделать (0 deps):** CSS-only M3 state layers (`:active` 10 % акцент/`--hover-bg`, press-scale 0.98,
  `--motion-fast`) на `LxButton`, `HubCard`, пунктах дока, Quick Sheet, строках настроек; `touch-action:
  manipulation` на все интерактивные `.lx-*`; haptic `Light` на таб/свайп, `SelectionChanged` на
  `SegmentedRail`/степперы, `Notification` на завершение подхода/ошибку (уважать настройки системы);
  не на каждый тап (анти-слоп).
- **Приёмка:** `html.app-native`-селекторы, без raw-hex; 44px; `prefers-reduced-motion`; визуальная проверка.

### A-09 · P2 · M — `GlassSheet`/`QuickSheet` как настоящий bottom sheet

- **Факт:** `GlassSheet` (kit) используется в проде 0 раз вне kit (по скану); sheet без drag-жеста/grabber;
  `useSwipeTabs` конкурирует с edge-back у краёв.
- **Что сделать:** свайп вниз за grabber (порог ~96 px / 30 %, velocity, rubber-band), закрытие по back через
  ту же анимацию; встроить `GlassSheet` в фильтры/детали (A-01/A-02) и `QuickSheet`; `useSwipeTabs` —
  игнор `touchstart` в 24 dp от краёв; focus-trap/Escape/restoreFocus сохранить.
- **Приёмка:** тесты kit/навигации; на устройстве шит закрывается жестом и back; нет конфликтов свайпов.

### A-10 · P2 · M — Материал You и палитра из seed

- **Факт:** `DynamicColorPlugin` отдаёт `system_accent1_*`/`accent2_*`/`neutral1_*` (через `getIdentifier`),
  `dynamic-color.ts` берёт 2 hex; ручные акценты — фиксированные пары; `material-color-utilities`
  (2 338★, Apache-2.0) даёт полные tonal-схемы (tonal_spot/expressive/fidelity и др.).
- **Что сделать:** расширить нативный плагин (больше тонов) и `accent.ts`/`appearance.ts`: из одного seed
  выводить `--accent`, `--accent-soft`, `--accent-contrast`, поверхности/семантику с AA для 3 тем × 6 акцентов
  (формулы — порт/build-time, без рантайм-зависимости); raw-hex guard сохранить (значения только в `--accent*`
  или генерируемые переменные).
- **Приёмка:** `design-tokens-v2.test.ts` и контраст-гварды зелёные; визуальный QA акцентов на всех темах.

### A-11 · P2 · S — Reduced motion, TalkBack-анонсы, доступность

- **Факты:** `prefers-reduced-motion` уже во многих блоках (186 блоков в native CSS + глобальный
  override 0.01ms в `styles-native-pro.css:113-120`); `enableOnBackInvokedCallback=true`; `role=dialog`,
  `aria-modal`, `aria-live` в kit; НО: системное «Убрать анимации» (`ANIMATOR_DURATION_SCALE`) не читается,
  `announceForAccessibility` не используется, `prefers-reduced-transparency` в native CSS — 0 (только web),
  `forced-colors` — 0, у графиков/canvas нет текстовых альтернатив (проверить). Back: только legacy
  `backButton` (стек `registerBackInterceptor` — 89 использований), с любой вкладки «назад» ведёт на `home`
  (стек экранов не хранится), predictive-back анимации нет.
- **Что сделать:** метод в существующем плагине: `getReduceMotion()` → `html.app-native[data-motion='off']`
  (гасить press-scale, переход шита, aurora, свайп-анимации) + тумблер «Анимации» в `AppearanceSetupCard`;
  `announce(text)` для финиша таймера/итогов подхода; `aria-live="polite"` для тостов/офлайн-пилюли;
  reduced-transparency/forced-colors fallback; проверить порядок фокуса в доке/Quick Sheet TalkBack'ом.
- **Приёмка:** при `animator_duration_scale=0` анимации отключены; анонс слышен в TalkBack; тесты.

### A-12 · P2 · S–M — Производительность и вес WebView-слоя

- **Факты:** `styles-native.css` 554 КБ + `styles.css` 531 КБ; `backgroundThrottling` не при чём (это APK),
  но `backdrop-filter: blur(16px)` на chrome; `minifyEnabled false` в release `android/app/build.gradle`;
  APK release ≈482–505 МБ; аудит 27.09: 10 экранов статически в initial JS ~25 МБ (проверить актуальность).
- **Что сделать:** в `html.app-native` снизить `--glass-blur` до 10–12 px и переключать `.lx-bar--shell`/
  `.lx-rail--dock` на solid при скролле; анимировать только `transform/opacity`; `content-visibility: auto`
  для длинных секций; проверить ленивость тяжёлых экранов; оценить R8 (`minifyEnabled`) для release;
  бюджет CSS/JS — измерить и зафиксировать.
- **Приёмка:** замер FPS/RAM на среднем Android (ThermalGuard), вес initial JS/CSS не выше baseline;
  визуально без регрессий.

### A-13 · P2 · M — Android-виджеты, Quick Settings, уведомления и сплэш в палитре v2

> **Расширено 02.01.2027:** стеклянный редизайн всех 12 видов/15 провайдеров, новые виджеты
> AW-01…AW-09, превью/пикер/динамический акцент — см. [`GLASS-WIDGETS-CONCEPT-2027-01-02.md`](GLASS-WIDGETS-CONCEPT-2027-01-02.md)
> §2, §5, §7.1, §9 (GW-APK-1…6, Slot 7 / APK-V7 итогового плана). Ниже — исходный минимум по палитре.

- **Факты:** `widget_colors.xml` (`#E2ECFF`, `#8FA3C4`, `#07111F`) и `widget_theme_colors.xml`
  (`#F4F7FC`, `#3F6B00`, `#E4ECF7`), `values-night/widget_colors.xml`, `LocalNotifications.iconColor '#00e68a'`
  (старый mint) — против v2 (`--ink #f2f4f8`, `--ink-dim #b9c0cd`, `--accent #c9f73a`, light `--bg #f3f1ec`,
  APK-light accent `#366b00`); нативные стили `styles.xml` (`WidgetCalendarCell` 9sp, `#E2ECFF` и т.д.).
- **Что сделать:** синхронизировать палитру виджетов/уведомлений со светлой/тёмной/AMOLED v2 (и, где
  возможно, с Material You), `iconColor` → акцент; обновить `apk_markers.rs` осознанно; QA на лаунчере
  (системная светлая/тёмная тема).
- **Приёмка:** виджеты и иконка уведомления совпадают с палитрой приложения; guard обновлён; скриншоты.

### A-14 · P2 · M — Глубокая переверстка дневников/отчётов и хвосты W3c-2

- **Факты:** `ProfileDiariesTab` 105 `style={{`/54 hex, `ProfileReportsTab` 66/27; «сейчас — токен-слой/
  поверхности/заголовки и контраст AA» (`W2B:89-94`); в W3c-2 без QA-кадров: режимы дневника
  (история/итоги/аналитика/календарь/инструменты), вкладка «Упражнения» (`ExerciseLab*`), `VBTCalcTab`,
  остальные разделы 4 студий (`WAVE19:117-125`).
- **Что сделать:** Ledger-паттерн для карточек дневников и таблиц отчётов (StatRuler/ledger-таблицы,
  tabular-nums, пустые состояния), QA-кадры хвостов; тесты.
- **Приёмка:** native QA (3 темы) на 0; 0 inline/hex в затронутых компонентах.

### A-15 · P2 · M — Непокрытые v2 экраны: Combat, Strength-sport, Calculator, тяжёлые конструкторы

- **Факты:** `combat/` (80 файлов), `strength-sport/` (190), `Calculator/` (85 файлов, 587 эмодзи,
  `Calc.mapper.tsx` 312), `ProgramEditorView.tsx` 240 эмодзи, `BbAutoConstructor.tsx` 201,
  `ArmAutoConstructor.tsx` 254, `SRCBBScreen_parts/MacrocyclePanel.tsx` 310, `SessionPlayer.tsx` 145/476 inline/510 hex
  — не упомянуты ни в одной UI-волне; `Biomechanics*` — frozen (не трогать).
- **Что сделать:** хотя бы токен-слой/светлая/AMOLED + заголовки/табы/кнопки без эмодзи, точечно (файлы
  большие — без полного переписывания; извлечения/обёртки); приоритет — то, что видно в APK-навигации.
- **Приёмка:** видимые в APK экраны без визуальных разрывов; QA/контраст 0 на затронутых.

### A-16 · P2 · S — Визуальные «хвосты» Health/DG/EN

- **Факты:** внутренние тексты хабов ББ/ПЛ·Движение/ТА/Стронг — RU (EN: заголовки/вкладки); новые разделы
  «Здоровья» — RU (`labelEn` в реестре); `BbPoseCard` — inline `position: fixed` без портала (`:has`);
  внешние дочерние (`PopupSelect`, `VideoHubLinkCard`, `OrthoScreenCard`) могут иметь inline-стили.
- **Что сделать:** EN для новых разделов (или явная пометка «EN — финал»), вынести `BbPoseCard` в портал,
  проверить внешние компоненты; хвосты HS (B5/X4 — внешние зависимости; Pr3 — нет РФ-источников; W2 30 дней;
  V3 File in-memory) — зафиксировать в ограничениях, не выдавать за сделанное.
- **Приёмка:** EN-тексты/скриншоты; нет обрезаний/z-index конфликтов.

### A-17 · P3 · S — Мёртвый код и orphan-экраны

- **Факты:** `<NativeFab>` — только тесты (`NativeFab.tsx:62`, 3 тест-файла); orphan-экраны без прод-импорта:
  `GamificationScreen`, `PeptidesScreen`, `PerformanceScreen`, `PredictiveAnalyticsScreen`, `RecoveryScreen`,
  `RoleManagementScreen`, `SmartAssistantScreen`, `SubstancesScreen`, `SupplementClinicScreen`, `PlanScreen`
  (проверить, что не используются лениво).
- **Дополнительно (скан 02.01.2027):** мёртвые legacy-классы в `styles-native.css`: `.tabs` (10 правил;
  в прод-TSX мобильный `className="tabs"` не встречается), `.native-fab*` (3944–4038); ~72 уникальных класса
  CSS не встречаются в `src/**/*.ts(x)` подстрочно (часть может использоваться динамически); неиспользуемые
  векторные `drawable/ic_launcher_background.xml` и `drawable-v24/ic_launcher_foreground.xml` (adaptive icon
  ссылается на `@color`/`@mipmap`); `CommandPalette`/`QuickSheet` не входят в barrel `kit/index.ts`, импорт
  через `@/ui/kit` — 0 (все относительными путями).
- **Что сделать:** удалить/архивировать (или подключить) — решение зафиксировать; чистка мёртвого CSS,
  неиспользуемых drawable и мёртвых компонентов.
- **Приёмка:** grep не находит неиспользуемых экранов/компонентов; тесты зелёные.

### A-18 · P3 · S — Гарды и QA-контур APK

- **Факты:** `verify:apk-design` (`tools/he-verify/src/apk_markers.rs`, ≈2 017 строк) запрещает raw-hex только
  `#c9f73a/#00e68a` вне строк `--accent` и только в `styles-native.css` (`:234-241`); `styles-native-support/
  arm/strongman.css` в проверку изоляции селекторов не входят; hostile-паттерны (`DESIGN-V2 §5`) сканируются
  точечно (cardio/combat/profile/notes/strength-sport), а не по всему `src/ui/screens`. QA-скрипты
  (`qa.mjs`, `contrast.mjs`) — вне репозитория (`%TEMP%`/`.tmp/qa`); полного app-wide контраст-прогона не было
  с волны 17 (web 198 / native 254 легаси-находки); последние HS/DG — только native light 5–20 кадров.
  В `android-apk.yml` (jobs build/smoke/release) **нет** `verify:apk-design`, `type-check`, `vitest`, поэтому
  визуальные/гардовые регрессии релиз не блокируют.
- **Что сделать:** расширить guard (raw-hex/inline/эмодзи по критичным зонам, изоляция всех native-CSS,
  hostile-паттерны по всем экранам — лексер `jslex`), перенести/закрепить QA-скрипты и команду в репо,
  добавить в `android-apk.yml` job `guard` (`verify:apk-design`, `verify:apk-ci`, `type-check`, профильные
  vitest: design-tokens-v2/kit/apk-top-pack), включить app-wide contrast/native-QA в финальную волну;
  APK-сборка/смоук — только через CI (локально нет Android SDK).
- **Приёмка:** гард ловит регрессии; QA воспроизводим; финальный отчёт «0 находок»; CI-релиз блокируется
  красным guard.

### A-19 · P3 · S — Старый APK-аудит B5/B6/B7 (44px, 16px-поля, safe-area низов) — перепроверить

- **Факты (`docs/APK-ADAPTATION-MASTER-PLAN.md:360-452`):** сотни тач-целей <44px (инвентарь: Training 306,
  Nutrition ~15, Profile/Support ~20, Calculators/Risks 31), ~520 полей <16px (правило `16px !important`),
  фиксированные низы `bottom: 84/90/76/80/18/16` без класса, `RiskScreen` без `safe-area-inset-top`.
  После UI-волн перепроверки нет; часть закрыта (глобальное правило 44px в `styles-native-pro.css:43-48`,
  пилюли ContextBar, planning).
- **Что сделать:** прогнать инвентарь по коду/эмулятору, закрыть оставшееся (особенно в APK-visible экранах).
- **Приёмка:** ноль <44px в интерактивных элементах APK-экранов; поля ≥16px; тесты/QA.

### A-20 · P3 · S — Сборка/подпись/артефакты APK

- **Факт:** локально Android SDK/Gradle отсутствуют (AGENTS.md) — APK собирается только в CI `android-apk.yml`
  (build → smoke в эмуляторе API 36 → release → publish); `versionName 3.0.54` в `build.gradle`;
  `scripts/android-smoke.mjs` проверяет boot/скриншот/логкат. В текущем окружении `node_modules/.bin/he-verify`
  отсутствует — `verify:apk-design` запускать после `npm run verify:build-rs`/`npm ci`.
- **Что сделать:** в плане волн — проверять APK через CI; после визуальных волн — выпуск APK-релиза
  (смоук-гейт), записать размеры/скриншоты в отчёт.
- **Приёмка:** CI-сборка + smoke PASS; релиз APK с изменениями.

### A-21 · P1 · S — `NativeAppLock` и `AppearanceSetupCard` не в теме v2

- **Факты:** `NativeAppLock` определён инлайн в `src/App.tsx:233-297`: `#050b16` (263), эмодзи 🔒 (267) и 🖐️ (290),
  `#f87171` (292), инлайн-стили — в light/amoled лок-скрин остаётся тёмно-синим, без `Icon` и токенов;
  `AppearanceSetupCard.tsx` — 13 inline, 5 hex, 2 эмодзи, превью на navy-градиенте
  `rgba(21,38,66,.72)→rgba(12,23,40,.72)` (237), подсказки «фирменный navy» (23, 29).
- **Что сделать:** перевести на v2-токены/`Icon`/тему (локскрин: фон `--bg`, карточка `--surface-1`, акцент
  `--accent`, текст `--ink`), убрать «navy», карточку внешности — на kit (`LxButton`/`SegmentedRail`/
  `GlassSheet`), превью темы — на реальных токенах.
- **Приёмка:** локскрин и карточка выглядят корректно во всех 3 темах; 0 inline/hex/эмодзи; тесты/QA.

### A-22 · P2 · S–M — Клавиатура: шиты и док при вводе

- **Факт:** `adjustResize` + `Keyboard.resize: 'body'` + `interactive-widget=resizes-content` +
  `scroll-margin-bottom` (`styles-native-pro.css:82-86`), но в JS **нет** импортов `@capacitor/keyboard`,
  нет `visualViewport` (0 совпадений), нет `keyboardDidShow`-коррекции для fixed-дока
  (`.lx-rail--dock`, `styles-native.css:15838-15856`) и bottom-sheet (`GlassSheet`/`QuickSheet`).
- **Что сделать:** слушатели `keyboardWillShow/DidShow` (или `visualViewport`) → CSS-переменная
  `--keyboard-h`; для шитов — `max-height: calc(100dvh - var(--keyboard-h) - safe)` и скролл к полю;
  док скрывать/поднимать; проверить `interactive-widget` на Android WebView.
- **Приёмка:** при открытой клавиатуре поле ввода видно, шит не обрезан, док не перекрывает ввод; QA.

### A-23 · P1 · S — Запрещённые нативные контролы вне гарда (`DESIGN-V2 §5`)

- **Факты (прод-код):** реальные `<select>` — `Calculator/CalcPEDCard.tsx:219`,
  `PharmaScreen_parts/DiagnosticsTab.tsx:138`, `PharmaScreen_parts/DosageCalculatorTab.tsx:395,412`;
  `type="checkbox"` — `Calculator/CalcPhaseLabCards.tsx:272`, `PharmaScreen_parts/DiagnosticsTab.tsx:198`,
  `FertilityPCTScreen.tsx:447`, `PlanScreen.tsx:566`; `window.confirm`-фолбэк — `ConfirmDialog.tsx:228-229`
  (если кастомный диалог не смонтирован). Гард `apk_markers.rs` эти зоны не сканирует.
- **Что сделать:** заменить на kit-контролы (`SegmentedRail`/`LxButton`/`GlassSheet`/кастомный чекбокс),
  убрать `window.confirm`-фолбэк; расширить guard hostile-паттернами по всем `src/ui/screens` (A-18).
- **Приёмка:** 0 нативных select/checkbox/confirm в APK-путях; guard ловит регрессию; тесты.

### A-24 · P3 · S — Единый haptics-мост

- **Факт:** мост `haptics(kind)` (`native-bridge.ts:43-67`) есть, но 6 файлов вызывают `navigator.vibrate`
  напрямую: `cb-round-timer.tsx:307-310`, `SessionPlayer.tsx:1194-1198`, `ProgramEditorComponents.tsx:1069,1194,4423`,
  `TempoPacerV2.tsx:389-390`, `TempoTab.tsx:283-284`, `TimersTab.tsx:155-161`; haptics нет на закрытии шита/«назад».
- **Что сделать:** перевести все вызовы на мост (с учётом настроек системы/Telegram-fallback), добавить
  `Light` на back/закрытие шита, `Notification` на завершение таймера/подхода (по согласованию).
- **Приёмка:** прямой `navigator.vibrate` вне моста — 0; поведение единообразно; тесты.

### A-25 · P3 · S — Внешний скрипт Telegram в APK-сборке и boot-watchdog

- **Факт:** `index.html:15` — `<script async src="https://telegram.org/js/telegram-web-app.js">` грузится и в APK
  (внешний сетевой запрос в офлайн-приложении); boot-watchdog (`index.html:201-232`) — синяя `#007aff`,
  эмодзи ⚠️/⟳/🗑/📋, хардкоды `#0a0a0f`/`#2a2a2a`.
- **Что сделать:** подключать Telegram-скрипт только для TG-платформы (или не подключать на нативе);
  watchdog — на v2-цвета/`Icon`/текст без эмодзи.
- **Приёмка:** в APK нет запроса к telegram.org при старте (Network/логкат), watchdog в палитре v2.

---

## 4. Android-оболочка: что проверено и что улучшить (сводно)

| Область | Сейчас | Улучшение (A-ID) |
|---|---|---|
| Статус-бар/навбар | `StatusBar` только верх; на API 36 `backgroundColor`/`overlaysWebView` не работают; нижний навбар `windowLightNavigationBar=false`; холодный старт светлой темы даёт светлые иконки на светлом фоне | A-05 (`SystemBars.setStyle` из `@capacitor/core`, тема на старте) |
| Сплэш/старт | `#050b16` navy, adaptive-icon целиком, `launchShowDuration 1200` | A-05 (v2-цвета, vector-glyph, не задерживать) |
| Тема/акцент | 3 темы + 5 акцентов; Material You 2 hex; системный акцент в light ломает контраст | A-04, A-10 |
| Safe-area | `insetsHandling: 'disable'`, фолбэки 32/28px, env() на WebView <140 может быть 0 | A-06 |
| Шрифты | Palatino→generic serif; pinch-zoom выключен; font scale не учитывается | A-07 |
| Жесты/back | `enableOnBackInvokedCallback=true`, fallback `minimizeApp`; нет predictive back анимации (нужен Capacitor 9 / свой `OnBackAnimationCallback`) | A-09, A-11 (плюс отдельное решение по Capacitor 9) |
| Сенсорика | tap-highlight off, scale(.98) местами, haptics точечно | A-08 |
| Шиты | `GlassSheet` без drag-жеста/grabber, в проде вне kit не используется | A-09 |
| Виджеты/уведомления | старая navy/mint палитра в XML; `iconColor #00e68a` | A-13 |
| Доступность | kit ARIA/focus есть; нет `announceForAccessibility`, reduced-motion из системы, text zoom; `prefers-reduced-transparency`/`forced-colors` в native CSS — 0 | A-11, A-07 |
| Локскрин/внешность | `NativeAppLock` в `App.tsx` — navy/инлайн/эмодзи; `AppearanceSetupCard` — инлайн/navy-градиент/«фирменный navy» | A-21 |
| Клавиатура | `adjustResize` + `Keyboard.resize:'body'`, но нет `@capacitor/keyboard`/`visualViewport` и коррекции fixed-дока/шитов | A-22 |
| Запреты §5 | нативные `<select>` (4), `checkbox` (4), `window.confirm`-фолбэк (1) вне зон гарда | A-23 |
| Haptics | мост есть, но 6 файлов вызывают `navigator.vibrate` напрямую; нет haptics на back/закрытие шита | A-24 |
| Boot/внешние скрипты | в APK грузится `telegram-web-app.js`; watchdog — `#007aff` + эмодзи | A-25 |
| Производительность | CSS 6 файлов 718 КБ (native) + 531 КБ (web), 4 709 `!important`, 196 `backdrop-filter`, blur 16px, `minifyEnabled false` | A-12 |
| Сборка/CI | только CI; `android-apk.yml` не гоняет `verify:apk-design`/`type-check`/vitest; `android-smoke.mjs` (эмулятор API 36) | A-18, A-20 |

---

## 5. Доноры, применимые к APK-слою

> Полный каталог — `docs/VISUAL-DONORS-2027-01-01.md`; здесь — только то, что реально
> применимо к Capacitor WebView **без новых обязательных зависимостей** (метки: `[КОД]` —
> переносится в React/CSS, `[РЕФ]` — визуальный/поведенческий референс; проверено `gh` 02.01.2027).

| Донор | ★ / лицензия / стек | Метка | Что берём для APK |
|---|---|---|---|
| [material-components/material-web](https://github.com/material-components/material-web) | 11 585 · Apache-2.0 · TS/Lit | `[РЕФ]` | M3 state layers (hover 8 %/focus 10 %/pressed 10 %/dragged 16 %), ripple-физика, focus-ring, elevation/tonal overlay — реализовать CSS (сама либа в maintenance mode, 72 КБ gzip — не тянуть) |
| [material-foundation/material-color-utilities](https://github.com/material-foundation/material-color-utilities) | 2 338 · Apache-2.0 · TS | `[РЕФ/порт]` | Tonal-палитры/HCT из одного seed (tonal_spot/expressive/fidelity/monochrome), harmonize, contrast — для A-10 |
| [kyra-labs/m3exp-web](https://github.com/kyra-labs/m3exp-web) | 12 · Apache-2.0 | `[РЕФ]` | M3 Expressive токены/motion/shape/типографика (таблица замен: BottomAppBar→DockedToolbar, NavigationBar→ShortNavigationBar и др.) |
| [zdhxiong/mdui](https://github.com/zdhxiong/mdui) | 4 554 · MIT · TS/Lit | `[РЕФ]` | Анатомия M3-компонентов (navigation-bar, ripple, segmented-button, snackbar, tabs, dialog, chip) |
| [beercss/beercss](https://github.com/beercss/beercss) | 2 666 · MIT · CSS | `[РЕФ]` | CSS-only M3: семантические роли, имена переменных, динамическая палитра |
| [konstaui/konsta](https://github.com/konstaui/konsta) | 4 326 · MIT · Tailwind | `[РЕФ]` | Мобильная анатомия: Sheet, Popup, Actions, Navbar, Tabbar, Toolbar, Segmented, Glass, Preloader |
| [ionic-team/ionic-framework](https://github.com/ionic-team/ionic-framework) | 52 894 · MIT | `[РЕФ]` | Sheet-modal жесты (`modal/gestures/sheet.ts`: breakpoints, handle, velocity), safe-area-utils, ripple, refresher, segment |
| [ionic-team/capacitor](https://github.com/ionic-team/capacitor) + [capacitor-plugins](https://github.com/ionic-team/capacitor-plugins) | 17 413 / 692 · MIT | `[КОД/конфиг]` | `SystemBars` (`setStyle`, `insetsHandling`), предупреждение о WebView <140; `text-zoom`, `screen-reader` (опц. плагины или методы в своём плагине) |
| [material-components/material-components-android](https://github.com/material-components/material-components-android) | 17 521 · Apache-2.0 | `[РЕФ]` | M3 Expressive 1.14: токены движения/состояний/типографики, дизайн дока/FAB |
| [android/nowinandroid](https://github.com/android/nowinandroid) + [android/compose-samples](https://github.com/android/compose-samples) | 22 262 / 23 622 · Apache-2.0 | `[РЕФ]` | Эталон тем/адаптива/пустых состояний/predictive back/edge-to-edge |
| [maksimowiczm/FoodYou](https://github.com/maksimowiczm/FoodYou) · [OpenNutriTracker](https://github.com/simonoppowa/OpenNutriTracker) · [OpenStrap/edge](https://github.com/OpenStrap/edge) | 648 / 3 348 / 1 300 · GPL/AGPL | `[РЕФ]` | Мобильные паттерны: модульные плитки, кольца/макро, дневник по дням, метрик-плитки/тренды |
| [tabler/tabler-icons](https://github.com/tabler/tabler-icons) · [iconoir-icons/iconoir](https://github.com/iconoir-icons/iconoir) | 23 183 / 4 782 · MIT | `[КОД-источник]` | Добор `NativeIcons` (84 → ~120 нужных) path'ами 24-сетки stroke 1.6; без импорта пакета целиком |
| [shadcn-admin](https://github.com/satnaing/shadcn-admin) / [Studio Admin](https://github.com/arhamkhnz/next-shadcn-admin-dashboard) | 17 554 / 3 451 · MIT | `[РЕФ/паттерны]` | KPI-карточки с дельтой, спарклайны, скелетоны, настройки — в мобильной раскладке |
| [twenty](https://github.com/twentyhq/twenty) | 63 021 · other | `[РЕФ]` | Record-view/фильтры/чипы → на APK: card-list + bottom-sheet-инспектор |
| [mealie](https://github.com/mealie-recipes/mealie) | 14 355 · AGPL-3.0 | `[РЕФ]` | Рецепт-reader/план питания/список покупок (A-02) |
| [medplum](https://github.com/medplum/medplum) | 2 904 · Apache-2.0 | `[РЕФ]` | Клинические карточки/лабораторные значения/графики (A-01) |
| [immich](https://github.com/immich-app/immich) | 124 999 · AGPL-3.0 | `[РЕФ]` | Сетка/таймлайн медиатеки (осторожно: медиатека/3D — frozen-зона, §5 DESIGN-V2) |
| [wingfit](https://github.com/itskovacs/wingfit) | 540 · other | `[РЕФ]` | Недельные цветные карточки → Календарь/Планер |
| [actual](https://github.com/actualbudget/actual) · [SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness) | 31 164 / 7 700 | `[РЕФ]` | Плотность ledger-таблиц/`tabular-nums`, кольца/дашборд |
| [tweakcn](https://github.com/jnsahaj/tweakcn) · [daisyui](https://github.com/saadeghi/daisyui) · [catppuccin](https://github.com/catppuccin/catppuccin) · [dracula](https://github.com/dracula/dracula-theme) | 10 685 / 43 314 / 20 072 / 23 633 | `[РЕФ]` | Пресеты/палитры для dark/light/amoled и пользовательских акцентов |

**Не тянуть в APK:** `@material/web` (maintenance, 72 КБ gzip), `mdui`, `beercss`, `konsta` (Tailwind),
`ionic-framework`, Motion/Framer (`motion-primitives`, `magicui`), canvas-шейдеры (`paper-design/shaders` —
GPU/батарея), `lightweight-charts`/`nivo`/`unovis`/`mui-x` (новые тяжёлые зависимости), `R3F`/`drei`/
`postprocessing`/`model-viewer` (3D биомеханики — frozen, вне APK), `Spacedrive`/`Fluent UI`/`AFFiNE`/`Jan`/
`LobeHub` (десктопные glass-паттерны), `fluentui-system-icons` (Windows), icon-пакеты/шрифты целиком.

---

## 6. Приоритетный список работ APK (для итогового плана)

| ID | Работа | Приор. | Сл. | Волна |
|---|---|---|---|---|
| APK-A1 | Chrome/splash/theme-color/подписи под v2; cold-start темы; `SystemBars`; boot-лоадер (A-05) | P1 | M | A1 |
| APK-A2 | Дыра «Системный» акцент в light + гейты акцентов (A-04) | P1 | S | A1 |
| APK-A3 | State layers/pressed/haptics (A-08) + bottom-sheet жесты (A-09) | P2 | M | A4/A5 |
| APK-A4 | UI-W2d: Календарь/Заметки/Журнал/Тренер/Статьи/Магазин на v2 (A-02) | P1 | L | A2 |
| APK-A5 | UI-W5: Labs/Risks/Pharma/Support на v2 (A-01) | P1 | L | A3 |
| APK-A6 | UI-W7 свип: эмодзи/hex/inline/`!important`/мёртвый код/SRCBBScreen (A-03, A-17) | P1 | L | A4–A5 |
| APK-A7 | Глубокая переверстка дневников/отчётов + хвосты W3c-2 (A-14) | P2 | M | A4 |
| APK-A8 | Combat/Strength/Calculator/конструкторы — токен-слой/светлая/AMOLED (A-15) | P2 | L | A5 |
| APK-A9 | Типографика/масштаб текста + reduced-motion/TalkBack (A-07, A-11) | P2 | M | A4 |
| APK-A10 | Safe-area/edge-to-edge: Capacitor 8.7.2 + `insetsHandling`/WindowInsets (A-06) | P2 | M | A5 |
| APK-A11 | Палитра из seed/Material You (A-10) | P2 | M | A5 |
| APK-A12 | Производительность: blur/анимации/`content-visibility`/R8/бюджеты (A-12) | P2 | S–M | A6 |
| APK-A13 | Виджеты/уведомления/сплэш в палитре v2 (A-13) | P2 | M | A6 |
| APK-A14 | EN-хвосты Health/DG + `BbPoseCard` портал (A-16) | P2 | S | A6 |
| APK-A15 | 44px/16px-поля/safe-area низов — перепроверка старого аудита (A-19) | P3 | S | A4 |
| APK-A16 | Гарды/QA-контур + финальный app-wide contrast 0 (A-18) | P3 | S | A6 |
| APK-A17 | APK-сборка/смоук/релиз через CI (A-20) | P3 | S | A6 |
| APK-A18 | `NativeAppLock` + `AppearanceSetupCard` на v2-токены/`Icon`/тему (A-21) | P1 | S | A1 |
| APK-A19 | Клавиатура: `@capacitor/keyboard`/`visualViewport` → `--keyboard-h`, фикс дока/шитов (A-22) | P2 | S–M | A4 |
| APK-A20 | Запрещённые нативные контролы (`select`/`checkbox`/`confirm`) → kit-компоненты (A-23) | P1 | S | A3 |
| APK-A21 | Единый haptics-мост + haptics на back/закрытие шита (A-24) | P3 | S | A4 |
| APK-A22 | Boot: telegram-скрипт только для TG; watchdog без `#007aff`/эмодзи (A-25) | P3 | S | A1 |
| APK-A23 | Мёртвый CSS/drawable/NativeFab, 72 неиспользуемых класса, `.tabs`, `.native-fab*` (A-17) | P3 | S | A5 |
| APK-A24 | **Glass Widgets 2.0 (APK)**: стекло всех 12 видов/15 провайдеров (drawable-слои, 3 темы + AMOLED, иконки, ripple, `tnum`), превью/пикер, Material You API 31+, новые виджеты AW-01…AW-09; детали — `GLASS-WIDGETS-CONCEPT-2027-01-02.md` (GW-APK-1…6) | P1–P2 | L | **Slot 7 / APK-V7** |

**Итог:** APK-слой — не «с нуля»: фундамент Lumen Ledger v2, оболочка и 8 экранов уже на v2.
Остались: 4 крупных легаси-экрана «Здоровья» (UI-W5), 6 вторичных экранов (W2d), полный свип
W7 (≈16–23 тыс. эмодзи, 4 709 `!important`), системные дыры контраста/хрома (light+system accent,
status/splash/NativeAppLock), Android-оболочка (safe-area, шрифты, жесты, виджеты, доступность,
клавиатура) и непокрытые v2 модули (combat/strength/calculator). Параллельно с Windows-планом это
выполнимо: файлы почти не пересекаются (см. `FINAL-MASTER-PLAN-2027-01-02.md`).
