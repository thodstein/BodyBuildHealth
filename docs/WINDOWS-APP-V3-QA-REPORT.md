# Windows 3.0 «Bioforge Atlas» — QA-отчёт (волны 0–6)

> Документ обновляется по волнам плана
> [`WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md`](WINDOWS-APP-V3-MASTER-PLAN-2026-12-31.md).
> Артефакты (скриншоты, JSON-метрики, скрипт харнесса) лежат **вне репозитория**
> (`%TEMP%\opencode\qa-v3*`), в репозитории — только этот отчёт.

## 1. Харнесс

- `qa-v3.cjs` (Playwright `_electron`, вне репо): запускает `dist/` в Electron с
  чистым `HE_DESKTOP_USER_DATA`, снимает метрики (`firstPaintMs`, DOM-геометрия,
  `--g-domain`, `data-desktop-section`, FPS через rAF, RAM по
  `app.getAppMetrics()`, размеры чанков `dist/assets`), проходит разделы через
  сайдбар, «Старт» (`Ctrl+T`), заметки, настройки (`Ctrl+,`), палитру (`Ctrl+K`),
  размеры 1024×768 / 900×700 и темы light/amoled, пишет `report.json`.
- Запуск: `$env:NODE_PATH='D:\BodyBuildHealth\node_modules'; node qa-v3.cjs [--out <dir>] [--fast]`.
- E2E: `node e2e/windows-desktop-smoke.mjs` (реальный Electron, `dist/`).

## 2. Baseline волны 1 (Bioforge Atlas: визуальная система)

Сборка: `VITE_APP_DESKTOP=1 VITE_APP_PLATFORM=desktop vite build` (1 м 49 с,
exit 0). Прогон `qa-v3.cjs` от 01.01.2027, окно 1280×860:

| Метрика | Значение | Бюджет (§12.4 плана) |
|---|---|---|
| `firstPaintMs` (до `.d-workspace` + `.d-home`) | 2384 мс | — (baseline) |
| DOMContentLoaded / load | 980 / 1008 мс | — |
| rAF-проба (1 с, покой) | 114 кадров/с | ≥ 55 FPS |
| Процессы Electron (Browser+GPU+Utility+Tab) | 114+138+49+159 = **460 МБ** | baseline для +60 МБ |
| Переключение «Пульт → Тренировки» (до хаба) | 16 мс | ≤ 200 мс |
| CSS workspace-чанк (min) | 112 КБ | ≤ 180 КБ raw |
| `DesktopChrome` JS-чанк | 82 КБ | — |
| Чанки desktop: Home 24, HubLanding 50 (все 6 хабов в одном), TabRail 11, WorkspaceRoot 11, WindowsCard 34, остальные ≤ 8 КБ | — | +80 КБ gz к baseline |
| Ошибки страницы / консоли | 0 / 0 | 0 |
| Overflow (документ) | false | false |

Скриншоты волны 1 (16 шт. в `%TEMP%\opencode\qa-v3-w1`): `01-home-1440`,
`02-hub-{training,nutrition,labs,risks,pharma,support}-1440`, `03-start-1440`,
`04-notes-1440`, `05-settings-1440`, `06-palette-1440`, `07-home-1024`,
`08-home-900`, `09-home-light`, `09-home-amoled` — визуально проверены:
доменный тинт разделов (лайм home/training, зелёный nutrition, циан labs и т.д.),
китовые заголовки хабов, спарклайн/карточки «Пульта», лист настроек с 4 темами
(+ «Системная»), масштабом и языком, skip-link, отсутствие пустот и обрезки.

Проверки волны 1:

- `npm run type-check` — exit 0.
- Desktop vitest (`desktop-*`, `app-desktop-*`, core `desktop-*`) — **54 файла / 870 тестов passed**.
- `cargo test` he-verify — **70 passed**; `verify:windows-ci` OK; `verify:apk-design` OK.
- `node e2e/windows-desktop-smoke.mjs` — **PASS**, 0 ошибок; новые проверки:
  `data-desktop-section` home→labs, `--g-domain` (лайм → циан `rgb(108,182,255)`),
  скрытие `.d-ambient-vectors` вне home/training, `.d-page-header` в хабе,
  skip-link/`#d-workspace`, `.d-card--standard` на «Пулите», 4 темы / масштаб /
  язык в настройках.

## 3. Визуальная матрица (W5-60)

| Размер | Снято | Темы | Примечание |
|---|---|---|---|
| 1440×900 (фактически окно 1280×860 в харнессе) | да | dark/light/amoled | 16 скриншотов волны 1 |
| 1024×768 | да | dark | home |
| 900×700 | да | dark | home |
| 768×1024, 640×760, 420×720 | да (§7, W5-60) | dark | overflow нет; на 420 — только home ниже минимальной ширины окна 720 (рабочее окно так не сужается) |
| zoom 125/150/200% | да (§7–§8, W5-60) | — | 125 → `innerWidth` 1024×688 (dpr 1.25), 150 → 853×573, 200 → 640×430; overflow=false; IPC `he:set-ui-zoom` |

## 4. Ручные проверки ОС (W5-02)

| Проверка | Статус |
|---|---|
| Клик по кнопке тоста Windows («Отложить 10 мин»/«Открыть») | требует ручного прогона на ПК (в e2e не воспроизводится — UI-активация тоста ОС) |
| Реальный микрофон в Electron (tinyasr) | требует ручного прогона (в e2e нет устройства ввода) |
| Windows «Уменьшенная прозрачность» / «Уменьшенная анимация» | CSS-правила и e2e-флаги (`data-motion`, `data-glass`) проверены; ручное переключение в ОС — в W5-60 |
| Высокая контрастность Windows | `forced-colors`/`prefers-contrast` правила есть, покрыты в CSS/тестах; визуальный прогон — в W5-60 |
| Масштаб Windows 125/150% | проверить в W5-60 вместе с zoom |

## 5. Обновления по волнам

- **Волна 0 (01.01.2027):** харнесс `qa-v3.cjs` создан; baseline-цифры — §2;
  CI: в `ci.yml` добавлены шаги `cargo test` (he-verify) и desktop-vitest;
  документация синхронизирована (ROADMAP §0.2/§0.3/§3/§5, MASTER-PLAN §7.1/§11.10/§11.13,
  WINDOWS-APP.md §2.1–2.4, `styles-desktop.css` 256/56px).
- **Волна 1 (01.01.2027):** визуальная система Bioforge Atlas — см. §2–3.
- **Волны 2–5 (01.01.2027):** навигация 3.0 (Command Center v3, Quick Capture,
  рабочие пространства, онбординг/«Что нового», клавиши/F1, deep links 3.0,
  drag-to-split, превью вкладок), «Пульт 3.0» (Today Dial + редактируемая
  раскладка + «Итоги недели»/«Инсайты»), оболочки 14 внутренних экранов,
  «Настройки 2.0» (8 разделов: клавиши, хранилище, диагностика, бета-канал,
  хоткей быстрого ввода), Windows-интеграции (thumbar/overlay, нативный
  Windows Hello, мультиокно, диагностика JSONL, хранилище/видео, экспорт/печать).

  Сборка `dist` (01.01.2027): `vite build` — 1 м 39 с, exit 0. Прогон
  `qa-v3.cjs` (чистый профиль, онбординг/«Что нового» зафиксированы и закрыты):

  | Метрика | Волна 1 | Волны 2–5 | Бюджет |
  |---|---|---|---|
  | `firstPaintMs` | 2384 | **1593** | — |
  | DOMContentLoaded / load | 980 / 1008 | 590 / 594 | — |
  | rAF-проба, кадров/с | 114 | **120** | ≥ 55 |
  | RAM процессов Electron | 460 МБ | **475 МБ** | baseline +60 МБ |
  | «Пульт → Тренировки» | 16 мс | **11 мс** | ≤ 200 мс |
  | CSS workspace-чанк (min) | 112 КБ | **129 КБ** | ≤ 180 КБ raw |
  | `DesktopChrome` JS-чанк | 82 КБ | 186 КБ (raw, ~55 КБ gz) | +80 КБ gz к 2.1 |
  | Ошибки страницы / консоли | 0 / 0 | **0 / 0** | 0 |

  Скриншоты (в `%TEMP%\opencode\qa-v3-w2`): `00-onboarding` (6 шагов, карточка
  с подсветкой), `01-home-1440` (Today Dial, «Настроить», новые пункты
  «Старт»/«Здоровье», шевроны групп, статус-кластер), 6 хабов, «Старт»,
  заметки (оболочка с панелью «← К обзору»), `05-settings-1440` (8 разделов),
  `06-palette-1440` (превью), 1024/900, light/amoled. Найден и исправлен
  дефект: CSS `stroke-dasharray:100` перебивал атрибут сегментов Today Dial
  (кольцо рисовалось полным при нулевых значениях) — свойство убрано.

  Проверки волн 2–5:

  - `npm run type-check` — exit 0.
  - Desktop vitest (`desktop-*`, `app-desktop-*`, core `desktop-*`, `desktop/__tests__`) —
    **71 файл / 1273 теста passed**.
  - `cargo test` he-verify — **71 passed**; `verify:windows-ci` OK; `verify:apk-design` OK.
  - `node e2e/windows-desktop-smoke.mjs` — **PASS**, 0 ошибок; новые проверки:
    закрытие онбординга/«Что нового» (`he_desktop_onboarding_v1` с doneAt),
    Quick Capture (`Ctrl+Shift+N` → «вес 82,5» → чип «Вес», превью
    «Вес 82,5 кг → дневник веса», Esc), Command Center (превью, `?` — 30 строк
    справки, `>тем` — команда, `/жим` — data-хиты `exercise`, live-region
    «Найдено 60»), рабочие пространства (сохранить → сайдбар → удалить),
    кликабельная крошка «Анализы › Дневник» → возврат на хаб, 8 разделов
    настроек + редактор «Клавиши» (22 строки), пункты «Здоровье»/«Старт» в
    сайдбаре.

## 6. Что осталось из QA (честно)

> Обновление 01.01.2027: пункты ниже закрыты/уточнены в §7–§8 (QA 768/640/420
> и zoom 125/150/200%, эмуляция режимов ОС, упакованный smoke, вторичное окно,
> keyboard-only проход, фейковый микрофон). Ручными на ПК остаются только
> реальный клик по кнопке тоста Windows и реальный микрофон (нативный
> распознаватель), см. §4 и §8.

- Визуальные размеры 768×1024, 640×760, 420×720 и zoom 125/150/200% не снимались
  (нужен отдельный прогон окна Electron; desktop-версия целевая ≥ 900×700).
- Реальные OS-настройки (reduced transparency/motion, high contrast, масштаб
  Windows 125/150%) — ручной прогон; CSS-правила и флаги проверены тестами/e2e.
- Клик по кнопке тоста Windows и реальный микрофон — ручная проверка на ПК.
- Упакованный smoke (`build-windows.mjs` + `HE_DESKTOP_EXECUTABLE`) в этом
  прогоне не выполнялся (локальный `dist` + `electron .`); CI-сборка требует
  подписи/секретов и запускается workflow.
- Вторичное окно (мультиокно): та же схема `titleBarStyle: 'hidden'` +
  `titleBarOverlay`, что у главного окна; проверено в догоняющем шаге (§8,
  01.01.2027): 1 title bar 48 px (`app-region: drag`), маршрут «Заметки»,
  закрытие без выхода из приложения, скриншот `25-second-window.png`.

## 7. Догоняющий шаг (01.01.2027): W5-23, QA-матрица, упакованный smoke, медиа

- **W5-23 добран:** `preview()` в `DesktopWorkspaceRenderContext`
  (`markTabPreview`/`previewTab`: одна preview-вкладка на панель, home/pinned/
  dirty не становятся preview); восстановление сессии после аварийного
  закрытия (`desktop-session.ts`: маркер `he_desktop_session_clean_v1`,
  `beginSession`/`markCleanExit`/`attachCleanExitListeners`, диалог
  «Восстановить сессию?» с «Оставить вкладки»/«Начать с Главной» →
  `closeExtraTabs`); вертикальные вкладки opt-in (`he_desktop_vertical_tabs_v1`
  в `desktop-prefs.ts`, `data-tabs-layout='vertical'`, переключатель «Панель
  вкладок: Сверху/Слева» в настройках, CSS §21).
- **Визуальный QA 768/640/420 + вертикальные вкладки + zoom 125%** (сборка
  `vite build`, `qa-v3.cjs`, 22 скриншота в `%TEMP%\opencode\qa-v3-step`):
  `pageErrors 0`, `consoleErrors 0`; `firstPaintMs 3049`, FPS 93, RAM 470 МБ,
  tab switch 25 мс (машина под нагрузкой; в свободных прогонах 1,6–2,0 с /
  449–475 МБ / 11–25 мс).

  | Размер | doc overflow | home overflow | pane overflow |
  |---|---|---|---|
  | 1024×768 | нет | нет | нет |
  | 900×700 | нет | нет | нет |
  | 768×1024 | нет | нет | нет |
  | 640×760 | нет | нет | нет |
  | 420×720 | нет | **да** (ниже минимальной ширины окна 720; desktop-окно так не сужается) | нет |

  Вертикальные вкладки: `data-tabs-layout='vertical'`, рельс 196 px на
  x=256, `main` с x=452, overflow=false, скриншот
  `10-home-vertical-tabs.png` — рабочая вертикальная лента между сайдбаром и
  контентом. Zoom 125%: `innerWidth` 1280 → 1152 (масштаб применён через
  `he:set-ui-zoom`, скриншот `11-home-zoom125.png`).
- **Упакованный smoke:** `node scripts/build-windows.mjs --skip-web --dir` —
  exit 0, `dist-windows/win-unpacked/Health Engine.exe`, `app.asar` 610,1 МБ
  (16 desktop `.cjs`, `diagnostics-log.cjs` и `hello-consent.cjs` внутри);
  `HE_DESKTOP_EXECUTABLE=… node e2e/windows-desktop-smoke.mjs` — **PASS**
  (0 ошибок консоли/страницы). Подпись локально не выполнялась (нет
  сертификата в окружении — `no code signing certificate configured, signing
  is skipped`), NSIS/zip-артефакты не собирались (флаг `--dir`).
- **Замер медиа для W5-57** (`dist/` 609,1 МБ): exercise-catalog-media 211,8;
  mediapipe 75,1; assets 60,9; tesseract 48,1; tinyasr 35,4; models 34,1;
  exercise-media 31,4; gamx 21,5; exercise-arm-media 17,6; biomechanics 15,9;
  organs 14,0; PNG-дубли hero-картинок ~30 МБ. Вынос медиапака/пережатие не
  выполнялись (нужна отдельная задача с обновлением updater/electron-builder и
  проверкой офлайн-сценариев).

## 8. Догоняющий шаг 2 (01.01.2027): раскладки, бэкап видео, режимы ОС и клавиатура, медиапак

- **Нативные desktop-раскладки (W5-40…W5-46):**
  - **Заметки** — 3 панели: фильтры/папки (включая умные) | виртуализированный
    список (`useVirtualWindow`, строка 84 px, порог 120) | редактор + превью
    Markdown (`renderMarkdown` по экранированному тексту) + мета (папка, теги,
    срок, pin). Автосохранение 550 мс, inline-ошибка записи без потери текста,
    корзина/восстановление, вкладка «Покупки» (`ShoppingListPanel`), deep-link
    `note:<id>`, «Классический вид» с легаси-экраном; 15 тестов.
  - **Статьи** — 2 панели: библиотека 360 px (поиск, «Все/Новые/Рекомендуемые/
    Сохранённые», категории из манифеста, сортировка, виртуализация с порога 60)
    | читалка 72ch (TOC, прогресс чтения, A−/A+ 14–22 px с персистом, prev/next,
    PDF в iframe); 14 тестов.
  - **Журнал** — list-detail: список записей атлета (виртуализация, порог 120) +
    инспектор/форма добавления 380 px, KPI из движка (`logSummaryFor`,
    `tonnageInRange`, `bestWeight`/`bodyweightTrend`), удаление с подтверждением,
    CSV, пустое состояние без атлетов → «Режим тренера»; 16 тестов.
  - **Магазин** — list-detail + сравнение до 3 товаров (таблица), поиск/категории/
    сортировка только по `MOCK_MARKETPLACE_DB`, офферы/лучшая цена; 8 тестов.
  - **Профиль** — 2 колонки: rail 4 разделов (roving tabindex, Arrow/Home/End) +
    быстрые переходы, поверх существующих lazy-вкладок в `ProfileErrorBoundary`;
    deep-link `subTab` (`diaries/…/settings-*`); 32 теста.
  - **Хром:** общий `DesktopScreenShell` получил `subTab`/`onOpenRoute`; легаси-
    шапка `ToolScreenShell` внутри оболочки скрыта (нет двойного заголовка);
    длинные легаси-списки (`.d-screen-shell-body [data-notes='item']`, строки
    журнала, карточки магазина) получили `content-visibility: auto`. Тест 14
    обёрток обновлён (5 раскладок переключают «Классический вид»), deeplink-
    тесты переведены на `data-desktop-shell`/`data-profile-section`.
  - **Осталось честно:** 6 хаб-разделов (Тренировки/Питание/Анализы/Риски/Фарма/
    БАДы) и Календарь/Коуч — легаси-аналитика внутри оболочки (их 2-колоночные
    раскладки не переписывались: файлы 4–9 тыс. строк с медицинскими расчётами).
- **Quick Capture `workout`** пишет реальную сессию (`startSession`/`saveSessions`,
  `focus=<текст>`, пустые упражнения/нулевые тоталы, живой ключ не трогается) с
  undo; 7 новых тестов (46 в 3 файлах).
- **Бэкап видео подходов:** `approachVideos` в полной копии JSON (base64, лимит
  24 МиБ сырых байт, `approachVideosOmitted`), восстановление под теми же
  `idb:set-video/<id>`; `ProfileSettingsTab` больше не очищает видео после
  импорта; подтверждение восстановления и баннер «Хранилища» обновлены;
  `data-backup-videos` 7, `pl-set-video-store` 20 тестов.
- **`diagnose:windows`:** читает хвост `diagnostics/app-YYYYMMDD.jsonl`
  (20 событий по умолчанию, санитизация, `parseErrors`, предупреждения об
  ошибках), секция «== Диагностика ==»; 8 новых тестов (23 в файле).
- **AMOLED «тонкий арт» (opt-in):** `he_desktop_amoled_art_v1` + `data-amoled-art`
  + переключатель «Тонкий арт в AMOLED»; по умолчанию выкл. Замер: off —
  `.d-ambient display:none`, `art opacity 0`; on — `display:block`,
  `background:none` (без aurora/сетки/виньетки), `art opacity 0.22`, зерно
  скрыто; скриншоты `qa-layouts/amoled-art-{off,on}.png`.
- **Масштаб UI 100/110/125/150/200%:** 200 добавлен в prefs/настройки/IPC-
  allowlist; QA: 125 → 1024×688 (dpr 1.25), 150 → 853×573 (dpr 1.5), 200 →
  640×430 (dpr 2), overflow=false на всех.
- **Фокус и клавиатура:** после закрытия палитры фокус возвращается на элемент-
  источник (исправлен захват `activeElement` после фокуса в поле, тест 34);
  skip-link перенесён в начало DOM (до `<main>`, т.к. chrome рендерится после
  контента) — первый фокусируемый элемент (`href="#d-workspace"`). QA-прогон
  `qa-modes.cjs` (9 скриншотов): reduced-motion (`transition 1e-05s`),
  forced-colors (`.d-ambient` none, активная вкладка `outline solid 2px`),
  reduced-transparency (`--g-chrome-bg == --d-chrome`), 15/15 остановок Tab с
  видимым фокусом, Ctrl+K (dialog/aria-modal/фокус в поле, закрытие → фокус на
  кнопке), F1 открывает/закрывает диалог; 0 ошибок страницы/консоли.
- **Второе окно:** `he:open-new-window` → 1 title bar (48 px, `app-region:
  drag`), экран «Заметки» в 3-pane, окно закрывается без выхода из приложения
  (главное окно остаётся на «Главной»); скриншот `25-second-window.png`.
- **Фейковый микрофон:** Electron с `--use-fake-device-for-media-stream`:
  `getUserMedia` → «Fake Default Audio Input», MediaRecorder (`audio/webm;codecs=
  opus`) 394 байта, 1 трек; `getSpeechCapabilities` → `{ok:true, recognizers:
  []}` (на этой машине распознаватели System.Speech не установлены — честный
  статус). Реальный микрофон/нативное распознавание — ручная проверка.
- **420×720:** рельс сайдбара 56 px на ≤ 1007 px → `homeOverflow=false`
  (`home 354/354`, `main 364/364`), скриншот `26-home-420.png`.
- **Медиапак/установщик (W5-57):** в `electron-builder.cjs` исключены
  19 PNG/JPG-фолбэков `<picture>` (Chromium всегда берёт WebP) и неиспользуемые
  арты (−35,7 МБ сырых). Итог `build-windows.mjs --skip-web`:
  `app.asar` **574,7 МБ** (было 610,1), NSIS **499,2 МБ** (было 531,0), zip
  **544,2 МБ** (было 580); в asar остались `.webp`, `support-hero.jpg`,
  16 desktop `.cjs`; подпись не выполнялась (нет сертификата — X1).
  `HE_DESKTOP_EXECUTABLE=…/win-unpacked/Health Engine.exe` e2e — **PASS**.
- **Сборка и проверки:** `vite build` exit 0 (desktop-чанки: Notes 24, Journal 25,
  Articles 14, Marketplace 14, Profile 8 КБ; workspace CSS 131 КБ); `qa-v3.cjs`
  (22 скриншота, `qa-v3-final4`): `firstPaintMs 1925`, DOMContentLoaded 808,
  FPS 122, RAM 465 МБ, tab switch 13 мс, 0 ошибок; вьюпорты 1024/900/768/640/420
  — overflow=false; вертикальные вкладки (рельс 196, main x=452), zoom 125%
  (innerWidth 1152); `npm run type-check` 0; desktop vitest **78 файлов /
  1390 теста**; профильные наборы (бэкап/хранилище/Quick Capture/диагностика/
  настройки) **11 файлов / 173 теста**; `cargo test` **71**; `verify:windows-ci`
  и `verify:apk-design` OK; `e2e/windows-desktop-smoke.mjs` — PASS для `dist` и
  упакованного exe (таймаут headless-напоминания в e2e увеличен 25→45 с для
  холодного старта под нагрузкой, проверка масштаба ждёт 5 вариантов 100–200%).
- **Правки по ревью (P1, 9 замечаний — все закрыты):**
  - Журнал: возврат из «Классического вида» и `focus`/`storage` перечитывают
    `he_coach_athlete_log`/`he_coach_mode`; добавление/удаление — read-modify-write
    над свежим стором (правки классики не затираются); тесты 17–19.
  - Заметки: `toggleClassic` не переключает вид, если `flushPendingText()`/
    `flushTags()` не сохранили данные; `commit(next, retry)` хранит retry для
    create/delete/pin/папки/срока/восстановления; `retrySave` без операции не
    снимает ошибку; alert записи виден и в пустом состоянии (над панелями);
    тесты 16–19.
  - Бэкап: общий бюджет бинарных base64-данных `MAX_BACKUP_TOTAL_BASE64_BYTES`
    (48 МБ, обрезка по приоритету видео → фото отчётов → студии → вложения →
    фото веса с `*Omitted`), чтобы копия всегда читалась лимитом импорта 60 МБ;
    `listSetVideoBlobsStrict` (ошибка IDB → `approachVideosOmitted`);
    `importBackup`: `omitted`-копия не удаляет старые blob'ы, старая копия без
    поля — очищает, битые записи → `ok:false`/`rolledBack:false` + ошибка;
    `saveSetVideoBlob` восстанавливает вытесненные записи при сбое записи;
    device-level ключи `he_desktop_lock_v1`/`he_desktop_lock_throttle_v1` не
    экспортируются и сохраняются при restore; `describeBackup` устойчив к битым
    формам; в `handleFullImport` добавлен внешний `catch` с тостом.
  - Итог прогонов после правок: desktop vitest **78 файлов / 1390 тестов**;
    профильные наборы **11 файлов / 173 теста**; `type-check` 0.
- **Ручные проверки, которые остаются за пользователем:** клик по кнопке тоста
  Windows (юнит-тесты `desktop-notification-actions` зелёные), реальный микрофон
  и нативное распознавание речи, реальные переключатели ОС (проверены
  эмуляцией), подпись/доверие сертификату.
