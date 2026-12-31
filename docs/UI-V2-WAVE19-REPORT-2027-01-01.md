# Волна 19 / UI-W3 — «Тренировка»: W3a (hero, «Планирование», вкладки/конструктор), W3b (студии), W3c (Библиотека, дневник, проведение, таймеры) (01.01.2027)

Волна 19 по `docs/MASTER-PLAN-2026-12-30.md` §8.4/§9 и `docs/DESIGN-V2.md` §7.
Инкременты: **W3a-1** — hero (5 зон) + «Планирование» (§1–2), **W3a-2** — шапка вкладок/поднавигация, готовность,
fallback и chrome конструктора (§3), **W3b** — Ledger-студии «Интеллекта тренировки» на v2 (§4),
**W3c-1** — Библиотека на v2 (§4), **W3c-2** — проведение тренировки, Pulse Console таймеров, дневник и
поверхности APK (§5). W2d и глубокая переверстка отчётов — вне волны (§6).

## 1. Что сделано

### 1.1. `TrainingScreen.tsx` — hero и «Планирование» переписаны на классы/токены

- **Hero** (`page === 'hero'`): разметка переведена на классы (`training-hero`, `training-hero-img`, `training-hero-scrim`,
  `training-hero-body`, `training-hero-kicker`, `training-hero-zones/zone`, `tp-hicon/tp-hbody/tp-htitle/tp-hsub/tp-hchev`).
  Сохранены контракты: `<HeroImg webp="/training-hero.webp" src="/training-hero.jpg">` (verify:apk-design),
  `.training-hero`, 5 кнопок `.training-hero-zone[data-zone=planner|training|diary|calculators|library]`,
  `TrainingHeroStats` только при `isNativeApp()` (`.training-hero-stats`, «на неделе»), тексты «Тренировки» и зон,
  `animationDelay`, `onClick` логика перехода. Убраны inline-градиенты/hex/`→` (теперь `NativeIcon chevronRight`).
- **Планирование** (`page === 'planning'`): `.tp-head` остаётся `position: 'relative'` (source-контракт `manual-sticky-modal`),
  `← На главную`, «Шаг 2/3» (`.tp-step[data-step="2/3"]`), «7 конструкторов · один клик», 7 карточек
  `.tp-card[data-track][data-active]` с `NativeIcon`-иконками, «выбран» (`.tp-badge`), `Открыть →` (chevron),
  подсказка/футер (`tp-hint/tp-foot/tp-dot`) — на классах, без inline-стилей, градиентов и blur.
- `nav.ts`, `training-studios.ts`, зоны/sticky-импорты, состояния и эффекты не менялись.

### 1.2. CSS

- `src/styles.css` §127.18: hero — тёмная обложка в любой теме (`#090d14`, scrim, serif-заголовок v2; сброшен
  legacy-градиент текста `-webkit-text-fill-color`), зоны — solid-карточки с тонами по `data-zone`, 44px+,
  focus-visible, reduced-motion. «Планирование»: шапка в потоке, solid-карточки `--surface-1/2`, `--rule`, `--elev-1`,
  `--radius-m`, тона карточек по `data-track` (семантические токены; в light — тёмные AA-оттенки), никаких
  `backdrop-filter`.
- `src/styles-native.css` §127.17: override legacy APK-правил (navy/blur/`!important`) на `html.app-native`-селекторах;
  hero и planning на тех же токенах; окно «Планирование» стартует ниже ContextBar:
  `top: calc(var(--app-safe-top, 32px) + 56px)` (исправлено перекрытие шапки ContextBar, найденное в native QA).

### 1.3. Тесты и QA

- Новый гард `src/ui/__tests__/training-v2.test.tsx` (3 теста): hero/planning-разметка, сохранность контрактных
  классов/хуков, отсутствие inline-градиентов/hex/blur в этих блоках, наличие правил §127.18/§127.17.
- QA-скрипт `.tmp/qa/qa-training.mjs` (gitignored, Playwright): hero/planning/library/intellect × 390×844, 1440×900 ×
  темы; overflow, NaN/undefined, pageErrors/console, контраст WCAG AA + microfont.

## 2. Проверки

| Команда | Результат |
| --- | --- |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npx vitest run training-v2 + training-native + training-readiness-collapse + training-compact-blocks + training-fab-hidden + training-profile-fresh-hook` | 5 files / 16 passed |
| `npx vitest run training-studio-routing + training-studios + training-studio-dashboard + studio-legacy-style-guard` | 4 files / 77 passed |
| `npx vitest run shared-contrast + apk-top-pack + design-tokens-v2 + kit` | 4 files / 72 passed |
| QA web (`.tmp/qa/qa-training.mjs`, Vite dev) | 16 скриншотов; **hero 0 / planning 0** находок контраста, 0 issues, 0 pageErrors, 0 console |
| QA native (Vite dev, `VITE_APP_PLATFORM=native`) | 24 скриншота; **hero 0 / planning 0**, 0 issues, 0 pageErrors, 0 console; скриншот подтверждает planning ниже ContextBar |
| Вне скоупа инкремента (baseline, не трогали) | `library` (200 dark / 392 web light / 3045 native light) и `intellect` (1 dark) — зоны W3b/W3c |
| `vite build` | локально Windows — esbuild OOM (окружение); прод-сборка проверяется CI Pipeline на push |

## 3. Инкремент 2 (W3a-2): шапка вкладок/поднавигация, готовность, fallback, chrome конструктора

- `TrainingScreen.tsx`: `.training-tabs-head`/`.tp-tabs-back`/`.tp-tabs-zone`, `.tp-tabs-body`/`.tp-tabs-title`,
  категории/`.tp-tabs-cat`/`.tp-tabs-pill` (активная — `--accent`/`--accent-contrast`), readiness-карточка
  (`.tp-readiness*`, `data-tone=ok|warn|danger|info`, сохранены source-контракты `data-act="readiness-toggle"`,
  `aria-expanded={readinessOpen}`, `setReadinessOpen((v) => !v)`, `data-pl="readiness-body"`,
  `"display: readinessOpen ? 'block' : 'none'"`, `tp-readiness-val`), fallback планировщика (`.tp-fallback*`),
  chrome конструктора (`.training-constructor`/`.tp-cbar`/`.tp-cback`/`.tp-ctrack`/`.tp-cicon`/`.tp-ctitle`/
  `.tp-csub`/`.tp-cstep`/`.tp-cclose`/`.tp-cbody`) — на классах и токенах, без inline-градиентов/hex/blur.
- `styles.css` §127.19 + `styles-native.css` §127.18: v2-поверхности/токены, тона зон и треков (light-версии
  AA-оттенков), focus-visible, reduced-motion; legacy APK blur/navy перекрыты.
- Проверки: `manual-exit-guard` (`.tp-cback`/`.tp-cclose` guard-сценарии), `training-native`,
  `training-readiness-collapse`, `training-v2`, `design-tokens-v2`, `apk-top-pack` — 6 files / 58 passed; tsgo 0;
  prettier clean. QA hero/planning из инкремента 1 не затронут (разметка/стили hero/planning не менялись).

## 4. W3b (Ledger-студии) и W3c-1 (Библиотека) — коммит `6b32937ff`

- **W3b** (`TrainingStudio.css`): токены `.tstudio` переведены на v2 (`--ts-text: var(--ink)`, `--ts-dim: var(--ink-dim)`,
  `--ts-surface: var(--surface-1)`, `--ts-rule: var(--rule)`, `--ts-display/--ts-sans: var(--font-display/--font-ui)`,
  `--ts-signal: var(--warn)`); заголовки `.tstudio h1/h2` сбрасывают легаси-градиент `.training-screen h1/h2`
  (background-clip:text → `background-image: none; -webkit-text-fill-color: currentColor`) во всех темах.
  `styles.css` §127.19: `.tp-tabs-title` зоны сбрасывает тот же градиент, сплошной `--zone-tone`.
- **W3c-1** (`library-zone.css`, `CycleCatalog.tsx`, `styles-native.css` §127.19): `--lz-*` — алиасы v2
  (`--ink/--ink-dim/--ink-faint/--surface-1/2/3/--rule/--rule-strong/--elev-1/--danger/--warn/--ok/--info`);
  удалены собственные тёмные палитры web/APK; light-переопределения pink/violet/amber для web
  `data-theme=light` и APK `data-apk-theme=light`; фазовые цвета арм-цикла — непрозрачные AA-тона
  (`#0b6e4f/#8a5a00/#b42318/#1d4ed8`, белая литера 9px); звёзды избранного — `NativeIcon star` (10 кнопок);
  APK-оверрайды solid-поверхностей (`--surface-1`, `--rule`, `--elev-1`), активный сегмент и его `span` —
  `--accent`/`--accent-contrast`.
- Тесты: гард `training-library-zone-2026-12` обновлён на новую архитектуру токенов (осознанно); новый гард
  `training-w3b-w3c-library.test.ts` (6 тестов); QA `qa-training.mjs` web 16 / native 24 скриншота — hero, planning,
  library, intellect по 0 контраста, 0 issues/0 pageErrors/0 console.

## 5. W3c-2 — проведение тренировки, таймеры, дневник, поверхности APK

- **`exec-hub/exec-styles.ts`**: `EXEC_TEXT/MUTED/FAINT` → `--ink/--ink-dim/--ink-faint`; карточки/чипы/переключатель
  и навигация — `--surface-1/2`, `--rule`; активный чип/переключатель — `--accent-soft`/`--accent-line`, активный
  масштаб — сплошной `--accent` + `--accent-contrast`; тепловая карта — новые токены `--heat-0…4` (5 уровней,
  AA для `--ink` в обеих темах).
- **`diary-tokens.ts`**: `ACCENT/DIM` → `--accent/--ink`; `GROUP_COLORS` → палитра `--chart-1…12` (тёмные AA-тона
  для dark, тёмные оттенки для light); карточки/инпуты/кнопки — `--surface-1/2`, `--rule`, `--accent-contrast`.
- **`TrainingDiaryHub.tsx`**: инлайн-литералы заменены на токены (`#fff→--ink`, `#000→--accent-contrast`,
  `#00e68a→--accent`, синие/фиолетовые/оранжевые → `--chart-N`, `rgba(255,255,255,…)` → `--surface-2/--rule`,
  градиентные пилюли → `--accent`), `fontSize 8 → 9`; удалён `backdropFilter` на навигации.
- **`styles.css`**: новые токены v2 `--chart-1…12` и `--heat-0…4` в блоках dark/light; §127.20 — слой светлой темы
  дневника для инлайн-цветов легаси-компонентов (web `data-theme=light` + APK `data-apk-theme=light`), минимальный
  кегль 9px; Pulse Console hero `.tt-hero` — один слой градиента (без radial-слоя) и AA-текст (eyebrow 0.66 и др.);
  `--mh-sky` light `#075985` (AA на светлых плашках).
- **`styles-native.css`**: токены `--chart-*`/`--heat-*` в APK dark/light; APK light accent `#3a7300 → #366b00`
  (`--accent-rgb 54,107,0`, soft/dim/glow/line/gradient согласованы) — AA на акцентных подложках (4.82:1 вместо 4.30);
  §127.20 — solid-поверхности APK для карточек тренировки (`.training-screen .card`), дневника (`.td-today/.td-seg/
  .td-subnav/.td-plan/.train-quickentry/.train-diaryhistory/.train-diaryanalytics/.train-calendar`, модалки сессии),
  активные кнопки поднавигации дневника — `--accent`/`--surface-2`, без blur.
- **Тесты**: новый гард `training-w3c2-v2.test.ts` (7 тестов); `design-tokens-v2` и `profile-token-contrast`
  обновлены на `#366b00`/`54, 107, 0` (осознанно); `exec-hub-scale` — date-robust (пустой месяц через два шага:
  1-го числа «вчера» попадает в прошлый месяц).
- **QA** `.tmp/qa/qa-training-w3c.mjs` (runtime, timers, diary, studio-load/exercise/joints/recovery × 390×844/1440×900 ×
  темы): **web 28 скриншотов — контраст 0, issues 0, pageErrors 0**, console только сетевые `ERR_CONNECTION_TIMED_OUT`;
  **native 42 скриншота (dark/amoled/light) — контраст 0, issues 0, pageErrors 0**, console только сетевые
  `ERR_CONNECTION_TIMED_OUT` (во время прогонов на машине шла сторонняя сборка, отсюда таймауты сети).

## 6. Осталось по волне 19 / дальше

- Вне QA-скриншотов W3c-2 (источник проверен тестами/токенами, но не отдельными кадрами): остальные режимы дневника
  (история/итоги/аналитика/календарь/инструменты и вложенные карточки), вкладка «Упражнения» Библиотеки
  (`ExerciseLab*`/`ExerciseLabCatalog`), `VBTCalcTab` в инструментах планировщика (V-06), остальные разделы 4 студий.
  Их инлайн-цвета покрываются слоями §127.20/токенами частично — при следующем проходе W7 (эмодзи/свип) добить.
- Эмодзи в `TAB_LABELS`, `LibraryZone` и дневнике остаются (W7 «Полировка»).
- W2d (Calendar/Notes/Journal/Coach/Articles/Marketplace как экраны v2) и глубокая переверстка диарей/отчётов —
  остаются в плане §9 (следующие волны).
