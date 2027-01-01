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
| 768×1024, 640×760, 420×720 | нет | — | добавить в W5-60 (окно Electron < 720 не является целевым для desktop-версии, но проверить) |
| zoom 125/150/200% | да (настройки scale) | — | IPC `he:set-ui-zoom`, e2e-проверка настроек; визуальная — в W5-60 |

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

- Визуальные размеры 768×1024, 640×760, 420×720 и zoom 125/150/200% не снимались
  (нужен отдельный прогон окна Electron; desktop-версия целевая ≥ 900×700).
- Реальные OS-настройки (reduced transparency/motion, high contrast, масштаб
  Windows 125/150%) — ручной прогон; CSS-правила и флаги проверены тестами/e2e.
- Клик по кнопке тоста Windows и реальный микрофон — ручная проверка на ПК.
- Упакованный smoke (`build-windows.mjs` + `HE_DESKTOP_EXECUTABLE`) в этом
  прогоне не выполнялся (локальный `dist` + `electron .`); CI-сборка требует
  подписи/секретов и запускается workflow.
- Вторичное окно (мультиокно): в догоняющем шаге ему задана та же схема
  `titleBarStyle: 'hidden'` + `titleBarOverlay`, что у главного окна (двойной
  полосы быть не должно); визуально вторичное окно не проверялось (e2e его не
  открывает).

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
