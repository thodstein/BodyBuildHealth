# Windows-приложение Health Engine — мастер-план «Precision Console»

> Снимок состояния: **30.12.2026**. Область изменений: **только Windows (Electron)**. APK, iOS, Telegram Mini App и web не меняются: их разметка, стили и поведение остаются прежними, а `npm run verify:apk-design` обязан оставаться зелёным. Документ дополняет [`docs/WINDOWS-APP.md`](WINDOWS-APP.md) (архитектура, подпись, проверки) и [`docs/WINDOWS-APP-ROADMAP.md`](WINDOWS-APP-ROADMAP.md) (остатки и релизный процесс).

## 1. Резюме и цель

### 1.1. Что уже есть (проверено по репозиторию)

Состояние ниже — **на начало снимка** (до правок волны). В рабочем дереве на 30.12 параллельно уже идёт реализация Phase 1 (см. примечание после таблицы), поэтому часть пунктов «до» уже изменилась.

| Слой | Фактическое состояние (начало снимка) |
|---|---|
| Стек | Electron `^45.8.2` + electron-builder `^26.18.0` (`package.json`), React `^18.2.0`, Vite `^6.4.3`, TypeScript `^6.0.3` + `tsgo`, Vitest `^1.6.1`, Playwright `^1.62.1` |
| Точка входа | `package.json#main` = `desktop/main.cjs` (~2 800 строк); preload `desktop/preload.cjs` (119 строк); renderer-мост `src/core/desktop-bridge.ts` (732 строки); `src/App.tsx` — ~1 460 строк, 14 вкладок (`Tab`, строки 198–212), из них в мобильном доке 7 (`PRIMARY_NAV`, 250–375) |
| Оболочка | Нативное окно Electron с системной рамкой и меню (Файл/Правка/Вид/Справка, `buildMenu()` в `desktop/main.cjs`), без кастомного title bar. Окно: 1280×860 по умолчанию, минимум 420×520 (`createWindow()`), `backgroundColor: '#050b16'`, `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true` |
| Навигация | Только CSS-адаптация мобильного дока `.tabs` в левую панель 224/240px и сворачиваемый рельс 64px (`src/styles-desktop.css:93–225, 1110–1214`), логика в `src/core/desktop-shell.ts` (5 868 байт), `Ctrl+B` приходит из нативного меню (пункт «Свернуть / развернуть навигацию», `buildMenu()`), состояние — `localStorage['he_desktop_nav_collapsed_v1']` |
| Контент | `src/styles-desktop.css` (1 258 строк, 41 474 байта) — набор «hero-постеров»: постер справа 42% (`object-fit: contain`), размытая копия фона `filter: blur(46px)` (`:902–951`), заголовки `clamp(32–48px)`, на главной русские `h1/p` скрыты (`:1070–1085`), кнопки главной 96–112px высотой (`:700–722`), мобильный FAB 52px остаётся (`:242–250`, `App.tsx:1458–1477`) |
| Главная | `DashboardScreen.tsx` на desktop рендерит web-версию (`isNative` false, `DashboardScreen.tsx:114–115`): постер `hero-main.webp` на весь экран, 3 быстрых плитки и алерты; APK-«PRO»-главная (`DashboardScreen.native.tsx`) завязана на Android-виджеты и на Windows не используется |
| Windows-расширения | Трей, закрытие в трей, автозапуск (`desktop-settings.json`), фоновые напоминания через Планировщик задач, тосты с действиями «Отложить 10 мин»/«Открыть», deep links `healthengine://`, блокировка PIN (PBKDF2) + опциональный Windows Hello через WebAuthn (`DesktopAppLock.tsx`), автоблокировка по бездействию, диктовка tinyasr (офлайн WASM), локальный OCR, видео подхода в IndexedDB, wake lock, обязательные автообновления с SHA-256, Authenticode, blockmap-диффами, историей и откатом (`desktop/updater.cjs`, `desktop/main.cjs`) |
| Мост и IPC | `window.heDesktop` в `desktop/preload.cjs:51–119` (информация, файлы, бэкапы, уведомления, печать, обновления, настройки, wake lock, видимость окна, бездействие, блокировка, задачи напоминаний, deep links, речь); IPC-обработчики `he:*` в `registerIpc()` (`desktop/main.cjs`) |
| Подпись и CI | `.github/workflows/windows-build.yml`: `Guard Windows signing secrets`, `Prepare signing certificate`, сборка с `WIN_CSC_LINK`, проверка `Get-AuthenticodeSignature` (при подписи — строго `Valid`), `SHA256SUMS-windows.txt`, blockmap, обязательный `Run desktop smoke test` (без `continue-on-error`), публикация в GitHub Release. В секреты заведён **самоподписанный** Code Signing сертификат (thumbprint `443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B`, до 2031-12-29; публичная часть `scripts/health-engine-codesign.cer`); правки workflow/доков/скрипта подписи ещё не закоммичены в снимке. Релизы `v3.0.55–v3.0.57` неподписанные, первый подписанный — `3.0.58` (`docs/WINDOWS-APP-ROADMAP.md` §2.1) |
| Версии | `package.json` содержит `3.0.54`; релизная версия подставляется CI через `scripts/apk-version.mjs` (HEAD `27f2f89ad`, `git describe` = `v3.0.57-2`) |
| Проверки на снимке | `npm run verify:windows-ci` — OK; `npm run verify:apk-design` — OK; `npm run type-check` — **падает на чужом WIP**: 6 ошибок TS только в `BiomechanicsLabHub.tsx:709` и `BiomechanicsVideoPanel.tsx:86,3146,3186,5793,5917`. Desktop-тесты на начало снимка: 17 файлов `src/core/__tests__/desktop-*.test.ts` + 7 `src/ui/__tests__/*desktop*.test.tsx` (в рабочем дереве уже добавлены тесты новых core-модулей) |

Команды Windows-версии: `npm run build:windows`, `npm run e2e:windows`, `npm run verify:windows-ci`, `npm run diagnose:windows`, `npm run sign:windows:local`, `cargo test --manifest-path tools/he-verify/Cargo.toml`.

**Параллельная реализация (рабочее дерево на 30.12, не закоммичено):** уже добавлены `desktop/windows-shell.cjs` (цвета `titleBarOverlay`, Jump List, прогресс обновления на панели задач) и `src/core/desktop-{command-palette,shortcuts,nav-history,home-data}.ts` + тесты к ним (`desktop-{command-palette,shortcuts,nav-history,home-data,windows-shell}.test.ts`); в `desktop/main.cjs` включены `titleBarStyle: 'hidden'` + `titleBarOverlay`, `he:set-titlebar-theme`, `applyJumpList`, `applyTaskbarProgress`; в `preload.cjs`/`desktop-bridge.ts` — `setTitleBarTheme`; в `deep-links.cjs`/`desktop-deep-link-target.ts`/`App.tsx` — цель `labs`. UI-компоненты (`DesktopChrome`, `DesktopTitleBar`, `DesktopSidebar`, `CommandPalette`, `ShortcutsDialog`, `DesktopHome`, `DesktopSettings`), `desktop-theme.ts` и переписанный `styles-desktop.css` ещё не появились. Фазы и статусы в таблицах ниже — целевые; расхождения заготовок с планом (цвета title bar, allowlist тем, `Ctrl+B`) перечислены в §9.

### 1.2. Что не так с текущим desktop-UX (вердикт пользователя: «не редизайн, а тяп-ляп»)

1. **Нет desktop-оболочки как класса.** Системная рамка и меню вместо собственного 48px chrome; нет истории назад/вперёд, строки поиска/команд, палитры команд, горячих клавиш навигации, быстрых действий с клавиатуры.
2. **«Стена постеров» вместо интерфейса.** Каждый раздел на ≥900px — это полноэкранный постер 9:16/квадрат справа на 42% ширины с размытой копией на фоне (`styles-desktop.css:852–1102`), крупные маркетинговые заголовки (`clamp(32–48px)`), а на главной русский заголовок/подзаголовок просто скрыт (`:1070–1085`). Это мобильный hero, растянутый на монитор.
3. **Боковая панель — переодетый мобильный док.** `nav.tabs` (нижний док с 7 кнопками) растянут в фиксированную колонку 224/240px; бренд и подпись «Windows desktop» — псевдоэлементы `::before/::after` (`styles-desktop.css:121–149`); 7 пунктов плоским списком, тогда как экранов 14 (`App.tsx:198–212`): «Профиль», «Заметки», «Календарь», «Журнал», «AI-коуч», «Статьи», «Магазин» доступны только через обходные пути.
4. **Мобильные артефакты на десктопе.** FAB «＋» 52px поверх контента (`styles-desktop.css:242–250`), плавающий док `.labs-bottomtabs`, `.web-offline` внизу, абсолютно позиционированные Sync/EN в `main` (хаки `:237–240` к инлайну `App.tsx:1414–1427`), `native-fade-up`-анимации, `backdrop-filter` на хроме.
5. **Главная не является пультом.** На Windows показывается web-главная с постером и тремя плитками (Профиль/Магазин/Статьи); нет сводки питания за сегодня, тренировок за неделю, напоминаний и алертов из реальных локальных данных, хотя все источники уже существуют в движках.
6. **Нет тем и системной типографики.** В `styles.css` есть `[data-theme='light']`-токены, но глобального переключателя темы нет (в рантайме `data-theme` ставит только `ProPanelSection.tsx:38–45`); оболочка и `DesktopAppLock` захардкожены в тёмных цветах (`#050b16`, `#0d1a2b`). Шрифтовая шкала — `clamp(32–58px)` и вес `900`, а не Windows-типографика.
7. **Нет платформенных «ручек» Windows.** Нет Jump List, прогресса на панели задач, кнопок миниатюры (thumbar), overlay-иконки, синхронизации цветов caption-кнопок с темой.
8. **Слои перекрывают друг друга.** Плавающие тумблеры и FAB конкурируют с модалками; `DesktopUpdateBanner` фиксирован на `top: 10px` (`DesktopUpdateBanner.tsx:75–88`) и с кастомным title bar потребует смещения.

### 1.3. Что строим

**«Precision Console»** — desktop-классная оболочка: собственный 48px title bar с нативными caption-кнопками через Window Controls Overlay; сгруппированная левая навигация с адаптацией по ширине; палитра команд `Ctrl+K`; карта горячих клавиш и диалог `F1`; история назад/вперёд; новая главная «Пульт» на реальных локальных данных; хабы без постеров — компактный заголовок, статистика (где есть подтверждённый источник), адаптивная сетка карточек; токены тёмной/светлой темы с WCAG AA; Windows-нативные возможности по фазам. Всё новое — только под `html.app-desktop` / `isDesktopApp()` / desktop-only чанки; мобильные экраны не переразмечаются.

**Не входит в эту волну:** изменение APK/iOS/web; новые внешние зависимости; серверные функции; MSIX/WNS; платная подпись; шифрование локального хранилища (3.6) и телеметрия (4.5) — отложены осознанно (см. §6).

## 2. Бенчмарки и открытые источники

### 2.1. Microsoft Fluent 2 / Windows

| Источник | Что берём |
|---|---|
| [NavigationView — адаптивное поведение](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview) | Подтверждённые пороги по умолчанию: **expanded ≥ 1008px**, **compact (icon-only) 641–1007px**, **minimal ≤ 640px**. Группировка пунктов с заголовками, футер панели, активный индикатор, tooltip в компактном режиме |
| [Title bar design](https://learn.microsoft.com/en-us/windows/apps/design/basics/titlebar-design) | При глобальном поиске title bar **48px**, поиск по центру; шрифт заголовка Segoe UI Variable (fallback Segoe UI); иконка/заголовок слева, caption-кнопки всегда полностью видимы справа |
| [Mica](https://learn.microsoft.com/en-us/windows/apps/design/style/mica) | Системный материал фона окна. В Electron 45 доступен `backgroundMaterial: 'mica'` (BaseWindow/BrowserWindow API, Windows 11). Берём **только как опцию Phase 2** с плотным фолбэком на токены; контент и карточки — всегда непрозрачные, без blur/acrylic |

### 2.2. Открытые приложения (изучены на GitHub; код не копируется, берутся паттерны)

| Репозиторий | Лицензия (проверено) | Что изучали / что берём |
|---|---|---|
| [microsoft/vscode](https://github.com/microsoft/vscode) | MIT | Command Palette / Quick Open, activity bar + боковая панель, редактируемая карта клавиш, недавние команды. Берём структуру палитры, группы, fuzzy-ранжирование, `aria-activedescendant`-список |
| [toeverything/AFFiNE](https://github.com/toeverything/AFFiNE) | MIT вне `packages/backend` и `packages/common/native` (по `LICENSE`) | Сгруппированная левая навигация, вкладки рабочего пространства, split view, палитра. Берём группы сайдбара и (Phase 2) вкладки/две панели |
| [laurent22/joplin](https://github.com/laurent22/joplin) | AGPL-3.0-or-later, если в подпапке нет своего `LICENSE` | Desktop-приложение с боковым деревом, шорткатами и справкой. Берём принцип «F1 — полная карта клавиш», компактные заголовки экранов |
| [notable/notable](https://github.com/notable/notable) | SPDX-лицензия отсутствует: в `master` только служебные файлы (`SOURCE_CODE.md`, `readme.md`, `changelog.md`), новые версии закрыты | Клавиатуро-центричный минимализм, quick open. Только идея, без кода и ассетов |
| [bitwarden/clients](https://github.com/bitwarden/clients) | GPL-3.0 / Bitwarden License v1.0 по заголовкам файлов | Electron-клиент с кастомным title bar, поиском/вкладками и экраном блокировки. Берём композицию title bar (поиск по центру, статус-кластер) и сценарий разблокировки |
| [electron/electron](https://github.com/electron/electron) (docs) | MIT | Официальные руководства [Custom Title Bar](https://www.electronjs.org/docs/latest/tutorial/custom-title-bar), [Windows Taskbar](https://www.electronjs.org/docs/latest/tutorial/windows-taskbar), [BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window)/[BaseWindow](https://www.electronjs.org/docs/latest/api/base-window): `titleBarStyle: 'hidden'`, `titleBarOverlay` (цвета `rgba()/hsla()/#RRGGBBAA`, целочисленная высота), `env(titlebar-area-x/width/height)`, `app-region: drag` / `no-drag`, `win.setTitleBarOverlay`, `win.setProgressBar`, `win.setThumbarButtons`, `win.setOverlayIcon`, `app.setUserTasks`, `backgroundMaterial` |

### 2.3. Библиотеки: оценка и решение

| Библиотека | Лицензия | Оценка | Решение |
|---|---|---|---|
| [cmdk](https://github.com/pacocoursey/cmdk) (редирект на `dip/cmdk`) | MIT | Готовый headless command menu, но тянет React-зависимость и свой слой стилей; у нас фиксированный набор ≤120 команд | **Не подключаем.** Свой `desktop-command-palette.ts` + `role="combobox"/"listbox"` — полный контроль a11y, 0 КБ зависимостей |
| [Fuse.js](https://github.com/krisk/Fuse) | Apache-2.0 | Мощный fuzzy для больших каталогов; для палитры команд избыточен | **Не подключаем в Phase 1.** Для data-wide search (Phase 2) оценить отдельно или переиспользовать существующие поисковые индексы каталогов |
| [Lucide](https://github.com/lucide-icons/lucide) | ISC | 24px stroke-иконки, единый стиль (ориентир по сетке/толщине штриха) | **Пакет не подключаем.** Иконки нарисованы вручную в `DesktopIcons.tsx` (48 инлайн-SVG, 24px, stroke currentColor, без копирования путей) |
| [Fluent UI](https://github.com/microsoft/fluentui) | MIT (корневой `LICENSE`; GitHub API показывает `NOASSERTION` из-за смешанных пакетов) | Токены/компоненты Fluent 2, тяжёлый рантайм и собственный визуальный язык | **Не подключаем.** Берём принципы (адаптивность, 48px chrome, типографика Segoe UI Variable) |

**Итог:** в Phase 1 — **ноль новых зависимостей** в `package.json`; всё реализуется лёгкими TS-модулями и CSS в desktop-only чанках (офлайн, независимость от APK-бандла, предсказуемый размер).

## 3. Арт-дирекция «Precision Console»

### 3.1. Идея

Не лендинг и не «постер», а **приборная панель**: плотная, спокойная, читаемая при 100% масштабе Windows; иерархия — типографикой, тонкими линиями и пространством; поверхности плоские, без глянца и свечения. Акцент — лайм — только для фокуса, активного пункта и главного действия. Контент — главный герой; хром (title bar, сайдбар) — нейтральный, тихий.

### 3.2. Палитра (токены `--d-*` в `html.app-desktop`)

Реализовано в `src/styles-desktop.css` (`html.app-desktop` + переопределение
`html.app-desktop[data-theme='light']`); акцент — брендовый токен приложения
`var(--accent)` / `var(--accent-contrast)` (dark `#00e68a` / `#06281c`, light
`#006b45` / `#ffffff`), без сырых hex в desktop-правилах.

| Роль | Токен | Dark | Light |
|---|---|---|---|
| Канва | `--d-bg` | `#060a11` | `#f2f4f7` |
| Хром (title bar / сайдбар) | `--d-chrome` / `--d-chrome-2` | `#080d16` / `#0a111c` | `#f8f9fb` / `#ffffff` |
| Поверхность (карточки) | `--d-surface` | `#0d141f` | `#ffffff` |
| Поверхность 2 (hover/raised) | `--d-surface-2` | `#111a27` | `#f4f6f9` |
| Поверхность 3 (active/input) | `--d-surface-3` | `#162131` | `#e9edf3` |
| Hairline | `--d-line` | `rgba(148,170,198,.14)` | `rgba(15,23,42,.10)` |
| Сильная граница | `--d-line-strong` | `rgba(148,170,198,.24)` | `rgba(15,23,42,.18)` |
| Текст основной | `--d-text` | `#eef4fb` | `#0f172a` |
| Текст вторичный | `--d-text-dim` | `#a9b8cb` | `#475569` |
| Текст приглушённый | `--d-text-faint` | `#7b8ba0` | `#5b6b80` |
| Акцент (заливка/фокус) | `var(--accent)` | `#00e68a` | `#006b45` |
| Текст на акценте | `var(--accent-contrast)` | `#06281c` | `#ffffff` |
| Успех / предупреждение / опасность / инфо | `--d-success`/`--d-warning`/`--d-danger`/`--d-info` | `#3ddc97` / `#f5b84a` / `#ff6b6b` / `#6cb6ff` | `#157a4c` / `#8a5300` / `#b42318` / `#1d4ed8` |
| Оверлей палитры/диалога | — | `rgba(3,6,12,.56)` | `rgba(3,6,12,.56)` |

**Контраст (WCAG 2.x, посчитано по sRGB-яркости для фактических пар):** dark —
текст/канва 17,9:1, текст/поверхность 16,7:1, вторичный 9,2:1, приглушённый
5,3:1, accent/поверхность 11,2:1, `#06281c` на `#00e68a` 9,6:1, danger 6,7:1;
light — текст/канва 16,2:1, текст/поверхность 17,9:1, вторичный 7,6:1,
приглушённый 4,9:1 (на канве; 5,4:1 на белом), accent 6,6:1, белый на accent
6,6:1, статусные 5,4–6,7:1. Все текстовые пары ≥ 4,5:1, UI-границы/фокус ≥ 3:1.
Title bar overlay (`desktop/windows-shell.cjs`): dark
`color #080d16 / symbolColor #e8eff8`; light `color #f3f5f8 / symbolColor #1b2430`;
высота 48px.

### 3.3. Типографика

Стек: `'Segoe UI Variable Text', 'Segoe UI Variable Display', 'Segoe UI', Inter, system-ui, sans-serif` (Windows 11 — Segoe UI Variable, Windows 10 — Segoe UI; веб-шрифты не загружаются). Числа, даты, таймеры, KPI — `font-variant-numeric: tabular-nums`.

| Роль | Размер/интерлиньяж | Вес | Примечание |
|---|---|---|---|
| Заголовок страницы | 24/30 | 600 | один `h1` на экран, без `clamp` |
| Заголовок секции | 16/22 | 600 | |
| Основной текст | 14/20 | 400 | длина строки ≤ 78ch |
| Вторичный | 13/18 | 400 | описания, подсказки |
| Подпись | 12/16 | 500 | метаданные, таблицы |
| Микро-лейбл группы | 11/14 | 600 | uppercase, tracking .06em |
| KPI-число | 30/32 | 600 | tabular-nums |
| Кнопки/пункты навигации | 13/18 | 500–600 | |

Веса только 400/500/600; `800/900`, `clamp(32–58px)` и текстовые тени на desktop запрещены.

### 3.4. Ритм, форма, движение, иконки

- **Сетка:** база 4; шаг 4/8/12/16/24. Отступ страницы 24 (16 при <640), карточка 16, зазор сетки 12, между секциями 24; максимальная ширина контента 1440 (чтение — 1120).
- **Радиусы:** 6 — поля/кнопки, 8 — карточки, 12 — диалоги/панели, 4 — бейджи, 999 — только статус-точки.
- **Границы/тени:** карточки — 1px hairline, без теней; тени только у всплывающих слоёв (меню/палитра): `0 8px 24px rgba(0,0,0,.35)` (light: `rgba(15,23,42,.12)`).
- **Движение:** 120ms (hover/press), 180ms (панели/палитра), easing `cubic-bezier(0.2, 0, 0, 1)`; без пружин, параллакса, свечения и анимированных градиентов; `prefers-reduced-motion: reduce` отключает переходы и трансформации полностью.
- **Иконки:** сетка 24px, stroke 1.75, `currentColor`; 20px — навигация, 18px — title bar, 16px — инлайн. Эмодзи как основная иконография на desktop не используются.
- **Цели:** минимум 32×32px для кнопок хрома и 36px высоты для пунктов навигации (мышь/клавиатура; 44px остаётся мобильным правилом).

### 3.5. Сигнатурные элементы

1. 48px chrome с нативными caption-кнопками и центрированной строкой команд.
2. Сгруппированный сайдбар с 11px заголовками групп и 3px лаймовой полосой активного пункта.
3. KPI-полоса из 4 плиток, разделённых hairline, с крупными tabular-числами.
4. Hairline-карточки без теней и градиентов; один акцент на экран.
5. Статус-кластер в title bar: офлайн/синк, локаль, версия, замок.
6. Палитра команд и диалог клавиш как единый «командный слой».

### 3.6. Анти-паттерны (отклонены)

Стена постеров и размытые дубли фона (`blur(46px)`), полноэкранные hero-картинки на desktop, мобильный FAB на десктопе, фиолетовые градиенты и glow (`accent-glow`, `text-shadow`), стеклянный `backdrop-filter` на хроме и карточках, заголовки 32–58px весом 900, скрытие русского заголовка ради текста на постере, кнопки высотой 96–112px, вложенные карточки в карточки, эмодзи-иконки в хроме, «пустые нули» вместо честного «нет данных».

## 4. Информационная архитектура и навигация ПК

### 4.1. Каркас приложения

```
┌──────────────────────────────────────────────────────────────────────┐
│ [HE]  ← →   [  Поиск или команда…                         Ctrl K ]  ● синк  EN  🔒 │ 48px, drag-region; справа — caption-кнопки ОС
├────────────────┬─────────────────────────────────────────────────────┤
│ ОБЗОР          │  Заголовок страницы · подзаголовок       [Действия]  │
│  Главная       │  ─────────────────────────────────────────────────── │
│ ТРЕНИРОВКИ     │  Контент: max-width 1440, padding 24, сетка 12/16    │
│  Тренинг       │                                                     │
│  Питание       │                                                     │
│ ЗДОРОВЬЕ       │                                                     │
│  Анализы       │                                                     │
│  Риски         │                                                     │
│  Фарма         │                                                     │
│  БАДы          │                                                     │
│ ЛИЧНОЕ         │                                                     │
│  Профиль …     │                                                     │
│ ─────────────  │                                                     │
│ Статьи · Магазин · статус/версия │                                   │
└────────────────┴─────────────────────────────────────────────────────┘
```

### 4.2. Сайдбар: группы и пункты

| Группа | Пункт (tab id) | Клавиша | Примечание |
|---|---|---|---|
| Обзор | Главная (`home`) | `Ctrl+1` | «Пульт» на desktop |
| Тренировки | Тренинг (`training`) | `Ctrl+2` | |
| Тренировки | Питание (`nutrition`) | `Ctrl+3` | |
| Здоровье | Анализы (`labs`) | `Ctrl+4` | |
| Здоровье | Риски (`risks`) | `Ctrl+5` | бейдж-точка при `he_drug_warnings.highCount > 0` |
| Здоровье | Фарма (`pharma`) | `Ctrl+6` | |
| Здоровье | БАДы (`support`) | `Ctrl+7` | |
| Личное | Профиль (`profile`) | — | точка незаполненного профиля (как в `nav-badges.ts`) |
| Личное | Заметки (`notes`), Календарь (`calendar`), Журнал (`journal`), AI-коуч (`coach`) | — | |
| Футер | Статьи (`articles`), Магазин (`marketplace`) | — | ниже — строка статуса: синк + `desktopInfoSync()?.version`, индикатор доступного обновления |

- Ширина развёрнутой панели 228px; свёрнутый рельс — **68px** (было 64px), только иконки 20px, `title` + `aria-label`, тултип-подсказка; состояние — существующий ключ `he_desktop_nav_collapsed_v1` (совместимость сохраняется).
- Активный пункт: `--d-accent-soft` фон + 3px полоса `--d-accent` слева + `--d-text`; hover — `--d-surface-2`; `aria-current="page"`.
- В `<900px` сайдбар скрыт, работает существующий мобильный нижний док `.tabs`; `aria-hidden`/`display:none` исключают дубль навигации для скринридера.

### 4.3. Title bar 48px

- Electron: `titleBarStyle: 'hidden'`, `titleBarOverlay: { color, symbolColor, height: 48 }`; контентная зона chrome ограничена `env(titlebar-area-x, 0px)` / `env(titlebar-area-width, 100%)` и `height: 48px`, чтобы не залезать под кнопки «свернуть/развернуть/закрыть».
- Перетаскивание: `app-region: drag` на фоне title bar; все интерактивные элементы — `app-region: no-drag`. Двойной клик по свободной зоне — системное разворачивание.
- Слева: знак `HE` (16px), кнопки «Назад»/«Вперёд» 32×32 (disabled при пустой истории, `aria-label`, tooltip с `Alt+←/→`).
- Центр: кнопка-триггер строки команд (не `input`), max-width 480px, вид поля с иконкой поиска, подсказкой «Поиск или команда…» и `kbd Ctrl K`; клик/Enter открывает палитру. При ширине < 900px триггер сжимается до иконки 32×32 (при < 640 — только иконка).
- Справа (внутри safe-area): статус-кластер — офлайн/синк (`KvSyncButton`), переключатель языка (из `LocaleToggle`), кнопка замка, индикатор обновления. Существующий абсолютный блок Sync/EN в `App.tsx:1414–1427` на desktop скрывается (элементы переносятся в title bar), `DesktopUpdateBanner` получает `top: 56px`.
- Нативное меню: акселераторы `Ctrl+B` и стандартные роли (undo/copy/paste/zoom/fullscreen/reload) остаются в `Menu.setApplicationMenu`; видимость строки меню под custom chrome проверяется на упакованной сборке (при дублировании — `setMenuBarVisibility(false)` + доступ к командам через палитру и кнопку «⋯»; IPC `he:show-app-menu` — план Phase 2, если понадобится нативный popup).
- Тема caption-кнопок синхронизируется в Phase 2 (`he:set-titlebar-theme` → `win.setTitleBarOverlay`).

### 4.4. Палитра команд (`Ctrl+K`)

- **Открытие:** `Ctrl+K` (работает и из полей ввода, кроме открытого замка `DesktopAppLock`), команда палитры, клик по строке команд title bar. Закрытие: `Esc`, клик по подложке, повторный `Ctrl+K`.
- **Группы результатов:** «Недавние» (при пустом запросе, до 6), «Разделы» (14 вкладок), «Действия» (Записать приём пищи → `handleNavigate('add-meal')`; Скан штрихкода → `sessionStorage['he:nut-open']='scan'` + `nutrition`; Новая заметка → `notes`; Новая задача → `calendar`; Настройки → settings overlay; Проверить обновления → `desktopCheckUpdate`; Открыть папку данных → `desktopOpenDataFolder`; Заблокировать → замок; Свернуть/развернуть панель; Тема (Phase 2); Язык RU/EN; Горячие клавиши → `F1`), «Система» (о программе/версия — Phase 2).
- **Поиск:** подпоследовательность (fuzzy) по нормализованному тексту (RU/EN-алиасы, `ё→е`, регистр не важен), бонус за начало слова/строки; детерминированная сортировка (score, затем группа, затем алфавит). При пустом запросе — недавние + первые разделы/действия.
- **Клавиатура:** `↑/↓`, `Home/End`, `PageUp/PageDown`, `Enter` — выполнить, `Esc` — закрыть; `Tab` не выходит из диалога (focus trap); фокус возвращается на элемент-триггер.
- **Доступность:** `role="combobox"` на поле (`aria-expanded`, `aria-controls`, `aria-activedescendant`), список `role="listbox"`, опции `role="option"` с `id`, `aria-selected`; live-region «Найдено N команд»; группы с `role="group"`/`aria-label`.
- **Память:** недавние id — `he_desktop_recent_commands_v1` (device-level, добавить в `DEVICE_LEVEL_KEYS`, читать с валидацией по белому списку id, хранить ≤ 8).
- **Слой:** портал в контентной области (ниже title bar, 48px), ширина 560px, `top: 12vh`, hairline, тень уровня 2; `z-index` ниже замка (`DesktopAppLock` = 2147483000).

### 4.5. Карта горячих клавиш

| Клавиши | Действие | Владелец | Условия |
|---|---|---|---|
| `Ctrl+K` (алиас `Ctrl+P`) | Палитра команд | renderer (`desktop-shortcuts.ts`) | кроме замка; `preventDefault` |
| `F1` (алиасы `Ctrl+/`, `Ctrl+?`) | Диалог «Горячие клавиши» | renderer | `preventDefault`; закрывается `Esc` |
| `Ctrl+1…7` | Главная, Тренинг, Питание, Анализы, Риски, Фарма, БАДы | renderer | по `event.code` (`Digit1…7`), игнорировать `repeat` и открытый замок |
| `Ctrl+,` | Настройки (desktop overlay) | renderer | по `code === 'Comma'` |
| `Alt+←` / `Alt+→` | Назад / вперёд по истории | renderer | если нет открытого диалога/палитры |
| `Ctrl+B` | Свернуть/развернуть навигацию | нативное меню (`buildMenu()`, `CmdOrCtrl+B`) | **единственный владелец**; renderer не дублирует |
| `↑/↓/Enter/Esc` | Внутри палитры/диалогов | локально в компоненте | |
| Стандартные роли | Undo/Redo/Copy/Paste/Zoom/Fullscreen/Reload | Electron menu | без изменений |

Правило: renderer-обработчик не срабатывает, если `event.defaultPrevented`, открыт `DesktopAppLock`, или фокус в поле и комбинация не входит в разрешённый список (`Ctrl+K` разрешён). Диалог `F1` — таблица из этого же модуля (единый источник `DESKTOP_SHORTCUTS`). **Важно:** в рабочей заготовке `matchDesktopShortcut()` возвращает `toggle-sidebar` на `Ctrl+B`, а нативное меню одновременно шлёт `he:toggle-nav` — до приёмки оставить **одного владельца** (план: нативное меню), иначе панель переключится дважды.

### 4.6. История навигации

- Чистый модуль `desktop-nav-history.ts`: `push(route)`, `back()`, `forward()`, `canBack`, `canForward`; `DesktopRoute = { tab, subTab, panel?: 'settings' | null }`; предел 50 записей; без персиста (на сессию).
- `push` игнорирует совпадение с текущей записью; при `back/forward` запись не добавляется; новый переход после `back` обрезает «будущее».
- В `App.tsx` `go()` получает опцию «не писать в историю» для вызовов из истории; deep links, палитра и сайдбар пишут в историю; `goBack` для мобильных самостоятельных экранов остаётся без изменений.

### 4.7. Deep links, трей, уведомления, Jump List

- **Уже есть:** `healthengine://open?target=…` с целями `training*`, `nutrition*`, `support`, `calendar`, `notes`, `home`, `settings`, `reminder` (+`id`), холодный старт и `second-instance`, дедуп 1,5 с; трей; тосты с действиями; планировщик напоминаний. В рабочем дереве уже добавлена цель `labs` (`desktop/deep-links.cjs`, `App.tsx`).
- **Phase 2:** расширить desktop-цели (`risks`, `pharma`, `profile`, `coach`, `journal`, `articles`, `marketplace`) в `desktop/deep-links.cjs` и `src/core/desktop-deep-link-target.ts`; Jump List (`app.setUserTasks`, AppUserModelID уже задан в `main.cjs` через `app.setAppUserModelId(APP_ID)`): в заготовке `windows-shell.cjs` — 4 задачи «Тренировка» → `…?target=training`, «Записать приём пищи» → `…?target=nutrition_add`, «Анализы» → `…?target=labs`, «Заметки» → `…?target=notes`; проверить запуск из закреплённого приложения (в т.ч. холодный старт и второй экземпляр).
- **Phase 2:** `he:desktop-command` (main → renderer, allowlist id) для кнопок thumbar, если они не сводятся к deep link.

### 4.8. Окно и адаптивность

| Ширина окна | Навигация | Контент | Title bar |
|---|---|---|---|
| ≥ 1008px | Развёрнутый сайдбар 228px; `Ctrl+B` → рельс 68px | max-width 1440, padding 24 | Полный: назад/вперёд, строка команд, статус-кластер |
| 900–1007px | Компактный рельс 68px; `Ctrl+B` раскрывает панель поверх контента | max-width 100%, padding 24 | Полный; строка команд max 400px |
| 640–899px | Мобильный нижний док `.tabs` (как сейчас); FAB остаётся мобильным | Мобильная раскладка экранов; «Пульт» адаптируется в 1–2 колонки | Строка команд → иконка; переключатель сайдбара скрыт |
| 420–639px | Мобильный док | padding 16, одна колонка | Только иконка палитры; минимальный размер окна 420×520 сохраняется |

Поведение окна: старт 1280×860, границы и `isMaximized` в `userData/window-state.json`; проверка «окно не уехало за все мониторы» уже есть (`loadWindowState()` в `desktop/main.cjs`); один экземпляр, закрытие в трей, автозапуск — без изменений.

## 5. Экраны (Windows-only)

### 5.1. Главная — «Пульт» (`DesktopHome.tsx`)

Рендерится только при `isDesktopApp()` в ветке `home`; на APK/iOS/TG/web остаётся прежний `DashboardScreen`. Компоновка: приветствие+дата → полоса алертов (если есть) → KPI-плитки → «Сегодня» (напоминания) и «Неделя» (мини-график) в 2 колонки ≥1008px → быстрые действия → переходы в разделы. Все блоки считаются в `desktop-home-data.ts`: чистая функция `loadDesktopHomeData(now?)` без React, каждый источник в `try/catch`; ошибка одного блока не ломает остальные; форма результата — `{ date, greetingKey, name, macros, workout, reminders, alerts, streakDays, weekKcal, weekProtein }` (заготовка в рабочем дереве).

| Блок | Что показывает | Источник (проверено в коде) | Честное пустое состояние |
|---|---|---|---|
| Шапка | Имя, приветствие по часу, дата, версия | `getProfile().name` (`core/profile-manager.ts`), `greetingKey` (`morning/day/evening/night`), `localIsoDate()` (`core/local-date.ts`), `desktopInfoSync()?.version` | Имя пустое → «Добрый день»; версия пустая → скрыть |
| KPI: Калории | ккал за сегодня + число записей | `getDailyMacros(today)` (`engines/nutrition-tracker.engine.ts:231`) | `entries === 0` → «—» и «нет записей» |
| KPI: Белок | г белка за сегодня | `getDailyMacros(today).protein` | «—» |
| KPI: Тренировки | сессий на неделе + объём | `loadSessions()`/`getSessionsInWeek(today)` (`workout-logger.engine.ts:1374`), сумма `totalVolume` (`workout.weekSessions`, `weekVolumeKg`); ISO-неделя — `getISOWeekNumber/getISOWeekYear` | 0 → «нет тренировок» |
| KPI: Стрик | дней подряд | `getWorkoutStats().streak` (`workout-logger.engine.ts:1069`, `streakDays`) | 0 → «0 дней» без ложного «серия» |
| Алерты | взаимодействия, симптомы, приверженность | `localStorage['he_drug_warnings']` (`count`, `highCount`, `warnings`), `getSymptomDiaryStats()` (`symptom-diary.engine.ts:145`), `getAdherenceStats()` (`symptom-adherence.engine.ts:108`) | Ключей/нулей нет → блок скрыт; `highCount>0` → danger-карточка → «Риски»; симптомы → `support`/`symptoms` (`NAV_TARGETS.symptoms`) |
| Напоминания на сегодня | слоты на сегодня, до 6, по времени | `loadReminderPrefs()` + `dailySlots()` + `weeklySlots()` (`core/reminders.ts:76,164,180`; фильтр по сегодняшнему дню с учётом нумерации Пн=0…Вс=6 → Capacitor 1=Вс…7=Сб), `summarizeOtherReminderChannels()` (`:251`): инъекции `dueToday`, `labOrders.overdue`, `strengthSport.scheduled`; в заготовке — `reminders[]` с `kind: weigh/meal/workout/supplement/injection/labs` | «Напоминаний на сегодня нет» + ссылка в настройки напоминаний |
| Мини-график «Неделя» | ккал (и белок) по дням за 7 дней | `getWeeklyHistory()` (`nutrition-tracker.engine.ts:299`, последние 7 дней; пропуски — null, не 0), `weekKcal[7]`/`weekProtein[7]`; тренировки по дням — `getSessionsInWeek(today)` | «Данных за неделю пока нет»; SVG/CSS-бары без chart.js |
| Быстрые действия | Записать еду, Тренировка, Заметка, Календарь, Настройки | `handleNavigate('add-meal')`, `go('training', 'runtime')` (или `training`), `go('notes')`, `go('calendar')`, settings overlay | — |
| Переходы в разделы | 6 хабов + Профиль | `handleNavigate`; счётчики только из подтверждённых источников (тренировки/питание/риски), у остальных — описание без цифр | — |

Плюрализация — `ruCount`/`ruAdjCount` (`engines/ru-plural.ts`), локаль — `useLocale()`/`pick` (`data/interactions-labels.ts`). Обновление данных: при монтировании, возврате фокуса окна и повторном входе на `home`.

### 5.2. Шесть хабов: без постеров, с сеткой карточек

| Хаб | Экран / hero | Desktop-вид (≥900px) | Стат-чип (только подтверждённые данные) |
|---|---|---|---|
| Тренинг | `TrainingScreen.tsx:1216–1354` (`.training-hero`, `HeroImg`, `.training-hero-zones`) | Заголовок 24px + описание; постер скрыт; зоны — сетка 3 колонки ≥1200 (2 при 900–1199) | «На неделе N · стрик M» (`getSessionsInWeek`, `getWorkoutStats`) |
| Питание | `NutritionScreen.tsx` (`.nutrition-hero`, `.nutrition-hero-cards`) | То же; карточки — 3 колонки | «Сегодня N ккал» (`getDailyMacros`) |
| Анализы | `LabsScreen.tsx` (`.labs-hero`, `.labs-hero-cards`) | То же; алерт-строка на всю ширину | — (нет подтверждённого агрегата) |
| Риски | `RiskScreen.tsx` (`.risk-hero`, `.risk-hero-cards`) | То же | Критические взаимодействия при `highCount>0` |
| Фарма | `PharmaScreen.tsx` (`.pharma-hero`, `.pharma-hero-cards`, `.pharma-hero-quickstats`) | То же; существующие quickstats остаются | Из `.pharma-hero-quickstats` |
| БАДы | `SupportScreen.tsx` (`.support-hero`, `.support-hero-cards`) | То же | — |

Реализация: `DesktopHubFrame.tsx` (семантический `h1`, подзаголовок, слот стат-чипов и действий) рендерится в `App.tsx` только для desktop; CSS в `styles-desktop.css` под `html.app-desktop` и `@media (min-width: 900px)` скрывает постеры (`picture/img`, `> img`), отключает `::before`-блёр, убирает фиксированные высоты/центрирование, переводит hero-блоки в поток и сетку; дублирующие заголовки внутри hero скрываются точечно по существующим классам. Внутренние экраны/табы хабов не размечаются. FAB (`NativeFab`) на ≥900px скрыт; `.labs-bottomtabs` остаётся только как внутренняя навигация экрана, не поверх хрома.

### 5.3. Профиль, настройки, заметки, календарь, журнал, коуч, статьи, магазин

- **Профиль:** `ProfileScreen_v2` в desktop-рамке; постер `profile-hero` скрыт, hero-плитки — сетка 4 колонки ≥1200. Секция «4.4 Windows · система» (`ProfileSettingsTab.tsx:1553–1574`) с `DesktopWindowsCard`, `DesktopUpdateCard`, `DesktopSecurityCard` остаётся.
- **Настройки (новый desktop overlay `DesktopSettings.tsx`):** открывается `Ctrl+,` и командой палитры; разделы: «Внешний вид» (тема — Phase 2, поведение сайдбара), «Windows» (`DesktopWindowsCard`), «Обновления» (`DesktopUpdateCard`), «Безопасность входа» (`DesktopSecurityCard`), «Горячие клавиши» (кнопка `F1`), «Справка» (версии Electron/Chromium/ОС из `desktopGetInfo`, путь `userData`, «Открыть папку данных»), ссылки на существующие разделы профиля (`profile-settings-notifications`, `profile-settings-export`, `profile-settings-reset`, `profile-settings-sync`). Участвует в истории как `panel: 'settings'`.
- **Заметки / Календарь / Журнал / AI-коуч:** существующие экраны в `DesktopHubFrame`; ширина чтения ≤1200, заголовок 24px; двухпанельный режим — Phase 2 (workspace tabs/split view).
- **Статьи / Магазин:** существующие экраны; для статей сохраняется ограничение ширины чтения 1120px (`styles-desktop.css:827–833`); общий desktop-заголовок и отступы.
- **Все 6 хабов, профиль и вспомогательные экраны** получают единые заголовки/отступы через `DesktopHubFrame`; мобильные экраны и их inline-стили не меняются.

### 5.4. Модалки, оверлеи и слои

| Слой | Где живёт | z-index / смещение |
|---|---|---|
| Title bar | Верх `.app` | выше контента; drag-region, интерактив `no-drag` |
| Сайдбар | Слева под title bar | ниже title bar; на 900–1007px раскрытая панель — overlay поверх контента |
| Палитра, диалог `F1`, настройки | Портал внутри контентной области | ниже title bar (не перекрывают его), `z-index` ~2000; подложка `--d-overlay` |
| Легаси-модалки экранов | Внутри `main` (`transform: translateZ(0)` сохраняется) | `position: fixed` остаётся в контентной области; проверить, что не залезают на title bar |
| `DesktopUpdateBanner` | fixed в окне | `top: 56px` (48px chrome + 8), `left/right: 12px` |
| Тосты | Существующий `ToastContainer` | без изменений |
| `DesktopAppLock` | Портал в `body` | 2147483000, перекрывает всё окно, включая chrome (осознанно) |

### 5.5. Состояния

| Состояние | Правило |
|---|---|
| Empty | Заголовок блока + одна строка «нет данных»/«нет записей» + одно действие; никаких выдуманных нулей и графиков из нулей |
| Loading | Скелет из hairline-блоков в пределах секции; хром (title bar/сайдбар) интерактивен сразу; для чанков экранов — существующий `ScreenLoading` |
| Error | Локальная карточка `role="alert"` с причиной и кнопкой «Повторить»; ошибка одного блока «Пульта» не скрывает остальные |
| Offline | Точка/подпись в статус-кластере title bar + честная строка «данные сохраняются локально»; плавающая `WebOfflinePill` на desktop ≥900px скрыта |
| Disabled | Курсор `not-allowed`, `aria-disabled`, прозрачность 0.55, причина в `title`/подсказке |

## 6. Фичи и внедрение по фазам

> Разбивка по фазам — целевая (как в задаче на волну). В рабочем дереве на 30.12 часть пунктов Phase 2 (Jump List, прогресс на панели задач, `he:set-titlebar-theme`) уже начата параллельно вместе с Phase 1; это не меняет критерии приёмки — незакрытые части перечислены в таблицах.

### Phase 1 — эта волна (P0/P1)

| ID | Приоритет | Фича | Файлы | Критерий приёмки |
|---|---|---|---|---|
| W1-01 | P0 | Кастомный title bar 48px + Window Controls Overlay | `desktop/main.cjs`, `desktop/windows-shell.cjs`, `desktop/preload.cjs`, `src/core/desktop-bridge.ts`, `src/ui/desktop/DesktopTitleBar.tsx`, `src/styles-desktop.css` | Упакованное окно без системной рамки; caption-кнопки видимы и не перекрывают статус-кластер; drag/no-drag; двойной клик разворачивает; e2e проверяет высоту 48 и safe-area |
| W1-02 | P0 | Каркас `.app` + сгруппированный сайдбар (228/68px, `Ctrl+B`, мобильный док <900) | `src/App.tsx`, `src/ui/desktop/DesktopChrome.tsx`, `DesktopSidebar.tsx`, `src/core/desktop-shell.ts`, `src/styles-desktop.css` | Группы/пункты из §4.2; активный пункт `aria-current`; рельс 68px; `he_desktop_nav_collapsed_v1` сохранён; на <900 DOM и вид мобильного дока не изменены |
| W1-03 | P0 | Палитра команд `Ctrl+K` | `src/core/desktop-command-palette.ts`, `src/ui/desktop/CommandPalette.tsx`, `src/core/desktop-command-palette`-тесты, `src/App.tsx` | Открывается/закрывается с клавиатуры; fuzzy по RU/EN-алиасам; недавние; `combobox/listbox/option`, `aria-activedescendant`; фокус возвращается; команда «Анализы» ведёт на `labs` |
| W1-04 | P0 | Карта клавиш `F1`, `Ctrl+1…7`, `Ctrl+,`, `Alt+←/→` | `src/core/desktop-shortcuts.ts`, `src/ui/desktop/ShortcutsDialog.tsx`, `src/App.tsx` | Диалог `F1` показывает полную таблицу; `Esc` закрывает; `Ctrl+B` не дублируется; в полях ввода срабатывает только `Ctrl+K`; `preventDefault` |
| W1-05 | P0 | История назад/вперёд | `src/core/desktop-nav-history.ts`, `src/ui/desktop/DesktopTitleBar.tsx`, `src/App.tsx` | Кнопки и `Alt+←/→`; глубокие переходы (`profile-settings`, `add-meal`, deep link) пишутся в историю; `back` не плодит записи; лимит 50 |
| W1-06 | P0 | Главная «Пульт» на реальных данных | `src/core/desktop-home-data.ts`, `src/ui/desktop/DesktopHome.tsx`, `src/App.tsx` | Блоки §5.1; пустые состояния «нет данных»; ошибка источника изолирована; на mobile/web рендерится прежний `DashboardScreen` |
| W1-07 | P0 | Хабы без постеров: заголовок + статы + сетка карточек | `src/ui/desktop/DesktopHubFrame.tsx`, `src/styles-desktop.css`, `src/App.tsx` | На ≥900px у 6 хабов нет видимых постеров/блёра/градиентов; карточки 3/2 колонки; FAB скрыт; мобильные стили не затронуты (`verify:apk-design` OK) |
| W1-08 | P1 | Токены dark/light + `desktop-theme.ts` (без переключателя в UI) | `src/styles-desktop.css`, `src/core/desktop-theme.ts`, `src/core/data-space.ts` | Оба набора токенов в CSS; контраст-тест по парам §3.2 ≥ AA; ключи `he_desktop_theme_v1` и `he_desktop_recent_commands_v1` — device-level; переключатель и sync title bar — W2-05 |
| W1-09 | P1 | Desktop-настройки (overlay) | `src/ui/desktop/DesktopSettings.tsx`, `src/App.tsx`, `src/ui/native/DesktopUpdateBanner.tsx` | Открываются `Ctrl+,`/палитрой; карточки Windows переиспользованы; ссылки на разделы профиля работают; баннер обновлений ниже title bar |
| W1-10 | P0 | Подпись/CI baseline: self-signed сертификат, гейт `Valid`, подписанный релиз | `.github/workflows/windows-build.yml` (закоммитить текущие правки), `scripts/health-engine-codesign.cer`, `docs/WINDOWS-APP.md`, `e2e/windows-desktop-smoke.mjs` | CI собирает `signed=true`, `Get-AuthenticodeSignature` = `Valid`, публикует `.cer` и blockmap; релиз `3.0.58` подписан; smoke — обязательный гейт |
| W1-11 | P0 | Guard и тесты оболочки | `tools/he-verify/src/desktop_ci.rs`, `src/core/__tests__/desktop-*.test.ts`, `src/ui/__tests__/desktop-*.test.tsx`, `e2e/windows-desktop-smoke.mjs` | Guard требует новые модули, динамические импорты, `html.app-desktop`-скоуп и отсутствие прежних постерных правил; unit+e2e зелёные |
| W1-12 | P1 | Документация | `docs/WINDOWS-APP.md`, `docs/WINDOWS-APP-ROADMAP.md`, этот файл | Ссылки на мастер-план; раздел §2.1 обновлён под новую оболочку; чек-лист релиза актуален |

### Phase 2 — P1/P2 (следующая волна)

| ID | Приоритет | Фича | Файлы | Критерий приёмки |
|---|---|---|---|---|
| W2-01 | P1 | Сквозной поиск в палитре: упражнения, продукты, анализы | `src/core/desktop-command-palette.ts`, новый `src/core/desktop-search-providers.ts` (адаптеры к существующим каталогам/поискам), `CommandPalette.tsx` | Провайдеры ленивые, с дебаунсом ≤120 мс; результаты с типом и контекстом; без дублирования данных; клавиатура и a11y как в W1-03 |
| W2-02 | P1 | Вкладки рабочего пространства и split view | `DesktopChrome.tsx`, `src/core/desktop-workspace.ts` (план), `App.tsx` | До 8 вкладок + 2 панели; `he_desktop_workspace_v1`; вкладка помнит `tab/subTab`; закрытие/переключение с клавиатуры |
| W2-03 | P1 | Кастомизация «Пульта» | `DesktopHome.tsx`, `desktop-home-data.ts`, `he_desktop_home_layout_v1` | Скрытие/перестановка виджетов; сброс к дефолту; layout валидируется при чтении |
| W2-04 | P1 | Jump List, прогресс на панели задач, thumbar, overlay-иконка | `desktop/windows-shell.cjs` (есть: `buildJumpListTasks/applyJumpList`, `taskbarProgressForUpdate/applyTaskbarProgress`, `titleBarOverlayForTheme`), `desktop/main.cjs`, `electron-builder.cjs` (иконки thumbar), тесты | `app.setUserTasks` 4 задачи (заготовка: training / nutrition_add / labs / notes); `win.setProgressBar` синхронизирован с фазой загрузки обновления (заготовка в `setUpdateStatus`/`emitUpdateStatus`); `setThumbarButtons` ≤4 кнопок и `setOverlayIcon` («обновление готово»/критический алерт, сбрасывается) — ещё нет |
| W2-05 | P1 | Переключатель темы + синхронизация title bar | `src/core/desktop-theme.ts`, `desktop/windows-shell.cjs`, `desktop/main.cjs`, `preload.cjs`, `desktop-bridge.ts`, `DesktopSettings.tsx`, `styles-desktop.css` | IPC `he:set-titlebar-theme` уже в заготовке (`applyTitleBarTheme`, allowlist `dark`, `light`, `amoled`); привести цвета к токенам §3.2; тема 'dark'/'light'/'system' + UI-переключатель; аудит 6 хабов/экранов в light; опционально `backgroundMaterial:'mica'` только Win11 с фолбэком |
| W2-06 | P2 | Онбординг-тур (3–5 шагов) | `src/ui/desktop/DesktopOnboarding.tsx` (план), `he_desktop_onboarding_v1` | Показывается один раз; скип; не блокирует клавиатуру; доступность |
| W2-07 | P2 | Канал обновлений beta | `desktop/updater.cjs`, `desktop/main.cjs`, `desktop-settings.cjs`, `DesktopUpdateCard.tsx` | Опт-ин в настройках; beta-релизы только для выбранного канала; стабильный канал обязателен; SHA-256/подпись не ослаблены |
| W2-08 | P2 | Экспорт/шаринг из палитры | `CommandPalette.tsx`, `src/core/apk-share.ts`, `desktop-bridge.ts` | Команды «Экспорт тренировок CSV», «Бэкап JSON», «Печать/PDF» вызывают существующие пути `saveTextFile`/`printHtml`; ошибки показываются тостом |
| W2-09 | P2 | Настройка горячих клавиш | `src/core/desktop-shortcuts.ts`, новый экран в `DesktopSettings.tsx`, `he_desktop_shortcuts_v1` | Ребинд только renderer-команд; конфликт/недопустимая комбинация отклоняются; сброс; нативные ускорители не трогаются |
| W2-10 | P2 | Расширение deep links на все хабы | `desktop/deep-links.cjs`, `src/core/desktop-deep-link-target.ts`, `App.tsx` | Новые цели в allowlist с тестами; список в справке/настройках; неизвестные цели по-прежнему отклоняются |
| W2-11 | P2 | Light-аудит встроенных экранов (заметки/календарь/коуч/статьи) | `src/styles-desktop.css`, точечные desktop-only переопределения | Нет тёмных пятен и нечитаемого текста в light на 1440×900 и 900×700 |

### Phase 3 — P2 (внешние предпосылки и долгий горизонт)

| ID | Приоритет | Фича | Файлы | Критерий приёмки |
|---|---|---|---|---|
| W3-01 | P2 | Windows Hello как основной способ входа | `desktop/windows-shell.cjs`, `preload.cjs`, `src/core/desktop-lock.ts`, `DesktopSecurityCard.tsx`, `DesktopAppLock.tsx` | Нативный `UserConsentVerifier` (WinRT) в main + PIN-фолбэк; текущий WebAuthn-путь остаётся; явное предупреждение, что PIN/Hello не шифруют IndexedDB (3.6) |
| W3-02 | P2 | MSIX + WNS push (фон при закрытой сессии) | внешний конвейер | **Внешний блокер:** Azure/MSIX и WNS-бэкенд; без них остаются Планировщик задач и фоновые in-process таймеры |
| W3-03 | P2 | Доверенная подпись: OV/EV или Azure Trusted Signing | `.github/workflows/windows-build.yml`, `electron-builder.cjs`, guard | **Внешний блокер:** сертификат УЦ/аккаунт Azure; заменить секреты `WINDOWS_CERTIFICATE_*`, обновить `.cer`; гейт `Valid` без временного доверия |
| W3-04 | P2 | Мультиокно | `desktop/main.cjs`, `src/core/desktop-windows.ts` (план), `App.tsx` | Второе окно (заметка/отчёт) с общим хранилищем; реестр окон, закрытие без влияния на главное; один экземпляр приложения сохранён |
| W3-05 | P2 | Локальная диагностика сбоев | `desktop/main.cjs` (`render-process-gone`, `unresponsive`, `child-process-gone`), `src/core/error-handler.ts`, `DesktopSettings.tsx` | Ротация JSONL в `userData/diagnostics/`; экспорт файла из настроек; **без сети**; внешняя телеметрия (4.5) остаётся отложенной |
| W3-06 | P2 | API расширения команд | `src/core/desktop-command-palette.ts`, новый `desktop-extensions.ts` (план) | Публичный `registerDesktopCommand` с валидацией; без исполнения произвольного кода с диска; манифесты/плагины — отдельным решением |
| W3-07 | P2 | Шифрование локального хранилища (3.6, отложено ранее) | `src/core/db.ts`, `src/core/db-encryption.ts` | Отдельная миграция без потери данных; требует дизайна ключей; сейчас не входит |
| W3-08 | P2 | Внешняя телеметрия (4.5, отложено ранее) | — | Только при наличии согласия и бэкенда; текущая альтернатива — локальные `update-history.json`, `reminder-tasks-log.json`, `diagnose:windows` |

**Честно о блокерах и отложенном:** SmartScreen-репутация для самоподписанного сертификата на чужих ПК — **внешний блокер** (нужен УЦ/EV или Azure Trusted Signing + время на репутацию); WNS/MSIX и push при закрытой сессии — **внешний блокер** (2.6, отложено ранее); шифрование 3.6 и мониторинг/телеметрия 4.5 — **отложены осознанно**; реальный клик по кнопкам тостов и реальный микрофон в Electron — ручная проверка на ПК (см. `docs/WINDOWS-APP-ROADMAP.md` §2.2–2.3); уменьшение размера установщика (~525–560 МБ) не входит в эту волну.

## 7. Техническая архитектура

### 7.1. Новые модули и их статус

Статус зафиксирован по рабочему дереву на 30.12 (часть Phase 1 уже написана параллельно, UI-компоненты — ещё нет).

| Файл | Статус | Ответственность и ключевое API | Фаза |
|---|---|---|---|
| `desktop/windows-shell.cjs` | в рабочем дереве | Main-процесс: `titleBarOverlayForTheme(theme)` → `{ color, symbolColor, height: 48 }`; `buildJumpListTasks/applyJumpList` (4 задачи `healthengine://open?target=…`); `taskbarProgressForUpdate(status)`/`applyTaskbarProgress(win, status)`; план: хелперы `setThumbarButtons`/`setOverlayIcon` | W1-01, W2-04, W2-05 |
| `src/core/desktop-command-palette.ts` | в рабочем дереве | `DESKTOP_COMMANDS`, `searchDesktopCommands`, `groupDesktopCommandHits`, `loadRecentDesktopCommands`/`rememberDesktopCommand` (`he_desktop_recent_commands_v1`, лимит 8), группы `navigation/training/health/personal/actions/system`; действия `toggle-sidebar`, `toggle-theme`, `toggle-locale`, `open-shortcuts`, `check-update`; план: подключение к UI и data-wide провайдеры | W1-03, W2-01 |
| `src/core/desktop-shortcuts.ts` | в рабочем дереве | `DESKTOP_SHORTCUTS`, `isEditableTarget(target)`, `matchDesktopShortcut(event)` → id; алиасы `Ctrl+P` (палитра), `Ctrl+/`/`Ctrl+?` (справка); **убрать двойное владение `Ctrl+B`** (см. §4.5, §9) | W1-04, W2-09 |
| `src/core/desktop-nav-history.ts` | в рабочем дереве | `createNavHistory<T>({ initial?, limit? = 50, equals? })` → `push/back/forward/reset`, геттеры `current`, `canBack`, `canForward`, `size` | W1-05 |
| `src/core/desktop-home-data.ts` | в рабочем дереве | `loadDesktopHomeData(now?)` → `DesktopHomeData` (`date`, `greetingKey`, `name`, `macros`, `workout{weekSessions,weekVolumeKg,trainedToday,lastSession}`, `reminders[]`, `alerts{activeSymptoms,adherence7d,drugWarnings,drugHigh}`, `streakDays`, `weekKcal[7]`, `weekProtein[7]`); каждый источник в `try/catch` | W1-06 |
| `src/core/desktop-theme.ts` | план | `loadDesktopTheme()`, `applyDesktopTheme(theme)`, `watchDesktopTheme(cb)`; ключ `he_desktop_theme_v1`; `data-desktop-theme` на `<html>`; `data-theme` для встроенных экранов — только после аудита W2-05 | W1-08, W2-05 |
| `src/ui/desktop/DesktopChrome.tsx` | реализовано | Каркас оболочки: `activeTab`, `navBadges`, `onNavigate` (NAV-цели), `onBack/onForward/canBack/canForward`, `rightSlot`; горячие клавиши (кроме `Ctrl+B` — нативное меню), недавние команды, действия темы/языка/обновлений | W1-01–05 |
| `DesktopTitleBar.tsx` | реализовано | 48px chrome: brand, back/forward (disabled), контекст раздела, триггер палитры с `Ctrl K`, `rightSlot`, «+» быстрый ввод, spacer под Window Controls Overlay | W1-01 |
| `DesktopSidebar.tsx` | реализовано | Группы/футер, бейджи (число > 0 / непустая строка), `kbd`-подсказки, `data-tab`, `aria-current`, рельс 68px через CSS | W1-02 |
| `DesktopCommandPalette.tsx` | реализовано | `combobox/listbox` c `aria-activedescendant`, ↑↓/Enter/Esc, недавние, пустой результат, backdrop; подключён к `desktop-command-palette.ts` | W1-03 |
| `DesktopShortcutsDialog.tsx` | реализовано | Справка `F1` из `DESKTOP_SHORTCUTS`, focus-trap, Esc/backdrop | W1-04 |
| `DesktopHome.tsx` | реализовано | Главная «Пульт»: 6 KPI, напоминания, график 7 дней, последняя тренировка, контроль, быстрые действия (`desktop-home-data.ts`) | W1-06 |
| `DesktopSettings.tsx` | план (Phase 2) | Отдельный overlay настроек (пока настройки — раздел «Профиль → Настройки» через палитру/сайдбар) | W1-09 |
| `DesktopHubFrame.tsx` | план (Phase 2) | Перестройка хабов React-компонентом; в Phase 1 сделано CSS-трансформацией (без постеров, сетка карточек) | W1-07 |
| `DesktopIcons.tsx` | реализовано | 48 инлайн-SVG иконок (24×24, stroke currentColor), без внешних зависимостей и без копирования путей Lucide | W1-01–07 |

### 7.2. Main-процесс, IPC и безопасность

- **Окно (`main.cjs:createWindow`):** включены `titleBarStyle: 'hidden'` (только `win32`), `titleBarOverlay: windowsShell.titleBarOverlayForTheme(currentTitleBarTheme)` (высота 48, dark `#080d16/#e8eff8`, light `#f3f5f8/#1b2430` — совпадает с §3.2), `backgroundColor: '#060a11'`; тема `amoled` трактуется как тёмная. Меню (`Menu.setApplicationMenu`) остаётся для акселераторов/ролей (отдельной строки меню в окне не рисует). `webPreferences` не ослаблены (`contextIsolation`, `sandbox`, `nodeIntegration: false`).
- **Существующие IPC (не менять контракт):** `he:get-info-sync`, `he:get-info`, `he:save-file`, `he:app-data-write/read`, `he:notify`, `he:schedule-notification`, `he:schedule-recurring-notification`, `he:cancel-notifications`, `he:get-desktop-settings`, `he:set-desktop-settings`, `he:set-wake-lock`, `he:print-html`, `he:open-external`, `he:open-data-folder`, `he:get-update-state`, `he:get-update-history`, `he:check-update`, `he:install-update`, `he:get-update-rollback`, `he:install-rollback`, `he:get-idle-seconds`, `he:consume-deep-link`, `he:get-reminder-task-status`, `he:sync-reminder-tasks`, `he:speech-caps`, `he:speech-recognize`; main→renderer: `he:update-status`, `he:toggle-nav`, `he:window-visibility`, `he:system-lock`, `he:lock-now`, `he:deep-link`.
- **Новые IPC (статус на 30.12):**
  - `he:set-titlebar-theme` (renderer → main, **уже в рабочем дереве**): `preload.setTitleBarTheme` → `invoke`; `main.cjs` валидирует `theme` по allowlist `dark|light|amoled` (`applyTitleBarTheme`) и вызывает `win.setTitleBarOverlay(...)`; `desktop-bridge.ts` — `desktopSetTitleBarTheme`. По плану desktop — `dark|light` (+`system` в UI); `amoled` либо алиас `dark`, либо убрать из allowlist при приёмке; `win.setBackgroundColor` синхронно с темой — план W2-05.
  - `he:desktop-command` (main → renderer, W2-04, план): allowlist id команд для thumbar; renderer выполняет навигацию.
  - `he:show-app-menu` (renderer → main, W2+, план; только если меню скрыто и нужен нативный popup): без аргументов, показывает контекстное меню у окна.
- **Без нового IPC:** палитра, клавиши, история, «Пульт», тема (рендер), Jump List/taskbar progress (`setProgressBar`) — вычисляются в main по `updateStatus` без вызова из renderer.
- **Безопасность:** сохраняются `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`, CSP `app://` без ослабления, запрет `<webview>`, внешние ссылки только через `openExternal` с allowlist `http/https/mailto/tel`, валидация новых payload (enum темы, длины строк, allowlist id команд), никакого `eval`/`new Function`, шрифты не грузятся из сети, device-level ключи — в `DEVICE_LEVEL_KEYS` (`src/core/data-space.ts:66–107`).

### 7.3. Интеграция `src/App.tsx` (и только Windows-ветки)

- `isDesktopApp()` — единственный гейт. `DesktopChrome` и `DesktopHome` подключаются через `React.lazy(() => import('./ui/desktop/...'))`; на APK/iOS/web чанки не запрашиваются. `src/main.tsx` в ветке `platform === 'desktop'` дополнительно инициализирует тему до рендера (рядом с `initDesktopShell()`, без статических импортов desktop-модулей — guard это проверяет).
- Состояние: `desktopPaletteOpen`, `desktopShortcutsOpen`, `desktopSettingsOpen` (в `useState`), история — в `useRef` (создаётся один раз). `go(tab, subTab, opts)` пишет в историю только при `isDesktopApp() && !opts.fromHistory`; `goFromHistory(route)` выставляет `tab/subTab/panel` без записи, сохраняя текущий `screenKey`-механизм.
- Разметка: `.app` получает `data-desktop-tab={tab}` (для e2e/CSS); при desktop перед `<main>` рендерятся `DesktopChrome` (title bar + сайдбар) и порталы; существующие `<nav className="tabs">`, `NativeFab`, `NativeOfflinePill`, `data-tab`, `data-badge` **остаются в дереве без изменений** (требование `verify:apk-design`), но на ≥900px скрыты desktop-CSS; на <900 видны как раньше.
- `case 'home'`: `isDesktopApp() ? <DesktopHome .../> : <DashboardScreen .../>`. Для 6 хабов и вспомогательных экранов — обёртка `DesktopHubFrame` (только desktop; на узком окне заголовок скрывается CSS).
- `DesktopUpdateBanner` остаётся в `main.tsx` рядом с `<App/>`; правится только позиция для desktop. `DesktopAppLock` не меняется (перекрывает всё окно).
- `src/core/desktop-shell.ts` сохраняет экспорт `initDesktopShell` (ранний класс сворачивания + подписка `onToggleNav`); новая логика групп/рельса живёт в React-компоненте, а класс `app-desktop-nav-collapsed` и ключ `he_desktop_nav_collapsed_v1` — общие, чтобы не ломать существующие тесты и e2e.

### 7.4. CSS

- Единственный файл `src/styles-desktop.css` (сейчас 41,5 КБ) переписывается: удаляются все правила постеров/`::before`-блёра/`clamp(32–58px)`/FAB/стеклянного сайдбара; сверху — блок токенов §3.2 (`html.app-desktop { --d-*: … }` и `html.app-desktop[data-desktop-theme='light'] { … }`), ниже — reset для desktop-элементов, chrome, сайдбар, «Пульт», хабы, состояния, `prefers-reduced-motion`.
- Каждый селектор начинается с `html.app-desktop` (guard `tools/he-verify/src/desktop_ci.rs:165–181`); сырые акценты `#00e68a`/`#c9f73a` запрещены. Hex-значения новых токенов допустимы только в блоке токенов; планируется расширить guard, чтобы сырые hex вне блока `--d-*` не проходили.
- Адаптив: `@media (min-width: 1008px)`, `(min-width: 900px) and (max-width: 1007px)`, `(max-width: 899px)`, `(max-width: 639px)`; `env(titlebar-area-x/width)` для chrome; `font-variant-numeric: tabular-nums`; `:focus-visible` — `2px solid var(--d-focus)` с offset 2; `prefers-reduced-motion` — `transition: none; transform: none`.
- Никаких изменений в `styles.css`, `styles-native*.css`; desktop-правила не попадают в APK/iOS/web-бандлы, так как файл импортируется динамически только в ветке `platform === 'desktop'` в `src/main.tsx`.

### 7.5. Ленивые чанки и бюджеты производительности

| Метрика | Бюджет | Как проверять |
|---|---|---|
| Shell-чанк (Chrome + TitleBar + Sidebar + Palette + Shortcuts + core-модули) | ≤ 40 КБ gzip | Размер чанка в `dist/assets/` после `vite build` |
| Home-чанк (`DesktopHome` + `desktop-home-data`) | ≤ 15 КБ gzip | То же |
| `src/styles-desktop.css` | ≤ 70 КБ raw (сейчас 41,5 КБ) | Размер файла |
| Первый интерактивный хром | ≤ 1 000 мс после `ready-to-show` на референсном ПК (после `bootstrap`) | Ручной замер + e2e `performance.now()` |
| Открытие палитры / фильтрация | открытие ≤ 50 мс, фильтр ≤ 16 мс на ≤ 200 команд | Микротест в Vitest (без DOM) |
| `loadDesktopHomeData` | ≤ 10 мс | Бенч-тест в Vitest |
| Память | без нового постоянного роста > 15 МБ | Ручной замер в DevTools |

Новые зависимости не добавляются; chart.js/React-графики для «Пульта» не используются (инлайн SVG/CSS).

## 8. Тестирование и QA

### 8.1. Юнит-тесты (Vitest, jsdom/Node)

| Набор | Что покрывает |
|---|---|
| Существующие: `desktop-shell`, `desktop-bridge`, `desktop-updater`, `desktop-deep-links`, `app-desktop-deeplink`, `desktop-app-lock`, `desktop-windows-card`, `desktop-update-card`, `desktop-update-banner` и др. | Регрессии текущей оболочки/моста/обновлений/замка/deep links; не ослаблять |
| `desktop-command-palette.test.ts` (уже в рабочем дереве) | Группы, RU/EN-алиасы, fuzzy-скоринг и детерминированная сортировка, пустой запрос + недавние, неизвестные id отбрасываются, валидация payload |
| `desktop-shortcuts.test.ts` (уже в рабочем дереве) | Матчинг `Ctrl+K/F1/Ctrl+1…7/Ctrl+,/Alt+←/→` по `code`/`key`, `repeat`, поля ввода, открытый замок, отсутствие дубля `Ctrl+B` |
| `desktop-nav-history.test.ts` (уже в рабочем дереве) | push/back/forward, обрезка будущего, дедуп, лимит 50, `panel: 'settings'` |
| `desktop-home-data.test.ts` (уже в рабочем дереве) | Агрегация питания/тренировок/напоминаний/алертов, пустые/битые storage, нет выдуманных нулей (пустые дни недели — null/0 отдельно от реальных данных), изоляция ошибок источника |
| `desktop-windows-shell.test.ts` (уже в рабочем дереве) | `titleBarOverlayForTheme`, `buildJumpListTasks/applyJumpList`, `taskbarProgressForUpdate/applyTaskbarProgress`; безопасная деградация вне win32/без окна |
| `desktop-theme.test.ts` (новый) | `dark/light/system`, `matchMedia`, запись/чтение ключа, allowlist, no-op вне desktop, контраст пар токенов |
| `src/ui/__tests__/desktop-chrome.test.tsx` (новый) | `DesktopTitleBar` (aria, disabled back/forward, safe-area классы), `DesktopSidebar` (группы, `aria-current`, свёрнутость), `CommandPalette` (роли, клавиатура, focus trap, возврат фокуса), `ShortcutsDialog` (`Esc`), `DesktopHome` (empty/loading/error-состояния) |

### 8.2. E2E smoke (`e2e/windows-desktop-smoke.mjs`, реальный Electron)

Дополнить существующий сценарий (не удаляя проверки моста, обновлений, напоминаний, tinyasr) проверками:

1. **Title bar:** есть `.desktop-title-bar` высотой 48px; `app-region: drag` у фона и `no-drag` у кнопок; правый статус-кластер не пересекает область caption-кнопок (сравнить `getBoundingClientRect` с `innerWidth - (innerWidth - env-safe-width)` / допуском ≥ 130px от правого края); кнопки «Назад/Вперёд» стартуют disabled.
2. **Палитра:** `Ctrl+K` открывает `[role="dialog"]`/`combobox`; ввод «анализ» → `Enter` → `data-desktop-tab="labs"`; `Esc` закрывает и возвращает фокус на триггер.
3. **Клавиши:** `F1` открывает диалог (закрывается `Esc`); `Ctrl+2` → `training`; `Ctrl+,` → настройки; `Alt+←`/`Alt+→` ходят по истории; `Ctrl+B` (кнопка/меню) сворачивает сайдбар в 68px и сохраняет `he_desktop_nav_collapsed_v1`.
4. **Сайдбар:** группы и 14 пунктов; активный пункт `aria-current="page"`; на ширине <900 виден мобильный `.tabs`, сайдбар скрыт.
5. **Пульт:** на чистом `HE_DESKTOP_USER_DATA` видны честные пустые состояния («нет записей», «Напоминаний на сегодня нет»); после записи еды/тренировки (через существующие API/движки или подготовленные localStorage-фикстуры) KPI обновляются.
6. **Хабы:** на 1440×900 у 6 хабов постеры не видны (`display:none`/нулевой rect), горизонтального скролла нет, FAB скрыт.
7. **Скриншот** 1440×900 в `%TEMP%`; `console errors: 0`, `page errors: 0`; существующие проверки `window.heDesktop`, обновлений, планировщика, `--fire-reminder` остаются.

### 8.3. Визуальная QA-матрица

| Ширина×высота | Тема | Что проверяется |
|---|---|---|
| 1440×900 | dark, light (после W2-05) | Полный хром, «Пульт», 6 хабов, настройки, палитра, диалог `F1`; отсутствие overflow |
| 1280×800 | dark | Дефолтный размер окна: сайдбар 228px (≥1008), контент без переносов/обрезки |
| 1024×768 | dark | Граница 1008px: 1024×768 — expanded-сайдбар; 1000×768 — компактный рельс 68px |
| 900×700 | dark | Нижняя граница desktop-хабов (≥900): сетка 2 колонки, FAB скрыт |
| 640×720 | dark | Мобильный док, «Пульт» в 1–2 колонки, title bar с иконкой палитры |
| 420×720 | dark | Минимальная ширина: нет горизонтального скролла, док не перекрывает контент |

Дополнительно: проход **только с клавиатуры** (Tab-порядок: title bar → сайдбар → контент; видимый `:focus-visible`; `Esc` закрывает слои), контраст по токенам (4,5:1 текст, 3:1 крупный/UI), `prefers-reduced-motion`, масштаб Windows 125% и 150%, ручная проверка на установленной сборке: перетаскивание окна, snap-раскладки, разворачивание двойным кликом, клик по caption-кнопкам. Скриншоты — в `%TEMP%`, не в репозитории.

### 8.4. Команды проверки

```powershell
npm run type-check                     # сегодня 6 чужих ошибок Biomechanics* (WIP), см. §1.1; новые файлы обязаны быть чистыми
node --max-old-space-size=4096 ./node_modules/vitest/vitest.mjs run `
  src/core/__tests__/desktop-shell.test.ts src/core/__tests__/desktop-bridge.test.ts `
  src/core/__tests__/desktop-command-palette.test.ts src/core/__tests__/desktop-shortcuts.test.ts `
  src/core/__tests__/desktop-nav-history.test.ts src/core/__tests__/desktop-home-data.test.ts `
  src/core/__tests__/desktop-windows-shell.test.ts src/core/__tests__/desktop-theme.test.ts `
  src/ui/__tests__/desktop-chrome.test.tsx src/ui/__tests__/app-desktop-deeplink.test.tsx
cargo test --manifest-path tools/he-verify/Cargo.toml --quiet
npm run verify:windows-ci              # OK на снимке; после правок guard должен проходить
npm run verify:apk-design              # OK на снимке; обязателен после любых UI-правок
npx prettier --check desktop/*.cjs electron-builder.cjs src/core/desktop-*.ts src/ui/desktop/*.tsx src/App.tsx src/main.tsx src/styles-desktop.css
$env:VITE_APP_DESKTOP='1'; $env:VITE_APP_PLATFORM='desktop'; node ./node_modules/vite/bin/vite.js build
node scripts/build-windows.mjs --skip-web
$env:HE_DESKTOP_EXECUTABLE='D:\BodyBuildHealth\dist-windows\win-unpacked\Health Engine.exe'; node e2e/windows-desktop-smoke.mjs
npm run diagnose:windows
```

Примечание: каталог `docs/` указан в `.prettierignore`, поэтому `npx prettier --check docs/WINDOWS-APP-MASTER-PLAN.md` пропускается; для кода формат обязателен.

## 9. Риски и внешние блокеры

| Риск / блокер | Влияние | Митигация / статус |
|---|---|---|
| Window Controls Overlay + drag-region на Windows 10/11: двойной клик, snap-раскладки, поведение при 125–150% масштабе | Хром может вести себя иначе, чем системная рамка | E2E на `safe-area` + ручной QA на Win10/Win11; `env(titlebar-area-*)`; откат к `titleBarOverlay: true` без кастомной высоты — один флаг в `windows-shell.cjs` |
| Скрытие нативного меню | Пользователь теряет привычные пункты | Команды продублированы в палитре, `F1`, настройках; стандартные акселераторы (Ctrl+B, zoom, fullscreen, copy/paste) сохранены в `Menu`; Alt-меню проверяется на сборке |
| Двойное срабатывание `Ctrl+B` | `desktop-shortcuts.ts` возвращает `toggle-sidebar`, а нативное меню параллельно шлёт `he:toggle-nav` — панель мигнёт дважды | **Сведено:** `Ctrl+B` обрабатывает только нативное меню (`he:toggle-nav`); `DesktopChrome` игнорирует `toggle-sidebar` в keydown; кнопка `.desktop-nav-toggle` и команда палитры переключают одну и ту же панель |
| Расхождение заготовок с токенами | В `windows-shell.cjs`/`main.cjs` цвета (`#080d16`, `#f3f5f8`) и тема `amoled` не совпадали с первой редакцией §3.2 | **Сведено:** §3.2 обновлён под фактические токены/цвета; `amoled` → тёмная палитра; e2e проверяет переключение темы title bar |
| Старые экраны с `position: fixed` и inline-тёмными цветами | Оверлеи могут залезать на title bar; light-тема будет неполной | `main` сохраняет `transform: translateZ(0)`; e2e/визуальная матрица; light-тема включается после W2-05 и аудита (W2-11) |
| Переписывание 1 258 строк `styles-desktop.css` | Регрессии вёрстки хабов | Правила только `html.app-desktop`; мобильные стили не трогаем; визуальная матрица + `verify:apk-design`; guard на новые селекторы |
| `verify:apk-design` и мобильный бандл | Любая утечка desktop-кода в APK/iOS/web | Динамические импорты только под `isDesktopApp()`/`platform === 'desktop'`; `data-tab`/`data-badge`/`NativeFab`/`NativeOfflinePill` сохраняются; проверка размеров чанков |
| Чужой WIP в `Biomechanics*` | `npm run type-check` красный, полный `npm run test:core`/`build` локально нестабильны | Не трогать чужие файлы; проверять desktop-файлы точечно; после слияния WIP — полный `type-check` |
| Самоподписанный сертификат | SmartScreen/«Неизвестный издатель» на чужих ПК; доверие только там, где установлен `.cer` | Внутри приложения SHA-256 + Authenticode уже проверяются; внешний блокер — OV/EV или Azure Trusted Signing (W3-03) |
| MSIX/WNS push при закрытой сессии Windows | Push после logout/выключения недоступен | **Внешний блокер** (Azure/MSIX + WNS-бэкенд, 2.6); остаются Планировщик задач и фоновые таймеры |
| Шифрование 3.6 и телеметрия 4.5 | Локальные данные не зашифрованы; нет внешнего мониторинга | Отложены осознанно; PIN/Hello — только экранная блокировка (честно указано в UI); локальные журналы и `diagnose:windows` |
| Ручные сценарии (клик по тосту, микрофон, thumbar/Jump List) | Не воспроизводятся в headless-e2e | Явный ручной чек-лист на установленной сборке; автотесты — только на уровне API/структур |
| Размер установщика ~525–560 МБ | Долгая загрузка/обновление | Вне этой волны; blockmap-диффы уже работают; медиапак — отдельное решение |

## 10. Критерии успеха / Definition of Done этой волны

1. **Оболочка:** окно открывается без системной рамки; 48px title bar с нативными caption-кнопками, drag/no-drag, историей, строкой команд и статус-кластером; safe-area не пересекается с кнопками ОС (подтверждено e2e + ручным QA на Win10/Win11).
2. **Навигация:** сайдбар с 4 группами + футер (15 пунктов), expanded ≥1008px, автоматический рельс 68px при 721–1007px и по `Ctrl+B`, нижний док ≤720px; активный пункт `aria-current`; состояние сворачивания сохраняется.
3. **Клавиатура:** `Ctrl+K` открывает палитру (fuzzy, RU/EN, недавние, полный a11y), `F1` — карту клавиш, `Ctrl+1…7`, `Ctrl+,`, `Alt+←/→` работают; `Ctrl+B` не дублируется; фокус возвращается после закрытия слоёв.
4. **История:** назад/вперёд работают для вкладок, `subTab`, deep links и настроек; кнопки корректно disabled; записи не дублируются.
5. **«Пульт»:** на чистом профиле — честные пустые состояния (без выдуманных нулей); с реальными данными — KPI питания/тренировок/стрика, напоминания на сегодня, алерты, недельный мини-график; ошибка источника изолирована. На APK/iOS/TG/web используется прежняя главная.
6. **Хабы:** на desktop у 6 хабов нет постеров, размытых фонов и FAB; заголовок `clamp(28–36px)`, сетка карточек `auto-fit minmax(300px,1fr)` на всю ширину до 1240px; внутренние экраны и мобильная разметка не изменены.
7. **Тема и доступность:** токены dark/light с контрастом ≥ AA (посчитано для фактических пар §3.2), `:focus-visible`, `tabular-nums`; переключение темы доступно из палитры (ключ `he_app_theme`), caption-кнопки синхронизируются через `MutationObserver` → `he:set-titlebar-theme`. `prefers-reduced-motion` для новых анимаций — W2-05.
8. **Windows-нативность:** существующие трей/автозапуск/напоминания/обновления/deep links/замок работают без регрессий; `DesktopUpdateBanner` не перекрывает title bar; Jump List (`app.setUserTasks`), прогресс обновления в панели задач (`setProgressBar`) и тема overlay сделаны; thumbar/overlay icon — W2-04.
9. **Безопасность:** `contextIsolation`/`sandbox`/`nodeIntegration: false`/CSP не ослаблены; новые IPC (когда появятся) валидируют payload по allowlist; внешние ссылки — только через `openExternal`.
10. **Сборка и подпись:** `windows-build.yml` зелёный: `signed=true`, `Get-AuthenticodeSignature` = `Valid`, `SHA256SUMS-windows.txt`, blockmap, `.cer`, smoke-гейт PASS; релиз `3.0.58` подписан самоподписанным сертификатом; публичный `.cer` в релизе.
11. **Проверки:** `npm run verify:windows-ci` — OK; `npm run verify:apk-design` — OK; `cargo test --manifest-path tools/he-verify/Cargo.toml` — зелёный; новые unit-тесты зелёные; `type-check` чист по всем новым/изменённым desktop-файлам (полный `type-check` — после слияния чужого Biomechanics-WIP); prettier по изменённым файлам кода — чистый.
12. **QA:** упакованный `e2e/windows-desktop-smoke.mjs` PASS (`console errors: 0`, `page errors: 0`), скриншоты 1440×900 / 1280×800 / 1024×768 / 900×700 / 640×720 / 420×720 (dark; light — после W2-05) просмотрены, ручной чек-лист окна/меню/клавиатуры пройден.
13. **Документация:** `docs/WINDOWS-APP.md` и `docs/WINDOWS-APP-ROADMAP.md` ссылаются на этот мастер-план; статус волны и остатки (Phase 2/3, внешние блокеры) зафиксированы честно.
14. **Бюджеты:** shell-чанк ≤ 40 КБ gzip, home-чанк ≤ 15 КБ gzip, `styles-desktop.css` ≤ 70 КБ raw, новых зависимостей в `package.json` — 0.
