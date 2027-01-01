# Стеклянные виджеты 2.0 — APK + Windows: концепт, доноры, новые виджеты, план (02.01.2027)

> **Дата:** 02.01.2027. **База:** `main` @ `746f2db51` + доки 01–02.01.2027.
> **Статус:** концепт + план; код ещё не писался. Интегрируется в
> [`FINAL-MASTER-PLAN-2027-01-02.md`](FINAL-MASTER-PLAN-2027-01-02.md) как **Slot 7 «Glass Widgets 2.0»**
> (обе дорожки параллельно: Lane A — APK-виджеты, Lane W — виджеты Windows) и в
> [`APK-VISUAL-ANALYSIS-2027-01-02.md`](APK-VISUAL-ANALYSIS-2027-01-02.md) /
> [`WINDOWS-APP-NEXT-PLAN-2027-01-01.md`](WINDOWS-APP-NEXT-PLAN-2027-01-01.md);
> доноры — [`VISUAL-DONORS-2027-01-01.md`](VISUAL-DONORS-2027-01-01.md) §9.
>
> **Задача пользователя:** проработать виджеты на APK и Windows в современном улучшенном
> стеклянном стиле, найти доноров и дать предложения по дополнительным виджетам/донорам.

---

## 1. Резюме

- **APK:** 12 видов виджетов в карточке (15 провайдеров), 24 layout, 20 drawable, 15 `*_info.xml`,
  32 Java-файла (617 КБ) — функционально сильные (работают без WebView: еда/вода/подходы/таймер/
  календарь/заметки), но **визуально — старый navy без стекла**: фон `widget_bg.xml` — сплошной
  `#0A1424` + stroke `#24405F`, чипы `#16294A`, кнопки `#0F2417`/`#3F7A44`, кольца с зашитыми цветами,
  эмодзи/текстовые глифы вместо иконок, превью в галерее (`previewLayout`) есть только у части виджетов.
  **Цель:** «Glass 2.0» на `layer-list` (градиент + верхний блик + 1dp rim-light + мягкий акцент) для
  dark/amoled/light, Material You-акцент (API 31+), векторные иконки, `previewLayout`/`previewImage`
  у всех, ripple-нажатия, `tabular-nums`, читаемость 44dp+; плюс новые виджеты (вес, дозы, анализы,
  готовность, сон/шаги, остаток КБЖУ, ближайшее) — всё на существующих данных/очереди `WidgetStore`.
- **Windows:** в приложении уже есть «Пульт 3.0» — **7 редактируемых виджетов** (`reminders`, `week`,
  `quick`, `last`, `control`, `weeklyReview`, `insights`) + `Today Dial` + KPI-ряд; стиль — Bioforge Atlas
  (стекло, доменный тинт, зерно). **Плавающих виджетов рабочего стола нет** (единственный план — F-01
  «плавающий таймер отдыха»). **Цель:** «Пульт 2.0» (единый glass-кит для виджетов: rim-light, sheen,
  глубина, drag-reorder/resize, состояния) + **новый слой плавающих стеклянных виджетов рабочего стола**
  (Electron: frameless transparent always-on-top окна, Win11 22H2+ `backgroundMaterial:'acrylic'` /
  Win10 CSS-fallback, click-through, сохранение позиций, мультимонитор, галерея/менеджер) — набор из
  10–12 виджетов (таймер отдыха, Today Dial, вода, быстрый ввод, КБЖУ, тренд веса, готовность, агенда,
  дозы, анализы, серия, следующая тренировка).
- **Windows Widgets Board (Win+W)** — отдельный путь: требует MSIX + Windows App SDK widget provider
  (внешний блокер X2 — MSIX/WNS); сейчас **не делаем**, фиксируем как X2-зависимое и оставляем дизайн
  Adaptive Cards-референсом.
- **Доноры (проверены через GitHub API 02.01.2027):** стекло/«liquid glass» — `rdev/liquid-glass-react`
  (7 319★, MIT), `shuding/liquid-glass` (1 272★, MIT), `paper-design/shaders` (4 373★, Apache-2.0),
  `spacedrive` (40 016★), `fluentui` (20 497★); Android — `material-components-android` (17 521★,
  Apache-2.0), `material-color-utilities` (2 338★), `sukko` (202★), `Kuper` (251★), `Blueprint` (960★),
  `KWGT-Widgets` (602★), `YouShade` (26★); Windows — `WinWidgets` (183★), `WidgetCanvas` (42★),
  `Lumen` (78★), `WindowsAppSDK` (4 765★), `Rainmeter` (6 299★) + скины `Gadgets` (533★),
  `MontereyRainmeter` (521★, архив), `catppuccin` (348★), `Sonder` (312★), `ModernGadgets` (298★, архив).

---

## 2. Инвентарь APK-виджетов (сейчас, факты)

| Параметр | Факт | Источник |
|---|---|---|
| Виды (карточка) | `workout` (Проведение), `training` (Тренировка), `timer` (Таймер отдыха), `compliance`, `summary` (Итоги), `streak` (Серия), `record` (Рекорд), `nutrition` (Питание 3×5), `nutrition_panel` (Аналитика питания), `water` (Вода), `calendar`, `notes` | `src/ui/native/WidgetsSetupCard.tsx:25-120` |
| Провайдеры/файлы | 15 `receiver`-провайдеров (12 + `QuickSet` + алиасы `Today`/`Week`), 24 layout (`widget_*`), 20 drawable (`widget_*`), 15 `*_info.xml`, 32 Java-файла (`widgets/`, 617 КБ), `WidgetStore`, `WidgetBridgePlugin`, `WidgetStyle` | `AndroidManifest.xml`, `android/app/src/main/java/com/healthengine/app/widgets/` |
| Автономность | Обмен через `SharedPreferences he_widgets`; без WebView работают: подходы/«Начать»/«Завершить» (`Workout`), таймер (AlarmManager), еда/вода/undo/чипы (`Nutrition`/`NutritionPanel`/`Water`), календарь (режимы/листание/отметки), заметки (быстрый редактор), QuickSet, Summary/Streak/Record (переключение метрик) | `docs/NATIVE-APP.md` §10 |
| Темы | per-widget `theme` = `system` (night mode) / `dark` / `light`; `WidgetStyle.applyThemed()` подменяет фон и перекрашивает статику; `values-night/widget_colors.xml` | `WidgetStyle.java`, `res/values*/widget_*` |
| Прозрачность | Одна на все виджеты: 100/85/70/50 % (`widget_opacity`), фоны `widget_bg(_a85/_a70/_a50)` | `WidgetStyle.java`, `WidgetStore` |
| Текущий стиль (не glass) | `widget_bg.xml`: solid `#0A1424`, stroke `#24405F`, radius 24dp; `widget_chip.xml`: `#16294A`/`#2A4A75`; `widget_action.xml`: `#0F2417`/`#3F7A44`; `widget_bg_light.xml`: `#F4F7FC`/`#C9D5E6`; кольца: track `#1FFFFFFF`, progress `#C9F73A`/… (статичные drawable); палитра `widget_colors.xml` (`#E2ECFF`, `#8FA3C4`, `#07111F`, `#00E68A`…); эмодзи/символы в разметке (▶, ↻, ↩, ✕ и т.п.) | `res/drawable/widget_*`, `res/values/widget_*` |
| Размеры/превью | `targetCell*`/`minResize*` заданы у большинства; `previewLayout` есть у части (nutrition, nutrition_panel, workout, timer, streak…), у `today`/`week` — `initialLayout=@layout/widget_calendar`; `previewImage` нет; `widgetFeatures="reconfigurable"` только у `workout` | `res/xml/widget_*_info.xml` |
| Тесты/гарды | 23 теста `widget-*` в `src/core/__tests__` и `src/ui/native/__tests__` (bridge, deep-link, live-workout, quick-set, sync, summary/notes/calendar payloads, studio preview, inline-config, parity); `apk_markers.rs` проверяет виджеты (48dp-таргеты, ListView/RemoteViewsService, live-уведомление, запрет `setCustomContentView` и т.д.); Java-юнит-тестов виджетов нет (только `ExampleUnitTest.java`); CI-смоук `scripts/android-smoke.mjs` — boot/скриншот/логкат | сканы 02.01.2027 |
| QS/уведомления/шорткаты | 2 Quick Settings tiles (`WaterTileService`, `WorkoutTileService`), live-уведомление тренировки (`WorkoutLiveNotification`, `ProgressStyle`/promoted ongoing), 6 App Shortcuts | `AndroidManifest.xml` |

**Вывод:** функциональность виджетов — сильная; визуал — единый «догоняющий» слой, который нужно
перевести на стекло Lumen Ledger 2.0 и синхронизировать с новой палитрой (это же закрывает A-13 в
`APK-VISUAL-ANALYSIS-2027-01-02.md`).

---

## 3. Инвентарь Windows-виджетов (сейчас, факты)

| Параметр | Факт | Источник |
|---|---|---|
| «Пульт 3.0» (in-app) | 7 редактируемых виджетов: `reminders`, `week`, `quick`, `last`, `control`, `weeklyReview`, `insights`; порядок/скрытие в `he_desktop_home_layout_v1`; кнопки ↑/↓/✕; `data-widget` | `src/core/desktop-home-layout.ts`, `src/ui/desktop/DesktopHome.tsx:169-1083` |
| Today Dial | SVG-кольцо 4 сегмента (ккал, белок, вода, тренировки) + центр (ккал, приверженность); цели — только реальные | `src/ui/desktop/DesktopTodayDial.tsx` |
| Доп. блоки | KPI-ряд (`d-home-kpis`), статус-чипы, недельная статистика; стекло/доменный тинт/зерно/анимации — Bioforge Atlas | `DesktopHome.tsx`, `styles-desktop-workspace.css` §11–20 |
| Системные поверхности | Трей-меню, Jump List (4 задачи), thumbar (4 кнопки), прогресс на панели задач, toast-действия, overlay-иконка | `desktop/windows-shell.cjs`, `desktop/main.cjs` |
| Плавающие виджеты | **Нет** (в планах — только F-01 «плавающий таймер отдыха»); `backgroundMaterial`/Mica/Acrylic не реализованы (R-11/D-20); мультиокно ≤5 — обычные окна контента | `docs/WINDOWS-APP-NEXT-PLAN-2027-01-01.md` F-01, R-11 |
| Windows Widgets Board | **Нет**; требует MSIX + Windows App SDK widget provider — внешний блокер X2 (MSIX/WNS) | `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md:913` |

---

## 4. Визуальный язык «Glass 2.0» (единый для APK и Windows)

Идея — **«Lumen Glass»**: стекло не «размытие ради размытия», а слоёная линза: тёмная/светлая
полупрозрачная база + верхний световой блик (sheen) + тонкий rim-light по контуру + мягкая глубина +
один акцентный штрих на виджет. Дозированно, как в Lumen Ledger/Bioforge Atlas: без фиолетовых
градиентов, неона, эмодзи, тяжёлых теней и «стекла на всех карточках».

### 4.1. Слои (снизу вверх)

| Слой | Назначение | Dark | AMOLED | Light |
|---|---|---|---|---|
| **Base** | полупрозрачная поверхность + диагональный градиент | `#D912151C` → `#E60B0D11` (alpha ≈ 85 %; пресеты 100/85/70/50 %) | `#F2000000` → `#FA000000` (≈ 95 %, без серого шума) | `#F2FFFDFA` → `#E6F3F1EC` |
| **Sheen** | верхний блик: линейный градиент `#26FFFFFF → #00FFFFFF` по верхним 40–48 % | да (8–12 % белого) | слабее (5–7 %) | `#CCFFFFFF` → `#00FFFFFF` (тёплый, не белый) |
| **Rim-light** | 1dp контур: верх/лево светлее, низ/право темнее | `#40FFFFFF` / `#1A000000` | `#33FFFFFF` / `#00000000` | `#2E15171C` / `#0FFFFFFF` |
| **Depth** | мягкая тень/подъём (Windows — CSS; APK — 1–2dp внутренняя тень/градиент нижней кромки) | `0 12px 32px rgba(0,0,0,.38)` | `0 12px 32px rgba(0,0,0,.55)` | `0 10px 28px rgba(21,23,28,.14)` |
| **Accent** | один штрих: активная дуга/точка/хайрлайн/CTA (≤ 10–12 % площади) | lime `#c9f73a` (или выбранный акцент) | lime/акцент | `#366b00` (AA) |
| **Grain** | опционально 3–5 % шума (Windows — CSS/SVG; APK — очень лёгкий bitmap/шум в drawable, лучше не добавлять ради размера) | — | — | — |

### 4.2. Форма и типографика

- **Радиусы:** APK: 28dp (4×2/4×4/3×5), 24dp (2×2/3×2), 16–18dp (чипы/CTA); Windows: 20–24px, внутренние 12–14px.
- **Сетка/отступы:** APK: padding 12–16dp, шаг 4dp, касания ≥ 48dp (глобальный гард 48dp для виджетов уже есть),
  кнопки/чипы ≥ 44dp, между интерактивом ≥ 8dp. Windows: 12/16/20px, цель ≥ 32px (мышь) / 44px (touch).
- **Типографика:** overline 10–11sp/px, uppercase, tracking 0.08–0.12em, `--ink-dim`; value 24–34px/600
  `tabular-nums` (`font-variant-numeric: tabular-nums` в CSS, `android:fontFeatureSettings="tnum"` в TextView);
  label 12–13px; единицы/подписи — `--ink-faint`. Без эмодзи; иконки — `NativeIcons`/вектор-SVG.
- **Иконки:** APK — векторные `drawable/widget_ic_*.xml` (24dp, stroke 1.6–1.8, currentColor → tint через
  `ImageView`/`app:tint`? В RemoteViews — `setImageViewResource` + `setInt(id,"setColorFilter",color)` не
  поддерживается для произвольных типов; проще — отдельные drawable под тему или `ImageView` без tint);
  Windows — Tabler/Iconoir/существующий `DesktopIcons`.
- **Движение:** APK — RemoteViews статичен; допустимы `ripple`-селекторы на нажатие и смена состояний
  (активная метрика/чип/день) без анимаций; Windows — hover-lift 1–2px, press-scale 0.98, мягкое
  появление 160–220 мс, `prefers-reduced-motion`/`data-motion=off` выключает.
- **Состояния:** пусто/нет цели/нет данных — честные (не «0 из 0»): прочерк/подсказка; ошибка — тихая
  иконка + «Обновить»; loading — скелетон/плейсхолдер-цифры (Windows), на APK — «Обновление…».
- **Доступность:** APK — `contentDescription` у корня и кнопок (TalkBack), контраст AA (проверка
  `contrast.mjs` по веб-слою; для drawable — ручной/скриптовый аудит пар), размер шрифта не зависит от
  системного масштаба в RemoteViews (учитывать в подписях); Windows — ARIA-роли, клавиатура, фокус-кольца.

### 4.3. Темы

- **APK:** 3 темы виджетов (`dark`/`amoled`/`light`) + `system` (ночной режим ОС); в стекле — 3 набора
  фонов/чипов/CTA/колец; пользовательский акцент — на уровне текста/акцентной линии, если возможно,
  и/или Material You (API 31+): `@android:color/system_accent1_*` в `-v31`-ресурсах для дуг/точек.
- **Windows:** существующие темы (dark/light/amoled/system) и настройки прозрачности/анимаций;
  плавающие виджеты следуют теме приложения и/или своей настройке (по умолчанию — тема приложения).

---

## 5. APK: техническая реализация «Glass 2.0»

### 5.1. Что позволяет `RemoteViews` (и что нет)

- ✅ Слоистые drawable (`<layer-list>`): `<shape>` с `<gradient>` (linear/radial), `<stroke>`, `<corners>`,
  `<inset>`, `<solid>`, несколько `<item>`; ✅ `setInt(viewId, "setBackgroundResource", res)` (уже
  используется `WidgetStyle.apply`); ✅ `setTextColor`, `setImageViewResource`, `setProgressBar`,
  `setViewVisibility`, `setOnClickPendingIntent`, `setRemoteAdapter` (ListView), `setProgressBar`.
- ✅ Ripple-селектор (`<ripple>` API 21+) как фон нажимаемых TextView/ImageButton в RemoteViews
  (лаунчер инфлейтит drawable — проверить на API 26/31/36).
- ✅ `android:fontFeatureSettings="tnum"`, `android:letterSpacing`, `android:elevation` (в RemoteViews
  базовая — не рисовать тени вручную; тень на виджете задаёт лаунчер).
- ❌ Настоящий blur фона (backdrop) — недоступен в RemoteViews: «стекло» = полупрозрачная база +
  градиент + rim-light; альфа не меняется у drawable на лету → варианты прозрачности — отдельные drawable.
- ❌ Тинт `ProgressBar`/`ImageView` из RemoteViews (ColorStateList не передаётся) → кольца/иконки —
  готовые drawable под тему/акцент.
- ❌ `EditText` → уже решено быстрыми редакторами (`WidgetQuickAddActivity`).

### 5.2. Новые ресурсы (план)

- **Фоны (стекло)** — `res/drawable/widget_glass_bg_{dark,amoled,light}{,_a85,_a70,_a50}.xml` (или
  `widget_glass_bg_*` 100/85/70/50): `layer-list` = base gradient + sheen + rim + (нижняя кромка).
  Для `dark` — графит v2 (`#12151C`→`#0B0D11`), `amoled` — `#000`, `light` — фарфор (`#FFFDFA`→`#F3F1EC`).
- **Чипы** — `widget_glass_chip_{dark,amoled,light}.xml` (pill 16dp, fill 8–10 % белого/чёрного + stroke);
  активный чип — акцентная подложка/обводка (`_on`).
- **CTA** — `widget_glass_action_{dark,amoled,light}.xml` + `widget_glass_action_ripple_*.xml`:
  pill 16dp, акцент 10–12 % + обводка 40 % акцента; текст `--accent` (light — `#366b00`).
- **Кольца** — `widget_glass_ring_{kcal,protein,fat,carbs,water,streak}_{dark,amoled,light}.xml`:
  track `#26FFFFFF`/`#1F000000`, дуга — акцент/семантические цвета v2 (kcal `#c9f73a`, protein `#38bdf8`,
  fat `#f59e0b`, carbs `#f97316`, water `#38bdf8`; light — AA-версии).
- **Иконки** — `res/drawable/widget_ic_*.xml` (24dp vector, ~14 штук: play/pause/plus/check/undo/close/
  timer/water/bowl/dumbbell/calendar/note/chart/record/refresh) — заменить текстовые глифы и эмодзи.
- **Превью** — `previewLayout` (API 31+) для всех 15 info; `previewImage` PNG 2×2/4×2 для API 26–30
  (сгенерировать из glass-layout'ов скриптом/вручную; положить в `res/drawable-nodpi/widget_preview_*.png`).
- **Dynamic Color (API 31+)** — `res/drawable-v31/widget_glass_accent_*.xml` c
  `@android:color/system_accent1_*` (если тема/акцент = «Системный»); на API 26–30 — базовый lime.

### 5.3. `WidgetStyle` v2

- `normalizeTheme`: `system|dark|light` (+ `amoled` из настройки приложения `he_apk_theme_v1`).
- `bgRes(ctx)` → `widget_glass_bg_*` по теме + прозрачности (100/85/70/50), fallback на старые
  drawable при ошибке.
- `applyThemed(...)` — обновить выбор фона/цветов текста/CTA; пройти по провайдерам, которые красят
  статику вручную (Summary/Streak/Record/Calendar/Notes/Nutrition/Panel/Water/Compliance/Timer/
  Training/Workout/QuickSet) — единый helper для CTA/чипов/кольца.
- **Настройки:** добавить в карточку «Виджеты на рабочий стол» (`WidgetsSetupCard`): выбор «Стекло»
  (вкл/выкл; по умолчанию вкл после миграции), «Тема виджета: Системная/Тёмная/AMOLED/Светлая» (если
  не per-widget), прозрачность (100/85/70/50) — уже есть; подпись «Стекло 2.0».
- **Обновление всех виджетов** — существующий механизм (`WidgetBridgePlugin`/`updateAllWidgets`),
  добавить триггер при смене темы приложения/акцента.

### 5.4. Тесты/гейты APK (виджеты)

- vitest: `widget-*` (23 файла) + новые тесты на `WidgetStyle`/payload не изменились (JS-часть —
  без изменений контрактов `WidgetStore`; при новых типах — тесты `widget-sync`).
- `verify:apk-design` (`apk_markers.rs`) — расширить: наличие `widget_glass_bg_*` файлов, селекторы
  `html.app-native` не задеть (виджеты — не CSS), 48dp-таргеты, `previewLayout`/`previewImage` у всех
  info, стекло-фон у всех провайдеров, запрет эмодзи/старых navy-hex в `widget_*`-ресурсах (по списку
  исключений), наличие `tnum`, `ripple`.
- Java-тесты: добавить unit-тесты на `WidgetStyle`/resolver (JVM, без Robolectric — чистые функции;
  цвета/ресурсы — через `android.util`? если сложно — тесты на уровне `apk_markers.rs` + эмулятор).
- QA: эмулятор API 36 (`android-smoke`/`qa`-скрипты): скриншоты 3 тем на лаунчере/в приложении,
  контраст AA (текст/фон/чипы/CTA), `RemoteViews` не падает (logcat), TalkBack-обход.

---

## 6. Windows: «Пульт 2.0» + плавающие стеклянные виджеты

### 6.1. In-app «Пульт 2.0» (стеклянные виджеты внутри приложения)

- Единый glass-кит `DesktopGlassWidget` (или CSS-классы `.d-gw*`): base/sheen/rim/depth/accent из §4;
  применить к 7 виджетам + Today Dial + KPI-карточкам; убрать разнобой (сейчас виджеты — `DesktopCard`
  с разными классами `d-home-*`).
- **Редактор раскладки:** drag-and-drop за ручку (вместо/в дополнение к ↑/↓), изменение ширины
  (1/2/3 колонки, `colSpan`), «Режим редактирования» (трясущиеся ручки? без анимации-слопа — рамка/ручка),
  сохранение в `he_desktop_home_layout_v1` (расширить обратно-совместимо полем `sizes`), сброс.
- **Новые in-app виджеты** (см. §7.3): `macros` (КБЖУ-кольца/остаток), `readiness` (готовность),
  `dose` (дозы/курс), `labsDue` (анализы), `weightTrend` (спарклайн веса), `sleep` (сон/HRV).
- **Донор-стиль:** Spacedrive (стекло/градиенты/глубина), Studio Admin (KPI-карточки с дельтой),
  `rdev/liquid-glass-react`/`shuding/liquid-glass` (идеи преломления/блика для CSS/SVG), Fluent 2
  (Mica/Acrylic-токены), Motion Primitives (hover/press), Paper Shaders (едва заметный фон-шейдер,
  опционально и с `prefers-reduced-motion`).

### 6.2. Плавающие стеклянные виджеты рабочего стола (новый слой, Electron)

**Проверено по докам Electron (Context7, 02.01.2027):**
- `BrowserWindow`/`BaseWindow`: `backgroundMaterial: 'auto'|'none'|'mica'|'acrylic'|'tabbed'` и
  `win.setBackgroundMaterial(material)` — **только Windows 11 22H2+**; на Win10 — CSS-фолбэк.
- `transparent: true` — **на Windows работает только без frame** (`frame: false`).
- `setAlwaysOnTop(true, level)` — уровни `normal`/`floating`/…/`status`/`pop-up-menu`/`screen-saver`;
  `floating…status` — ниже панели задач, `pop-up-menu` и выше — поверх.
- `setIgnoreMouseEvents(true, { forward: true })` — click-through (события уходят в окно под ним);
- `setVisibleOnAllWorkspaces` на Windows — **no-op** (не использовать в плане).
- `setSkipTaskbar(true)`, `hasShadow:false`, `showInactive()`, `resizable`, `focusable:false` (для
  pinned/click-through), `-webkit-app-region: drag` (перетаскивание за ручку).

**Архитектура (файлы):**
- `desktop/widgets.cjs` (новый) — менеджер окон виджетов: `createWidgetWindow(type, saved)` /
  `restoreWidgets()` / `closeWidget()` / `listWidgets()`; `BrowserWindow`:
  `frame:false, transparent:true, backgroundColor:'#00000000', hasShadow:false, skipTaskbar:true,
  alwaysOnTop:true, resizable:true, maximizable:false, minimizable:false, fullscreenable:false,
  show:false` → `showInactive()`; `backgroundMaterial` — `acrylic` на Win11 22H2+
  (проверять `os.release()`/build ≥ 22621), иначе CSS-fallback (слои §4); `setIgnoreMouseEvents(true,{forward:true})` в click-through; `setAlwaysOnTop(true,'floating')` по умолчанию (опция «поверх всех» — `screen-saver`/top-most или `pop-up-menu`).
- **Загрузка контента:** тот же `app://healthengine.local/?widget=<type>` (SPA-маршрут; отдельный
  лёгкий lazy-чанк `src/ui/desktop/widgets/DesktopWidgetApp.tsx` + компоненты виджетов; без тяжёлого
  App/workspace). Или отдельная HTML-точка `widget.html` в Vite multi-entry — меньше грузится; решить
  при реализации (предпочтительно отдельный entry, но допустим query-параметр с early-exit).
- **Хранилище:** `userData/widgets.json` (позиция/размер/монитор/alwaysOnTop/clickThrough/opacity/
  scale/theme + whitelist типов) — валидация при чтении (как `window-state.json` + проверка мониторов);
  `he_desktop_widgets_v1` для in-app (localStorage).
- **IPC (строгий allowlist, `isTrustedIpcSender`):** `he:widget-open` (type), `he:widget-close`,
  `he:widget-list`, `he:widget-set-options` (clickThrough/alwaysOnTop/scale), `he:widget-bounds`
  (main→renderer? хранит main), `he:widget-data` (main→renderer: обновление данных, если решим
  не читать localStorage напрямую), `he:widget-command` (действия из виджета → main → главное окно:
  «открыть экран», «вода +250», «старт таймера»).
- **Данные:** виджеты читают те же localStorage-ключи (общий origin `app://`) + слушают `storage`-события
  и IPC; данные с сервера/файлов — через существующие `desktop-*` мосты; для таймера отдыха — общий
  стор/события с главным окном (или main-таймер, как в APK — единый источник).
- **Взаимодействие:** hover — показать ручку/кнопки (шестерёнка, закрыть, «закрепить»), drag за ручку
  (`app-region: drag` + кнопки `no-drag`), resize мышью (min размеры), snap к краям экрана/сетке 8px,
  двойной клик — открыть соответствующий экран, контекстное меню (закрыть/настройки/поверх всех/не
  мешать), click-through режим (иконка «глаз»/pin, выход по Ctrl+Alt+W или через трей).
- **Менеджер/галерея:** раздел «Виджеты» в «Настройках 2.0» (или отдельный шит из Command Center):
  список доступных виджетов с превью (стекло), «Добавить на рабочий стол», сохранённые экземпляры
  (показать/скрыть/удалить), «Скрыть все виджеты», «Сбросить позиции», глобальные настройки
  (прозрачность/масштаб/тема/анимации, «скрывать вместе с главным окном», «поверх всех»).
- **Поведение:** не мешают `Show desktop`; скрываются при `suspend`/lock (по желанию), при выходе —
  закрываются; ограничение числа окон (≤ 8–10); перф: лёгкие окна (без React DevTools, `sandbox`,
  `contextIsolation`), не чаще 1 rAF/сек для таймера, `backgroundThrottling` для не-таймерных.
- **Windows Widgets Board (Win+W):** требует MSIX/App SDK (`microsoft/WindowsAppSDK`, `WidgetCanvas`,
  `WinWidgets`) — **X2**; после снятия X2 — отдельный провайдер Adaptive Cards (дизайн-референс
  сохранить в этом документе; сейчас не кодить).

### 6.3. Безопасность и качество (Windows)

- Отдельные окна — `contextIsolation:true, sandbox:true, nodeIntegration:false, webSecurity:true`;
  preload — минимальный набор widget-API; IPC-валидация (тип из whitelist, координаты — числа в
  пределах дисплеев, строки ≤ лимитов); `setWindowOpenHandler` — deny/`openExternalSafe`; CSP — та же.
- Тесты: юнит-тесты `widgets.cjs` (валидация/store/позиции/мультимонитор/лимиты) — Node test runner
  или vitest; e2e Playwright Electron: открыть виджет через IPC/команду, проверить `alwaysOnTop`,
  `frame:false`/прозрачность (по состоянию/скриншоту), click-through переключение, сохранение позиции
  после перезапуска, закрытие без выхода из приложения, мультимониторная коррекция, `data-widget`.
- `verify:windows-ci`/`desktop_ci.rs`: needles новых файлов/каналов IPC/preload/widgets.cjs guard;
  `electron-builder.cjs` — включить `desktop/widgets.cjs` в asar; e2e smoke — сценарий виджета.

---

## 7. Предложения по дополнительным виджетам

> Все данные — из существующих хранилищ/движков (никаких новых медицинских чисел), действия —
> через существующие очереди/мосты; приоритет: P1 — делаем в Slot 7 первыми, P2 — следом, P3 — кандидат.

### 7.1. APK — новые виджеты (нативные, RemoteViews)

| ID | Виджет | Размер/ячейки | Что показывает | Действия без открытия приложения | Источник данных | Приор. |
|---|---|---|---|---|---|---|
| AW-01 | **Быстрый вес** | 2×2 | последний вес, дельта за 7/30 дн., дата | «＋ Вес» → `WidgetQuickAddActivity` (вес) → очередь `weight` → `he_weight_log` | `he_weight_log`/вес из профиля | **P1** |
| AW-02 | **Дозы и стек** | 2×2 / 4×2 | ближайшие приёмы БАДов/курса на сегодня, просрочено, «принято N/M» | «✓ Принял» (очередь `supp_taken`/`task_toggle`), «＋» → быстрый редактор | `he_support_diary`, `he_injection_schedule`, `he_support_plan_result` | **P1** |
| AW-03 | **Анализы** | 2×2 | дней до/после последнего забора, флаги (crit/watch) из панели, «сдать N» | тап → «Здоровье → Анализы» (deep link) | health/labs-снапшот (HS-1: панели/скоры), `he_lab_entries` | **P1** |
| AW-04 | **Готовность** | 2×2 / 4×2 | индекс готовности (P2), сон, HRV/пульс покоя (Health Connect, если есть), светофор | тап → «Здоровье → Пульс» | health-index/Health Connect мост | **P2** |
| AW-05 | **Сон и шаги** | 2×2 / 4×1 | сон (ч), шаги/цель, HRV | «Обновить» (Health Connect sync) | Health Connect/`saveWearableDaily` (30 дн.) | **P2** |
| AW-06 | **Остаток КБЖУ** | 4×1 | «Осталось X ккал · Б Y · Ж Z · У W» + мини-полоса | «＋ Еда» → быстрый редактор | `diary-storage-v2`, `readPlanTargets` | **P2** |
| AW-07 | **Ближайшее** | 2×2 / 4×1 | следующее напоминание/событие плана (через X мин/ч) | «✓» (отметить), тап → раздел | `he_coach_planner`, напоминания | **P2** |
| AW-08 | **Прогресс цели** | 4×1 | вес к цели (спарклайн 7 точек, рисуется в Bitmap через `setImageViewBitmap`) | тап → «Профиль → Дневники» | `he_weight_log`, цель | **P3** |
| AW-09 | **Чек-ин** | 2×2 | самочувствие/настроение 1–5 (чипы) | тап → запись чек-ина | `weekly-checkin`/дневник | **P3** |

*Уже есть (не дублировать):* Проведение, Тренировка, Таймер, Комплаенс, Итоги, Серия, Рекорд, Питание,
Аналитика питания, Вода, Календарь, Заметки, QuickSet. **Первый набор Slot 7:** AW-01, AW-02, AW-03
(P1) + AW-04/AW-05/AW-06 (P2).

### 7.2. Windows — плавающие стеклянные виджеты рабочего стола (новые)

| ID | Виджет (тип) | Размер по умолчанию | Что показывает | Действия | Источник | Приор. |
|---|---|---|---|---|---|---|
| WW-01 | **Таймер отдыха** (`rest-timer`) | 220×140 | кольцо/время, подход/упражнение | +15 с / пауза / пропустить / сброс; звук/тост | тренировочная сессия/таймер | **P1** (F-01) |
| WW-02 | **Today Dial** (`today-dial`) | 240×240 | 4 сегмента: ккал/белок/вода/тренировки + центр | тап → «Пульт»/раздел; hover-детали | `desktop-home-data` | **P1** |
| WW-03 | **Вода** (`water`) | 200×96 | мл/цель, полоса | +250 / +500 / −, undo | `he_water_log` | **P1** |
| WW-04 | **Быстрый ввод** (`quick-capture`) | 320×72 | «＋ Вес · Вода · Еда · Заметка» | открывает Quick Capture/мини-ввод; ввод веса/воды на месте | `desktop-quick-capture-apply` | **P1** |
| WW-05 | **КБЖУ** (`macros`) | 280×120 | остаток ккал + Б/Ж/У полосы | «＋ Еда» → Nutrition; hover — факт/цель | `desktop-home-data` | **P2** |
| WW-06 | **Тренд веса** (`weight-trend`) | 280×130 | спарклайн 14/30 дн., дельта, последний вес | + вес, переключение периода | `he_weight_log` | **P2** |
| WW-07 | **Готовность** (`readiness`) | 220×160 | индекс/сон/HRV, светофор | тап → «Здоровье» | health-index/Health Connect | **P2** |
| WW-08 | **Агенда** (`agenda`) | 280×180 | 3 ближайших события/напоминания | ✓ отметить, тап → Календарь | `he_coach_planner`, напоминания | **P2** |
| WW-09 | **Дозы** (`dose`) | 240×110 | ближайшие БАДы/курс | ✓ принял / + | support/injection store | **P2** |
| WW-10 | **Анализы** (`labs-due`) | 220×110 | дней до/флаги | тап → Анализы | labs/health summary | **P2** |
| WW-11 | **Серия/рекорд** (`streak`) | 200×100 | серия недель, PR | тап → Тренировки | summary/streak | **P3** |
| WW-12 | **Следующая тренировка** (`next-workout`) | 280×110 | день плана, упражнения (1–2) | «▶ Начать» (открывает сессию) | plan/runtime | **P3** |

### 7.3. Windows — новые in-app виджеты «Пульта» (к 7 существующим)

| ID | Виджет | Что показывает | Приор. |
|---|---|---|---|
| IW-01 | **КБЖУ** (`macros`) | кольца ккал/Б/Ж/У + остаток, «＋ Еда» | P2 |
| IW-02 | **Готовность** (`readiness`) | индекс, сон, HRV/пульс | P2 |
| IW-03 | **Дозы/курс** (`dose`) | сегодняшние приёмы, отметка | P2 |
| IW-04 | **Анализы** (`labsDue`) | последний забор, флаги, что сдать | P2 |
| IW-05 | **Тренд веса** (`weightTrend`) | спарклайн 14/30 дн., цель | P3 |

---

## 8. Доноры (реальные, проверены GitHub API 02.01.2027)

### 8.1. Стекло / Liquid Glass / десктопный визуал

| Донор | ★ / лицензия / стек | Что берём | Куда |
|---|---|---|---|
| [rdev/liquid-glass-react](https://github.com/rdev/liquid-glass-react) | 7 319 · MIT · TS/React · 2025-06-13 | Приёмы настоящего liquid-glass (преломление/блик/искажение на SVG-фильтрах), API `displacementScale`/`elasticity`/`saturation`/`blur` — перенести идею на SVG-фильтр/`backdrop-filter` в CSS-кит стекла Windows | In-app виджеты «Пульта» и плавающие виджеты (CSS/SVG), оболочка Bioforge |
| [shuding/liquid-glass](https://github.com/shuding/liquid-glass) | 1 272 · MIT · JS · 2026-03-26 | Copy-paste SVG-shader liquid glass (feDisplacementMap) — компактный референс | Там же |
| [paper-design/shaders](https://github.com/paper-design/shaders) | 4 373 · Apache-2.0 · TS · 2026-12-18 | Canvas-шейдеры (mesh-градиент, зерно, лучи) для фона карточек/виджетов (дозированно, отключаемо) | Фон плавающих виджетов/Пульта |
| [spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | 40 016 · Apache-2.0 · Rust/React · 2027-01-01 | Стеклянные панели, градиенты/тени/глубина, сетка карточек | Пульт 2.0, floating glass |
| [microsoft/fluentui](https://github.com/microsoft/fluentui) | 20 497 · other · TS · 2026-12-31 | Fluent 2 токены Mica/Acrylic, слои/тени | `backgroundMaterial:'acrylic'` + CSS fallback |
| [GANSGX/liquid-glass-css](https://github.com/GANSGX/liquid-glass-css) | 9 · MIT · CSS · 2026-05-17 | Минимальный pure-CSS dark-first glass-кит (только идея, мал) | Справка |

### 8.2. Android-виджеты (Material 3 / виджет-студии / стекло)

| Донор | ★ / лицензия / стек | Что берём | Куда |
|---|---|---|---|
| [material-components/material-components-android](https://github.com/material-components/material-components-android) | 17 521 · Apache-2.0 · Java · 2026-12-28 (1.14.0 M3 Expressive) | Токены M3 Expressive: формы, state layers, тональные поверхности, типографика (emphasized), палитра состояний | `res/drawable/widget_glass_*`, `values`/`values-v31`, размеры/типографика |
| [material-foundation/material-color-utilities](https://github.com/material-foundation/material-color-utilities) | 2 338 · Apache-2.0 · TS · 2026-12-30 | Генерация тональной палитры из seed (tonal_spot/expressive/neutral) для тем/акцентов виджетов | `WidgetStyle` v2 (порт/таблица), `values-v31` |
| [sadellie/sukko](https://github.com/sadellie/sukko) | 202 · GPL-3.0 · Kotlin · 2026-12-31 | UX конструктора виджетов (KWGT-альтернатива): превью, параметры, список элементов | `WidgetStudioPreview`/`WidgetsSetupCard` UX |
| [jahirfiquitiva/Kuper](https://github.com/jahirfiquitiva/Kuper) | 251 · other · Kotlin · 2026-10-10 | Дашборд/пикер виджет-паков, превью, `requestPinAppWidget`-паттерны | Карточка «Виджеты на рабочий стол», превью |
| [jahirfiquitiva/Blueprint](https://github.com/jahirfiquitiva/Blueprint) | 960 · other · Kotlin · 2026-10-11 | Дашборд с настраиваемыми карточками (иконки/темы) | UI выбора/настроек виджетов |
| [AumGupta/KWGT-Widgets](https://github.com/AumGupta/KWGT-Widgets) | 602 · MIT · Python/KWGT · 2025-06-09 | Идеи компоновок виджетов (плитки, кольца, minimal-числа) | Макеты AW-01…AW-09 / редизайн 12 |
| [WollyDev24/YouShade](https://github.com/WollyDev24/YouShade) | 26 · Apache-2.0 · Kotlin · 2026-07-17 | KWGT-виджеты в стиле Material 3 Expressive (shape/цвет/типографика) | Стекло 2.0, акценты |
| [prashant-nagare/expressive-widgets](https://github.com/prashant-nagare/expressive-widgets) | 1 · MIT · Java · 2026-12-10 | 24 M3-Expressive виджета (organic shapes, dynamic color) — идея-каталог | Справка (мал) |
| [android/user-interface-samples](https://github.com/android/user-interface-samples) | 4 591 · Apache-2.0 · Kotlin · 2025-07-11 (архив) | Best practices AppWidget/UI (архив) | Справка |
| [androidx/androidx](https://github.com/androidx/androidx) | 6 186 · Apache-2.0 · Kotlin · 2026-12-31 | Jetpack Glance (современный API виджетов, внутри репо) — референс; переходить на Glance не планируем (Java/RemoteViews) | Справка |
| [kirieska392/TARHUN-Glass](https://github.com/kirieska392/TARHUN-Glass) · [shafl39rus-lab/GlassWidget](https://github.com/shafl39rus-lab/GlassWidget) | 0 · MIT/Kotlin · 2026 | Нишевые Android glass-виджеты — звёзд нет, только идея (не донор кода) | Справка |

### 8.3. Windows-виджеты и десктопные «гаджеты»

| Донор | ★ / лицензия / стек | Что берём | Куда |
|---|---|---|---|
| [beyluta/WinWidgets](https://github.com/beyluta/WinWidgets) | 183 · GPL-3.0 · C · 2026-10-24 | Web-based desktop widgets на Windows 11 (HTML/CSS/JS) — архитектурный референс «веб-виджет как окно» | `desktop/widgets.cjs` + window entry |
| [shanselman/WidgetCanvas](https://github.com/shanselman/WidgetCanvas) | 42 · MIT · C# · 2026-12-29 | Плавающие Adaptive Cards на десктопе + pin в Win+W — UX/форматы | Галерея/менеджер, будущий Win+W |
| [nhatnguyends/Lumen](https://github.com/nhatnguyends/Lumen) | 78 · MIT · Rust · 2026-12-27 | Win11-виджеты «fusable» — идеи компоновки/окон | Плавающие виджеты |
| [microsoft/WindowsAppSDK](https://github.com/microsoft/WindowsAppSDK) + [WindowsAppSDK-Samples](https://github.com/microsoft/WindowsAppSDK-Samples) | 4 765 / 1 043 · MIT · C++/C# · 2026-12-30 | Официальный Widget Board provider (Adaptive Cards) — путь Win+W; требует MSIX (X2) | После X2 |
| [rainmeter/rainmeter](https://github.com/rainmeter/rainmeter) | 6 299 · GPL-2.0 · C++ · 2026-12-31 | Проверенная модель desktop-виджетов (позиции/скины/обновления) — UX-референс | Менеджер виджетов |
| [SilverAzide/Gadgets](https://github.com/SilverAzide/Gadgets) | 533 · other · 2027-01-01 | Информационно-плотные гаджеты (мониторинг) — компоновка KPI-мини-виджетов | WW-02, WW-06, WW-07 |
| [creewick/MontereyRainmeter](https://github.com/creewick/MontereyRainmeter) | 521 · other · архив 2023-11-14 | «Монтерей»-стекло/прозрачность/скругления (архив, идеи) | Стеклянный стиль |
| [modkavartini/catppuccin](https://github.com/modkavartini/catppuccin) (Rainmeter) | 348 · ? · 2026-05-18 | Палитры/темы для виджетов | Темы (dark/light/amoled) |
| [mpurses/Sonder](https://github.com/mpurses/Sonder) | 312 · ? · 2023-11-21 (архив) | Минималистичные современные плитки | Компоновка |
| [raiguard/ModernGadgets](https://github.com/raiguard/ModernGadgets) | 298 · MIT · NASL · архив | Плотные «modern gadgets» — сетки/типографика | Справка |
| [Droptop-Four/Droptop-Four](https://github.com/Droptop-Four/Droptop-Four) | 264 · ? · 2027-01-01 | Меню-бар/панели рабочего стола (UX) | Справка |
| [noobpt/Glass_Explorer](https://github.com/Noobpt/Glass_Explorer) | 3 · MIT · Rust · 2026-10-23 | Маленький пример Windows glass-виджета (Rust) — только идея (мал) | Справка |
| [jokyme/Deskset](https://github.com/jokyme/Deskset) | 63 · GPL-3.0 · Swift · 2026-12-30 | Desktop widgets/Widget Studio (macOS) — UX-референс | Галерея виджетов |

**Не тянуть:** тяжёлые JS-анимации/шейдеры в APK (GPU/батарея), Glance/Compose-миграцию (Java/RemoteViews),
MSIX/Win+W до снятия X2, Rainmeter как зависимость, платные/закрытые наборы, новые npm-пакеты;
всё — на существующих `RemoteViews`/React/Electron API и выборочных SVG.

---

## 9. План работ (`GW-*`) и интеграция в итоговый план

> В [`FINAL-MASTER-PLAN-2027-01-02.md`](FINAL-MASTER-PLAN-2027-01-02.md) — **Slot 7**
> «Glass Widgets 2.0» (Lane A — APK-V7, Lane W — W14), параллельно с другими слотами по файлам
> (виджеты не пересекаются с основными экранами; `App.tsx`/`WidgetsSetupCard` — через лида).

| ID | Работа | Слой | Сл. | Приёмка |
|---|---|---|---|---|
| GW-APK-1 | Glass-ресурсы и `WidgetStyle` v2: 12 фонов (3 темы × 4 прозрачности), чипы/CTA/ripple, кольца, иконки, `tnum`; перекраска всех 15 провайдеров; темы `amoled`/`system`/`dark`/`light` | APK | L | Все виджеты рендерятся в 3 темах без падений; контраст AA; скриншоты; `verify:apk-design` OK |
| GW-APK-2 | Превью и пикер: `previewLayout` (API 31+) + `previewImage` (26–30) у всех, `targetCell*`, `widgetFeatures`, описания; `WidgetsSetupCard`/`WidgetStudioPreview` — стеклянные превью и настройки («Стекло», тема, прозрачность) | APK | M | В системном пикере — стеклянные превью; настройки применяются ко всем виджетам |
| GW-APK-3 | Material You/динамический акцент (API 31+): `-v31` ресурсы, акцентные дуги/линии по `system_accent1_*` | APK | M | На Android 12+ акцент виджета = системный; на 8–11 — lime |
| GW-APK-4 | Новые виджеты P1: AW-01 Быстрый вес, AW-02 Дозы и стек, AW-03 Анализы (очередь/провайдеры/синк/тесты) | APK | L | Виджеты работают без открытия приложения; очереди применяются; тесты `widget-sync`; QA-скриншоты |
| GW-APK-5 | Новые виджеты P2: AW-04 Готовность, AW-05 Сон и шаги, AW-06 Остаток КБЖУ (+P3 AW-07 Ближайшее/AW-08 Прогресс цели) | APK | L | То же; честные пустые состояния (нет Health Connect → «нет данных») |
| GW-APK-6 | Гарды/QA: расширить `apk_markers.rs` (glass-ресурсы, preview, запрет navy/эмодзи, 48dp), эмулятор-скриншоты 3 тем, логкат | APK | S–M | Гард зелёный; CI smoke PASS; отчёт |
| GW-WIN-1 | «Пульт 2.0»: glass-кит виджетов (rim/sheen/depth/accent), применить к 7 виджетам + Today Dial + KPI; drag-reorder/resize (`he_desktop_home_layout_v1` + `sizes`), режим редактирования, состояния | Win | L | Скриншоты 1440/1024/900 × dark/light/amoled; e2e; тесты layout; guard/FPS |
| GW-WIN-2 | Плавающие виджеты — каркас: `desktop/widgets.cjs` (окно/позиции/мультимонитор/always-on-top/click-through/Acrylic Win11 22H2+/CSS fallback), preload/IPC allowlist, `?widget=` entry + lazy-компоненты, `widgets.json` store, лимиты, жизненный цикл | Win | L | Открытие/закрытие/перетаскивание/сохранение позиции после перезапуска; e2e; `verify:windows-ci` |
| GW-WIN-3 | Плавающие виджеты — набор P1: WW-01 таймер отдыха (F-01), WW-02 Today Dial, WW-03 Вода, WW-04 Быстрый ввод; P2: WW-05…WW-10 | Win | L | Каждый виджет: данные/действия/темы/стекло; e2e + ручной QA; скриншоты |
| GW-WIN-4 | Менеджер/галерея виджетов: раздел «Виджеты» в настройках/Command Center, превью, добавить/убрать/скрыть все/сброс позиций, настройки (прозрачность/масштаб/тема/поверх всех/не мешать/скрывать с окном), хоткей | Win | M | UI/клавиатура/ARIA; тесты; e2e |
| GW-WIN-5 | In-app виджеты P2: IW-01 КБЖУ, IW-02 Готовность, IW-03 Дозы, IW-04 Анализы, IW-05 Тренд веса | Win | M | В `HOME_WIDGET_IDS`/`desktop-home-layout` обратно-совместимо; тесты; скриншоты |
| GW-WIN-6 | Гарды/e2e/доки/скриншоты: `desktop_ci.rs` needles, Playwright Electron-сценарии, `electron-builder.cjs` (asar), `docs/WINDOWS-APP.md`, отчёт | Win | S–M | Всё зелёное; отчёт с цифрами |

**Внешний блокер:** Windows Widgets Board (Win+W) — после снятия X2 (MSIX/App SDK widget provider);
дизайн-референс (Adaptive Cards, `WinWidgets`/`WidgetCanvas`) сохранить, код не начинать.

**Риски:** RemoteViews-ограничения (нет blur/тинта) — компенсируем слоями/3 темами; производительность
стекла в WebView (blur ≤ 2 слоёв, `prefers-reduced-transparency`, Win10 — без blur); click-through окна
(выход по hotkey/трею, чтобы не «потерять» виджет); чужие WIP в `App.tsx`/`App.ts`/`styles-native.css`
— только через лида; много виджетов — держать единый helper, не дублировать логику.
