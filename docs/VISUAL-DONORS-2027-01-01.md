# Визуальные доноры с GitHub для BodyBuildHealth (01.01.2027)

> Запрос: найти на GitHub реальные проекты-доноры для улучшения качества визуала
> (лицензия не важна). Проверка: GitHub API через `gh` (звёзды, лицензия, стек,
> дата обновления — на 01.01.2027), README/скриншоты — где отмечено «проверено
> по скриншоту». Ссылки — канонические URL репозиториев.
>
> Контекст приложения: Windows-десктоп «Bioforge Atlas» (тёмный графит,
> лаймовый акцент, стекло, доменный тинт, плотные данные) + web/APK
> «Lumen Ledger» v2 (редакционная типографика, ledger-таблицы, светлая тема /
> AMOLED). Слабые места визуала: 6 легаси-хаб-разделов (Тренировки, Питание,
> Анализы, Риски, Фарма, БАДы), Календарь/Коуч, медиатека, 3D-биомеханика,
> «Стол»/«Хранилище», единый набор иконок и тем.

---

## 1. Топ-5 для немедленного визуального рывка

| # | Донор | ★ | Лицензия | Что берём | Куда в BodyBuildHealth |
|---|---|---|---|---|---|
| 1 | [twentyhq/twenty](https://github.com/twentyhq/twenty) | 63 021 | other (см. LICENSE) | Record-страницы: таблица + фильтры + инспектор записи + представления (table/board), command bar, настройки, плотные списки с чипами | 6 хаб-разделов (нативные workspace Тренировок/Питания/Анализов/Рисков/Фармы/БАДов — R-01 плана), «Профиль» |
| 2 | [arhamkhnz/next-shadcn-admin-dashboard](https://github.com/arhamkhnz/next-shadcn-admin-dashboard) (Studio Admin) + [satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin) | 3 451 / 17 554 | MIT / MIT | Карточки-метрики с трендом, area/line-графики, таблицы с сортировкой/чипами, сайдбар, переключатель тем, готовые React+Tailwind+shadcn паттерны (скриншоты проверены) | «Пульт 3.0», хаб-лендинги, «Анализы» (таблица + тренды), «Тренировки» (аналитика) |
| 3 | [spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | 40 015 | Apache-2.0 | Визуальный язык десктопа: стеклянные панели, градиентные акценты, сетка медиатеки, «пространства», аккуратные пустые состояния; собственный дизайн-кит | Оболочка Windows-версии (Bioforge Atlas), «Хранилище», медиатека упражнений, карточки 3D/анатомии |
| 4 | [mealie-recipes/mealie](https://github.com/mealie-recipes/mealie) (+ [TandoorRecipes/recipes](https://github.com/TandoorRecipes/recipes)) | 14 355 / 8 811 | AGPL-3.0 / other | Рецепт-reader (типографика, шаги, ингредиенты, фото), план питания на неделю, список покупок, кухонные карточки | «Питание»: 25 вкладок → рельс/reader, план питания, `ShoppingListPanel`, «Питание» в Календаре |
| 5 | [ibelick/motion-primitives](https://github.com/ibelick/motion-primitives) + [paper-design/shaders](https://github.com/paper-design/shaders) + [jnsahaj/tweakcn](https://github.com/jnsahaj/tweakcn) | 7 384 / 4 373 / 10 685 | MIT / Apache-2.0 / Apache-2.0 | Микроанимации (переходы, текст, док, слайдеры), canvas-шейдеры фона (mesh-градиент, зерно, лучи), визуальный редактор тем/токенов shadcn | Bioforge Ambient 3.0 (заменить зерно/свечение шейдерами), движение 2.3/3.0, темы dark/light/amoled + токены |

---

## 2. Десктопный хром, плотные данные, таблицы

| Репозиторий | ★ | Стек | Лицензия | Обновлён | Что взять |
|---|---|---|---|---|---|
| [twentyhq/twenty](https://github.com/twentyhq/twenty) | 63 021 | TypeScript, React, NestJS | other | 2027-01-01 | Эталон data-dense CRUD-приложения: record view, фильтры/сортировки, инспектор, board/table, command menu, настройки, скелетоны |
| [toeverything/AFFiNE](https://github.com/toeverything/AFFiNE) | 83 523 | TypeScript (Electron) | other | 2027-01-01 | Десктопная оболочка: вкладки, сайдбар, блок-документы, edgeless-канвас, тёмная тема, командная строка, онбординг |
| [spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | 40 015 | Rust + React (Tauri) | Apache-2.0 | 2027-01-01 | Стекло/градиенты/тени, сетка файлов, цветовые акценты, пустые состояния, «пространства» |
| [hoppscotch/hoppscotch](https://github.com/hoppscotch/hoppscotch) | 81 290 | TypeScript (Vue) | MIT | 2026-12-30 | Полировка десктоп-инструмента: коллекции/дерево, вкладки, окружения, палитра команд; идеи для «Заметок/Статьи» и инспекторов |
| [actualbudget/actual](https://github.com/actualbudget/actual) | 31 164 | TypeScript (Electron/React) | MIT | 2026-12-31 | Локальное data-dense приложение: ledger-таблицы, отчёты, бюджеты, темы, плотные формы без визуального шума |
| [satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin) | 17 554 | React, Vite, shadcn, Tailwind | MIT | 2027-01-01 | Готовые экраны админки (dashboard, users, tasks, chats, settings, auth), dark/light |
| [arhamkhnz/next-shadcn-admin-dashboard](https://github.com/arhamkhnz/next-shadcn-admin-dashboard) (Studio Admin) | 3 451 | Next.js, shadcn, Radix, Tailwind | MIT | 2027-01-01 | Настраиваемый дашборд: пресеты раскладок/тем, KPI-карточки с дельтой, area-чарты, таблицы, правая панель настроек |
| [teableio/teable](https://github.com/teableio/teable) | 22 152 | TypeScript (React) | other | 2026-12-31 | Airtable-подобная сетка: виды grid/kanban/calendar/gallery, фильтры, поля, плавные переходы |
| [nocodb/nocodb](https://github.com/nocodb/nocodb) | 65 880 | TypeScript (Vue) | other | 2026-12-31 | Альтернативная таблица-сетка (визуальный справочник для «Анализы/Журнал»); больше для идей, чем для кода (Vue) |
| [microsoft/fluentui](https://github.com/microsoft/fluentui) | 20 497 | TypeScript (React) | other | 2026-12-31 | Fluent 2: токены/компоненты под Windows 11 (Mica, Acrylic, системные состояния), для R-11 (Mica) и нативного вида |
| [lobehub/lobehub](https://github.com/lobehub/lobehub) | 87 043 | TypeScript (React) | other | 2027-01-01 | Стиль AI-чата (панели, градиенты, стекло, аватары, сообщения) → экран «AI-коуч» |
| [janhq/jan](https://github.com/janhq/jan) | 47 010 | Rust + React (Tauri) | other | 2026-12-28 | Чистый минималистичный десктоп-AI: боковая навигация, настройки моделей, пустые состояния |
| [streetwriters/notesnook](https://github.com/streetwriters/notesnook) | 15 139 | TypeScript (Electron) | GPL-3.0 | 2027-01-01 | Заметки: 3-панельный редактор, темы, markdown-превью → «Заметки» |
| [anyproto/anytype-ts](https://github.com/anyproto/anytype-ts) | 9 255 | TypeScript (Electron) | other | 2026-12-17 | Объекты/связи, типографика, плавные панели → «Заметки/Журнал/Профиль» |
| [immich-app/immich](https://github.com/immich-app/immich) | 124 999 | TypeScript (SvelteKit) + Flutter | AGPL-3.0 | 2027-01-01 | Таймлайн/сетка медиатеки, альбомы, поиск, карта → медиатека упражнений и фото прогресса |

---

## 3. Фитнес/здоровье/питание (доменные визуальные референсы)

| Репозиторий | ★ | Стек | Лицензия | Обновлён | Что взять |
|---|---|---|---|---|---|
| [Snouzy/workout-cool](https://github.com/Snouzy/workout-cool) | 8 788 | Next.js/TS | MIT | 2027-01-01 | Современная подача фитнес-платформы (лендинг, каталог, карточки) — уже в каталоге доноров, визуально сильный |
| [CodeWithCJ/SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness) | 7 700 | TypeScript | other | 2027-01-01 | Семейный трекер еды/фитнеса/воды/здоровья: дашборд, кольца, графики, AI-панель |
| [DuarteSantos8/openGym](https://github.com/DuarteSantos8/openGym) | 28 426 | JavaScript | AGPL-3.0 | 2027-01-01 | Функциональный донор (уже используется); визуал — тренировочные планы/карта мышц |
| [endurain-project/endurain](https://github.com/endurain-project/endurain) | 2 508 | Python + SPA | AGPL-3.0 | 2027-01-01 | Strava-подобный дашборд активностей: ленты, карты, статистика |
| [dreeveapp/dreeve](https://github.com/dreeveapp/dreeve) | 2 277 | PHP + SPA | AGPL-3.0 | 2026-12-31 | Дашборд спортивных/фитнес-данных: виджеты, графики |
| [itskovacs/wingfit](https://github.com/itskovacs/wingfit) | 540 | TypeScript | other | 2025-08-11 | Минималистичный недельный планировщик: цветные карточки сессий по дням (скриншот проверен) → «Календарь/Планер» |
| [karimknaebel/Iron](https://github.com/karimknaebel/Iron) | 235 | SwiftUI (iOS) | GPL-3.0 | 2024-11-17 | Чистый «feed» тренировок: календарь активности, карточки-графики (скриншот проверен) → мобильный/компактный вид |
| [watt-mind/coach](https://github.com/watt-mind/coach) (Coach Watts) | 120 | TypeScript | Apache-2.0 | 2027-01-01 | Открытый AI-коуч + единый фитнес-дашборд (2027) |
| [OpenStrap/edge](https://github.com/OpenStrap/edge) | 1 300 | Dart (Flutter) | AGPL-3.0 | 2026-12-31 | Приложение для носимых устройств: тренировки/питание/сон — референс «Health»-разделов |
| [maksimowiczm/FoodYou](https://github.com/maksimowiczm/FoodYou) | 648 | Kotlin | GPL-3.0 | 2027-01-01 | Приватный дневник еды: карточки приёмов, макросы → «Питание» |
| [simonoppowa/OpenNutriTracker](https://github.com/simonoppowa/OpenNutriTracker) | 3 348 | Dart (Flutter) | GPL-3.0 | 2026-12-31 | Чистый калорийный трекер: кольца/макро/приёмы → мобильный вид «Питания» |
| [mealie-recipes/mealie](https://github.com/mealie-recipes/mealie) | 14 355 | Vue + Python | AGPL-3.0 | 2027-01-01 | Рецепты/план/покупки (см. топ-5) |
| [TandoorRecipes/recipes](https://github.com/TandoorRecipes/recipes) | 8 811 | Django + HTML | other | 2027-01-01 | Альтернативный взгляд на рецепты/меню/списки покупок |
| [bryllim/workout-guide](https://github.com/bryllim/workout-guide) | 1 479 | Astro/TS, npm | MIT | 2026-08-26 | 302 открытые иллюстрации упражнений + npm-пакет — визуальный медиа-донор для карточек упражнений |
| [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) | 24 729 | данные | other | 2027-01-01 | 849+ упражнений: 3D MP4-анимации, WebP-постеры, мышцы/оборудование — демо-медиа для упражнений |
| [medplum/medplum](https://github.com/medplum/medplum) | 2 904 | TypeScript, React, Mantine | Apache-2.0 | 2027-01-01 | Клинические формы/карточки, лабораторные значения, графики, тёмная тема → «Анализы», «Риски», «Фарма» |
| [fastenhealth/fasten-onprem](https://github.com/fastenhealth/fasten-onprem) (архив) | 2 792 | Go + React | GPL-3.0 | 2026-02-13 | Архивный, но полезный референс «личной медицинской карты» (лента записей, источники, дашборд) |

---

## 4. Движение, стекло, шейдеры, темы, иконки

| Репозиторий | ★ | Лицензия | Что взять |
|---|---|---|---|
| [ibelick/motion-primitives](https://github.com/ibelick/motion-primitives) | 7 384 | MIT | Анимированные примитивы на Motion: переходы, текст, док, слайдеры, аккордеоны — движение 2.3/3.0 |
| [magicuidesign/magicui](https://github.com/magicuidesign/magicui) | 25 029 | MIT | Copy-paste анимированные компоненты/эффекты (shine, marquee, bento, glow) — для хаба/лендингов/«Старта» |
| [paper-design/shaders](https://github.com/paper-design/shaders) | 4 373 | Apache-2.0 | Canvas-шейдеры без зависимостей: mesh-градиенты, зерно, лучи → Bioforge Ambient/«Тонкий арт» |
| [jnsahaj/tweakcn](https://github.com/jnsahaj/tweakcn) | 10 685 | Apache-2.0 | Визуальный редактор тем shadcn/ui: пресеты и генерация CSS-переменных для dark/light/AMOLED |
| [heroui-inc/heroui](https://github.com/heroui-inc/heroui) | 31 510 | Apache-2.0 | Современная React-библиотека (бывш. NextUI): красивые компоненты/анимации/темы как референс |
| [tabler/tabler-icons](https://github.com/tabler/tabler-icons) | 23 183 | MIT | 7000+ согласованных SVG-иконок (замена эмодзи/разнобойных SVG) |
| [microsoft/fluentui-system-icons](https://github.com/microsoft/fluentui-system-icons) | 11 099 | MIT | Системные иконки Windows (Fluent) — нативный вид десктопа |
| [iconoir-icons/iconoir](https://github.com/iconoir-icons/iconoir) | 4 782 | MIT | 1 383 иконки (тонкий штрих) — альтернатива для «Ledger»-стиля |
| [saadeghi/daisyui](https://github.com/saadeghi/daisyui) | 43 314 | MIT | Темы/палитры Tailwind (готовые цветовые схемы) |
| [catppuccin/catppuccin](https://github.com/catppuccin/catppuccin) | 20 072 | MIT | Палитры (4 настроения) для AMOLED/light-тем |
| [dracula/dracula-theme](https://github.com/dracula/dracula-theme) | 23 633 | MIT | Ещё один эталон тёмной палитры (акценты/контраст) |
| [motiondivision/motion](https://github.com/motiondivision/motion) | 38 043 | MIT | Framer Motion — база для сложных переходов (если не только CSS) |

---

## 5. 3D-биомеханика, графики

| Репозиторий | ★ | Лицензия | Что взять |
|---|---|---|---|
| [pmndrs/react-three-fiber](https://github.com/pmndrs/react-three-fiber) | 34 843 | MIT | React-рендерер Three.js (если переводить 3D-вьюер на компоненты) |
| [pmndrs/drei](https://github.com/pmndrs/drei) | 10 416 | MIT | Готовые 3D-хелперы: окружение, контактные тени, камера, OrbitControls, Html-подписи |
| [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | 3 419 | zlib | Bloom/DOF/SSAO/outline — «дорогой» вид анатомической модели и heatmap-слоёв |
| [google/model-viewer](https://github.com/google/model-viewer) | 8 503 | Apache-2.0 | UX 3D-вьюера: предустановки камеры, hotspots, полноэкранный режим, AR-паттерны |
| [tradingview/lightweight-charts](https://github.com/tradingview/lightweight-charts) | 18 564 | Apache-2.0 | Финансовый класс графиков: перекрестие, таймскейл, зум, плотные серии → тренды анализов/VBT/тоннажа |
| [plouc/nivo](https://github.com/plouc/nivo) | 14 153 | MIT | Богатые React-графики (d3): heatmap, radar, bump, treemap → аналитика студий |
| [f5/unovis](https://github.com/f5/unovis) | 2 881 | Apache-2.0 | Современный модульный dataviz-фреймворк (React/Angular/Svelte/Vue) |
| [mui/mui-x](https://github.com/mui/mui-x) | 5 898 | (MUI) | Data Grid / Date & Time Pickers / Charts как референс сложных таблиц |

Уже в каталоге доноров (повторять не нужно): `shadcn-ui/ui`, `radix-ui/primitives`,
`tremorlabs/tremor`, `recharts/recharts`, `leeoniya/uPlot`, `lucide-icons/lucide`,
`MervinR07/open-anatomy-3d` (используется), `libre-fit`/`workout-free-videos`.

---

## 6. Что именно и куда встраивать (план по экранам)

1. **6 хаб-разделов (Тренировки/Питание/Анализы/Риски/Фарма/БАДы)** — все
   шесть сейчас легаси-экраны (см. `WINDOWS-APP-NEXT-PLAN-2027-01-01.md`,
   R-01). Схема: **Twenty** (таблица + фильтры + инспектор + board) как
   основа; **Medplum** — формы/медицинские значения (Анализы, Фарма, Риски);
   **Mealie** — рецепты/меню/покупки (Питание); **Studio Admin/shadcn-admin** —
   KPI-карточки/графики на хаб-лендингах.
2. **«Пульт»/«Старт»/хабы** — карточки с дельтой, area-спарклайны и таблицы из
   **Studio Admin**; анимированные акценты — **Motion Primitives/Magic UI**.
3. **Windows-оболочка «Bioforge Atlas»** — токены/стекло/градиенты
   **Spacedrive** + Fluent-токены **Fluent UI** (Mica/Windows 11) + иконки
   **Fluent System Icons/Tabler**; фон — **Paper Shaders** вместо статичного
   зерна; темы — **TweakCN** (подобрать палитры для dark/light/amoled).
4. **Календарь/Планер** — недельные цветные карточки **wingfit** + сетка/agenda
   из **Mealie** (план питания).
5. **Медиатека упражнений/видео/фото** — **Immich** (таймлайн/альбомы/поиск) +
   **exercises-dataset** (3D-анимации/постеры) + **workout-guide** (иллюстрации).
6. **3D-биомеханика** — **R3F + drei + postprocessing** (свечение/DOF/контуры)
   + UX-паттерны **model-viewer** (камеры/хотспоты).
7. **Графики** — **lightweight-charts** (плотные тренды/зум) или **nivo**
   (heatmap/radar) вместо/поверх chart.js.
8. **AI-коуч** — визуал **LobeHub**/панели **Jan**.
9. **Заметки/Журнал/Статьи** — **Notesnook** (3-панельный редактор),
   **AFFiNE** (десктопный хром/документы), **Actual** (ledger-таблицы).

## 7. Оговорки

- Стек: **React/TS-доноры** (Twenty, Studio Admin, shadcn-admin, Motion
  Primitives, Magic UI, R3F, Nivo, TweakCN, HeroUI, Immich, Medplum, Teable)
  переносятся паттернами/кодом; **Vue/Flutter/Swift** (Spacedrive — React
  есть в UI-слое, но Rust-хост; Hoppscotch, NocoDB, Mealie, Iron, FoodYou,
  OpenNutriTracker) — как визуальный референс/идеи, не как код 1-в-1.
- Лицензии: у Twenty/AFFiNE/Teable/NocoDB/LobeHub/Jan/Fluent UI — `other`
  (смотрите `LICENSE` репозитория); AGPL/GPL-доноры (Mealie, Immich,
  Spacedrive — Apache, Iron, FoodYou, OpenNutriTracker) при прямом копировании
  кода требуют соблюдения их лицензий (пользователь указал, что лицензия не
  важна — фиксирую факт).
- Звёзды/даты/лицензии — снимок GitHub API на 01.01.2027; часть проектов
  обновляется ежедневно.

## 8. Применимость к APK-слою (добавлено 02.01.2027)

> Подробный разбор — [`APK-VISUAL-ANALYSIS-2027-01-02.md`](APK-VISUAL-ANALYSIS-2027-01-02.md)
> §5; итоговый план двух слоёв — [`FINAL-MASTER-PLAN-2027-01-02.md`](FINAL-MASTER-PLAN-2027-01-02.md).
> APK — Capacitor 8 WebView (`html.app-native`, темы dark/amoled/light, акценты, 44px,
> 0 новых обязательных зависимостей; тяжёлые 3D/видео — не в APK).

**Применимо к APK (`[КОД]` — переносится в React/CSS, `[РЕФ]` — визуальный референс):**

- `[РЕФ]` **material-web** (11 585★, Apache-2.0) — M3 state layers (8/10/10/16 %), ripple-физика, elevation;
  `[РЕФ/порт]` **material-color-utilities** (2 338★, Apache-2.0) — tonal-палитры/HCT из одного seed для
  Material You/акцентов; `[РЕФ]` **material-components-android** (17 521★, Apache-2.0) — M3 Expressive 1.14;
  `[РЕФ]` **nowinandroid** (22 262★) / **compose-samples** (23 622★) — эталон тем/адаптива/back/edge-to-edge.
- `[РЕФ]` **m3exp-web** (12★), **mdui** (4 554★), **beercss** (2 666★), **konsta** (4 326★) — анатомия
  M3-компонентов (sheet, navigation-bar, segmented, snackbar, ripple); **ionic-framework** (52 894★) —
  жесты bottom-sheet (`gestures/sheet.ts`: breakpoints/velocity), safe-area; **capacitor** (17 413★) +
  **capacitor-plugins** — `SystemBars` (`insetsHandling`), `text-zoom`, `screen-reader` (методы в свой
  плагин — 0 npm-deps).
- `[КОД-источник]` **tabler/tabler-icons** (23 183★, MIT), **iconoir** (4 782★, MIT) — выборочные SVG-path'ы
  24-сетки stroke 1.6 для `NativeIcons`/`Icon` (сейчас 84 иконки); без импорта пакетов.
- `[РЕФ]` **Mealie/Tandoor** — рецепт-reader/план/покупки; **wingfit** — недельные карточки; **medplum** —
  клинические карточки/лабораторные значения; **immich** — сетка/таймлайн медиатеки (frozen-зона медиатеки/
  3D — осторожно); **twenty** (card-list + bottom-sheet-инспектор вместо таблицы); **Studio Admin/
  shadcn-admin** — KPI-карточки/спарклайны/скелетоны; **SparkyFitness/actual** — кольца/дашборд/ledger-плотность;
  **FoodYou** (648★), **OpenNutriTracker** (3 348★), **OpenStrap/edge** (1 300★), **wger/flutter** (1 015★),
  **Iron** (235★) — мобильные визуальные паттерны; **tweakcn/daisyui/catppuccin/dracula** — палитры тем.

**Не тянуть в APK:** `@material/web` (maintenance, 72 КБ gzip), `mdui`/`beercss`/`konsta` (Lit/Tailwind),
`ionic-framework`, Motion/Framer (`motion-primitives`, `magicui`), `paper-design/shaders` (GPU/батарея),
`lightweight-charts`/`nivo`/`unovis`/`mui-x` (новые тяжёлые зависимости — в APK уже chart.js),
`R3F`/`drei`/`postprocessing`/`model-viewer` (3D биомеханики — frozen, вне APK), `Spacedrive`/`Fluent UI`/
`AFFiNE`/`Jan`/`LobeHub` (десктопный glass; Fluent System Icons — Windows), `fluentui-system-icons` для APK,
целые icon-пакеты/шрифты.

**Итог по APK:** брать паттерны/формулы/жесты и выборочные SVG-иконки; код — только React/TS-доноры,
совместимые с WebView, без новых зависимостей; 3D/тяжёлые медиа/шейдеры остаются в Windows-слое.

## 9. Доноры стеклянных виджетов (APK + Windows, добавлено 02.01.2027)

> Подробный разбор и применение — [`GLASS-WIDGETS-CONCEPT-2027-01-02.md`](GLASS-WIDGETS-CONCEPT-2027-01-02.md)
> (§8) и итоговый план `FINAL-MASTER-PLAN-2027-01-02.md` (Slot 7, GW-*). Проверено `gh` 02.01.2027.

**Стекло / Liquid Glass / десктопный визуал:**

| Донор | ★ · лицензия · стек | Что берём → куда |
|---|---|---|
| [rdev/liquid-glass-react](https://github.com/rdev/liquid-glass-react) | 7 319 · MIT · React · 2025-06-13 | Приёмы liquid glass (преломление/блик/искажение SVG-фильтрами) → CSS/SVG-кит стекла «Пульта 2.0» и плавающих виджетов Windows |
| [shuding/liquid-glass](https://github.com/shuding/liquid-glass) | 1 272 · MIT · JS · 2026-03-26 | Компактный copy-paste SVG-shader (feDisplacementMap) → идеи стеклянных кромок |
| [paper-design/shaders](https://github.com/paper-design/shaders) | 4 373 · Apache-2.0 · TS · 2026-12-18 | Mesh/noise-шейдеры фона карточек/виджетов (дозированно, отключаемо) |
| [spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | 40 016 · Apache-2.0 · Rust/React · 2027-01-01 | Стеклянные панели, градиенты/тени/глубина → «Пульт 2.0», floating glass |
| [microsoft/fluentui](https://github.com/microsoft/fluentui) | 20 497 · other · TS · 2026-12-31 | Fluent 2 Mica/Acrylic-токены → `backgroundMaterial:'acrylic'` Win11 + CSS fallback |
| [GANSGX/liquid-glass-css](https://github.com/GANSGX/liquid-glass-css) | 9 · MIT · CSS · 2026-05-17 | Маленький dark-first pure-CSS glass-кит (только идея) |

**Android-виджеты (Material 3, виджет-студии):**

| Донор | ★ · лицензия · стек | Что берём → куда |
|---|---|---|
| [material-components/material-components-android](https://github.com/material-components/material-components-android) | 17 521 · Apache-2.0 · Java · 1.14.0 M3 Expressive | Токены/формы/state layers/типографика → `widget_glass_*` drawable, размеры/цвета |
| [material-foundation/material-color-utilities](https://github.com/material-foundation/material-color-utilities) | 2 338 · Apache-2.0 · TS · 2026-12-30 | Тональные палитры из seed → темы/акценты виджетов, `values-v31` |
| [sadellie/sukko](https://github.com/sadellie/sukko) | 202 · GPL-3.0 · Kotlin · 2026-12-31 | UX конструктора виджетов (KWGT-альтернатива) → `WidgetStudioPreview`/`WidgetsSetupCard` |
| [jahirfiquitiva/Kuper](https://github.com/jahirfiquitiva/Kuper) · [Blueprint](https://github.com/jahirfiquitiva/Blueprint) | 251 / 960 · other · Kotlin · 2026-10 | Пикер/дашборд виджет-паков, превью, `requestPinAppWidget` → карточка «Виджеты» |
| [AumGupta/KWGT-Widgets](https://github.com/AumGupta/KWGT-Widgets) · [WollyDev24/YouShade](https://github.com/WollyDev24/YouShade) · [prashant-nagare/expressive-widgets](https://github.com/prashant-nagare/expressive-widgets) | 602 / 26 / 1 · MIT/Apache-2.0 · 2025–2026 | Идеи компоновок/M3 Expressive (плитки, кольца, минимальные числа) → AW-01…AW-09 и редизайн 12 |
| [android/user-interface-samples](https://github.com/android/user-interface-samples) · [androidx/androidx](https://github.com/androidx/androidx) | 4 591 (архив) / 6 186 · Apache-2.0 | Best practices AppWidget; Jetpack Glance (внутри) — справочно, без миграции |
| [kirieska392/TARHUN-Glass](https://github.com/kirieska392/TARHUN-Glass) · [shafl39rus-lab/GlassWidget](https://github.com/shafl39rus-lab/GlassWidget) | 0 / 0 · MIT/Kotlin | Нишевые glass-виджеты — только идея (не донор кода) |

**Windows-виджеты и десктопные гаджеты:**

| Донор | ★ · лицензия · стек | Что берём → куда |
|---|---|---|
| [beyluta/WinWidgets](https://github.com/beyluta/WinWidgets) | 183 · GPL-3.0 · C · 2026-10-24 | Веб-виджеты рабочего стола Win11 (HTML/CSS/JS) → архитектура `desktop/widgets.cjs` + entry |
| [shanselman/WidgetCanvas](https://github.com/shanselman/WidgetCanvas) | 42 · MIT · C# · 2026-12-29 | Плавающие карточки на десктопе + pin в Win+W → галерея/менеджер |
| [nhatnguyends/Lumen](https://github.com/nhatnguyends/Lumen) | 78 · MIT · Rust · 2026-12-27 | Win11-виджеты: окна/компоновка → плавающие виджеты |
| [microsoft/WindowsAppSDK](https://github.com/microsoft/WindowsAppSDK) + [samples](https://github.com/microsoft/WindowsAppSDK-Samples) | 4 765 / 1 043 · MIT · 2026-12 | Официальный Widget Board provider (Adaptive Cards), MSIX → после X2 |
| [rainmeter/rainmeter](https://github.com/rainmeter/rainmeter) | 6 299 · GPL-2.0 · C++ · 2026-12-31 | Модель desktop-виджетов/скинов → менеджер виджетов (UX) |
| [SilverAzide/Gadgets](https://github.com/SilverAzide/Gadgets) · [creewick/MontereyRainmeter](https://github.com/creewick/MontereyRainmeter) · [modkavartini/catppuccin](https://github.com/modkavartini/catppuccin) · [mpurses/Sonder](https://github.com/mpurses/Sonder) · [raiguard/ModernGadgets](https://github.com/raiguard/ModernGadgets) · [Droptop-Four](https://github.com/Droptop-Four/Droptop-Four) | 533 / 521(арх.) / 348 / 312 / 298(арх.) / 264 | Плотность/компоновка/стеклянные темы/палитры → WW-01…WW-12, темы виджетов |
| [jokyme/Deskset](https://github.com/jokyme/Deskset) · [noobpt/Glass_Explorer](https://github.com/noobpt/Glass_Explorer) | 63 / 3 | UX Widget Studio (macOS) / маленький Windows glass-пример — справочно |

**Не тянуть:** Glance/Compose-миграцию (Java/RemoteViews), MSIX/Win+W до X2, Rainmeter как зависимость,
тяжёлые JS-анимации/шейдеры в APK (GPU/батарея), Motion/Framer/новые npm-пакеты.
