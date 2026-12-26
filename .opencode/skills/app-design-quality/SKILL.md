---
name: App Design Quality
description: Аудит и улучшение дизайна BodyBuildHealth (web + APK): визуальное направление, иерархия, токены, доступность, скриншоты через chrome-devtools/playwright-cli. Для полного редизайна со сменой направления и структуры окон сначала загрузи design-overhaul. Использовать для любых задач по дизайну, вёрстке, экранам, цветам, типографике, отступам и визуальному QA.
---

# App Design Quality (BodyBuildHealth)

## Когда применять

- Пользователь просит «сделать красиво / качественный дизайн», аудит UI, редизайн экрана, исправить вёрстку, контраст,
  типографику, отступы, состояния, мобильный/APK-вид.
- Для полного редизайна (новое визуальное направление, структура окон/навигации, перестройка экранов) — это QA-чеклист
  и аудит; процедуру ведёт навык `design-overhaul` (загрузи его первым вместе с `ui-design`).
- Перед и после изменения любых `src/ui/**`, `src/styles*.css`, `index.html` — как визуальная проверка, а не только тесты.

## 1. Подготовка

1. `project_route` с задачей → домен `ui-apk`; загрузи `ui-design` (токены и APK-маркеры), `professional-quality` и этот навык.
2. Глобальные дизайн-навыки (`~/.config/opencode/skills/`, уже установлены):
   - `opencode-design-visual-direction`, `opencode-design-interface-craft`, `opencode-design-token-accessibility`
     (плагин `opencode-design-system`) — направление, иерархия/состояния, токены и доступность.
   - `frontend-design` — характер, композиция, типографика, когда нужен новый визуальный приём или переосмысление.
   - `no-slop-ui` — аудит плотных экранов: таблицы, формы, карточки, пустые/ошибочные состояния.
   - `chrome-devtools`, `a11y-debugging` — как работать с MCP; `playwright-cli` — CLI-сценарии и скриншоты.
3. Сохраняй идентичность приложения:
   - Акценты только через токены: web `var(--accent)` (#00e68a), APK `var(--accent)` (#c9f73a). Сырой hex акцента в
     разметке/стилях запрещён (`verify:apk-design`).
   - Тема меняется в `src/styles.css` / `src/styles-native.css` через CSS-переменные; не начинай миграцию на CSS-модули.
   - Все строки — русский, плюрализация через `src/engines/ru-plural.ts`.
   - `design-system` плагин (`tools.design_system.analyze/check/read` в Code Mode) можно использовать только для
     read-only аудита токенов; не создавай `design-system/` без явного согласия пользователя.

## 2. Запуск и скриншоты

- Dev-сервер (Vite, порт 3000 из `vite.config.ts`): в фоне
  `BROWSER=none npm run dev -- --host 127.0.0.1 --port 3000 --strictPort`
  (PowerShell: `$env:BROWSER='none'; npm run dev -- --host 127.0.0.1 --port 3000 --strictPort`).
  Проверь вывод/порт, не угадывай URL.
- Стартовый pull в `initKvSync` ограничен 3с (`PULL_TIMEOUT_MS`): при рабочей сети облако подтягивается до
  `onLogin`, при зависшем транспорте синк выключается (`error`), приложение открывается на локальных данных,
  поздние ответы не применяются, а правки трекаются (mtimes) и уходят в облако через retry/авто-интервал.
  Watchdog сбрасывается на каждом шаге bootstrap и снимается после первого рендера
  (`__bootWatchdogReset`/`__bootWatchdogDisarm`). Если `#he-boot-watchdog` всё же появился после рендера — это
  баг: зафиксируй `window.__bootLog`/`__bootErrors` (см. `docs/BOOT-WATCHDOG-AUTH-FIX-2026-12-26.md`).
- **Chrome DevTools MCP** (`tools["chrome-devtools"].*`, headless + isolated, стартовый viewport 390×844):
  - `new_page` / `navigate_page` → `wait_for` → `take_screenshot` (возвращает изображение);
  - `resize_page` или `emulate` для desktop (1440×900) и других устройств;
  - `take_snapshot` — ARIA-дерево; `evaluate_script` — `getComputedStyle`, `getBoundingClientRect`,
    `scrollWidth > clientWidth`, расчёт контраста;
  - `list_console_messages`, `list_network_requests` — ошибки загрузки; `lighthouse_audit` — a11y/perf по запросу.
- **Playwright CLI** (глобально `@playwright/cli`; запускай из `%TEMP%`, чтобы `.playwright-cli/` не сорил в репозитории):
  `playwright-cli open http://127.0.0.1:3000 --mobile`, `snapshot`, `screenshot --filename=%TEMP%\before.png`,
  `resize 1440 900`, `screenshot --filename=%TEMP%\after.png`, `close`.
- **browse MCP** — когда нужен реальный браузер пользователя (логины, расширения, ручная проверка вкладки).
- **`/inspect http://127.0.0.1:3000`** (плагин visual-inspector, tool `visual.inspect`) — пользователь может кликнуть
  элемент и отправить аннотацию прямо в сессию OpenCode.
- Мобильная CDP-эмуляция не включает `(hover: none)` — тач-нормы проверяй по медиа-запросу
  `(hover: none), (pointer: coarse), (max-width: 640px)` и по фактическим размерам целей.
- Скриншоты и временные файлы — только вне репозитория (`%TEMP%`), не коммитить.

## 3. Чек-лист аудита

- **Иерархия**: один главный акцент на экран; взгляд идёт заголовок → значение → действие.
- **Ритм и сетка**: единая шкала 4/8/12/16/24, выравнивание, без случайных пикселей; на 390×844 нет горизонтального
  скролла (`document.documentElement.scrollWidth <= window.innerWidth`).
- **Типографика**: различимые уровни, читаемая длина строк, `font-variant-numeric: tabular-nums` для чисел и единиц,
  корректная кириллица.
- **Цвет и контраст**: WCAG AA — 4.5:1 для обычного текста, 3:1 для крупного/интерактивных элементов. Статусные цвета
  из канона (`VOLUME_STATUS_META`, `CANONICAL_STATUS_COLOR`), не локальные литералы.
- **Тач и APK**: цели ≥44px, safe-area, без нативных `<select>`, `<input type="checkbox">`, `window.confirm`,
  `a.download`, `window.open`, `navigator.clipboard.writeText` (подробности — навык `ui-design`).
- **Состояния**: empty / loading / error / disabled / offline (APK); нет «пустоты» и выдуманных нулей.
- **Движение**: умеренное, с уважением к `prefers-reduced-motion`, без бесконечных декоративных анимаций.
- **Локализация**: русские подписи, `ruForm`/`ruCount`/`ruAdjCount`, нет обрубленных строк и mojibake.

## 4. Цикл изменения и доказательства

1. **До**: зафиксируй baseline — скриншоты 390×844 и 1440×900 + проблемные метрики из DOM (размеры, контраст, overflow,
   ошибки консоли).
2. **Правка**: следуй токенам и существующим компонентам; новые APK-стили — в `src/styles-native.css` новым
   нумерованным блоком, все селекторы с префиксом `html.app-native` (см. `ui-design`).
3. **После**: повтори те же скриншоты и метрики, сравни. В отчёте — конкретные изменения (`файл:строка`) и что видно
   на скриншоте/в метриках.
4. **Проверки**: `npm run type-check`, `npm run test:ui`, `npm run verify:apk-design` (обязательно при UI/APK-правках).
   Если модель не видит изображение — опирайся на ARIA-снимок и DOM-метрики (размеры, контраст, overflow), не
   утверждай «выглядит отлично» без доказательств.

## 5. Известные ловушки

- Некоторые экраны/файлы не prettier-clean — правка через `edit`/`write` может раздуть диф; проверяй
  `npx prettier --check <file>` и для точечных правок используй скрипт с сохранением EOL (см. `docs/AGENTS-MEMORY.md`).
- `TrainingScreen.tsx` и `NutritionScreen.tsx` — общие горячие файлы; не переформатируй их целиком.
- У `src/ui` много инлайновых `style={{}}` и глобальный CSS; не добавляй новые подходы к стилизации без нужды.
