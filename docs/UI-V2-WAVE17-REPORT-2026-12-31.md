# Волна 17 — UI-W1 «Оболочка и навигация» (31.12.2026)

Отчёт о выполнении волны UI-W1 из `docs/MASTER-PLAN-2026-12-30.md` §8.3–8.4 / §9: единый реестр навигации,
оболочка приложения (ContextBar, нижний док 5 слотов + «＋», левый Rail для desktop-web ≥ 1180, Command Palette,
Quick Sheet), хаб «Здоровье», свайпы/бейджи/prefetch, осознанное обновление тестов и APK-маркеров.
Контент экранов остаётся в старом оформлении (редизайн — волны UI-W2…UI-W5).

## 1. Зафиксированное решение по навигации

- **5 слотов дока** (mobile / APK / web < 1180): **Сегодня** (`home`) · **Тренировка** (`training`) · **＋** (Quick Sheet) ·
  **Здоровье** (хаб `tab='health'` → 4 карточки-сегмента `labs`/`risks`/`pharma`/`support`) · **Питание** (`nutrition`).
- **Профиль** — аватар в правом верхнем углу ContextBar (`data-tab="profile"`, бейдж `!` недозаполненного профиля,
  `data-badge`), а также пункт в Quick Sheet и подвал Rail.
- **Вторичные** (Календарь, Заметки, Журнал, Тренер, Статьи, Магазин) — из Quick Sheet («＋») и Command Palette;
  все старые `Tab`-id, алиасы `NAV_TARGETS`, `resolveNavTarget`, deep links (`he_sup_nav_v1`, `he_studio_nav_v1`,
  `#pl-plan-*`, widget/deep-link, `training-open-tab`) сохранены.
- **Desktop web ≥ 1180px** — левый стеклянный Rail (`nav[data-lx-nav="rail"]`: 4 направления + сегменты здоровья +
  «Личное»/«Материалы» + Профиль внизу), сверху ContextBar; док скрыт. **Windows-десктоп** (`isDesktopApp()`) остаётся
  на `DesktopChrome`: мобильные классы/отступы (`lx-shell-content`, `.lx-bar--shell`, `.lx-rail--*`) ему не
  добавляются, ветка не тронута.

## 2. Изменения по файлам (R1…R10)

| R# | Что | Файлы |
| --- | --- | --- |
| R1 | Единый реестр навигации: destinations (5 слотов, RU/EN, иконки, `matches`, `badgeKeys`), сегменты хаба «Здоровье», вторичные, 6 быстрых действий, `QUICK_SHEET_LINKS`, `SWIPE_ORDER`, `dockBadge`, `nextSwipeTab`, заголовки/крошки/иконки, недавние `he_nav_recent_v1` | `src/ui/nav-registry.ts`, `src/ui/__tests__/nav-registry.test.ts` (17) |
| R2 | Shell: `AppContextBar` (AppBar: крошки хаба, заголовок, поиск→палитра (+прогрев чанка по наведению/фокусу), синк/язык 44px, аватар→Профиль, сворачивание при скролле), `AppDock` (5 слотов, `data-tab`/`data-badge`/`aria-current`, prefetch, бейдж в `aria-label`), `AppSideRail` (≥1180), `AppOverlays` (Quick Sheet + ленивая `AppPalette`); `App.tsx`: `Tab += 'health'`, рендер оболочки, рендер `HealthHub`, свайпы по `SWIPE_ORDER`, бейджи на web/TG/APK, общий кэш чанков `loadScreen` (prefetch + lazy делят один промис), haptics «＋»/действий (APK), отмена отложенного `training-open-tab` при уходе с вкладки, снят глобальный `<NativeFab>`; `AppBar` — `avatarBadge`/`avatarTab`/`compact`/`onSearchPrefetch`; `HubGrid/HubCard` — `dataTab`/`badge` | `src/ui/shell/AppChrome.tsx`, `src/App.tsx`, `src/ui/kit/AppBar.tsx`, `src/ui/kit/HubGrid.tsx` |
| R3 | Command Palette: движок индекса `nav-palette.ts` (недавние, экраны/сегменты, студии `searchStudioIndex` + EN-поля + frozen «Диагностика»/«Биомеханика», 16 калькуляторов по `resolveStudioTarget`, упражнения каталога v2 с RU→EN запросами и сопоставлением с каталогом «Лаборатории», быстрые действия; fuzzy-скоринг) + kit-компонент (портал, combobox/listbox, `aria-activedescendant`, ↑/↓/Home/End/Enter/Esc, focus-trap, возврат фокуса); индекс и каталог v2 (~802 КБ) — в отдельном ленивом чанке `AppPalette` (entry его не тянет); хоткеи Ctrl+K/⌘K и «/» (игнор в полях ввода и на Windows-десктопе); переходы: вкладка/подвкладка, frozen/легаси-режим → `training-open-tab` после монтажа `training-screen` (с токеном отмены), упражнение → `he_exercise_lab_v1.selectedId` (lab-id) либо `pendingV2Id` (v2-id; `ExerciseLabMerged` выбирает пару или открывает «Своё упражнение» с заполненными полями, прежний выбор сохраняется) + `exercise_lab` | `src/ui/shell/AppPalette.tsx`, `src/ui/nav-palette.ts`, `src/ui/kit/CommandPalette.tsx`, `src/ui/screens/TrainingScreen_parts/ExerciseLabMerged.tsx`, `src/ui/__tests__/nav-palette.test.ts` (19), `src/ui/kit/__tests__/command-palette.test.tsx` (11) |
| R4 | Quick Sheet «＋» на `GlassSheet`: 6 быстрых действий (`meal`, `water`, `workout`, `measure`, `note`, `event`) + 7 переходов; вода вынесена в общий `quick-water.ts` (`logQuickWater`: APK — очередь виджета, web/TG — `he_water_log` + `he-water-updated`, тосты, откат при квоте; на капе 10000 — тост «цель достигнута» вместо ложного «+250», день выше капа не уменьшается) — им пользуются и Quick Sheet, и `NativeFab` | `src/ui/kit/QuickSheet.tsx`, `src/ui/native/quick-water.ts`, `src/ui/native/NativeFab.tsx`, `src/ui/__tests__/quick-water.test.ts` (12), `src/ui/kit/__tests__/quick-sheet.test.tsx` (6) |
| R5 | Экран-хаб «Здоровье» (`tab='health'`): `ScreenHeader` + `HubGrid` из 4 `HubCard` (Анализы/Риски/Фарма/БАДы) с живыми показаниями из localStorage (без выдуманных нулей; пустые состояния с подсказкой; бейджи: БАДы — `he_drug_warnings.highCount`, Анализы — число маркеров вне нормы; тон риска — по единой шкале `core/utils/risk-colors` 25/50/75), переходы `go('labs'|'risks'|'pharma'|'support')`; легаси-вкладки остаются валидными | `src/ui/HealthHub.tsx`, `src/ui/health-hub-model.ts`, `src/ui/__tests__/health-hub.test.tsx` (25) |
| R6 | Свайпы APK по 4 направлениям (с вторичных — игнор), бейджи (`dockBadge` агрегирует `support` в слот «Здоровье»; `profile` — на аватаре; считается и на web/TG; бейдж входит в доступное имя кнопки), `he_sup_nav_v1` сбрасывается при входе в БАДы без subTab; `apk_markers.rs`: маркеры перенесены на `AppChrome.tsx` (`data-tab={item.tab}`, `data-badge={dockBadge(navBadges, item)}`, `aria-current`) и `App.tsx` (`<AppContextBar>`, `<AppDock>`, `<AppOverlays>`, `<NativeOfflinePill>`) | `tools/he-verify/src/apk_markers.rs`, `src/ui/__tests__/athletic-design-guards.test.ts`, `src/ui/__tests__/native-fab-web-water.test.tsx`, `src/ui/__tests__/app-shell-nav.test.tsx` (17) |
| R7 | CSS: `styles.css` §127.14–127.15 (ContextBar, док, Rail, палитра, Quick Sheet, хаб; стекло только на `.lx-rail--*`/`.lx-bar--*`/`.lx-sheet*`; композит `--accent-gradient` для светлой темы web; `.lx-sheet-backdrop` z-index 1350 выше дока/рейла/ContextBar; отступы оболочки только вне `html.app-desktop`; пилюли ContextBar 44px); `styles-native.css` §127.15 (APK: ContextBar в зарезервированной полосе `--app-safe-top + 4..48px` над hero, док 5 слотов внизу, палитра/Quick Sheet; все селекторы `html.app-native`, без raw-hex) | `src/styles.css`, `src/styles-native.css` |
| R8 | Тесты: новые `nav-registry` (17), `nav-palette` (19), `quick-water` (12), `health-hub` (25), `command-palette` (11), `quick-sheet` (6), `app-shell-nav` (18: док, HealthHub, аватар/крошки, Quick Sheet, палитра клавиатурой/кнопкой Поиск, свайпы, бейджи, EN, Rail, haptics, упражнение/лаборатория + снятие `pendingV2Id`, защита Windows-десктопа); осознанно перенастроены 2 проверки (`athletic-design-guards`, `native-fab-web-water`) | `src/ui/__tests__/app-shell-nav.test.tsx` и др. |
| R9 | Проверки (ниже) | — |
| R10 | Документация: этот отчёт и разделы 3–8 `docs/DESIGN-V2.md` | `docs/DESIGN-V2.md`, `docs/UI-V2-WAVE17-REPORT-2026-12-31.md` |

### 2.1. Раунд исправлений по ревью (P1/P2/P3)

- **P1 — Windows-десктоп получал отступы мобильной оболочки**: `lx-shell-content` теперь не навешивается при
  `isDesktopApp()`, CSS-правила отступов и media ≥1180 исключают `html.app-desktop` (`:not(.app-desktop)`);
  тест desktop-ветки проверяет отсутствие `.lx-shell-content`.
- **P2 — бейджи Windows-десктопа**: поведение сохранено как до волны 17 (эффект бейджей был APK-only, DesktopChrome
  получал `{}`); неверный комментарий в `App.tsx` исправлен, регрессии нет.
- **P2 — тяжёлый каталог упражнений в entry-бандле**: индекс палитры вынесен в отдельный ленивый чанк
  `src/ui/shell/AppPalette.tsx` (React.lazy при первом открытии, prefetch в APK-простое и по наведению/фокусу на
  «Поиск»). Сборка: `AppPalette-*.js` 20 КБ, каталог `exercise-catalog-v2.engine-*.js` 802 КБ — отдельный чанк,
  в entry (`index-*.js`) строк каталога нет, статических импортов `AppPalette`/каталога/студий у entry нет.
- **P2 — выбор упражнения v2 без `legacyId`**: палитра сопоставляет v2 → lab-id (зеркало `findLabExerciseForV2`), при
  отсутствии пары пишет `pendingV2Id` (не затирая `selectedId`), а `ExerciseLabMerged` при монтировании разбирает его:
  выбирает lab-пару или открывает «Своё упражнение» с заполненными полями. Тесты проверяют валидность id и сохранение
  прежнего выбора.
- **P2 — тач-цели 44px у пилюль ContextBar**: `.lx-bar__pills button { min-width/min-height: 44px !important }`
  (инлайн-стили `KvSyncButton`/`LocaleToggle` перекрыты), native-переопределение 36px удалено; QA 390px без overflow.
- **P2 — haptics**: APK-only `haptics('light')` на «＋»/поиск и `haptics('medium')` на быстрых действиях (как у
  снятого `NativeFab`); покрыто тестом (web — без вызовов).
- **P3 — EN-студии в палитре**: поиск по `titleEn`/`labelEn`/`keywords` (доп. проход после `searchStudioIndex`),
  EN-подзаголовок без русского `sectionDesc`; тест `joints`/`load studio` (EN) + отсутствие кириллицы в подзаголовке.
- **P3 — мёртвые выходы**: неиспользуемый `PINNED_TABS` удалён из реестра и теста; `labsBadge` выведен бейджем на
  карточке «Анализы» (число маркеров вне нормы); `tone` риска синхронизирован со шкалой `core/utils/risk-colors`
  (low <25, moderate <50, high <75, very_high ≥75 → `danger` ≥75, `warn` 25–74), тесты обновлены.
- **P3 — `quick-water` у капа**: сумма дня не уменьшается, если уже выше капа; тост сообщает фактически добавленное
  (`+50` при 9950→10000) или «Дневная цель воды достигнута» на/выше капа; тесты добавлены.
- **P3 — гонка таймера `openTrainingEvent`**: токен `trainingOpenSeqRef` (инкремент в `go()` и новом вызове) отменяет
  опрос при уходе с тренировки; `send` дополнительно проверяет `tabRef.current === 'training'`.
- **P3 — a11y бейджей**: бейджи дока/рейла/аватара входят в `aria-label` кнопок (визуальный бейдж остаётся
  `aria-hidden`, чтобы не читался дважды).
- **P3 — тесты**: добавлены проверки desktop-класса, haptics, валидности lab-id/pendingV2Id, EN-студий, капа воды.

### 2.2. Второй раунд по ревью (ленивая палитра и хвосты)

- **P2 — первый показ палитры на web/TG и APK-idle**: убран безусловный APK-прогрев палитры в простое (900 мс);
  префетч чанка — только по намерению (наведение/тап/фокус на кнопке «Поиск» в ContextBar). Ленивый чанк обёрнут в
  `PaletteBoundary` (сбой загрузки не роняет дерево App: палитра закрывается, lazy пересоздаётся — следующее
  открытие повторяет `import()`), а `Suspense` показывает лёгкий стеклянный шит «Загрузка поиска…» (без новых
  классов/CSS), поэтому Ctrl+K/«/» сразу даёт видимый отклик и не теряет состояние.
- **P3 — `quick-water` гонка**: `addedMl` считается атомарно внутри `appendWaterInternal` (публичный
  `appendWaterToday` возвращает прежний `{ ok, totalMl }`), убрано раздельное чтение `he_water_log`.
- **P3 — «залипший» `pendingV2Id`**: при уходе с вкладки «Тренировка» (любой `go()` с `t !== 'training'`) отложенный
  `pendingV2Id` снимается из `he_exercise_lab_v1` (`selectedId`/прочие поля сохраняются); покрыто тестом.
- **Тесты**: +1 тест «кнопка Поиск (наведение/клик) открывает палитру» (`app-shell-nav` — 18), проверка снятия
  `pendingV2Id` при уходе с тренировки.

### Осознанные решения и совместимость

- **`NativeFab`** снят с `App.tsx` (его роль выполняет «＋» дока → Quick Sheet); сам компонент `src/ui/native/NativeFab.tsx`
  и его тесты оставлены рабочими (вода — через `quick-water.ts`), мёртвый CSS/компонент чистится в UI-W7.
- **`apk-top-pack`**, `swipe-tabs-native`, `training-studio-routing`, `labs-risk-native`, `nutrition-native`,
  `pharma-support-native`, `home-profile-shop-native`, `desktop-*` — зелёные **без изменений** (старые контракты
  `data-tab`/`data-badge`/`aria-current`/`NAV_TARGETS`/`resolveNavTarget`/`he_sup_nav_v1` сохранены).
- **Светлая тема web**: добавлен `--accent-gradient: linear-gradient(135deg, #006b45 0%, #005a3a 100%)` — без него
  белый `--accent-contrast` наследовал тёмный градиент (`#00e68a → #00b864`) и давал < 2:1 на активном пункте дока
  и на легаси-кнопках `.ath-btn--primary`/`.btn-primary` (тоже используют `--accent-contrast`).
- **`.lx-sheet-backdrop` z-index 80 → 1350**: GlassSheet/Quick Sheet должны быть выше оболочки (док 120, Rail 115,
  ContextBar 110), иначе нижние пункты листа перехватывались доком (найдено QA-прогоном).
- **`loadScreen(tab)`** — prefetch и `React.lazy` используют один промис чанка на экран (без дубля `import()` и
  без гонки при быстром переходе).

## 3. Проверки (фактические выводы)

| Проверка | Результат |
| --- | --- |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0, 0 ошибок (весь проект) |
| `npx vitest run` — новые модули | `nav-registry` 17/17, `nav-palette` 19/19, `quick-water` 12/12, `health-hub` 25/25, `command-palette` 11/11, `quick-sheet` 6/6, `app-shell-nav` 18/18 |
| `npx vitest run` — навигация/kit/guard-батч (16 файлов) | `Test Files 16 passed (16)`, `Tests 209 passed (209)`: `apk-top-pack` 33, `kit` 23, `design-tokens-v2` 7, `native-fab-web-water` 11, `native-fab-water-fail` 1, `training-fab-hidden` 4, `swipe-tabs-native` 9, `shared-contrast` 8, `articles-reader-polish` 5 и новые модули |
| `npx vitest run` — профили/десктоп/экраны батч (19 файлов) | `Test Files 19 passed (19)`, `Tests 192 passed (192)` (`profile-deep-targets`, `profile-deep-links`, `profile-coach-wiring`, `risk-women-deeplink`, `profile-fresh-defaults`, `desktop-app-lock`, `app-desktop-deeplink`, `desktop-sidebar`, `training-native`, `dashboard-native`, `dashboard-first-run`, `home-profile-shop-native`, `labs-risk-native`, `nutrition-native`, `pharma-support-native`, `hubs-deep-native`, `apk-support-pack`, `data-space-banner`, `coach-corner-button`) |
| `npx vitest run src/ui/__tests__/athletic-design-guards.test.ts` | `12 passed | 1 failed (13)` — падает только чужой тест про `WebkitLineClamp:2` в `LabsScreen.tsx` (см. §4); наш изменённый тест («APK: быстрые действия живут в доке…») проходит. До чужой правки `LabsScreen.tsx` файл проходил 13/13 |
| `npx prettier --check` изменённых файлов | «All matched files use Prettier code style!» |
| `npm run verify:apk-design` | exit 0 — `[check-apk-markers] OK` (Rust `he-verify` пересобран) |
| `npm run verify:apk-ci` | exit 0 — `[check-apk-workflow] OK` |
| `cargo test --release --manifest-path tools/he-verify/Cargo.toml` | 64 passed, 0 failed (59 тестов волны 17 + 5 из чужой правки `desktop_ci.rs`); `cargo fmt --check` exit 0 |
| `vite build` (web) | exit 0, PWA precache 483 entries; `AppPalette-*.js` 20 КБ, каталог v2 (802 КБ) — отдельный чанк, в entry каталога нет |
| `VITE_APP_PLATFORM=native vite build --outDir dist-native` | exit 0, PWA precache 483 entries |
| QA web (`qa.mjs`, изолированная копия dist) | 64 скриншота, issues 0, pageErrors 0, consoleErrors 0; клавиатура: Ctrl+K/фокус/стрелки/Enter→«Анализы»/Esc, «/», Quick Sheet Esc — все true |
| QA native (`qa.mjs`, темы dark/amoled/light, изолированная копия dist-native) | 94 скриншота, issues 0, pageErrors 0, consoleErrors 0; клавиатура — все true |
| Контраст web (`contrast.mjs`) | проверено 1430 текстовых элементов (`.lx-*` — 274): `.lx-*` находок **0**, микрошрифт **0**; легаси-экраны — 198 старых находок (не волна 17) |
| Контраст native (`contrast.mjs`) | проверено 2241 (`.lx-*` — 399): `.lx-*` находок **0**, микрошрифт **0**; легаси-экраны — 254 старых находки |
| Ручной e2e палитры (Playwright) | «присед» → 8 упражнений → «Тренировка» (`exercise_lab`), «биомехан» → frozen-студия открылась («Биомеханика · пучки мышц · видеоанализ»), «студия» → студия суставов, «замер» → Профиль/Замеры; pageErrors 0 |

Скриншоты/отчёты: `%TEMP%\opencode\qa-web\`, `%TEMP%\opencode\qa-native\` (390×844 и 1440×900, темы dark/light и
dark/amoled/light), `contrast-web.json`, `contrast-native.json`. QA-прогоны выполнялись на изолированных копиях
сборки (`D:\BodyBuildHealth\.tmp\qa-web-dist`, `.tmp\qa-native-dist`, gitignored), т.к. параллельные волны
пересобирают общий `dist/`. Независимый верификатор подтвердил свежесть артефактов (mtime позже финальных сборок)
и PASS по всем проверкам волны; ревью — два раунда, все замечания P1/P2/P3 закрыты (второй раунд: ленивая палитра
получила загрузочный шит/предохранитель/префетч по намерению, вода — атомарный `addedMl`, `pendingV2Id` снимается
при уходе с тренировки).

## 4. Замечания и честные ограничения

- **Параллельные работы в том же рабочем дереве**: в момент волны 17 в репозитории шли другие волны
  (Windows-десктоп `desktop-workspace*`, редизайн экранов «Здоровья» — `LabsScreen.tsx`/`RiskScreen.tsx`/
  `PharmaScreen_parts`/`SupportScreen.tsx`). Из-за незавершённого редизайна `LabsScreen.tsx` тест
  `athletic-design-guards > подписи hero-карточек Лаборатории…` (ожидает `WebkitLineClamp:2` в `LabsScreen.tsx`)
  падает — это чужая незавершённая правка (на HEAD `WebkitLineClamp:2` был); наш изменённый тест в том же файле
  проходит. После завершения той волны проверка должна вернуться в зелёное. `src/App.tsx` в рабочем дереве также
  содержит hunks волны Windows-десктопа — они не ревьюились и не являются частью волны 17.
- **Старые экраны**: контент и hero-шапки экранов не переделывались (UI-W2…UI-W5); легаси-находки контраста
  (marketplace-спаны, hero-заголовки и т.п.) остаются до соответствующих волн. На новых поверхностях (`.lx-*`) — 0.
- **`<NativeFab>`** как компонент ещё существует (с тестами) до чистки мёртвого кода в UI-W7.
- **Legacy-хранилища**: `he_nav_recent_v1` (память палитры) использует префикс `he_nav_`, поэтому не попадает в
  облачный синк/бэкап (исключения `cloud-kv.ts`/`data-backup.ts`).
- **Desktop-бейджи**: как и до волны 17, на Windows-десктопе `navBadges` пуст (эффект был APK-only); включение
  бейджей на desktop — отдельное решение вне рамок UI-W1 (Windows-десктоп не трогаем).

## 5. Следующие шаги

- UI-W2: редизайн «Сегодня»/«Профиль»/вторичных экранов (убрать двойные шапки старых экранов под ContextBar).
- UI-W3…W5: экраны «Тренировка», «Питание», «Здоровье» (включая 7-ю студию) — перевести сегменты хаба на новый контент.
- UI-W7: удалить мёртвый CSS/компонент `NativeFab`, подчистить оставшиеся легаси-находки контраста.

## 6. CI, E2E и релизы

- Коммиты волны: `20deda5b4` (feat: код, тесты, стили, `apk_markers.rs`), `e23c5bdaf` (docs: этот отчёт +
  `DESIGN-V2.md`, `[skip ci]`). Т.к. в push попал head-коммит с `[skip ci]`, GitHub не запустил workflow для этого
  push (skip-инструкция действует на весь push); пустой коммит `e9929f47f` перезапустил CI Pipeline — он выявил
  падение `e2e:bb-auto`: Playwright-смоуки кликали старую подпись нижнего бара «Тренинг» (и «БАДы»/`data-tab="risks"`
  напрямую). `android-apk` через `workflow_dispatch` (run `52850382682`) прошёл успешно и опубликовал **v3.0.59**.
- **E2E-смоуки переведены на новую оболочку** (13 файлов: `bb-auto-smoke/visual`, `nutrition-planner-smoke`,
  `ta-planner-smoke`, `manual-planner-smoke`, `combat-planner-smoke/visual`, `support-hub-smoke`,
  `support-a11y-audit`, `risk-3d-visual`, `arm-auto-smoke/visual`, `arm-3d-visual`): вход в «Тренировку»/«Питание» —
  по видимым пунктам `nav[data-lx-nav] [data-tab=...]`, «БАДы»/«Риски» — через хаб «Здоровье» (`data-tab="health"` →
  `[data-screen="health"] [data-tab=...]`), ожидание готовности учитывает новые подписи. Локально пройдены все 7
  CI-смоуков (bb-auto, nutrition, ta-planner, manual, combat, support-hub, support-a11y — 0 ошибок).
- Коммит `2bd96d79b` (e2e): **CI Pipeline** run `52852495768` — success (verify + deploy, шаг Playwright E2E smokes —
  success); **android-apk** run `52852495614` — success (`prepare`/`build`/`release`/`smoke`/`publish`), опубликован
  GitHub Release **v3.0.60** (`app-debug.apk` 496 МБ, `app-release.apk` 482 МБ, `web-bundle-v3.0.60.zip` 449 МБ).
  Код приложения в v3.0.59 и v3.0.60 идентичен (v3.0.60 = v3.0.59 + правки e2e-скриптов).
