# QA-доступность (axe-core) и Web Vitals / Lighthouse — отчёт по донору D-23 (02.01.2027)

Волна 31, донор D-23: Lighthouse + axe-core в QA-скрипты и CI.

## Что добавлено

| Файл | Назначение |
|---|---|
| `package.json` / `package-lock.json` | devDependency `axe-core@^4.14.1` (установлен 4.14.1); скрипты `qa:a11y` (`node e2e/a11y-axe-audit.mjs`) и `qa:perf` (`node e2e/perf-lighthouse.mjs`) |
| `e2e/a11y-axe-audit.mjs` | Playwright chromium + axe-core 4.14.1: WCAG 2.1 A/AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) на 5 экранах приложения — `home` («Сегодня»), `training`, `nutrition`, `labs`, `support` (через хаб «Здоровье»: `[data-screen="health"] [data-tab="labs"\|"support"]`). Отчёт `a11y-axe-report.json` (`QA_OUT`/`--out`): violations `{id, impact, help, description, helpUrl, tags, nodes[{target, html, failureSummary}]}`, counts, summary. Exit 1 при violations уровня serious/critical, ошибке открытия экрана или недоступном сервере |
| `e2e/perf-lighthouse.mjs` | Playwright: Web Vitals через `PerformanceObserver` (`paint`, `largest-contentful-paint`, `layout-shift` с сессионными окнами, `longtask` → TBT-прокси `Σ max(0, duration−50)`), плюс TTFB/DCL/load и LCP-элемент. Опционально — Lighthouse CLI (`--only-categories=performance,accessibility,best-practices --output=json`), если `lighthouse` резолвится (`require.resolve`) или отвечает `npx --no-install lighthouse --version`; иначе в отчёте строка `lighthouse: "unavailable (npx lighthouse)"` без падения. Exit 1 при LCP > 4000 мс или CLS > 0.25 (пороги Web Vitals «poor») |
| `.github/workflows/qa-a11y.yml` | Новый workflow: `workflow_dispatch` + `pull_request` на `src/**`, `e2e/**`; node 22 (как `ci.yml`), `npm ci`, `npx playwright install --with-deps chromium`, `npm run build`, `npx vite preview --host 127.0.0.1 --port 4173 --strictPort` в фоне, `npm run qa:a11y -- --base http://127.0.0.1:4173`, `npm run qa:perf` (`QA_URL=http://127.0.0.1:4173`), `actions/upload-artifact@v4` (оба отчёта, `if: always()`), остановка preview (`if: always()`) |

Существующие workflow, `e2e/support-a11y-audit.mjs` и `src/**` не менялись.

## Как запускать

```bash
# 1. Поднять приложение (dev-сервер или собранный dist)
npm run build
npx vite preview --host 127.0.0.1 --port 4300 --strictPort

# 2. Аудит доступности (по умолчанию QA_URL=http://127.0.0.1:4300, отчёт a11y-axe-report.json)
npm run qa:a11y
npm run qa:a11y -- --base http://127.0.0.1:4173 --out a11y-axe-report.json
QA_URL=http://127.0.0.1:4173 QA_OUT=.tmp/qa/a11y.json npm run qa:a11y

# 3. Web Vitals (+ Lighthouse, если установлен) — отчёт perf-lighthouse-report.json
npm run qa:perf
QA_URL=http://127.0.0.1:4173 QA_PERF_OUT=.tmp/qa/perf.json npm run qa:perf
node e2e/perf-lighthouse.mjs --base http://127.0.0.1:4173 --urls /,/some-path
```

Параметры `qa:a11y`: `--base` / `QA_URL`, `--out` / `QA_OUT`, `--screens` / `QA_SCREENS` (`home,training,nutrition,labs,support,raw`; `raw` — аудит базовой страницы как есть, без навигации по оболочке), `QA_SETTLE_MS` (по умолчанию 1000). Параметры `qa:perf`: `--base` / `QA_URL`, `--out` / `QA_PERF_OUT`, `--urls` / `QA_PERF_URLS`, `QA_PERF_SETTLE_MS` (окно наблюдения после загрузки, по умолчанию 4000). Оба скрипта запускаются на viewport 390×844 (`reducedMotion: reduce`, `serviceWorkers: block`, внешние `telegram.org`/`supabase.co`/`fonts.googleapis.com`/`fonts.gstatic.com` заблокированы, как в остальных `e2e/*`).

## Проверки (реальные выводы)

- `npm install -D axe-core --ignore-scripts` → `added 1 package`; `package.json`: `"axe-core": "^4.14.1"`, `package-lock.json`: `node_modules/axe-core` → `4.14.1`.
- `node --check e2e/a11y-axe-audit.mjs` → 0; `node --check e2e/perf-lighthouse.mjs` → 0.
- `node node_modules/prettier/bin/prettier.cjs --check e2e/a11y-axe-audit.mjs e2e/perf-lighthouse.mjs .github/workflows/qa-a11y.yml package.json` → `All matched files use Prettier code style!`.
- **axe на намеренно битой странице** (`.tmp/qa/site/index.html`: `<img>` без alt, низкий контраст, пустая кнопка; `--screens raw`):
  - exit 1; `violations=3` — `button-name` (critical), `color-contrast` (serious), `image-alt` (critical); отчёт содержит `target`/`html`/`failureSummary`, `summary.gateFailures` из 3 пунктов.
- **axe на приложении** (`dist`, собран свежим `vite build` → `✓ built in 5m 51s`; preview/статический сервер):
  - exit 0; `home`, `training`, `nutrition`, `labs`, `support`: по 1 moderate (`meta-viewport`), 0 serious/critical; отчёт записан.
  - Проверка через npm-скрипт: `npm run qa:a11y -- --base http://127.0.0.1:4300 --out .tmp/qa/npm-a11y.json` → exit 0, 5 экранов, `OK`.
- **Web Vitals на фикстурах**:
  - `shift.html` (баннер 70vh вставляется через 200 мс): `CLS=0.7` → exit 1, `cls>0.25`.
  - `late-lcp.html` (крупный заголовок через 4.3 с): `LCP=4356ms` → exit 1, `lcp>4000ms`.
  - обычная страница: `FCP=264ms LCP=264ms CLS=0 TBT-proxy=0ms` → exit 0; `lighthouse: unavailable (npx lighthouse)`.
- **Web Vitals на приложении** (`dist`, 390×844):
  - прогон к `npm run qa:perf` (лёгкий статический сервер поверх `dist`): `FCP=212ms LCP=1312ms CLS=0 TBT-proxy=636ms longTasks=1` → exit 0, `lighthouse: unavailable (npx lighthouse)`.
  - прогон через `vite preview`: холодный старт `FCP=4216ms LCP=6192ms CLS=0 TBT-proxy=952ms` → exit 1 (`lcp>4000ms`); повторный тёплый — `FCP=572ms LCP=1816ms CLS=0 TBT-proxy=668ms` → exit 0.
- **Ветка Lighthouse** проверена временной заглушкой `lighthouse` в `.tmp/qa/fake-node-modules` через `NODE_PATH` (в проект не добавляется): `perf=91 a11y=97 best=88`, метрики `lcpMs=1234.5`, `cls=0.0123`, `tbtMs=200`; при отсутствии Lighthouse — честная строка `unavailable (npx lighthouse)`.
- **Недоступный сервер**: оба скрипта за 15 с выдают `[qa:a11y] FAIL: Сервер недоступен по http://127.0.0.1:4399 за 15000 мс (fetch failed)...` / `[qa:perf] FAIL: ...` и exit 1, отчёт не пишут.

## Находки аудита

- **`meta-viewport` (moderate, все 5 экранов)**: `index.html` содержит `maximum-scale=1.0, user-scalable=no` — реальное замечание WCAG 1.4.4 (запрет зума). Порог гейта — только serious/critical, поэтому в exit-код не входит, но остаётся в отчёте. Правка `index.html` вне области этой задачи.
- **`label-content-name-mismatch` отключено в прогоне (задокументировано в коде и отчёте `disabledRules`)**: ложное срабатывание axe на `.lx-bar__search` в AppBar. На мобильном видимая подпись — `Ctrl K` (в `aria-hidden`), `aria-label="Поиск (Ctrl K)"`; WCAG 2.5.3 выполнено (видимый текст входит в доступное имя), но axe вырезает содержимое скобок из accessible name и сравнивает `ctrl k` с `поиск`. При реальных нарушениях правило включается удалением записи из `AXE_RULES`.
- **Производительность холодного старта**: первый прогон `qa:perf` сразу после старта `vite preview` на загруженной машине дал LCP 6192 мс (> 4000), тёплый — 1312–1816 мс. Гейт отработал честно; на CI возможна нестабильность холодного прогона.

## Ограничения

- CI-workflow локально не запускался (нет push/PR и запрет на git в задаче); YAML провалидирован Prettier.
- `lighthouse` в devDependencies не добавлялся (опциональная ветка); в CI строка `lighthouse: unavailable (npx lighthouse)` ожидаема, пока пакет не установлен.
- `vite preview` в этом окружении при нехватке памяти (параллельные vitest/tsgo других агентов) падал с `FATAL ERROR: Zone Allocation failed` — это ограничение машины, не скриптов; для локальной проверки использовался лёгкий статический сервер поверх `dist`.
- Dev-сервер `vite` в этом окружении нестабилен при холодном сканировании зависимостей (`Outdated Optimize Dep` / падение esbuild на гигантском дереве HTML) — проверки выполнены на production-сборке `dist`, как и в CI (`npm run build` → `vite preview`).
- Аудит покрывает 5 ключевых экранов на 390×844 (тёмная тема по умолчанию); светлая/AMOLED-темы, 1440×900, модальные окна и вложенные вкладки в текущий прогон не входят.
