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
