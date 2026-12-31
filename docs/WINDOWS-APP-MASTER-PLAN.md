# Windows-приложение Health Engine — мастер-план: Precision Console → Precision Glass Workspace

> Снимок состояния: **30.12.2026**. Область изменений: **только Windows (Electron)**. APK, iOS, Telegram Mini App и web не меняются: их разметка, стили и поведение остаются прежними, а `npm run verify:apk-design` обязан оставаться зелёным. Документ дополняет [`docs/WINDOWS-APP.md`](WINDOWS-APP.md) (архитектура, подпись, проверки) и [`docs/WINDOWS-APP-ROADMAP.md`](WINDOWS-APP-ROADMAP.md) (остатки и релизный процесс).
>
> **Обновление плана 30.12.2026 (после выпуска Precision Console).** Волна 1 (Precision Console) реализована, проверена и запушена: `98fb0a86e` + `da56fc6a1` (42 файла). Следующий целевой уровень — **полный редизайн 2.0 «Precision Glass Workspace»**: система рабочих вкладок и сплита, новая раскладка контента, стекло и свет, анимация как обратная связь, доведённые экраны и компоненты уровня лучших настольных приложений. Полный план 2.0 — **§11** (разделы 11.1–11.13). Ядро 2.0/2.1 реализовано 31.12.2026: фактические статусы и подтверждения — `docs/WINDOWS-APP-ROADMAP.md` §0.4–0.5, остатки и следующий уровень — план 3.0 `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`.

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
| Подпись и CI | `.github/workflows/windows-build.yml`: `Guard Windows signing secrets`, `Prepare signing certificate` (проверяет пароль и временно импортирует публичную часть в `LocalMachine\Root`/`TrustedPublisher` раннера), сборка с `WIN_CSC_LINK`, проверка `Get-AuthenticodeSignature` (при подписи — строго `Valid`), `SHA256SUMS-windows.txt`, blockmap, обязательный `Run desktop smoke test` (без `continue-on-error`), публикация в GitHub Release (включая `HealthEngine-code-signing.cer`). В секреты заведён **самоподписанный** Code Signing сертификат (thumbprint `443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B`, до 2031-12-29; публичная часть `scripts/health-engine-codesign.cer`), всё закоммичено и запушено в `98fb0a86e` (30.12). Релизы `v3.0.55–v3.0.57` неподписанные, первый подписанный — `3.0.58` (ещё не выпущен; `docs/WINDOWS-APP-ROADMAP.md` §2.1) |
| Версии | `package.json` содержит `3.0.54`; релизная версия подставляется CI через `scripts/apk-version.mjs`. HEAD на момент обновления плана — `745efa2df` (чужие training-studios поверх нашей волны `98fb0a86e` / `da56fc6a1`) |
| Проверки после Precision Console | `npm run type-check` — exit 0 на финальной проверке (чужие сессии могут периодически ломать свои файлы — не наши); `npm run verify:windows-ci` — OK; `npm run verify:apk-design` — OK; `cargo test --manifest-path tools/he-verify/Cargo.toml --quiet` — 40 passed; целевой vitest — **78 файлов / 1132 теста passed**; упакованный Electron smoke — **PASS, 59 `ok`, 0 `FAIL`, 0 ошибок консоли/страницы** |

Команды Windows-версии: `npm run build:windows`, `npm run e2e:windows`, `npm run verify:windows-ci`, `npm run diagnose:windows`, `npm run sign:windows:local`, `cargo test --manifest-path tools/he-verify/Cargo.toml`.

**Состояние после волны Precision Console (запушено 30.12: `98fb0a86e`, docs `da56fc6a1`):** реализованы и проверены `desktop/windows-shell.cjs` (цвета `titleBarOverlay`, Jump List, прогресс обновления на панели задач), `src/core/desktop-{command-palette,shortcuts,nav-history,home-data}.ts`, UI-оболочка `src/ui/desktop/{DesktopChrome,DesktopTitleBar,DesktopSidebar,DesktopCommandPalette,DesktopShortcutsDialog,DesktopHome,DesktopIcons}.tsx`, переписанный `src/styles-desktop.css` (Precision Console: тёмная/светлая палитра, сайдбар 244/68px, «Пульт», хабы без постеров, адаптив 1008/721–1007/≤720), `desktop/main.cjs` (`titleBarStyle: 'hidden'` + `titleBarOverlay` только `win32`, `he:set-titlebar-theme`, `applyJumpList`, `applyTaskbarProgress`), `preload.cjs`/`desktop-bridge.ts` (`setTitleBarTheme`), `deep-links.cjs`/`desktop-deep-link-target.ts`/`App.tsx` (цель `labs`, история вкладок, `data-desktop-tab`), `electron-builder.cjs` (в asar входит `windows-shell.cjs`), guard `tools/he-verify/src/desktop_ci.rs` (40 тестов) и e2e smoke (59 `ok`). Расхождения заготовок с планом (цвета title bar, тема `amoled`, `Ctrl+B`) сведены (§9). Разделы §1–§10 описывают эту волну и остатки Phase 2/3; **новый полный план редизайна 2.0 — §11**.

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

**Следующий уровень (план 2.0, §11):** «Precision Glass Workspace» — полноценные рабочие вкладки с историей/сплитом/закреплением, новая раскладка контента по шаблонам, стеклянный хром и свет, каталог анимаций, доведённые экраны и компоненты. Этот раздел — целевой план; реализация начнётся после выпуска 3.0.58 и закрытия Phase 1 follow-up.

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
| W1-07 | P0 | Хабы без постеров: заголовок + статы + сетка карточек | `src/styles-desktop.css`, `src/App.tsx` (вместо планового `DesktopHubFrame.tsx`; в 2.0 — `screens/DesktopHub*.tsx`, `DesktopHubLanding.tsx`) | На ≥900px у 6 хабов нет видимых постеров/блёра/градиентов; карточки 3/2 колонки; FAB скрыт; мобильные стили не затронуты (`verify:apk-design` OK) |
| W1-08 | P1 | Токены dark/light + `desktop-theme.ts` (без переключателя в UI) | `src/styles-desktop.css`, `src/core/desktop-prefs.ts` (вместо планового `desktop-theme.ts`), `src/core/data-space.ts` | Оба набора токенов в CSS; контраст-тест по парам §3.2 ≥ AA; ключи `he_desktop_theme_v1` и `he_desktop_recent_commands_v1` — device-level; переключатель и sync title bar — W2-05 |
| W1-09 | P1 | Desktop-настройки (overlay) | `src/ui/desktop/DesktopSettingsSheet.tsx` (вместо планового `DesktopSettings.tsx`), `src/App.tsx`, `src/ui/native/DesktopUpdateBanner.tsx` | Открываются `Ctrl+,`/палитрой; карточки Windows переиспользованы; ссылки на разделы профиля работают; баннер обновлений ниже title bar |
| W1-10 | P0 | Подпись/CI baseline: self-signed сертификат, гейт `Valid`, подписанный релиз | `.github/workflows/windows-build.yml` (закоммитить текущие правки), `scripts/health-engine-codesign.cer`, `docs/WINDOWS-APP.md`, `e2e/windows-desktop-smoke.mjs` | CI собирает `signed=true`, `Get-AuthenticodeSignature` = `Valid`, публикует `.cer` и blockmap; релиз `3.0.58` подписан; smoke — обязательный гейт |
| W1-11 | P0 | Guard и тесты оболочки | `tools/he-verify/src/desktop_ci.rs`, `src/core/__tests__/desktop-*.test.ts`, `src/ui/__tests__/desktop-*.test.tsx`, `e2e/windows-desktop-smoke.mjs` | Guard требует новые модули, динамические импорты, `html.app-desktop`-скоуп и отсутствие прежних постерных правил; unit+e2e зелёные |
| W1-12 | P1 | Документация | `docs/WINDOWS-APP.md`, `docs/WINDOWS-APP-ROADMAP.md`, этот файл | Ссылки на мастер-план; раздел §2.1 обновлён под новую оболочку; чек-лист релиза актуален |

### Phase 2 — P1/P2 (следующая волна)

| ID | Приоритет | Фича | Файлы | Критерий приёмки |
|---|---|---|---|---|
| W2-01 | P1 | Сквозной поиск в палитре: упражнения, продукты, анализы | `src/core/desktop-command-palette.ts`, `src/core/desktop-data-search.ts` (реализовано в W4-14; вместо планового `desktop-search-providers.ts`), `DesktopCommandPalette.tsx` | Провайдеры ленивые, с дебаунсом ≤120 мс; результаты с типом и контекстом; без дублирования данных; клавиатура и a11y как в W1-03 |
| W2-02 | P1 | Вкладки рабочего пространства и split view | `DesktopChrome.tsx`, `src/core/desktop-workspace.ts` (план), `App.tsx` | До 8 вкладок + 2 панели; `he_desktop_workspace_v1`; вкладка помнит `tab/subTab`; закрытие/переключение с клавиатуры |
| W2-03 | P1 | Кастомизация «Пульта» | `DesktopHome.tsx`, `desktop-home-data.ts`, `he_desktop_home_layout_v1` | Скрытие/перестановка виджетов; сброс к дефолту; layout валидируется при чтении |
| W2-04 | P1 | Jump List, прогресс на панели задач, thumbar, overlay-иконка | `desktop/windows-shell.cjs` (есть: `buildJumpListTasks/applyJumpList`, `taskbarProgressForUpdate/applyTaskbarProgress`, `titleBarOverlayForTheme`), `desktop/main.cjs`, `electron-builder.cjs` (иконки thumbar), тесты | `app.setUserTasks` 4 задачи (заготовка: training / nutrition_add / labs / notes); `win.setProgressBar` синхронизирован с фазой загрузки обновления (заготовка в `setUpdateStatus`/`emitUpdateStatus`); `setThumbarButtons` ≤4 кнопок и `setOverlayIcon` («обновление готово»/критический алерт, сбрасывается) — ещё нет |
| W2-05 | P1 | Переключатель темы + синхронизация title bar | `src/core/desktop-prefs.ts` (вместо планового `desktop-theme.ts`), `desktop/windows-shell.cjs`, `desktop/main.cjs`, `preload.cjs`, `desktop-bridge.ts`, `DesktopSettingsSheet.tsx`, `styles-desktop.css` | IPC `he:set-titlebar-theme` уже в заготовке (`applyTitleBarTheme`, allowlist `dark`, `light`, `amoled`); привести цвета к токенам §3.2; тема 'dark'/'light'/'system' + UI-переключатель; аудит 6 хабов/экранов в light; опционально `backgroundMaterial:'mica'` только Win11 с фолбэком |
| W2-06 | P2 | Онбординг-тур (3–5 шагов) | `src/ui/desktop/DesktopOnboarding.tsx` (план 3.0, W5-28), `he_desktop_onboarding_v1` | Показывается один раз; скип; не блокирует клавиатуру; доступность |
| W2-07 | P2 | Канал обновлений beta | `desktop/updater.cjs`, `desktop/main.cjs`, `desktop-settings.cjs`, `DesktopUpdateCard.tsx` | Опт-ин в настройках; beta-релизы только для выбранного канала; стабильный канал обязателен; SHA-256/подпись не ослаблены |
| W2-08 | P2 | Экспорт/шаринг из палитры | `CommandPalette.tsx`, `src/core/apk-share.ts`, `desktop-bridge.ts` | Команды «Экспорт тренировок CSV», «Бэкап JSON», «Печать/PDF» вызывают существующие пути `saveTextFile`/`printHtml`; ошибки показываются тостом |
| W2-09 | P2 | Настройка горячих клавиш | `src/core/desktop-shortcuts.ts`, новый экран в `DesktopSettingsSheet.tsx`, `he_desktop_shortcuts_v1` | Ребинд только renderer-команд; конфликт/недопустимая комбинация отклоняются; сброс; нативные ускорители не трогаются |
| W2-10 | P2 | Расширение deep links на все хабы | `desktop/deep-links.cjs`, `src/core/desktop-deep-link-target.ts`, `App.tsx` | Новые цели в allowlist с тестами; список в справке/настройках; неизвестные цели по-прежнему отклоняются |
| W2-11 | P2 | Light-аудит встроенных экранов (заметки/календарь/коуч/статьи) | `src/styles-desktop.css`, точечные desktop-only переопределения | Нет тёмных пятен и нечитаемого текста в light на 1440×900 и 900×700 |

### Phase 3 — P2 (внешние предпосылки и долгий горизонт)

| ID | Приоритет | Фича | Файлы | Критерий приёмки |
|---|---|---|---|---|
| W3-01 | P2 | Windows Hello как основной способ входа | `desktop/windows-shell.cjs`, `preload.cjs`, `src/core/desktop-lock.ts`, `DesktopSecurityCard.tsx`, `DesktopAppLock.tsx` | Нативный `UserConsentVerifier` (WinRT) в main + PIN-фолбэк; текущий WebAuthn-путь остаётся; явное предупреждение, что PIN/Hello не шифруют IndexedDB (3.6) |
| W3-02 | P2 | MSIX + WNS push (фон при закрытой сессии) | внешний конвейер | **Внешний блокер:** Azure/MSIX и WNS-бэкенд; без них остаются Планировщик задач и фоновые in-process таймеры |
| W3-03 | P2 | Доверенная подпись: OV/EV или Azure Trusted Signing | `.github/workflows/windows-build.yml`, `electron-builder.cjs`, guard | **Внешний блокер:** сертификат УЦ/аккаунт Azure; заменить секреты `WINDOWS_CERTIFICATE_*`, обновить `.cer`; гейт `Valid` без временного доверия |
| W3-04 | P2 | Мультиокно | `desktop/main.cjs`, `src/core/desktop-windows.ts` (план 3.0), `App.tsx` | Второе окно (заметка/отчёт) с общим хранилищем; реестр окон, закрытие без влияния на главное; один экземпляр приложения сохранён |
| W3-05 | P2 | Локальная диагностика сбоев | `desktop/main.cjs` (`render-process-gone`, `unresponsive`, `child-process-gone`), `src/core/error-handler.ts`, `DesktopSettingsSheet.tsx` | Ротация JSONL в `userData/diagnostics/`; экспорт файла из настроек; **без сети**; внешняя телеметрия (4.5) остаётся отложенной |
| W3-06 | P2 | API расширения команд | `src/core/desktop-command-palette.ts`, `desktop-extensions.ts` (план 3.0) | Публичный `registerDesktopCommand` с валидацией; без исполнения произвольного кода с диска; манифесты/плагины — отдельным решением |
| W3-07 | P2 | Шифрование локального хранилища (3.6, отложено ранее) | `src/core/db.ts`, `src/core/db-encryption.ts` | Отдельная миграция без потери данных; требует дизайна ключей; сейчас не входит |
| W3-08 | P2 | Внешняя телеметрия (4.5, отложено ранее) | — | Только при наличии согласия и бэкенда; текущая альтернатива — локальные `update-history.json`, `reminder-tasks-log.json`, `diagnose:windows` |

**Честно о блокерах и отложенном:** SmartScreen-репутация для самоподписанного сертификата на чужих ПК — **внешний блокер** (нужен УЦ/EV или Azure Trusted Signing + время на репутацию); WNS/MSIX и push при закрытой сессии — **внешний блокер** (2.6, отложено ранее); шифрование 3.6 и мониторинг/телеметрия 4.5 — **отложены осознанно**; реальный клик по кнопкам тостов и реальный микрофон в Electron — ручная проверка на ПК (см. `docs/WINDOWS-APP-ROADMAP.md` §2.2–2.3); уменьшение размера установщика (~525–560 МБ) не входит в эту волну.

### Phase 4 — «Precision Glass Workspace» (полный редизайн 2.0, план)

Полный план с вкладками, раскладками, стеклом/светом, анимацией, компонентами и критериями приёмки — **§11** (ID `W4-01…W4-16`). Кратко: W4-01 токены v2 и материалы; W4-02 модель workspace-вкладок; W4-03 chrome v2 (title bar + tab rail + glass-сайдбар); W4-04 tab switcher; W4-05 split view; W4-06 шаблоны/компоненты; W4-07…W4-09 волны экранов; W4-10 стекло/свет; W4-11 движение; W4-12 доступность; W4-13 производительность; W4-14 поиск по данным; W4-15 онбординг/быстрый ввод/плотность; W4-16 QA и выкатка.

## 7. Техническая архитектура

### 7.1. Новые модули и их статус

Статус зафиксирован после волны Precision Console (`98fb0a86e`, 30.12) и обновлён 31.12.2026 после волн 2.0/2.1: модули Phase 1 реализованы; из Phase 2/3 сделаны поиск по данным и workspace-вкладки, остальные доработки — план 3.0 (`docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`); фактические статусы W4-* — `docs/WINDOWS-APP-ROADMAP.md` §0.4–0.5.

| Файл | Статус | Ответственность и ключевое API | Фаза |
|---|---|---|---|
| `desktop/windows-shell.cjs` | реализовано (98fb0a86e) | Main-процесс: `titleBarOverlayForTheme(theme)` → `{ color, symbolColor, height: 48 }`; `buildJumpListTasks/applyJumpList` (4 задачи `healthengine://open?target=…`); `taskbarProgressForUpdate(status)`/`applyTaskbarProgress(win, status)`; план 3.0: хелперы `setThumbarButtons`/`setOverlayIcon` (W5-50) | W1-01, W2-04, W2-05 |
| `src/core/desktop-command-palette.ts` | реализовано (98fb0a86e) | `DESKTOP_COMMANDS`, `searchDesktopCommands`, `groupDesktopCommandHits`, `loadRecentDesktopCommands`/`rememberDesktopCommand` (`he_desktop_recent_commands_v1`, лимит 8), группы `navigation/training/health/personal/actions/system`; действия `toggle-sidebar`, `toggle-theme`, `toggle-locale`, `open-shortcuts`, `check-update`; подключено к UI (`DesktopChrome.tsx`/`DesktopCommandPalette.tsx`), data-wide поиск вынесен в `desktop-data-search.ts` (W4-14) | W1-03, W2-01, W4-14 |
| `src/core/desktop-shortcuts.ts` | реализовано (98fb0a86e; расширено 31.12) | `DESKTOP_SHORTCUTS`, `isEditableTarget(target)`, `matchDesktopShortcut(event)` → id; алиасы `Ctrl+P` (палитра), `Ctrl+/`/`Ctrl+?` (справка); `Ctrl+B` — только нативное меню (renderer игнорирует, см. §9); новые id вкладок/сплита (§11.4.5) добавлены в W4-04 | W1-04, W2-09, W4-04 |
| `src/core/desktop-nav-history.ts` | реализовано (98fb0a86e) | `createNavHistory<T>({ initial?, limit? = 50, equals? })` → `push/back/forward/reset`, геттеры `current`, `canBack`, `canForward`, `size` | W1-05 |
| `src/core/desktop-home-data.ts` | реализовано (98fb0a86e) | `loadDesktopHomeData(now?)` → `DesktopHomeData` (`date`, `greetingKey`, `name`, `macros`, `workout{weekSessions,weekVolumeKg,trainedToday,lastSession}`, `reminders[]`, `alerts{activeSymptoms,adherence7d,drugWarnings,drugHigh}`, `streakDays`, `weekKcal[7]`, `weekProtein[7]`); каждый источник в `try/catch` | W1-06 |
| `src/core/desktop-prefs.ts` | реализовано (31.12, W4-01/W4-15) | Тема `dark/light/amoled` (общий `he_app_theme`), плотность `comfortable/compact` (`he_desktop_density_v1`), стекло `on/off/auto` (`he_desktop_glass_v1`), движение `full/reduced` (`he_desktop_motion_v1` + `prefers-reduced-motion`), атрибуты `data-theme`/`data-density`/`data-glass`/`data-motion` на `<html>`, синхронизация с ProPanel; `desktop-theme.ts` из плана не создавался — его роль выполняет `desktop-prefs.ts` | W1-08, W2-05, W4-01, W4-15 |
| `src/ui/desktop/DesktopChrome.tsx` | реализовано (v2 — 31.12) | Каркас оболочки: `activeTab`, `navBadges`, `onNavigate` (NAV-цели), `onBack/onForward/canBack/canForward`, `rightSlot`; горячие клавиши (кроме `Ctrl+B` — нативное меню), недавние команды, действия темы/языка/обновлений; в v2 подключены палитра v2 и workspace (TabRail/`DesktopWorkspaceRoot`/switcher/split) | W1-01–05, W4-03 |
| `DesktopTitleBar.tsx` | реализовано | 48px chrome: brand, back/forward (disabled), контекст раздела (в v2 — крошки активной вкладки), триггер палитры с `Ctrl K`, `rightSlot`, «+» быстрый ввод, spacer под Window Controls Overlay | W1-01, W4-03 |
| `DesktopSidebar.tsx` | реализовано | Группы/футер, бейджи (число > 0 / непустая строка), `kbd`-подсказки, `data-tab`, `aria-current`, рельс 56px через CSS (2.0; базовые токены `styles-desktop.css` — 256/56) | W1-02, W4-03 |
| `DesktopCommandPalette.tsx` | реализовано (v2 — 31.12) | `combobox/listbox` c `aria-activedescendant`, ↑↓/Enter/Esc, недавние, пустой результат, backdrop; подключён к `desktop-command-palette.ts`; в v2 — секция «Открытые вкладки», `Ctrl+Enter` и поиск по данным через `desktop-data-search.ts` (W4-14) | W1-03, W4-14 |
| `DesktopShortcutsDialog.tsx` | реализовано | Справка `F1` из `DESKTOP_SHORTCUTS`, focus-trap, Esc/backdrop | W1-04 |
| `DesktopHome.tsx` | реализовано (v2 — 31.12) | Главная «Пульт»: 6 KPI, напоминания, график 7 дней, последняя тренировка, контроль, быстрые действия (`desktop-home-data.ts`); в 2.1 — bento 12 колонок, статус-чипы, метры KPI | W1-06, W4-07 |
| `src/ui/desktop/DesktopSettingsSheet.tsx` | реализовано (31.12, W4-09/W4-15) | Лист настроек (`Ctrl+,`): 6 разделов (Внешний вид, Windows, Обновления, Безопасность входа, Данные, О приложении), тема/плотность/стекло/анимации (16 тестов); `DesktopSettings.tsx` из плана не создавался | W1-09, W4-09, W4-15 |
| `src/ui/desktop/screens/DesktopHub*.tsx` + `src/ui/desktop/DesktopHubLanding.tsx` | реализовано (31.12, W4-07/W4-08; Bioforge 2.1) | 6 desktop-лендингов хабов (`DesktopHubTraining/Nutrition/Labs/Risks/Pharma/Support.tsx`) + общий `DesktopHubLanding.tsx` (bento `--wide`/`--summary`, пустые состояния, карточки → `initialSubTab`); отдельный `DesktopHubFrame.tsx` из плана не создавался (в Phase 1 — CSS-трансформация) | W1-07, W4-07, W4-08 |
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
- `case 'home'`: `isDesktopApp() ? <DesktopHome .../> : <DashboardScreen .../>`. Для 6 хабов — desktop-лендинги `src/ui/desktop/screens/DesktopHub*.tsx` + `DesktopHubLanding.tsx` (в Phase 1 плановая обёртка `DesktopHubFrame` отдельным файлом не создавалась — была CSS-трансформация; на узком окне заголовок скрывается CSS).
- `DesktopUpdateBanner` остаётся в `main.tsx` рядом с `<App/>`; правится только позиция для desktop. `DesktopAppLock` не меняется (перекрывает всё окно).
- `src/core/desktop-shell.ts` сохраняет экспорт `initDesktopShell` (ранний класс сворачивания + подписка `onToggleNav`); новая логика групп/рельса живёт в React-компоненте, а класс `app-desktop-nav-collapsed` и ключ `he_desktop_nav_collapsed_v1` — общие, чтобы не ломать существующие тесты и e2e.

### 7.4. CSS

- Сейчас desktop-стилей два файла: `src/styles-desktop.css` (57,8 КБ — базовые токены и оболочка Precision Console, переписанные в Phase 1: удалены все правила постеров/`::before`-блёра/`clamp(32–58px)`/FAB/стеклянного сайдбара; сверху — блок токенов §3.2 (`html.app-desktop { --d-*: … }` и `html.app-desktop[data-desktop-theme='light'] { … }`), ниже — reset для desktop-элементов, chrome, сайдбар, «Пульт», хабы, состояния, `prefers-reduced-motion`) и `src/styles-desktop-workspace.css` (127,8 КБ — Precision Glass Workspace 2.0 + Bioforge Glass 2.1, добавлен 31.12; бюджет workspace-CSS уточнён в плане 3.0 §12.4 — ≤ 180 КБ raw).
- Каждый селектор начинается с `html.app-desktop` (guard `tools/he-verify/src/desktop_ci.rs:165–181`); сырые акценты `#00e68a`/`#c9f73a` запрещены. Hex-значения новых токенов допустимы только в блоке токенов; планируется расширить guard, чтобы сырые hex вне блока `--d-*` не проходили.
- Адаптив: `@media (min-width: 1008px)`, `(min-width: 900px) and (max-width: 1007px)`, `(max-width: 899px)`, `(max-width: 639px)`; `env(titlebar-area-x/width)` для chrome; `font-variant-numeric: tabular-nums`; `:focus-visible` — `2px solid var(--d-focus)` с offset 2; `prefers-reduced-motion` — `transition: none; transform: none`.
- Никаких изменений в `styles.css`, `styles-native*.css`; desktop-правила не попадают в APK/iOS/web-бандлы, так как файл импортируется динамически только в ветке `platform === 'desktop'` в `src/main.tsx`.

### 7.5. Ленивые чанки и бюджеты производительности

| Метрика | Бюджет | Как проверять |
|---|---|---|
| Shell-чанк (Chrome + TitleBar + Sidebar + Palette + Shortcuts + core-модули) | ≤ 40 КБ gzip | Размер чанка в `dist/assets/` после `vite build` |
| Home-чанк (`DesktopHome` + `desktop-home-data`) | ≤ 15 КБ gzip | То же |
| `src/styles-desktop.css` | ≤ 70 КБ raw (сейчас 57,8 КБ) | Размер файла |
| `src/styles-desktop-workspace.css` | бюджет плана 3.0 §12.4: ≤ 180 КБ raw (сейчас 127,8 КБ) | Размер файла |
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

---

## 11. Редизайн 2.0 — «Precision Glass Workspace» (полный план)

> Статус: ядро реализовано в волнах 2.0/2.1 (31.12.2026); фактические статусы W4-01…W4-16 и подтверждения — `docs/WINDOWS-APP-ROADMAP.md` §0.4–0.5, остатки и следующий уровень — план 3.0 `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`. Обновлён 30.12.2026 после выпуска Precision Console (`98fb0a86e`, `da56fc6a1`). Область — только Windows (Electron): всё новое под `html.app-desktop` / `isDesktopApp()` / desktop-only lazy-чанки; APK, iOS, Telegram и web не переразмечаются, `npm run verify:apk-design` остаётся зелёным.

### 11.1. Отправная точка и цель

**Уже сделано (Precision Console, 98fb0a86e):** 48px title bar с `titleBarOverlay` и нативными кнопками окна; сгруппированный сайдбар (4 группы + футер, 244/68px, в 2.0 — 256/56px, авто-рельс 721–1007px, нижний док ≤720px); палитра `Ctrl+K` (37 команд, нечёткий поиск, недавние, быстрый ввод); `F1`-диалог; `Ctrl+1..7`, `Alt+←/→`; «Пульт» на Главной; hub-страницы без постеров; light-токены; Jump List, прогресс в панели задач, тема overlay; 78 файлов / 1132 теста, упакованный smoke 59 `ok`.

**Чего не хватает для уровня топ-приложений:**

1. **Один экран — нет рабочего пространства.** Одновременно открыт только один раздел; нельзя держать рядом «Тренинг» и «Дневник», «Заметки» и «Календарь», сравнивать два отчёта; история одна на всё приложение, а не на экран.
2. **Сайдбар — единственная навигация.** Разделы не закрепляются, недавние не собираются, нет избранного; 15 пунктов в плоских группах не масштабируются под «рабочее место».
3. **Внутренние экраны не переработаны.** Оболочка, «Пульт» и 6 hub-страниц — новые; Заметки, Календарь, Журнал, Коуч, Статьи, Магазин, вкладки Профиля — прежние (часть выглядит как мобильная вёрстка, растянутая на монитор).
4. **Нет стекла и света как системы.** Хром непрозрачный, фон однотонный; нет глубины, кромочного света, иерархии слоёв, осознанного blur-бюджета.
5. **Движение почти отсутствует.** Нет плавного индикатора вкладок, переходов панелей/страниц, drawer-ов, stagger-появления; нет каталога анимаций и правил reduced-motion.
6. **Контент не использует ширину и шаблоны.** Hub-страницы с 2–4 карточками пустуют; нет раскладок list-detail/editor/analytics/settings; подвкладки разделов — разнобой легаси-классов.
7. **Нет плотности, фокус-режима, глобального поиска по данным, сплита, switcher-а вкладок.**

**Целевой опыт:** приложение ощущается как лучший настольный инструмент (Arc × Linear × Raycast × VS Code, но в языке BodyBuildHealth): тихий стеклянный хром, живые вкладки, свет на активном, данные на первом плане, всё делается с клавиатуры за 1–2 действия, ни одного «пустого» или «мобильного» экрана.

**Не входит в редизайн 2.0:** изменение APK/iOS/web; серверные функции; MSIX/WNS; платная подпись (остаются внешними блокерами §9/§6); полная переделка медицинских движков; новые тяжёлые зависимости.

### 11.2. Бенчмарки: у кого и что берём

Изучаем лучшие продукты и открытый код (копирование разрешено, лицензии фиксируем для атрибуции; код не копируем 1:1 — берём паттерны, геометрию и правила).

| Источник | Что смотрим | Что берём в PGW | Что не копируем |
|---|---|---|---|
| **Microsoft Learn: Acrylic / Mica / NavigationView / Title bar / Layering** — `learn.microsoft.com/windows/apps/design/style/acrylic`, `.../style/mica`, `.../controls/navigationview`, `.../basics/titlebar-design`, `.../signature-experiences/layering` | Материалы Windows, слоистость, адаптивность навигации (expanded ≥1008, compact 641–1007, minimal ≤640), 48px title bar | Прозрачность только для хрома/оверлеев; пороги адаптива; системные фолбэки (high contrast, reduced transparency); Mica как опция W4-10 | Не тащим WinUI/Fluent UI-рантайм; не делаем непрозрачный Mica вместо своего canvas по умолчанию |
| **Fluent 2** — `fluent2.microsoft.design` | Тайминги и кривые движения, состояния контролов, токены | Длительности 90–360 мс, `ease-out`/`standard`, состояния hover/active/focus/selected/disabled | Не копируем визуальный язык Fluent целиком |
| **Apple HIG: Materials / Motion** — `developer.apple.com/design/human-interface-guidelines/materials`, `.../motion` | Стекло как отдельный материал, светлая кромка, глубина, сдержанное движение | Принцип «стекло = хром, контент = плотный»; кромочный свет; плавные shared-element переходы; уважение к reduced motion/transparency | Не копируем Liquid Glass 1:1 и iOS-паттерны |
| **WCAG 2.2** — `w3.org/TR/WCAG22/` | Контраст 4.5:1 / 3:1, фокус, размеры целей, 1.4.1 (не только цветом) | Контраст на стекле по худшему случаю, видимый фокус, `aria-*`, клавиатурные альтернативы drag-and-drop | — |
| **zen-browser/desktop** (Zen Browser, MPL-2.0) | Компактный хром, вкладки/пространства, Ctrl+Tab switcher, плавные переходы | Идея Ctrl+Tab switcher с карточками, pinned tabs, контекстные действия; вкладки оставляем горизонтальными (см. 11.12) | Не переносим вертикальные вкладки/«spaces» в эту волну |
| **microsoft/vscode** (MIT) | Tab strip, pinned/preview/dirty, split editor, Quick Open, «Reopen closed», keybindings | Модель вкладок, split 2 панели, контекстные меню, `Ctrl+W/Shift+T/Tab`, per-tab история | Не копируем editor-DOM и workbench |
| **toeverything/AFFiNE** (MIT), **logseq/logseq** (AGPL-3.0), **appflowy-io/appflowy** (AGPL-3.0), **twentyhq/twenty** (AGPL-3.0) | Workspace tabs, split view, сайдбар с избранным/недавними, list-detail | 3-pane для заметок, избранное/недавние, «continue where you left off» | Не копируем код; лицензии учитываем только для атрибуции идей |
| **Linear** (закрытый; UX-паттерны), **Raycast** (закрытый), **Arc** (закрытый), **Things 3**, **Amie / Notion Calendar**, **Whoop / Oura** | Тёмные поверхности, тонкие линии, сдержанный акцент, command menu, glass-палитра, KPI-кольца, воздух и типографика | Структуру сайдбара, плотность и спокойствие, glass-палитру с хинтами, KPI/спарклайны, «сегодня» как центр | Код и бренд-ассеты недоступны/не копируются |
| **Библиотеки-ориентиры:** `radix-ui/primitives` (MIT), `pacocoursey/cmdk` (MIT), `bvaughn/react-resizable-panels` (MIT), `motiondivision/motion` (MIT), `TanStack/virtual` (MIT) | API/паттерны a11y, палитры, сплита, анимаций, виртуализации | Решаем: свои лёгкие модули для tab rail/model/палитры/FLIP; `react-resizable-panels` или свой divider; `@tanstack/react-virtual` — только для длинных списков при доказанной пользе | Не подключаем cmdk/motion/Fluent UI «по привычке» — бюджет и офлайн |

### 11.3. Дизайн-язык «Graphite Glass & Light»

#### 11.3.1. Принципы

1. **Стекло — хром, не контент.** Blur/прозрачность только у title bar, tab rail, сайдбара, палитры, switcher-а, drawer/листа, context menu, sticky-шапок. Контентные карточки — плотные (100% или 96% opacity), без blur: читаемость и FPS.
2. **Свет — источник иерархии.** На экране 1–2 мягких источника: ambient на канве (крупные радиальные пятна 5–9%) + rim light на активном (верхняя кромка вкладки, primary-кнопка, активный пункт сайдбара, hero/KPI-карточка). Никакого неона: glow ≤ 24% opacity, радиус ≥ 24px, без пульсаций.
3. **Глубина слоями.** 5 уровней: canvas → chrome glass → content card → popover/drawer → modal/palette. Каждый уровень: hairline, тень, светлая верхняя кромка; стекло не накладывается на стекло больше 2 раз.
4. **Один главный акцент на экран.** Primary-действие одно (лайм); остальные — glass/outline/ghost. Данные — герой: числа крупно и `tabular-nums`, подписи мелко.
5. **Движение — только обратная связь.** Всё ≤ 300 мс; только transform/opacity/filter; reduced-motion → мгновенно.
6. **Плотность инструмента + воздух Things.** Сетка 4px, ритм 8/12/16/24/32; контент не расползается на 1440 и не душится на 1024.
7. **Честность.** Пустые состояния объясняют, что делать; loading — skeleton, а не спиннер во весь экран; ошибка — с действием «Повторить».

#### 11.3.2. Материалы (стекло)

| Материал | Где | Состав | Fallback |
|---|---|---|---|
| `glass/chrome` | title bar + tab rail (единый слой), сайдбар | `background: var(--g-chrome-bg)` (72% chrome), `backdrop-filter: blur(28px) saturate(160%)`, border `1px var(--g-border)`, `box-shadow: var(--g-highlight), 0 8px 32px rgba(0,0,0,.35)` | при `prefers-reduced-transparency`, `forced-colors`, `@supports not (backdrop-filter)` или `data-glass="off"` — непрозрачный `var(--d-chrome)` |
| `glass/overlay` | палитра, tab switcher, диалоги, context menu | `background: var(--g-overlay-bg)` (78% surface), `blur(40px) saturate(170%)`, border `1px var(--g-border-strong)`, `var(--elev-4)` | непрозрачный `var(--d-surface)` |
| `glass/floating` | drawer, sticky-шапка, floating toolbar, баннер обновлений | `background: var(--g-floating-bg)` (84% surface), `blur(24px) saturate(150%)`, `var(--elev-3)` | непрозрачный `var(--d-surface-2)` |
| `solid/cards` | контентные карточки, таблицы, KPI | `var(--d-surface)` 100%; hover `var(--d-surface-2)`; 1px `var(--d-line)`, опционально верхняя светлая кромка `inset 0 1px 0 rgba(255,255,255,.04)` | — |

**Blur-бюджет:** одновременно ≤ 3 blur-областей (chrome = один объединённый слой; сайдбар; один оверлей). `backdrop-filter` не анимируется. На время перетаскивания/ресайза окна IPC может слать `he:window-resizing` → класс `is-resizing` снимает blur с chrome (измерить; включать только если профилирование покажет просадку). Стекло не размещается поверх видео/3D-канвы (там — плотная подложка).

#### 11.3.3. Свет

- **Ambient canvas** (фиксированный слой под приложением, `pointer-events: none`): тёплый лаймовый источник сверху-слева (900×600px, 7–9% в dark / 4–5% в light), холодный сине-циановый снизу-справа (5–7% / 3–4%), плавный вертикальный градиент. В AMOLED — без ambient (или ≤ 3%).
- **Активная вкладка:** верхняя кромка `linear-gradient(90deg, transparent, color-mix(in srgb, var(--accent) 55%, transparent), transparent)` 1px + стеклянная капсула; иконка активной вкладки — accent.
- **Primary-кнопка:** `box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 8px 28px color-mix(in srgb, var(--accent) 28%, transparent)`; hover — ярче на 6%, без «дыхания».
- **Активный пункт сайдбара:** левая полоса 2px accent + `background: color-mix(accent 12%)` + мягкий внутренний свет.
- **Card sheen:** только hero/KPI-карточки; радиальный блик 320px под курсором (CSS-переменные `--mx/--my`, rAF, opacity 4–6%, `--g-sheen`); отключается на touch/reduced-motion.
- **Фокус:** двойное кольцо `0 0 0 2px var(--d-bg), 0 0 0 4px var(--accent)` — читается на стекле и карточках.
- **Data-viz:** спарклайны/бары — градиент accent→прозрачный, без glow; кольца — stroke 2px, track 12%.
- Запрещено: > 2 акцентных glow на экран, пульсирующие элементы, анимированные градиенты, тени-неон на тексте.

#### 11.3.4. Токены v2 (дополнение к §3.2)

| Токен | Dark | Light | AMOLED |
|---|---|---|---|
| `--g-blur-chrome` / `--g-blur-overlay` / `--g-blur-floating` | `28px` / `40px` / `24px` | те же | те же |
| `--g-chrome-bg` | `color-mix(in srgb, var(--d-chrome) 72%, transparent)` | `color-mix(in srgb, #ffffff 78%, transparent)` | `color-mix(in srgb, #07070a 82%, transparent)` |
| `--g-overlay-bg` | `color-mix(in srgb, var(--d-surface) 78%, transparent)` | `color-mix(in srgb, #ffffff 86%, transparent)` | `color-mix(in srgb, #0b0b10 88%, transparent)` |
| `--g-floating-bg` | `color-mix(in srgb, var(--d-surface) 84%, transparent)` | `color-mix(in srgb, #ffffff 90%, transparent)` | `color-mix(in srgb, #0b0b10 92%, transparent)` |
| `--g-border` / `--g-border-strong` | `rgba(255,255,255,.08)` / `.14` | `rgba(15,23,42,.10)` / `.18` | `rgba(255,255,255,.08)` / `.16` |
| `--g-highlight` | `inset 0 1px 0 rgba(255,255,255,.07)` | `inset 0 1px 0 rgba(255,255,255,.85)` | `inset 0 1px 0 rgba(255,255,255,.05)` |
| `--g-ambient-1` / `--g-ambient-2` | lime `color-mix(accent 8%, transparent)` / cyan `rgba(108,182,255,.06)` | lime 5% / blue 4% | none / none |
| `--g-sheen` | `color-mix(in srgb, var(--accent) 6%, transparent)` | 4% | 5% |
| `--elev-1…5` | `0 1px 2px rgba(0,0,0,.25)` → `0 32px 96px rgba(0,0,0,.55)` (по уровням) | мягкие тени 4–20% | как dark, глубже |
| `--glow-accent` | `0 0 0 1px color-mix(accent 40%), 0 10px 32px color-mix(accent 22%)` | `0 0 0 1px color-mix(accent 35%), 0 8px 24px color-mix(accent 14%)` | как dark |
| `--dur-1…5` | `90 / 140 / 200 / 280 / 360ms` | те же | те же |
| `--ease-out` / `--ease-in-out` / `--ease-spring` | `cubic-bezier(.2,.8,.2,1)` / `cubic-bezier(.4,0,.2,1)` / `cubic-bezier(.34,1.3,.64,1)` (только индикатор вкладки/тултип) | те же | те же |
| Радиусы | `6 / 10 / 14 / 18 / 24 / 999` (`xs/sm/md/lg/xl/full`) | те же | те же |
| Плотность | `data-density="comfortable"` (по умолчанию) / `"compact"`: высоты строк 40→32, padding карточек 20→14, шрифт без изменений | те же | те же |
| z-index | content `1`, sidebar `410`, chrome `500`, split divider `520`, switcher `3500`, overlay `4000`, dialog `4100`, tooltip `4200`, toast `4300`, lock `2147483000` | те же | те же |

Контраст: текст на `solid`-поверхностях — по §3.2 (≥ 4.5:1); на стекле проверяется по худшему случаю (хром всегда над canvas, не над контентом; drawer/палитра — плотность ≥ 78% + затемнение фона 20% → текст ≥ 4.5:1). Светлая тема: `--g-*` светлые, `--d-*` из §3.2. AMOLED: canvas `#000`, без ambient. Тест контраста пар — обязательный unit-тест (токены парсятся из CSS).

#### 11.3.5. Типографика

- `'Segoe UI Variable Display' / 'Segoe UI Variable Text', 'Segoe UI', Inter, system-ui` — Windows-native, без web-шрифтов.
- Шкала: display `32–38/1.05/800` (только «Пульт»/крупные пустые состояния), h1 `26–30/1.15/800/-0.02em`, h2 `18/1.3/700`, h3 `14/1.4/700`, body `13.5–14/1.55/400`, caption `12/1.45/500`, micro `10.5/1.3/800 uppercase tracking .14em`.
- Числа/KPI/таблицы — `font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1`.
- Длина строки: чтение 66–74ch; заголовки — `max-width: 30–36ch`, без переноса в одно слово; `text-wrap: balance` для h1/h2 (Chromium поддерживает).

#### 11.3.6. Сетка, ширины, отступы

- 12 колонок, gutter 16px (compact 12), page padding: ≥1280 — 32px, 900–1279 — 24px, ≤899 — 16px.
- Ширины контента: `--w-reading: 760px`, `--w-standard: 1120px`, `--w-wide: 1360px`, `--w-fluid: 100%`; для 1440 окна контент не шире 1360 (с сайдбаром 256: 1440−256−64=1120 — standard; wide только в сплите/фокусе).
- Вертикальный ритм: секции 24px, карточки 12–16px, заголовок→контент 16–24px, page header 64–84px.
- Карточка: radius 16, padding 20 (compact 14), gap 12; hover-подъём 1–2px; максимум 2 уровня вложенности карточек.

### 11.4. Workspace: система вкладок и новая навигация

#### 11.4.1. Модель навигации: три слоя без дублирования

| Слой | Роль | Где | Поведение |
|---|---|---|---|
| **Рабочие вкладки** | «Что открыто сейчас» | Горизонтальная лента 40px под title bar | Открытые экраны; у каждой вкладки свой маршрут `(tab, subTab)`, своя история, свой скролл; закрытие/закрепление/перестановка/сплит |
| **Сайдбар** | «Куда пойти + избранное/недавнее» | Слева: 256px (рельс 56px) | Каталог разделов (4 группы), «Избранное», «Недавние», футер (AI-коуч, синк, версия); клик открывает или фокусирует вкладку |
| **Палитра Ctrl+K** | «Всё, что можно сделать» | Оверлей по центру | Разделы, быстрые действия, поиск по данным (W4-14), недавние, системные команды |

Правила:

- Клик по разделу в сайдбаре: если singleton-вкладка раздела уже открыта — фокус на неё (повторный клик по активной — возврат на корень раздела); иначе открывается новая вкладка. Singleton-разделы: Главная, Тренинг, Питание, Анализы, Риски, Фарма, БАДы, Профиль, Заметки, Календарь, Журнал, Коуч, Статьи, Магазин.
- Внутренние переходы (карточка хаба, подраздел, отчёт) происходят **внутри текущей вкладки** и пишутся в её историю. `Ctrl+клик`, средняя кнопка мыши, «Открыть в новой вкладке» (контекстное меню) — новая transient-вкладка.
- `Ctrl+T` — новая вкладка «Старт»: приветствие, недавние вкладки/документы, быстрые действия, подсказка `Ctrl+K`.
- Deep links (`healthengine://…`) открывают/фокусируют нужную вкладку и выставляют subTab; дубли не создаются; `settings` открывает «Настройки» (лист) поверх текущей вкладки или отдельную вкладку «Настройки» (решение: отдельная вкладка, чтобы можно было сравнить с экраном); `reminder` — вкладка «Заметки» + фокус напоминания.
- Кнопки «назад/вперёд» в title bar работают с историей **активной вкладки** (не глобальной). У каждой вкладки — свой `NavHistory` (переиспользуем `src/core/desktop-nav-history.ts`).
- Закрытие: возврат к соседней левой вкладке, иначе правой, иначе «Главная» (она pinned и не закрывается). `Ctrl+Shift+T` возвращает закрытые (стек до 20) с `(section, subTab, scroll)`.
- Максимум 20 вкладок (10 pinned + 10 transient); при переполнении transient — предупреждение и закрытие самой старой неактивной (или диалог).

#### 11.4.2. Геометрия окна (1440×900 → 420×720)

```
┌───────────────────────────────────────────────────────────────────────────────────────┐
│ ◈ Health Engine  ← →  Раздел › Подраздел      [⌕ Поиск и команды · Ctrl K]  [sync][EN][+] │ 48px title bar (drag) + Window Controls Overlay (~138px справа)
├───────────────────────────────────────────────────────────────────────────────────────┤
│ [● Главная] [Тренинг ×] [Дневник тренировок ×] [Заметки ×] … [+]        [⤢ split] [⋯] │ 40px glass tab rail (единый blur с title bar)
├──────────────────┬────────────────────────────────────────────────────────────────────┤
│  SIDEBAR 256px   │  CONTENT (свой scroll у панели; padding 32; max-width по шаблону)  │
│  glass           │  PageHeader: eyebrow · h1 · sub · actions                          │
│  ▸ Обзор         │  …                                                 (drawer 420px) │
│  ▸ Тренировки    │                                                                    │
│  ▸ Здоровье      │                                                                    │
│  ▸ Личное        │                                                                    │
│  ★ Избранное     │                                                                    │
│  ◷ Недавние      │                                                                    │
│  [AI-коуч]       │                                                                    │
│  v3.0.58 · ●     │                                                                    │
└──────────────────┴────────────────────────────────────────────────────────────────────┘
```

- **Верхний ряд 48px:** бренд (знак 28px + wordmark; wordmark скрывается ≤1100px), история ← →, контекст «Раздел › Подраздел» (скрывается ≤1100px), командный триггер по центру (≥1200px — полный с `Ctrl K`; 900–1199 — иконка + «Поиск»; <900 — только иконка), статус-кластер (sync, язык, «+»), нативный Window Controls Overlay справа (высота 48, `env(titlebar-area-width)`).
- **Лента вкладок 40px:** `glass/chrome`, единый blur-слой с title bar; высота вкладки 32px, радиус 10px, gap 4px, padding ленты 12px; pinned — иконка (при ≥1400px — иконка + короткий лейбл ≤ 110px), transient — иконка + лейбл ≤ 200px + крестик 18px; активная — капсула `color-mix(surface 85%)` + верхняя световая кромка 1px + тень; hover — `var(--d-hover)`; focus — кольцо; скролл колесом по горизонтали, у краёв fade-маски 24px; активная всегда в зоне видимости (`scrollIntoView({inline:'nearest'})`); справа — кнопка split, меню «⋯» (все вкладки, закрытые, «Закрыть другие/справа»).
- **Сайдбар:** top 88px, ширина 256px → рельс 56px (кнопка/`Ctrl+B`), авто-рельс 721–1007px (Fluent LeftCompact), ≤720px — горизонтальный нижний док 62px (как сейчас) + вкладки в одну строку с кнопкой «вкладки». Сайдбар: поиск/подсказка палитры (строка 34px, открывает Ctrl+K), группы, «Избранное» (★, drag из разделов/заметок), «Недавние» (5–7 последних вкладок/документов), футер: AI-коуч (compact-кнопка), статус синка, мини-профиль (аватар+имя) → Профиль/Настройки, версия. В рельсе: иконки 20px, тултип с названием и шорткатом, активная — accent-полоса.
- **Контент:** top 88px, left = ширина сайдбара; скролл — у панели контента (не у body); sticky-шапка/подвкладки при скролле получают `glass/floating` + тень; drawer открывается справа поверх контента (420px, glass/floating), не сдвигая layout; модальные подтверждения — по центру.
- **Окно < 1000px:** авто-рельс; сетки 2 колонки → 1; таблицы — горизонтальный скролл внутри контейнера; page padding 24/16; командный триггер — иконка; лента вкладок: активная + overflow.
- **Окно 420–640px:** нижний док; контент 16px; drawer становится full-screen sheet; сплит недоступен (кнопка скрыта); палитра — на весь экран с отступом 12px.

#### 11.4.3. Вкладки: типы, состояния, действия

| Тип | Вид | Закрытие | Пример |
|---|---|---|---|
| Pinned (закреплённая) | Иконка (+лейбл при ≥1400), без крестика | Только «Открепить»/контекст | Главная (по умолчанию), любой раздел по ★ |
| Singleton (раздел) | Иконка + название, крестик при hover | `Ctrl+W`/крестик | Тренинг, Питание, Анализы… |
| Transient (страница/документ) | Иконка + заголовок + крестик | `Ctrl+W`/крестик/средняя кнопка | Дневник тренировок, Статья, Заметка, Отчёт |
| Preview | Как transient, заголовок курсивом | Заменяется следующей preview | Одиночный клик по элементу списка (Статьи/Заметки/Библиотека) |
| Dirty | Точка • вместо крестика (hover → крестик) | Диалог «Сохранить/Не сохранять/Отмена» | Редактор заметки с несохранёнными правками |

- Контекстное меню вкладки: Закрепить/Открепить, Открыть в новой панели (split), Дублировать, Закрыть, Закрыть другие, Закрыть справа, Вернуть закрытую, Копировать ссылку/заголовок (позже).
- Drag-and-drop: перестановка (FLIP 200ms), перенос во вторую панель (подсветка зоны «Разделить вправо/влево»), вынос за пределы окна — в Phase 5 (мультиокно W3-04, пометить «позже»).
- Двойной клик по пустому месту ленты — новая вкладка «Старт»; средняя кнопка — закрыть.
- Заголовок вкладки обновляется экраном через `setActiveTabTitle` (например, «Дневник тренировок», «Анализы · Дневник»); при отсутствии — берётся название раздела.
- Индикатор активности: верхняя световая кромка, accent-иконка, капсула; в split — активная панель получает тонкую accent-кромку по контуру панели.

#### 11.4.4. Сплит (2 панели)

- Включение: кнопка split в ленте (разделяет вправо), `Ctrl+\\`, drag вкладки к правому/левому краю контента, контекстное меню «Открыть в новой панели».
- Максимум 2 панели; divider 1px `--g-border` с зоной захвата 8px (hover — accent 2px, курсор `col-resize`), двойной клик — 50/50; min ширина панели 360px (при меньшем окне сплит закрывается автоматически).
- У каждой панели — своя активная вкладка из общего пула; лента показывает все вкладки, активная относится к активной панели; клик по панели делает её активной.
- Закрытие второй панели (`Ctrl+Shift+W`, крестик на панели) возвращает её вкладку в ленту; состояние сплита сохраняется в workspace.
- Клавиатура: `Ctrl+\\` — toggle; `Ctrl+Shift+W` — закрыть вторую панель; `F6` — переключение фокуса между панелями (план).
- В split-режиме тяжёлые экраны (3D/видео/камера) — только в одной панели; вторая при необходимости показывает лёгкий экран (предупреждение при попытке открыть два тяжёлых).

#### 11.4.5. Клавиатурная карта (полная)

| Комбинация | Действие |
|---|---|
| `Ctrl+K` / `Ctrl+P` / `Ctrl+L` | Палитра команд / поиск по данным |
| `Ctrl+T` | Новая вкладка «Старт» |
| `Ctrl+W` | Закрыть активную вкладку (pinned — нельзя; dirty — с подтверждением) |
| `Ctrl+Shift+T` | Вернуть последнюю закрытую вкладку |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Следующая/предыдущая вкладка; удержание `Ctrl` — визуальный switcher с карточками |
| `Ctrl+1…8` / `Ctrl+9` | Вкладка N / последняя вкладка |
| `Alt+←` / `Alt+→` | Назад/вперёд в истории активной вкладки |
| `Ctrl+\\` | Разделить / объединить панели |
| `Ctrl+Shift+W` | Закрыть вторую панель |
| `F6` | Переключить фокус между панелями (в split) |
| `Ctrl+B` | Сайдбар: развернуть/рельс (нативное меню, как сейчас) |
| `Ctrl+,` | Открыть вкладку «Настройки» |
| `Ctrl+Shift+N` | Быстрый ввод (палитра действий: еда, вода, вес, давление, тренировка, заметка) |
| `Ctrl+Shift+F` | Режим фокуса (скрыть chrome, контент по центру; `Esc` — выйти) |
| `F1` / `Ctrl+/` | Диалог горячих клавиш |
| `Esc` | Закрыть оверлей/палитру/switcher/выйти из фокуса |
| `Ctrl+F` | Поиск по странице (Electron `findInPage` через IPC — план W4-14) |
| `F11` | Полный экран (нативное меню) |
| `↑↓` / `Home` `End` / `←→` | Навигация в списках, ленте вкладок, таб-барах (roving tabindex) |
| `Enter` / `Space` | Активация карточки/строки/кнопки |
| `Delete` | Удалить выбранный элемент списка (где разрешено) |

- `desktop-shortcuts.ts` расширяется; существующие id сохраняются; конфликт `Ctrl+B` — по-прежнему только нативное меню; новые комбинации в e2e и unit-тестах.
- Все новые команды дублируются в палитре (`Ctrl+Shift+T`, «Разделить», «Закрыть другие», «Режим фокуса», «Плотность», «Стекло вкл/выкл», «Тема»).

#### 11.4.6. Tab switcher, контекстные меню, оверлеи

- **Tab switcher (удержание `Ctrl+Tab`):** `glass/overlay` по центру (560–640px), заголовок «Вкладки», сетка/стек карточек (иконка 20, заголовок 14/700, подпись «Раздел · подраздел», бейдж pinned/dirty); выбор стрелками/мышью; отпускание `Ctrl` активирует; `Esc` отменяет. Без мини-превью (дорого) — только структура.
- **Палитра (v2):** прежняя + секция «Вкладки» (открытые), «Недавние», поиск по данным с бейджами типа (Упражнение/Продукт/Анализ/Заметка/Задача), справа у элемента — «Открыть в новой вкладке» (Ctrl+Enter), в футере — подсказки клавиш и переключатель «только действия».
- **Контекстные меню:** `glass/overlay`, radius 12, padding 6, item 32px, иконка 16, разделители 1px; открытие у курсора с `transform-origin`; клавиатура: ↑↓, Enter, Esc, → для подменю (если появятся).
- **Drawer (детали):** справа 420px (min 360 / max 520), `glass/floating`, заголовок 16/700 + крестик, sticky footer действий; закрывается `Esc`/кликом по backdrop/крестиком; фокус возвращается на элемент-источник.
- **Sheet/Dialog:** формы — по центру (480–560px), подтверждения — 400px; фокус-трап, `aria-modal`, возврат фокуса.
- **Toast:** снизу-справа, стек 3, `glass/overlay`, иконка статуса + текст + действие, авто-скрытие 4с (hover — пауза), `aria-live="polite"`.

#### 11.4.7. Персистентность, память, видимость

- Ключ `he_desktop_workspace_v1` (versioned JSON): `{ version: 1, tabs: [{ id, section, subTab, title?, pinned, preview?, history: [{tab,subTab}], historyIndex, scroll }], activeTabId, split: { tabId|null, ratio }, sidebarCollapsed, recentTabs[], closedStack[] (≤20), updatedAt }`.
- Восстановление при старте: валидация схемы; битые/неизвестные секции отбрасываются; если пусто — `[Главная]`; позиция скролла — после монтирования; `history` — через `createNavHistory`.
- **Single active mount:** одновременно смонтированы активная вкладка (и вторая панель сплита); неактивные размонтируются, их состояние восстанавливается из существующих сторов/`sessionStorage` (заметки, черновики, выбранные фильтры — где уже есть персист). Для тяжёлых экранов (3D-анатомия, CV-видео, камера, длинные списки) при скрытии вкладки: остановка rAF/таймеров/`MediaRecorder` (hook `useDesktopPaneActive`), освобождение WebGL-контекста при размонтировании.
- Лимит размера: workspace ≤ 32 КБ JSON (истории обрезаются до 30 записей); при QuotaExceeded — сохраняем только активную вкладку и логируем в диагностику.
- `rememberScreen`/`space-return`: при смене пространства сохраняется активная вкладка, после возврата — она же.
- Совместимость с deep links/уведомлениями: обработчики `applyDesktopLaunch` вызывают `workspace.openOrFocus(section, subTab)`; `he:reminder-focus` остаётся.

### 11.5. Раскладка контента и экраны

#### 11.5.1. Шаблоны раскладки (7)

| Шаблон | Анатомия | Ширина | Где применяется |
|---|---|---|---|
| `overview` | PageHeader (greeting/дата + primary) → KPI-дека → 12-колоночная bento-сетка (2–3 ряда) | wide 1360 | Главная «Пульт», «Старт» новой вкладки |
| `hub` | PageHeader (иконка/eyebrow, h1, sub, stat-чипы, действия) → сетка карточек `auto-fit minmax(300px,1fr)`; опционально «продолжить» и «последнее» | wide 1360 | Все 6 хабов, Профиль |
| `list-detail` | Левая панель списка 320–360px (поиск, фильтры, virtual-список) + правая область детали (reading 720–760) + resizable divider; empty detail — подсказка «Выберите элемент» | fluid | Заметки (3-pane), Статьи, Библиотека упражнений, Рецепты, Каталог фармы/БАДов, Магазин, Дневник тренировок |
| `editor` | Заголовок + sticky-тулбар (glass) + контент 760 по центру; режим фокуса; панель метаданных справа (опционально 280) | reading 760 | Заметки, Рецепты (просмотр), Статьи (reader) |
| `analytics` | Панель фильтров (SegmentedControl периода, чипы, поиск) → KPI-ряд (3–5) → графики в карточках (2 кол. → 1) → таблица с sticky header; деталь — drawer 420 | wide 1360 | Анализы, Риски, Аналитика тренировок/питания, Фарма-отчёт, Отчёты |
| `settings` | Левая категория-навигация 220px (sticky) + правая колонка секций 760–960 + поиск по настройкам; заголовок категории | standard 1120 | Настройки (лист/вкладка), Профиль-настройки |
| `split` | Две панели (каждая — любой другой шаблон), divider 8px | fluid | Заметки+Календарь, Тренинг+Аналитика, два отчёта, статья+заметка |

#### 11.5.2. Карта экранов (Windows-раскладка)

| Экран | Шаблон | Header и главные действия | Содержимое и раскладка | Детали |
|---|---|---|---|---|
| **Главная «Пульт»** | overview | Приветствие + дата; primary «Записать приём пищи»; secondary «Тренировка», «Анализы» | KPI-дека: 6 карточек (кольцо ккал + макросы, белок, вода, тренировки за 7 дней, приверженность, симптомы) с sparkline/кольцом; «Сегодня» (timeline напоминаний + расписание) 7 колонок + «Быстрые действия» 5; «Питание 7 дней» (bars + белок) 7 + «Последняя тренировка» 5; «Контроль» (симптомы/взаимодействия/серия) 4 + «Продолжить» (недавние вкладки) 8 | Пустой профиль — 3 онбординг-карточки (профиль, первый приём пищи, первый замер); sheen на KPI; числа tabular |
| **Тренинг** | hub → подстраницы | «Тренировки»; stat-чипы (неделя, объём, стрик); «Начать тренировку» | Hub bento: «Следующая тренировка» (2 кол., дата/фокус/упражнения, кнопка «Начать»), «Объём недели» (sparkline), «Последние сессии» (3 строки), «Карта нагрузки» (группы мышц, полосы), «Библиотека» (поиск); карточки-разделы: Планировщик, Дневник, Аналитика, Интеллект, Библиотека | Планировщик — list-detail/календарь; Проведение — фокус-режим (chrome скрыт, таймер крупно); Дневник — list-detail с drawer; Аналитика — analytics; Интеллект — hub→студии как сейчас |
| **Питание** | hub → diary | «Питание»; стат «сегодня kcal/БЖУ»; primary «+ Записать приём» | Hub: кольцо ккал + макросы (слева 360) + 4 карточки-раздела; Дневник: 2 колонки — сводка/кольцо (360, sticky) + timeline приёмов пищи (карточки с фото/КБЖУ, меню) + Add Food drawer 420 (поиск/скан/фото/шаблоны); Кухня/Рецепты — list-detail; Аналитика — analytics; Знания — reading | В drawer — текущие компоненты AddFood (без переписывания логики); предупреждения и пустые состояния — честные |
| **Анализы** | hub → analytics | «Лаборатория»; последний забор (дата, маркеры); «Добавить анализы» | Hub: 2 большие карточки (Анализы, Риски/индексы) + «Последние отклонения» (список) + «Динамика» (мини-график); Дневник: фильтры (период, группа, поиск) + таблица маркеров (значение, референс, статус-чип) + detail drawer (тренд, источники); Отчёты | Таблица с sticky header и сортировкой; статус — цвет + текст/иконка (не только цвет); графики — area/line с tooltip |
| **Риски** | hub → analytics | «Оценка рисков»; чипы систем/механизмов; «Пересчитать» | Сводка (общий индикатор + 6 систем сеткой 3×2 с counts); карточка «Механизм-ориентированная» → рабочая область 2 колонки (вводы/результат); «Другие методы» и «Справочник» — list-detail; Отчёты | Калькуляторы — в `analytics` 2-колоночном виде; предупреждения — inline-баннеры |
| **Фарма** | hub → list-detail | «Фармакология»; чипы (в курсе, риск, каталог); «Открыть курс» | Hub: «Активный курс» (фаза, неделя, следующая доза, прогресс-бар) широкая, «Риск-индикатор», «Калькуляторы», «Каталог»; Каталог — list-detail (поиск/фильтры слева, карточка вещества справа); Отчёт — analytics | Таблетки/дозировки — только из существующих данных; никаких новых медицинских чисел |
| **БАДы** | hub → list-detail | «Поддержка»; чипы (приём сегодня, взаимодействия); «Дневник» | Hub: «Стек на сегодня» (timeline с временем), «Взаимодействия» (число конфликтов, список), «Каталог», «Знания»; Каталог — list-detail; Дневник — table; Отчёты | Взаимодействия — с текущими движками; пустые состояния честные |
| **Профиль** | hub/settings | Имя, роль, пространство; кнопка «Настройки» | Header-карточка (аватар/имя/цели) + быстрые плитки (Профиль, Дневники, Отчёты, Настройки…) + «Последние изменения» | Вкладки профиля получают SegmentedTabs; настройки — settings-шаблон |
| **Заметки** | 3-pane list-detail + editor | «Заметки»; «+ Новая»; поиск; фильтры | Папки 200px (glass-rail) + список 320px (поиск/фильтры/сортировка, virtual) + редактор (reading 760, toolbar glass: формат/напоминание/папка/экспорт) + метаданные/напоминания в drawer 360; режим фокуса | Черновик/dirty-точка вкладки; drag&drop в папки (W2-11), блокировка/шеринг — как есть |
| **Календарь** | month/week grid + agenda | «Календарь»; переключатель Month/Week/Agenda; «+ Задача» | Слева календарь-сетка (7 колонок, ячейки 100–120px, события чипами), справа agenda 360 (сегодня/неделя, задачи с чекбоксами); quick-add popover | Выходные/сегодня — мягкая подсветка; клик по дню фильтрует agenda |
| **Журнал** | timeline + detail | «Журнал»; фильтр по типу/периоду | Лента записей (дата/тип/сводка) 420 + детальная запись справа; пустое состояние — «Добавить запись» | Чат-коуч-заметки — как есть |
| **AI-коуч** | split | «AI-коуч»; новый чат; история | Слева чат (720, сообщения, composer glass sticky), справа контекст-панель 360 (данные атлета, быстрые промпты, источники) | Источники ответов — ссылками (как сейчас) |
| **Статьи** | list-detail/editor | «Статьи»; категории-чипы; поиск | Список 360 (категория, время чтения, прогресс) + reader 720–760 (типографика чтения, прогресс-бар, закладки); на ≥1440 — 2 колонки списка? нет — reader остаётся 760 | PDF/видео — как сейчас в системном/встроенном просмотрщике |
| **Магазин** | grid + filters | «Магазин»; поиск; категории | Фильтр-рейл 240 слева + сетка карточек товаров 3–4 колонки; карточка → detail drawer/страница | Существующая логика корзины без изменений |
| **Настройки** | settings | «Настройки»; поиск по настройкам | Категории слева 220 (Профиль, Внешний вид, Уведомления, Windows, Обновления, Данные, Приватность); справа секции 760–960; каждая секция — карточки с контролами | Сюда переезжают «Windows-версия», «Обновления», «Безопасность входа»; «Внешний вид»: тема, плотность, стекло, анимации |
| **Старт (Ctrl+T)** | overview | Приветствие; командный триггер; недавние | Недавние вкладки/документы (карточки), быстрые действия (сетка 8), подсказки клавиш | Лёгкий экран без тяжёлых данных |

#### 11.5.3. Подвкладки (`SegmentedTabs` / `UnderlineTabs`)

- `SegmentedTabs` — pill-сегменты в glass-контейнере (2–5 коротких разделов: «Сегодня / Неделя / Месяц», «Дневник / Аналитика / Рецепты»): контейнер 36px, активный сегмент — `surface` + светлая кромка + мягкая тень, анимация индикатора FLIP 180ms; `role="tablist"`, стрелки ←→, `aria-selected`.
- `UnderlineTabs` — текст 13/600 + скользящая линия 2px accent (6+ разделов или вложенные: Лаборатория — Анализы / Риски / Отчёты; Профиль — разделы).
- Заменяют легаси-разнобой (`.tp-head`, `.labs-topnav`, `.pharma-subtabs`, `.risk-topnav`, `.nutrition-tabs-head`, `.support-topbar`) постепенно в W4-07…09; на мобильных ветках остаются прежние классы (desktop-only обёртка/стили).

#### 11.5.4. Состояния

- **Empty:** контурная иконка 40px в glass-круге 56px, заголовок 15/700, 1–2 строки объяснения, одно действие; без стоковых иллюстраций.
- **Loading:** skeleton-карточки с shimmer (1.4s, 6%→10% opacity) по форме будущего контента; локальные спиннеры только для кнопок (12px).
- **Error:** inline-баннер (danger tint, glass) с «Повторить» и «Диагностика» (открыть папку/лог); экран не падает — ErrorBoundary сохраняется.
- **Offline/локально:** статус-пилюля в сайдбаре/футере (точка + «локально»/«синк»), не плавает поверх контента.
- **Обновления:** floating glass-баннер под tab rail (не закрывает заголовок), прогресс-бар в панели задач остаётся.

### 11.6. Компоненты и состояния (desktop design system)

| Компонент | Варианты / анатомия | Состояния | A11y / клавиатура |
|---|---|---|---|
| `TabRail` / `TabItem` | pinned / singleton / transient / preview / dirty / overflow / dragging | rest, hover, active (капсула + световая кромка), focus-visible, dragging (ghost), disabled (n/a) | `role=tablist/tab`, `aria-selected`, `aria-controls`, `←→`, `Home/End`, `Delete`=`Ctrl+W`, `Ctrl+Shift+Tab` |
| `TitleBar` | brand, history ←→, context crumb, command trigger, status cluster, quick add, WCO spacer | rest/hover/disabled (history) | `aria-label`, `aria-keyshortcuts`, drag/no-drag |
| `Sidebar` | группы, item (иконка/лейбл/badge/kbd), избранное, недавние, футер, рельс | rest/hover/active (полоса+свет), focus, collapsed (тултип) | `nav`, `aria-current=page`, `title`+kbd, roving tabindex |
| `CommandTrigger` | полный (иконка+текст+kbd), компакт (иконка+текст), иконочный | rest/hover/focus | `aria-label`, `aria-keyshortcuts=Control+K` |
| `SegmentedTabs` / `UnderlineTabs` | 2–5 сегментов / 6+ с индикатором | rest/hover/active/focus | `tablist/tab/tabpanel`, стрелки |
| `PageHeader` | eyebrow, h1, sub, meta-чипы, actions (primary/secondary/ghost/icon) | — | один `h1` на экран |
| `GlassPanel` | chrome/overlay/floating; border+highlight+blur | — | fallback solid |
| `Card` | solid, interactive, hero/KPI (sheen), inset | rest/hover (lift 1–2px, border accent), active, focus, disabled, selected | если кликабельна — button/link с `aria-label` |
| `KpiCard` | label, value+unit, delta, sparkline/ring, sub | rest/hover (sheen), updating (count-up) | `aria-label` с полным значением; `aria-live=polite` при смене |
| `DataTable` | sticky header, sort, row actions, density (40/32), zebra off | hover row, selected, sorted, empty, loading skeleton | `table` семантика, `aria-sort`, сортировка с клавиатуры |
| `Drawer` / `Sheet` / `Dialog` | right 420 / center 480–560 / confirm 400 | opening (translate+fade), open, closing | focus-trap, `aria-modal`, Esc, возврат фокуса, inert фон |
| `ContextMenu` / `Popover` / `Tooltip` | items 32px, divider, icon+kbd; tooltip 500ms | open (scale+fade, origin), hover, disabled | `role=menu/menuitem`, стрелки, Enter, Esc; tooltip `aria-describedby` |
| `CommandPalette` v2 | секции: Вкладки, Недавние, Разделы, Действия, Данные; footer-хинты | open/close, active item, empty, loading | combobox/listbox, `aria-activedescendant` |
| `TabSwitcher` | карточки вкладок в стекле | open/active | `role=dialog`, стрелки, Ctrl-release, Esc |
| `SplitPane` | divider 1px + hit 8px, active-pane rim | hover/drag/reset (double-click) | `role=separator`, `aria-valuenow`, стрелки ←→ (шаг 2%), F6 |
| `Button` / `IconButton` | primary, secondary(glass), ghost, danger, icon 32/36/40 | rest/hover/active(scale .985)/focus/disabled/loading | `aria-label` для icon; loading=`aria-busy` |
| `Input` / `SearchField` / `Select` / `Textarea` | 36–40px, glass-подложка на хроме, solid в формах; поиск с иконкой и `Esc` | rest/hover/focus (accent ring)/error/disabled | label, `aria-invalid`, `aria-describedby` |
| `Switch` / `Checkbox` / `Radio` / `Slider` | 36×20 switch, кастомные контролы (desktop) | rest/hover/focus/checked/disabled | `role=switch/checkbox/slider`, Space/стрелки |
| `Badge` / `Pill` / `Kbd` / `Avatar` / `ProgressRing` / `Sparkline` / `BarChart` | статусные, счётчики, клавиши, аватары, кольца, графики | — | цвет + текст/иконка; графики — `aria-label` со сводкой |
| `Skeleton` / `EmptyState` / `Toast` / `UpdateBanner` | см. 11.5.4 | — | `aria-busy`, `role=status`, `aria-live` |

- Размеры: базовые контролы 36px, primary 40px, иконочные кнопки 32–36px; touch-док на ≤720px — 44px+.
- Все компоненты — в `src/ui/desktop/`, классы `d-*`/`g-*`, стили — в `styles-desktop.css` и `styles-desktop-workspace.css` (workspace-часть уже выделена; бюджеты — §11.9 и план 3.0 §12.4; guard проверяет оба файла).
- Каждый компонент покрыт Vitest (jsdom): рендер, состояния, клавиатура, ARIA (как уже сделано для `Desktop*`).

### 11.7. Анимация и движение

**Токены:** `--dur-1 90ms`, `--dur-2 140ms`, `--dur-3 200ms`, `--dur-4 280ms`, `--dur-5 360ms`; `--ease-out cubic-bezier(.2,.8,.2,1)`, `--ease-in-out cubic-bezier(.4,0,.2,1)`, `--ease-spring cubic-bezier(.34,1.3,.64,1)` (только индикатор вкладки/тултип/переключатель).

| Объект / триггер | Свойства | Параметры | Reduced-motion |
|---|---|---|---|
| Активация вкладки (индикатор/капсула) | transform/opacity (FLIP), box-shadow | 200ms ease-out | мгновенно |
| Открытие вкладки | opacity + translateY(4px) | 180ms ease-out; контент — fade 160ms | fade off |
| Закрытие вкладки | width/opacity (короткая коллапсация) | 140ms ease-in | мгновенно |
| Перестановка вкладок (drag) | FLIP transform | 200ms ease-out; ghost — scale 1.02, shadow | без FLIP |
| Переключение вкладки | crossfade контента + translateY(6px) | 180ms ease-out; старый out 90ms | fade 0ms |
| Сворачивание сайдбара | width/grid-track + labels opacity | 200ms ease-out; подписи 100ms | мгновенно |
| Hover пунктов/карточек | background, border-color; lift translateY(-2px)+shadow | 140–160ms ease-out | только цвет |
| Sheen (hero/KPI) | radial-gradient opacity по указателю | 160ms ease-out; rAF | off |
| Палитра: открытие/закрытие | overlay fade 140ms; панель opacity + scale(.985→1) | 180ms ease-out (open), 110ms (close) | fade 0ms |
| Результаты палитры при вводе | opacity 90ms | без layout-анимаций | off |
| Tab switcher | overlay fade 150ms + карточки opacity + translateY(6px), stagger 16ms (≤6) | 180ms | fade 0ms |
| Drawer | backdrop fade 160ms; панель translateX(24px→0)+opacity | 220ms ease-out | мгновенно |
| Dialog | opacity + scale(.97→1) | 160ms ease-out | мгновенно |
| Context menu / popover | opacity + scale(.96→1), origin у курсора | 120ms ease-out | мгновенно |
| Tooltip | opacity + translateY(2px) | 120ms, задержка 450ms | мгновенно |
| Toast | translateX(12px→0)+opacity; hover пауза авто-скрытия | 200ms ease-out | fade 0ms |
| Skeleton shimmer | background-position/opacity | 1.4s linear infinite | off (статичный скелетон) |
| KPI при изменении значения | count-up чисел (tabular) | 350ms ease-out, только изменившиеся | мгновенно |
| Графики (bars/line) | height/scaleY или stroke-dashoffset | 450–500ms ease-out, stagger 20ms | мгновенно |
| Stagger списков/карточек | opacity + translateY(6px), первые 6 элементов, шаг 24ms | 200ms | off |
| Кнопки (press) | scale(.985) | 90ms | off |
| Drag-разделитель split | без анимации (1:1) | — | — |
| Восстановление сессии | без анимации контента (только chrome fade 200ms) | — | off |
| Хрома при ресайзе окна | `is-resizing` — снять transitions/blur (если нужно по профилю) | — | — |

**Правила:** анимируем только `transform`, `opacity`, `filter`, цвет/тень; не `width/height/top/left` (исключение — коллапсация вкладки/сайдбара, проверяется профилем; при просадке — замена на transform-обёртку); `will-change` только на время анимации; список stagger только для новых данных (не на каждый рендер); при `prefers-reduced-motion: reduce` и выключенных анимациях Windows — все переходы 0ms, count-up и shimmer off; нет бесконечных пульсаций/параллакса; 60 FPS на 1440×900 (e2e measure + профилировщик).

### 11.8. Доступность

- **Контраст:** все текстовые пары ≥ 4.5:1, крупные/UI ≥ 3:1 в dark/light/amoled; стекло проверяется по худшему случаю; тест токенов парсит CSS и считает по sRGB (как в §3.2).
- **Клавиатура:** все функции (вкладки, сплит, switcher, палитра, drawer, меню, таблицы) доступны без мыши; видимый фокус (двойное кольцо); логичный порядок; возврат фокуса после закрытия оверлеев; `Esc` закрывает верхний слой; drag-and-drop вкладок/разделителя имеет клавиатурную альтернативу (меню «Переместить влево/вправо», стрелки на разделителе).
- **ARIA:** `tablist/tab/tabpanel` (вкладки и подвкладки), `combobox/listbox` (палитра), `dialog aria-modal` (switcher, dialogs, drawer), `role=separator aria-valuenow` (сплит), `aria-current=page` (сайдбар), `aria-sort` (таблицы), `aria-live=polite` (toast, KPI), `aria-label` у иконочных кнопок, `lang` при смене языка.
- **Media-предпочтения:** `prefers-reduced-motion` (11.7), `prefers-reduced-transparency: reduce` → solid, `prefers-contrast: more` → усиленные границы/текст, `forced-colors: active` → системные цвета, фокус `Highlight`.
- **Масштаб:** 100–200% (Ctrl+ +/-, системный масштаб 125–150%): вёрстка не ломается, таб-лента скроллится, таблицы скроллятся, drawer на узком — sheet.
- **Размеры:** 36px минимум для десктоп-контролов, 40px primary, 44px в нижнем доке (≤720px).
- **Не только цветом:** статусы — иконка/текст + цвет; выбранная вкладка — капсула/кромка + `aria-selected`; dirty — точка + `aria-label` «есть несохранённые изменения».

### 11.9. Производительность и бюджеты

- **Blur:** одновременно ≤ 3 blur-области; chrome = один composited слой (title bar + tab rail), сайдбар — второй, оверлей — третий; карточки без blur; `backdrop-filter` не анимируется; при `is-resizing` — отключение blur по необходимости.
- **Вкладки:** single active mount (плюс вторая панель сплита); неактивные тяжёлые экраны размонтированы; пауза rAF/таймеров/камеры/`MediaRecorder` через `useDesktopPaneActive`; WebGL-контексты освобождаются при unmount; предзагрузка lazy-чанков при hover/focus вкладки/пункта сайдбара.
- **Списки:** виртуализация при > 100 строк (библиотека упражнений, рецепты, статьи, магазин, маркеры); изображения — lazy + существующий `HeroImg`/picture.
- **Бюджеты (измерить в e2e/профиле):** shell+workspace JS ≤ 60 КБ gzip дополнительно (сейчас `DesktopChrome` 12.3 КБ gzip); `styles-desktop.css` ≤ 90 КБ raw (сейчас 57,8 КБ); `styles-desktop-workspace.css` — отдельный бюджет по плану 3.0 §12.4 (≤ 180 КБ raw, сейчас 127,8 КБ); переключение вкладки ≤ 120 мс (кэш) / ≤ 500 мс (lazy); 60 FPS hover/scroll/перетаскивание; RAM в покое ≤ +150 МБ к базе; отсутствие long tasks > 100 мс при переключении.
- **Настройка:** `he_desktop_glass_v1` = `on|off|auto` (auto: off при `prefers-reduced-transparency`); `he_desktop_density_v1` = `comfortable|compact`; `he_desktop_motion_v1` = `full|reduced` (по умолчанию из системы).

### 11.10. Техническая архитектура и файлы (Phase W4)

**Модули: реализовано (2.0/2.1, 31.12.2026) и план 3.0.**

Реализовано (файлы существуют; статусы W4-* — `docs/WINDOWS-APP-ROADMAP.md` §0.4–0.5):

- `src/core/desktop-workspace.ts` — типы `WorkspaceTab`, `WorkspaceState`, `SplitState`, чистые функции/редьюсеры: `createInitialWorkspace`, `openTab`, `focusTab`, `closeTab`, `closeOthers`, `closeToRight`, `reorderTab`, `pinTab`, `setTabMeta`, `navigateInTab`, `tabBack`, `tabForward`, `toggleSplit`, `closeSplit`, `setSplitRatio`, `reorderPaneTabs`, `reopenClosed`, `serializeWorkspace`, `restoreWorkspace`, `validateWorkspace`. Persistence через инъекцию storage (тесты без DOM), ключ `he_desktop_workspace_v1`.
- `src/core/desktop-workspace-store.ts` — tiny внешний store (subscribe/getSnapshot) + `useDesktopWorkspace()` для React 18 `useSyncExternalStore`; персист `he_desktop_workspace_v1`, синхронизация с `App`-роутингом.
- `src/core/desktop-data-search.ts` (W4-14) — провайдеры поиска по данным (упражнения/продукты/анализы/заметки/задачи/статьи) с лимитами и весами; асинхронный, отменяемый.
- `src/core/desktop-prefs.ts` — тема/плотность/стекло/анимации (`he_desktop_*`, общий `he_app_theme`), синхронизация с `data-theme`, `data-density`, `data-glass`, `data-motion` (заменил плановый `desktop-theme.ts`).
- `src/ui/desktop/DesktopTabRail.tsx` — лента вкладок (drag/FLIP, pinned/preview/dirty, overflow, контекстное меню, a11y); `DesktopTabSwitcher.tsx` — `Ctrl+Tab`-оверлей; `DesktopSplitPane.tsx` — 2 панели + resizable divider + active pane + F6; `DesktopDrawer.tsx` — drawer на glass/floating; `DesktopFindBar.tsx` — `Ctrl+F` find-in-page; `DesktopSettingsSheet.tsx` — лист настроек (`Ctrl+,`); `DesktopStart.tsx` — вкладка «Старт»; `DesktopWorkspaceRoot.tsx` — single active mount вкладок/сплита; `DesktopAmbientArt.tsx` — SVG-фон Bioforge.
- `src/ui/desktop/DesktopPageHeader.tsx`, `DesktopSegmentedTabs.tsx`, `DesktopUnderlineTabs.tsx`, `DesktopKpiCard.tsx`, `DesktopSkeleton.tsx`, `DesktopEmptyState.tsx` — компоненты 11.6 (реализованы).
- `src/ui/desktop/DesktopHome.tsx` v2 — «Пульт» на новых KPI/раскладке (bento 12 колонок, Bioforge 2.1).
- `src/ui/desktop/DesktopChrome.tsx` v2 — TitleBar + TabRail + Sidebar + палитра v2 + ShortcutsDialog + TabSwitcher + Split.
- `src/ui/desktop/DesktopSidebar.tsx` v2 — избранное/недавние/поиск-пилюля/футер; `DesktopTitleBar.tsx` v2 — крошки активной вкладки.
- `src/ui/desktop/screens/` — desktop-хабы/лендинги: `DesktopHubTraining.tsx`, `DesktopHubNutrition.tsx`, `DesktopHubLabs.tsx`, `DesktopHubRisks.tsx`, `DesktopHubPharma.tsx`, `DesktopHubSupport.tsx`; общий `src/ui/desktop/DesktopHubLanding.tsx`; подключаются в `App.tsx` при `isDesktopApp()` (мобильные ветки не меняются). `DesktopSettingsSheet.tsx` лежит в `src/ui/desktop/` (не в `screens/`).
- `src/styles-desktop.css` (57,8 КБ — базовые токены/оболочка) + `src/styles-desktop-workspace.css` (127,8 КБ — Precision Glass Workspace 2.0 + Bioforge Glass 2.1, разделы 0–10): workspace-часть уже вынесена в отдельный файл, guard проверяет оба файла; бюджеты — §11.9 и план 3.0 §12.4 (workspace ≤ 180 КБ raw).
- `desktop/main.cjs` / `preload.cjs`: IPC `he:find-in-page`/`he:stop-find-in-page` — реализовано (W4-14); события `he:window-resizing` (если нужно для blur) и команды меню для вкладок/сплита (New/Close/Next/Prev Tab, Split, Reopen) через `webContents.send('he:desktop-command')` — план 3.0; окно/overlay без изменений.

**План 3.0 (файлы не созданы на 31.12.2026; см. `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`):** `DesktopSheet.tsx`, `DesktopDialog.tsx`, `DesktopContextMenu.tsx`, `DesktopTooltip.tsx`, `DesktopDataTable.tsx`, `DesktopToast.tsx`, `DesktopGlassToggle.tsx`, `DesktopOnboarding.tsx` (W5-28), `src/core/desktop-extensions.ts` (W3-06/W5-58), `src/core/desktop-windows.ts` (W3-04, мультиокно).

**Интеграция в `src/App.tsx` (desktop-only ветка):**

- Вынести рендер экрана в переиспользуемую функцию `renderScreenContent({ tab, subTab, screenKey, onNavigate })`, чтобы web/APK-ветка работала как сейчас, а desktop рендерил панель активной вкладки (`WorkspacePane`) с собственным `key` и onNavigate, пишущим в `navigateInTab(activeTabId, target)`.
- Desktop: `useDesktopWorkspace()`, `DesktopChrome` получает workspace + callbacks; `handleNavigate`/deep links → `openOrFocus`; `goBack/goForward` → `tabBack/tabForward` активной вкладки; `data-desktop-tab` остаётся для e2e.
- `NAV_TARGETS`/`resolveNavTarget` не меняются (контракт с web/APK и deep links).
- `rememberScreen/restoreScreen` (space-return) — для desktop сохраняем активную вкладку/маршрут.
- `slideDir`/`useSwipeTabs` — только APK, не затрагиваются.

**Тесты (реализованы, см. ROADMAP §0.4; в плане 3.0 — расширение):** `desktop-workspace.test.ts` (≥25: open/focus/close/reorder/pin/preview/split/history/reopen/limits/persist/restore/corrupt/version), `desktop-prefs.test.ts`, `desktop-data-search.test.ts`, UI: `desktop-tab-rail.test.tsx`, `desktop-tab-switcher.test.tsx`, `desktop-split-pane.test.tsx`, `desktop-drawer.test.tsx`, `desktop-segmented-tabs.test.tsx`, `desktop-glass-tokens.test.ts` (парсинг CSS → контраст/наличие fallback-правил); обновить `desktop-chrome`, `desktop-home`, `desktop-sidebar`, `desktop-titlebar`, `desktop-command-palette`; e2e: новые проверки (см. 11.13).

**Guard `tools/he-verify/src/desktop_ci.rs`:** новые файлы/needles, требования к CSS (`.d-tab-rail`, `.d-palette-overlay`, `prefers-reduced-motion`, `prefers-reduced-transparency`, `backdrop-filter` только в chrome/overlay/floating), запрет blur на `.d-card`, наличие `aria-*`-маркеров в компонентах (по аналогии с текущими проверками), обновить fixture.

### 11.11. Фазы W4 (внедрение и критерии приёмки)

| ID | Приоритет | Объём | Файлы | Критерий приёмки |
|---|---|---|---|---|
| W4-01 | P0 | Токены v2, ambient canvas, материалы glass, fallback-режимы (`data-glass`, `prefers-reduced-transparency`, `forced-colors`) | `src/styles-desktop.css`, `desktop-prefs.ts`, тест токенов | Токены парсятся тестом, контраст ≥ AA в 3 темах; glass off даёт непрозрачный хром; скриншоты dark/light/amoled |
| W4-02 | P0 | Модель workspace + store + пер-вкладочная история + персистентность + deep links + интеграция в `App.tsx` (desktop-only) | `desktop-workspace.ts`, store, `App.tsx`, тесты | Unit ≥ 25 зелёных; e2e: открыть 2 вкладки, переключить, закрыть, `Ctrl+Shift+T`, сохранить/восстановить после reload; web/APK-рендер не изменён |
| W4-03 | P0 | Chrome v2: title bar + tab rail (glass), сайдбар v2 (избранное/недавние/поиск/футер), drag/pin/overflow/контекстное меню, FLIP-индикатор, адаптив 1008/721–1007/≤720 | `DesktopChrome`, `DesktopTabRail`, `DesktopSidebar`, `DesktopTitleBar`, CSS | Визуальный QA 1440/1280/1024/900/640/420; вкладки переставляются/закрываются/пинятся; e2e PASS |
| W4-04 | P1 | Tab switcher (`Ctrl+Tab`), «Все вкладки», закрытые, клавиатурные команды вкладок | `DesktopTabSwitcher`, `desktop-shortcuts.ts`, палитра | Удержание Ctrl+Tab открывает switcher (e2e/скриншот), выбор стрелками, Esc; `Ctrl+W/Shift+T/T/Tab` работают |
| W4-05 | P1 | Split view: 2 панели, resizable divider, drag-to-split, `Ctrl+\\`, `Ctrl+Shift+W`, F6, персист | `DesktopSplitPane`, workspace, CSS | e2e: разделить, перетащить divider (или клавиатурой), закрыть панель; состояние восстанавливается; на < 900 split недоступен |
| W4-06 | P1 | Шаблоны/компоненты: PageHeader, Segmented/UnderlineTabs, KpiCard, DataTable, Drawer/Sheet/Dialog, ContextMenu/Tooltip, Skeleton/EmptyState, Button/Input/Switch | `src/ui/desktop/*`, CSS, тесты | Реализовано ядро (PageHeader, Segmented/UnderlineTabs, KpiCard, Drawer, Skeleton, EmptyState); DataTable/Sheet/Dialog/ContextMenu/Tooltip/Toast/GlassToggle — план 3.0 (`docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`); компонентные тесты (ARIA/клавиатура/состояния) |
| W4-07 | P1 | Экранная волна A: «Пульт» v2, Тренинг hub, Питание (hub + diary 2 кол. + drawer) | `DesktopHome`, `DesktopHubTraining`, `DesktopHubNutrition`, `TrainingScreen.tsx`, `NutritionScreen.tsx`, CSS | Скриншоты до/после; реальные данные/empty-state; e2e smoke PASS; мобильные ветки без изменений |
| W4-08 | P1 | Экранная волна B: Анализы, Риски, Фарма, БАДы (hub/analytics/list-detail + drawer + подвкладки) | `Desktop*Hub`, `LabsScreen.tsx`, `RiskScreen.tsx`, `PharmaScreen_parts/index.tsx`, `SupportHomeView.tsx`, CSS | Скриншоты; реальные данные; никаких новых медицинских чисел; `verify:apk-design` OK |
| W4-09 | P2 | Экранная волна C: Заметки 3-pane + фокус, Календарь grid+agenda, Журнал, AI-коуч split, Статьи reader, Магазин, Профиль, Настройки (settings-шаблон) | `NotesScreen.tsx`, `CalendarScreen.tsx`, `JournalScreen.tsx`, `CoachScreen.tsx`, `ArticlesScreen.tsx`, `MarketplaceScreen.tsx`, `ProfileScreen_v2.tsx`, `DesktopSettingsSheet.tsx`, CSS | Все 8 экранов в новом шаблоне; скриншоты; существующие функции сохранены (тесты экранов зелёные) |
| W4-10 | P1 | Полировка стекла/света: palette/dialog/drawer/switcher glass, ambient, rim light, card sheen, fallbacks | CSS, компоненты | Скриншоты dark/light/amoled; glass off; reduced transparency; contrast-тест; ≤ 3 blur-слоёв |
| W4-11 | P1 | Движение: токены, каталог 11.7, FLIP-индикатор, transition панелей, stagger, reduced-motion | CSS, `DesktopTabRail`, `DesktopChrome`, `dom` hooks | Анимации в e2e/записи; reduced-motion отключает; 60 FPS замер |
| W4-12 | P1 | Доступность: роли, фокус-трап, клавиатурные альтернативы drag, live-regions, high contrast, 125–200% масштаб | компоненты, CSS, тесты | Ручной keyboard-only проход всех ключевых сценариев; axe/контраст-тесты; масштаб 125/150/200% без поломок |
| W4-13 | P2 | Производительность: single active mount, пауза тяжёлых экранов, виртуализация списков, blur-бюджет, профиль RAM/FPS/чанков | `desktop-workspace-store`, экраны, CSS, отчёт | Метрики в отчёте: переключение вкладки ≤ 120/500 мс, 60 FPS, RAM ≤ +150 МБ, чанки в бюджете |
| W4-14 | P2 | Поиск по данным в палитре + `Ctrl+F` find-in-page (IPC) | `desktop-data-search.ts`, `DesktopCommandPalette`, main/preload | Поиск находит упражнение/продукт/анализ/заметку/задачу; Ctrl+F открывает нативный поиск; тесты |
| W4-15 | P2 | Онбординг-тур, быстрый ввод `Ctrl+Shift+N`, настройки внешнего вида (тема/плотность/стекло/анимации), «Старт»-вкладка | `desktop-prefs.ts`, `DesktopSettingsSheet.tsx`, `DesktopStart.tsx`, палитра (`DesktopChrome.tsx`); онбординг-тур — план 3.0 (`DesktopOnboarding.tsx`, W5-28) | Сделано без онбординг-тура: настройки сохраняются, Ctrl+Shift+N открывает быстрый ввод, «Старт» открывается; тур — план 3.0 (W5-28) |
| W4-16 | P2 | QA и выкатка: e2e-расширение, визуальная матрица, docs, guard, reviewer/verifier, release notes | `e2e/windows-desktop-smoke.mjs`, docs, guard | e2e PASS с новыми проверками; все проверки зелёные; отчёт reviewer/verifier; docs обновлены |

**Порядок:** W4-01 → W4-02 → W4-03 → (W4-04 ∥ W4-06 ∥ W4-10/W4-11 каркас) → W4-05 → W4-07 → W4-08 → W4-09 → W4-12…W4-16. Каждая фаза заканчивается зелёными проверками и не ломает web/APK (verify:apk-design, их тесты).

**Статус реализации (волна 31.12.2026):** W4-01, W4-02, W4-03, W4-04, W4-05, W4-14 — сделано; W4-06, W4-07, W4-08, W4-10, W4-11, W4-12, W4-13, W4-16 — сделано на уровне ядра/лендингов/CSS/guard/e2e (визуальный QA 1440/1024/900 снят; профилирование FPS/RAM — отдельным шагом); W4-15 — сделано без онбординг-тура (настройки внешности, `Ctrl+Shift+N`, «Старт»; сам тур — план 3.0, W5-28, `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`); W4-09 — частично (лист настроек; 3-pane раскладки Заметок/Календаря/Журнала/Статей и внутренние экраны остальных хабов сохранены без изменений и вынесены в план 3.0 — `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`). Подробная таблица «ID → статус → файлы/подтверждение» — `docs/WINDOWS-APP-ROADMAP.md` §0.4, описание — `docs/WINDOWS-APP.md` §2.3.

**Визуальная доработка 2.1 «Bioforge Glass» (31.12.2026):** анатомический SVG-фон
(`DesktopAmbientArt.tsx`: волокна-контуры, биометрическое кольцо, ЭКГ, линейка),
возврат стекла оверлеям (blur под `no-preference` и `data-glass≠off`), `@starting-style`-входы + press/hover-переходы
(infinite запрещён), плотные bento-раскладки
«Пульт»/6 хабов (wide+summary на реальных данных)/«Старт», компактный сайдбар.
Guard (`infinite` запрещён, keyframes допускаются), e2e и визуальный QA обновлены — см.
`docs/WINDOWS-APP-ROADMAP.md` §0.5 и `docs/WINDOWS-APP.md` §2.4.

### 11.12. Решения по умолчанию (чтобы не было развилок)

1. **Вкладки — горизонтальные сверху (40px) под 48px title bar.** Вертикальные вкладки в сайдбаре (Arc-стиль) — возможная опция Phase 5, не в этой волне: сайдбар остаётся каталогом/избранным, а не списком открытых вкладок.
2. **Pinned по умолчанию — только «Главная»;** остальные закрепляет пользователь (сохраняется в workspace).
3. **Сплит — максимум 2 панели.** Больше — Phase 5.
4. **Стекло включено по умолчанию** (dark/light), AMOLED — без ambient/минимальное; выключатель в настройках/палитре; авто-фолбэк при `prefers-reduced-transparency`, `forced-colors`, отсутствии `backdrop-filter`.
5. **Card sheen** — только hero/KPI-карточки; off при reduced-motion/touch.
6. **Анимации** — CSS/WAAPI + ручной FLIP; без библиотеки; при доказанной необходимости сложных переходов — `motion` (MIT) отдельным решением.
7. **Тема** — light/dark переключатель из палитры и настроек; AMOLED — третий вариант `data-theme="amoled"`; `he_app_theme` остаётся совместимым ключом.
8. **Плотность** — «Комфорт» по умолчанию, «Компактно» — опция (`he_desktop_density_v1`).
9. **Зависимости** — 0 обязательных новых; `react-resizable-panels`/`@tanstack/react-virtual` допустимы только при доказанной пользе (свой код хуже/дороже), решение фиксируется в отчёте.
10. **Порядок внедрения экранов** — сначала «Пульт» + Тренинг + Питание (W4-07), потом здоровье (W4-08), потом личное/контент (W4-09).
11. **Web/APK-ветка `App.tsx` не переписывается**: desktop-workspace живёт в отдельном модуле/ветке, мобильный рендер сохраняет текущие `tab/subTab` и `PRIMARY_NAV`.
12. **Релиз:** Phase 4 идёт отдельной волной(ами) после 3.0.58; каждая законченная фаза — отдельный коммит/релиз (3.0.59+), чтобы можно было откатиться.

### 11.13. QA-матрица, Definition of Done и риски

**Визуальная матрица (скриншоты + DOM-метрики):** экраны — Главная/Пульт, Тренинг, Питание, Анализы, Риски, Фарма, БАДы, Заметки, Календарь, Настройки, Статьи, Магазин, Профиль, Старт, Палитра, Tab switcher, Shortcuts, Drawer; ширины — 1440×900, 1280×800, 1024×768, 900×700, 768×1024, 640×760, 420×720; темы — dark, light, amoled; режимы — обычный, reduced-motion, reduced-transparency, high-contrast, стекло выкл, плотность compact, масштаб 125/150/200%. Для каждого — отсутствие overflow, контраст, размеры целей, фокус.

**E2E-добавления в `e2e/windows-desktop-smoke.mjs`:**

- открыть 2+ вкладки из сайдбара → `Ctrl+Tab`/`Ctrl+1..` переключает, активная вкладка имеет `aria-selected` и капсулу; закрыть `Ctrl+W`, вернуть `Ctrl+Shift+T`;
- per-tab история: перейти внутри вкладки, `Alt+←` возвращает только её; переключение вкладок не меняет историю другой;
- перезапуск/перезагрузка окна (или reload) → вкладки/активная/сплит восстановлены из `he_desktop_workspace_v1`;
- сплит: `Ctrl+\\`, divider меняется клавиатурой/мышью, `Ctrl+Shift+W` закрывает панель;
- deep link открывает/фокусирует вкладку (`labs`, `reminder`, `settings`), дублей нет;
- glass off (`data-glass="off"`) → у хрома нет `backdrop-filter`, непрозрачный фон; reduced-motion → `animation-duration` ≈ 0;
- палитра: прежние проверки + поиск по данным (W4-14) находит упражнение/продукт/заметку;
- `document.documentElement.scrollWidth <= innerWidth` во всех проверенных размерах; `console errors: 0`, `page errors: 0`.

**Критерии приёмки (DoD редизайна 2.0):**

> Фактическое состояние на 31.12.2026: ядро 2.0/2.1 реализовано (см. `docs/WINDOWS-APP-ROADMAP.md` §0.4–0.5); 3-pane раскладки/внутренние экраны (W4-09) и онбординг-тур (W4-15/W2-06) вынесены в план 3.0 — `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md` (W5-28 и волны экранов).

1. Вкладки: открытие/фокус/закрытие/закрепление/перестановка/overflow/preview/dirty; ≥ 20 unit-тестов модели; e2e-сценарии выше зелёные; сессия переживает перезапуск.
2. Навигация: три слоя согласованы; сайдбар открывает/фокусирует вкладки; избранное/недавние работают; deep links не плодят дубли; `rememberScreen` совместим.
3. Сплит: 2 панели, divider мышью и клавиатурой, персист, авто-выключение на узком окне.
4. Клавиатура: полная карта 11.4.5 работает (e2e/unit), `F1` обновлён, конфликтов с нативным меню нет (`Ctrl+B` — один владелец).
5. Экраны: все 16+ экранов из 11.5.2 в новых шаблонах; мобильные ветки не изменены; `verify:apk-design` зелёный. **На 31.12.2026:** сделаны «Пульт», 6 лендингов хабов, «Старт», настройки и сплит; 3-pane раскладки (Заметки/Календарь/Журнал/Статьи) и внутренние экраны остальных хабов вынесены в план 3.0 — `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`.
6. Стекло/свет: материалы по 11.3.2, ambient/rim/sheen по 11.3.3; ≤ 3 blur-слоёв; fallback-режимы работают; контраст-тест токенов зелёный (dark/light/amoled).
7. Движение: каталог 11.7 реализован; reduced-motion отключает; 60 FPS на 1440×900; нет анимаций layout-свойств, кроме проверенных коллапсов.
8. Доступность: keyboard-only проход; ARIA-роли; фокус-трап/возврат; масштаб 125–200%; reduced-transparency/contrast/forced-colors.
9. Производительность: бюджеты 11.9 соблюдены (JS/CSS, переключение вкладки, RAM, long tasks); single active mount; тяжёлые экраны не работают в фоне.
10. Поиск по данным + `Ctrl+F` (W4-14) работают; палитра v2 с секцией «Вкладки»/«Недавние».
11. Настройки внешнего вида (тема/плотность/стекло/анимации) сохраняются; `Ctrl+Shift+N` работает; онбординг-тур вынесен в план 3.0 (W5-28, `docs/WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`).
12. Проверки: `npm run type-check` (наши файлы — 0 ошибок), целевые vitest + все desktop-* (число файлов/тестов растёт; на 31.12 — см. ROADMAP §0.4–0.5), `cargo test` (на 31.12 — 69 тестов крейта, из них 22 модуля `desktop_ci.rs`, ROADMAP §0.4 W4-16), `verify:windows-ci` OK, `verify:apk-design` OK, prettier/diff-check чистые, production Vite build, `build-windows`, упакованный smoke PASS (на 31.12 — см. отчёт волны/ROADMAP §0.4–0.5); reviewer P0–P3 без открытых P0/P1; verifier PASS; zero-leftovers; docs обновлены.
13. Бюджеты: shell+workspace ≤ 60 КБ gzip доп., `styles-desktop.css` ≤ 90 КБ raw, `styles-desktop-workspace.css` — бюджет плана 3.0 §12.4 (≤ 180 КБ raw), новых зависимостей 0 (или обоснованное решение), без регрессий времени старта/памяти.
14. Выкатка: релиз(ы) 3.0.59+ после 3.0.58; release notes с описанием вкладок/стекла/движения; ROADMAP/доки обновлены; откат возможен (фича-флаги `he_desktop_workspace_v1`/`data-glass`/`data-motion`).

**Риски и митигация:**

| Риск | Влияние | Митигация |
|---|---|---|
| Сложность состояния вкладок + легаси-экраны (свой `subTab`, `screenKey`, `initialSubTab`) | Потеря состояния/двойные ремаунты, регрессии навигации | Чистая модель `desktop-workspace.ts` + тесты; single active mount; `renderScreenContent` без изменения экранов; e2e на глубокие переходы/историю/deep links; web/APK-ветка не трогается |
| Память при многих вкладках и тяжёлых экранах (3D-биомеханика, CV-видео, камера) | Рост RAM, зависшие rAF/камера после закрытия вкладки | Размонтирование неактивных; hook `useDesktopPaneActive`; запрет двух тяжёлых панелей в сплите; замеры RAM |
| Стекло: читаемость и производительность `backdrop-filter` | Плохой текст на светлом/тёмном фоне, просадка FPS | Стекло только на хроме/оверлеях; плотность ≥ 78%; ≤ 3 blur; fallback (solid) + настройка выключения; контраст-тесты; профиль |
| Свет/анимации превращаются в «неон»/слоп | Визуальный шум, усталость | Правила 11.3.3/11.7 (≤ 2 glow, ≤ 300 мс, только обратная связь), ревью дизайна по скриншотам, reduced-motion |
| Объём Phase 4 (16 фаз, много экранов) | Не закончить/сломать существующее | Волны по 3–5 экранов, каждая с релизом/коммитом, e2e и ревью; приоритет W4-01…W4-07; честный статус в ROADMAP |
| Drag-and-drop вкладок/разделителя недоступен с клавиатуры | A11y-регрессия | Клавиатурные альтернативы (меню «Переместить», стрелки divider), тесты и ручной keyboard-only проход |
| Сплит/вкладки конфликтуют с существующими глобальными модалками/оверлеями (z-index) | Перекрытия | Шкала z-index 11.3.4, стекло-оверлеи выше chrome, lock — выше всего; визуальный регресс-чек |
| Расхождение токенов/доков с кодом | «План и продукт разошлись» | Контраст-тест парсит CSS; guard проверяет needles; docs обновляются в каждой фазе; этот раздел — источник истины для дизайна |

**Итог:** §11 задаёт полный, проверяемый путь от Precision Console к рабочему пространству уровня топ-приложений: вкладки и сплит, стекло/свет, шаблоны раскладки, каталог движения, компоненты, фазы W4-01…W4-16 с критериями и e2e. Реализация — после выпуска 3.0.58; при старте первым шагом обновить статусы этого раздела и `docs/WINDOWS-APP-ROADMAP.md`.
